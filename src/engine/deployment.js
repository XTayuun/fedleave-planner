// Exact Calendar-Walking Deployment & Extended Military Orders Planner
// Fixes the legacy Excel sheet's ~6-hour approximation error by walking every actual calendar day
// across weekends, federal holidays, RDOs, pay period accruals, and Oct 1 FY Military Leave rollovers.

import {
  addDays, addMonthsIso, diffDays, getHolidaysForRange,
  getDayScheduleInfo, getPayPeriodForDate, yearsOfService,
  annualLeaveRateForYos, milAnnualLimitForDate, isLastFullPPInCalendarYear, isValidIso
} from './dates.js';
import { getReferenceYear, getMilitaryDailyRates, computePayRates, round2 } from './payTables.js';

function round3(n) {
  return Math.round((Number(n) + Number.EPSILON) * 1000) / 1000;
}

export function evaluateDeployment(plan, state, simulation) {
  const profile = state.profile;
  const cycleOffset = Number(profile.payCycleOffsetDays) || 0;
  const depDate = isValidIso(plan.departureDate) ? plan.departureDate : '2026-06-01';
  const durationValue = Math.max(1, Number(plan.durationValue) || 90);
  const durationUnit = plan.durationUnit === 'months' ? 'months' : 'days';

  const daysInCountry = durationUnit === 'months'
    ? Math.max(1, diffDays(depDate, addMonthsIso(depDate, durationValue)))
    : Math.round(durationValue);

  const milLeaveAccrualDays = plan.includeMilAccrual === false
    ? 0
    : round2((durationUnit === 'months' ? durationValue : daysInCountry / 30) * 2.5);

  const autoRrDays = daysInCountry >= 90 ? 14 : 7;
  const rrDays = plan.rrDaysOverride !== '' && plan.rrDaysOverride !== null && plan.rrDaysOverride !== undefined
    ? Math.max(0, Number(plan.rrDaysOverride))
    : autoRrDays;

  const totalDaysInStatus = Math.max(1, Math.round(daysInCountry + milLeaveAccrualDays + rrDays));
  const lastDayInStatus = addDays(depDate, totalDaysInStatus - 1);
  const returnToDutyDate = addDays(lastDayInStatus, 1);

  const bushLeaveHours = plan.includeBushLeave === false
    ? 0
    : (totalDaysInStatus > 41 ? 40 : 0);

  // Walk EVERY real calendar day in [depDate, lastDayInStatus]
  const holidays = getHolidaysForRange(addDays(depDate, -2), addDays(lastDayInStatus, 4));
  let weekendDays = 0;
  let rdoDays = 0;
  let holidayCount = 0;
  let workdayCount = 0;
  let requiredHours = 0;
  let oct1RolloverCount = 0;
  const oct1Dates = [];
  let completedPayPeriods = 0;
  let alEarnedDuring = 0;
  const holidayList = [];
  const isSesOverride = Boolean(profile.sesLeaveOverride);

  let cur = depDate;
  while (cur <= lastDayInStatus) {
    const info = getDayScheduleInfo(cur, profile, holidays, cycleOffset);
    const ppInfo = getPayPeriodForDate(cur, cycleOffset);

    if (cur.endsWith('-10-01')) {
      oct1RolloverCount += 1;
      oct1Dates.push(cur);
    }

    if (info.isWeekend) {
      weekendDays += 1;
    } else if (info.isRdo) {
      rdoDays += 1;
    } else if (info.isHoliday) {
      holidayCount += 1;
      holidayList.push({ date: cur, name: info.holidayName });
    } else {
      workdayCount += 1;
      requiredHours += info.scheduledHours;
    }

    // Track exact annual leave earned when pay periods close during status
    if (ppInfo.dayIndex === 13) {
      completedPayPeriods += 1;
      const yos = yearsOfService(profile.scdDate, ppInfo.ppStartDate);
      const baseRate = annualLeaveRateForYos(yos, isSesOverride);
      alEarnedDuring += (baseRate === 6 && isLastFullPPInCalendarYear({ year: ppInfo.leaveYear, endDate: cur })) ? 10 : baseRate;
    }

    cur = addDays(cur, 1);
  }

  requiredHours = round2(requiredHours);
  alEarnedDuring = round2(alEarnedDuring);

  // Pre-deployment projected leave balances from simulation as of day before departure
  const dayBefore = addDays(depDate, -1);
  const preDayRec = simulation.dayMap.get(dayBefore);
  const startBal = state.startingBalances || {};
  const bal = preDayRec
    ? {
        annual: preDayRec.annual,
        credit: preDayRec.credit,
        comp: preDayRec.comp,
        tComp: preDayRec.tComp,
        toa: preDayRec.toa,
        military: preDayRec.military
      }
    : {
        annual: Number(startBal.annual) || 0,
        credit: Number(startBal.credit) || 0,
        comp: Number(startBal.comp) || 0,
        tComp: Number(startBal.travelComp) || 0,
        toa: Number(startBal.timeOffAward) || 0,
        military: Number(startBal.military) || 0
      };

  // Military leave available across status (account for Oct 1 rollover cap + grant per FY2025 NDAA)
  let milRolloverBonus = 0;
  let milForfeitedBeforeOct1 = 0;
  const milGrantPerRollover = oct1Dates.length ? milAnnualLimitForDate(oct1Dates[0]) : milAnnualLimitForDate(depDate);
  if (oct1RolloverCount > 0) {
    milForfeitedBeforeOct1 = Math.max(0, round2(bal.military - milGrantPerRollover));
    milRolloverBonus = round2(oct1Dates.reduce((acc, dt) => acc + milAnnualLimitForDate(dt), 0) - milForfeitedBeforeOct1);
  }
  const availableMil = Math.max(0, round2(bal.military + milRolloverBonus));

  // Leave coverage waterfall (preserve Annual Leave where possible, exhaust expiring/status banks first)
  let need = requiredHours;
  const take = (avail) => {
    const used = Math.min(Math.max(0, avail), need);
    need = round2(need - used);
    return round2(used);
  };

  const milUsed = take(availableMil);
  const bushUsed = take(bushLeaveHours);
  const toaUsed = take(bal.toa);
  const compUsed = take(bal.comp);
  const tCompUsed = take(bal.tComp);
  const creditUsed = take(bal.credit);
  const annualAvail = Math.max(0, round2(bal.annual + alEarnedDuring));
  const annualUsed = take(annualAvail);
  const lwopShortfall = round2(need);

  const paidCivHours = round2(requiredHours - lwopShortfall - bushUsed + bushUsed); // paid civ leave covers non-LWOP hours
  const totalAvailableLeave = round2(availableMil + bushLeaveHours + bal.toa + bal.comp + bal.tComp + bal.credit + annualAvail);
  const surplusOrShortfall = round2(totalAvailableLeave - requiredHours);

  // Dual-status earnings estimate
  const refYear = getReferenceYear(state.referenceYears, Number(depDate.slice(0, 4)));
  const milRates = getMilitaryDailyRates(profile, refYear);
  const civRates = computePayRates(profile, refYear);

  const milBasePay = round2(milRates.dailyBase * totalDaysInStatus);
  const milBah = round2(milRates.dailyBah * totalDaysInStatus);
  const milBas = round2(milRates.dailyBas * totalDaysInStatus);
  const perDiem = round2((Number(plan.perDiemDaily) || 0) * daysInCountry);
  const hostileFire = round2(((Number(plan.hostileFireMonthly) || 0) / 30) * daysInCountry);
  const hardship = round2(((Number(plan.hardshipMonthly) || 0) / 30) * daysInCountry);
  const familySep = plan.familySep ? round2((250 / 30) * totalDaysInStatus) : 0;

  const milTaxableGross = plan.taxFree ? 0 : milBasePay;
  const milNonTaxable = round2(
    milBah + milBas + perDiem + hostileFire + hardship + familySep + (plan.taxFree ? milBasePay : 0)
  );
  const fedRate = Number(profile.fedTaxRate) || 0.22;
  const stateRate = Number(profile.stateTaxRate) || 0;
  const milTaxes = plan.taxFree ? 0 : round2(milTaxableGross * (fedRate + stateRate + 0.0765));
  const milFicaCzte = plan.taxFree ? round2(milBasePay * 0.0765) : 0;
  const milGrossTotal = round2(milTaxableGross + milNonTaxable);
  const milNetTotal = round2(milGrossTotal - milTaxes - milFicaCzte);

  // Civilian earnings during deployment (paid leave + holidays + post-return transition excluded)
  const paidHolidayHours = holidayCount * (Number(profile.scheduleType) === '10' ? 10 : Number(profile.scheduleType) === '9' ? 9 : 8);
  const civPaidHours = round2(paidCivHours + paidHolidayHours);
  const civGross = round2(civPaidHours * civRates.hourlyRate);
  const tspPct = (Number(profile.tspTradPct) || 0) + (Number(profile.tspRothPct) || 0);
  const civTaxesAndDed = round2(civGross * (fedRate + stateRate + 0.0765 + tspPct));
  const civNet = round2(civGross - civTaxesAndDed);

  return {
    inputs: { ...plan, departureDate: depDate, durationValue, durationUnit, rrDays, autoRrDays, bushLeaveHours },
    dates: {
      departureDate: depDate,
      lastDayInStatus,
      returnToDutyDate,
      daysInCountry,
      milLeaveAccrualDays,
      rrDays,
      totalDaysInStatus,
      weeksInStatus: round2(totalDaysInStatus / 7)
    },
    calendar: {
      weekendDays,
      rdoDays,
      holidayCount,
      holidayList,
      workdayCount,
      requiredHours,
      completedPayPeriods,
      alEarnedDuring,
      oct1RolloverCount,
      oct1Dates
    },
    balancesBefore: {
      ...bal,
      annualEarnedDuring: alEarnedDuring,
      milRolloverBonus,
      milForfeitedBeforeOct1,
      availableMil,
      bushLeaveHours,
      totalAvailableLeave
    },
    coverage: {
      milUsed,
      bushUsed,
      toaUsed,
      compUsed,
      tCompUsed,
      creditUsed,
      annualUsed,
      lwopShortfall,
      surplusOrShortfall
    },
    earnings: {
      milRates,
      civRates,
      milBasePay,
      milBah,
      milBas,
      perDiem,
      hostileFire,
      hardship,
      familySep,
      milGrossTotal,
      milTaxes: round2(milTaxes + milFicaCzte),
      milNetTotal,
      civPaidHours,
      civGross,
      civNet,
      combinedGross: round2(milGrossTotal + civGross),
      combinedNet: round2(milNetTotal + civNet)
    }
  };
}

// Generate daily ledger entries to overlay a planned deployment onto the user's calendar (reversible via note tag)
export function buildDeploymentEntries(result, state) {
  const profile = state.profile;
  const cycleOffset = Number(profile.payCycleOffsetDays) || 0;
  const { departureDate, lastDayInStatus } = result.dates;
  const holidays = getHolidaysForRange(addDays(departureDate, -2), addDays(lastDayInStatus, 4));
  const cov = result.coverage;

  let remMil = cov.milUsed;
  let remBush = cov.bushUsed;
  let remToa = cov.toaUsed;
  let remComp = cov.compUsed;
  let remTComp = cov.tCompUsed;
  let remCredit = cov.creditUsed;
  let remAnnual = cov.annualUsed;

  const updates = {};
  let cur = departureDate;
  while (cur <= lastDayInStatus) {
    const info = getDayScheduleInfo(cur, profile, holidays, cycleOffset);
    const entry = {
      adosDays: 1,
      note: 'DEPLOYMENT (simulated)'
    };

    if (!info.isWeekend && !info.isRdo && !info.isHoliday && info.scheduledHours > 0) {
      let h = info.scheduledHours;
      const pull = (avail) => {
        const take = Math.min(avail, h);
        h = round3(h - take);
        return round3(take);
      };
      if (remMil > 0) { const t = pull(remMil); remMil = round3(remMil - t); entry.milUsed = t; }
      if (remBush > 0 && h > 0) { const t = pull(remBush); remBush = round3(remBush - t); entry.note = `DEPLOYMENT (Admin/Bush ${t}h)`; }
      if (remToa > 0 && h > 0) { const t = pull(remToa); remToa = round3(remToa - t); entry.toaUsed = t; }
      if (remComp > 0 && h > 0) { const t = pull(remComp); remComp = round3(remComp - t); entry.compUsed = t; }
      if (remTComp > 0 && h > 0) { const t = pull(remTComp); remTComp = round3(remTComp - t); entry.tCompUsed = t; }
      if (remCredit > 0 && h > 0) { const t = pull(remCredit); remCredit = round3(remCredit - t); entry.creditUsed = t; }
      if (remAnnual > 0 && h > 0) { const t = pull(remAnnual); remAnnual = round3(remAnnual - t); entry.annualUsed = t; }
      if (h > 0) entry.lwopHours = h;
    }

    updates[cur] = entry;
    cur = addDays(cur, 1);
  }
  return updates;
}
