// Continuous Multi-Year Federal Leave Simulation Engine
// Automatically computes accruals, SCD tier upgrades, 80h LWOP reductions, Use-or-Lose rollovers,
// Credit 24h cap, FIFO expiration lots (Comp, Travel Comp, Time-Off Awards), and Oct 1 Military Leave FY rollover.

import {
  addDays, diffDays, getLeaveYearBounds, getPayPeriodsForLeaveYear,
  getPayPeriodForDate, getHolidaysForRange, getDayScheduleInfo,
  yearsOfService, annualLeaveRateForYos, getNextScdMilestone,
  milAnnualLimitForDate, isLastFullPPInCalendarYear,
  todayIso, formatMinutesToClock
} from './dates.js';
import { getReferenceYear, computePayRates } from './payTables.js';

export const EMPTY_ENTRY = {
  creditEarned: 0,
  creditUsed: 0,
  compEarned: 0,
  dCompEarned: 0,
  compUsed: 0,
  tCompEarned: 0,
  tCompUsed: 0,
  annualUsed: 0,
  sickUsed: 0,
  lwopHours: 0,
  timeOffAward: 0,
  toaUsed: 0,
  moneyAward: 0,
  milUsed: 0,
  otHours: 0,
  diffOtHours: 0,
  atDays: 0,
  adosDays: 0,
  rmpPeriods: 0,
  breakHours: 0,
  note: ''
};

export function normalizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_ENTRY };
  const out = { ...EMPTY_ENTRY };
  for (const k of Object.keys(EMPTY_ENTRY)) {
    if (k === 'note') out.note = typeof raw.note === 'string' ? raw.note : '';
    else {
      const n = Number(raw[k]);
      out[k] = Number.isFinite(n) && n >= 0 ? n : 0;
    }
  }
  return out;
}

export function isEntryEmpty(raw) {
  if (!raw) return true;
  if (raw.note && raw.note.trim()) return false;
  for (const k of Object.keys(EMPTY_ENTRY)) {
    if (k !== 'note' && Number(raw[k]) > 0) return false;
  }
  return true;
}

function consumeFifo(lots, amount) {
  let rem = amount;
  let used = 0;
  for (const lot of lots) {
    if (rem <= 1e-9) break;
    if (lot.remaining <= 1e-9) continue;
    const take = Math.min(lot.remaining, rem);
    lot.remaining -= take;
    rem -= take;
    used += take;
  }
  return { used, shortfall: Math.max(0, rem) };
}

function expireLots(lots, isoDate) {
  let expired = 0;
  const kept = [];
  for (const lot of lots) {
    if (lot.remaining <= 1e-9) continue;
    if (lot.expiresOn && lot.expiresOn <= isoDate) {
      expired += lot.remaining;
    } else {
      kept.push(lot);
    }
  }
  return { expired, kept };
}

function sumLots(lots) {
  return Math.round(lots.reduce((acc, l) => acc + l.remaining, 0) * 1000) / 1000;
}

function round3(n) {
  return Math.round((Number(n) + Number.EPSILON) * 1000) / 1000;
}

function fersSickCredit(hours) {
  // OPM 2087-hour year = 12 months (~173.92 hrs/mo, ~5.797 hrs/day on 30-day month)
  const totalDays30 = Math.floor((hours / 2087) * 360);
  const months = Math.floor(totalDays30 / 30);
  const days = totalDays30 % 30;
  const years = Math.floor(months / 12);
  return { totalDays30, years, months: months % 12, totalMonths: months, days };
}

export function simulateLedger(state, targetLeaveYear) {
  const profile = state.profile;
  const cycleOffset = Number(profile.payCycleOffsetDays) || 0;
  const anchorDate = state.anchorDate || getLeaveYearBounds(targetLeaveYear, cycleOffset).startDate;
  const anchorPp = getPayPeriodForDate(anchorDate, cycleOffset);
  const targetBounds = getLeaveYearBounds(targetLeaveYear, cycleOffset);

  const simEndDate = targetBounds.endDate >= anchorDate
    ? targetBounds.endDate
    : getLeaveYearBounds(anchorPp.leaveYear, cycleOffset).endDate;

  const holidays = getHolidaysForRange(addDays(anchorDate, -7), addDays(simEndDate, 7));

  const startBal = state.startingBalances || {};
  let annual = Number(startBal.annual) || 0;
  let sick = Number(startBal.sick) || 0;
  let credit = Number(startBal.credit) || 0;
  let military = Number(startBal.military) || 0;

  // FIFO expiration lots for Comp, Travel Comp, Time-Off Awards
  let compLots = (Number(startBal.comp) || 0) > 0
    ? [{ earnedOn: anchorDate, expiresOn: addDays(anchorDate, 364), remaining: Number(startBal.comp), kind: 'comp', opening: true }]
    : [];
  let tCompLots = (Number(startBal.travelComp) || 0) > 0
    ? [{ earnedOn: anchorDate, expiresOn: addDays(anchorDate, 364), remaining: Number(startBal.travelComp), kind: 'tComp', opening: true }]
    : [];
  let toaLots = (Number(startBal.timeOffAward) || 0) > 0
    ? [{ earnedOn: anchorDate, expiresOn: addDays(anchorDate, 365), remaining: Number(startBal.timeOffAward), kind: 'toa', opening: true }]
    : [];

  const carryoverCap = Number(profile.annualCarryoverCap) > 0 ? Number(profile.annualCarryoverCap) : 240;
  const isSesOverride = Boolean(profile.sesLeaveOverride);
  const startMinutes = (Number(profile.normalStartHour) || 7) * 60 + (Number(profile.normalStartMinute) || 30);
  const hoursWarnThreshold = Number(profile.hoursWarnThreshold) > 0 ? Number(profile.hoursWarnThreshold) : 14;
  const showNoActivityWarn = Boolean(profile.showNoActivityWarning);
  const today = state.todayOverride || todayIso();

  const entries = state.entries || {};
  const dayMap = new Map();
  const auditEvents = [];
  const ppMap = new Map();

  let currentLeaveYear = anchorPp.leaveYear;
  let lwopInLeaveYear = 0;
  let ppAnnualAccrued = 0;
  let ppSickAccrued = 0;
  let ppLwopTotal = 0;
  let sept30MilSnapshot = null;

  // Build pay periods index for range
  const payPeriods = [];
  for (let ly = anchorPp.leaveYear; ly <= Math.max(targetLeaveYear, anchorPp.leaveYear); ly++) {
    for (const pp of getPayPeriodsForLeaveYear(ly, cycleOffset)) {
      ppMap.set(`${ly}-${pp.ppNumber}`, {
        ...pp,
        annualEarned: 0,
        sickEarned: 0,
        annualUsed: 0,
        sickUsed: 0,
        creditEarned: 0,
        creditUsed: 0,
        compEarned: 0,
        dCompEarned: 0,
        compUsed: 0,
        tCompEarned: 0,
        tCompUsed: 0,
        toaEarned: 0,
        toaUsed: 0,
        otHours: 0,
        diffOtHours: 0,
        lwopHours: 0,
        moneyAward: 0,
        milUsed: 0,
        atDays: 0,
        adosDays: 0,
        rmpPeriods: 0,
        forfeitedCredit: 0,
        forfeitedAnnual: 0,
        endAnnual: 0,
        endSick: 0,
        endCredit: 0,
        endComp: 0,
        endTComp: 0,
        endToa: 0,
        endMil: 0
      });
      payPeriods.push(ppMap.get(`${ly}-${pp.ppNumber}`));
    }
  }

  let cur = anchorDate;
  let prevRate = null;
  let prevDateMil = null;

  while (cur <= simEndDate) {
    const ppInfo = getPayPeriodForDate(cur, cycleOffset);
    const ly = ppInfo.leaveYear;
    const ppKey = `${ly}-${ppInfo.ppNumber}`;
    const ppRec = ppMap.get(ppKey);

    // Handle OPM Leave Year rollover reset for LWOP counter
    if (ly !== currentLeaveYear) {
      currentLeaveYear = ly;
      lwopInLeaveYear = 0;
    }

    const sched = getDayScheduleInfo(cur, profile, holidays, cycleOffset);
    const rawEntry = entries[cur];
    const e = normalizeEntry(rawEntry);
    const warnings = [];

    // 1. Military Leave Oct 1 Federal Fiscal Year rollover (5 U.S.C. 6323(a); FY2025 NDAA increased 120h -> 160h)
    let milAddedToday = 0;
    let milForfeitedToday = 0;
    if (cur.endsWith('-10-01')) {
      const milCap = milAnnualLimitForDate(cur);
      sept30MilSnapshot = prevDateMil ?? military;
      if (military > milCap) {
        milForfeitedToday = round3(military - milCap);
        military = milCap;
        auditEvents.push({
          date: cur, leaveYear: ly, type: 'MIL_FORFEIT', severity: 'warning',
          amount: milForfeitedToday,
          message: `Military Leave exceeded ${milCap}h FY carryover cap — ${milForfeitedToday.toFixed(1)}h forfeited on Oct 1.`
        });
      }
      military = round3(military + milCap);
      milAddedToday = milCap;
      auditEvents.push({
        date: cur, leaveYear: ly, type: 'MIL_GRANT', severity: 'info',
        amount: milCap,
        message: `FY ${Number(cur.slice(0, 4)) + 1} Military Leave credited (+${milCap}h, new balance ${military.toFixed(1)}h).`
      });
    }

    // 2. Expire FIFO lots whose expiration date has arrived
    const compExp = expireLots(compLots, cur);
    compLots = compExp.kept;
    if (compExp.expired > 0) {
      auditEvents.push({
        date: cur, leaveYear: ly, type: 'COMP_EXPIRED', severity: 'warning',
        amount: round3(compExp.expired),
        message: `${round3(compExp.expired)}h Comp Time expired (26-PP limit).`
      });
    }
    const tCompExp = expireLots(tCompLots, cur);
    tCompLots = tCompExp.kept;
    if (tCompExp.expired > 0) {
      auditEvents.push({
        date: cur, leaveYear: ly, type: 'TCOMP_EXPIRED', severity: 'warning',
        amount: round3(tCompExp.expired),
        message: `${round3(tCompExp.expired)}h Travel Comp expired (1-year limit).`
      });
    }
    const toaExp = expireLots(toaLots, cur);
    toaLots = toaExp.kept;
    if (toaExp.expired > 0) {
      auditEvents.push({
        date: cur, leaveYear: ly, type: 'TOA_EXPIRED', severity: 'warning',
        amount: round3(toaExp.expired),
        message: `${round3(toaExp.expired)}h Time-Off Award expired (1-year limit).`
      });
    }

    // 3. Add today's earned lots & balances
    if (e.compEarned + e.dCompEarned > 0) {
      compLots.push({
        earnedOn: cur,
        expiresOn: addDays(cur, 364),
        remaining: e.compEarned + e.dCompEarned,
        kind: 'comp',
        opening: false
      });
    }
    if (e.tCompEarned > 0) {
      tCompLots.push({
        earnedOn: cur,
        expiresOn: addDays(cur, 364),
        remaining: e.tCompEarned,
        kind: 'tComp',
        opening: false
      });
    }
    if (e.timeOffAward > 0) {
      toaLots.push({
        earnedOn: cur,
        expiresOn: addDays(cur, 365),
        remaining: e.timeOffAward,
        kind: 'toa',
        opening: false
      });
    }

    credit = round3(credit + e.creditEarned - e.creditUsed);
    const compUseRes = consumeFifo(compLots, e.compUsed);
    if (compUseRes.shortfall > 0) {
      warnings.push({ code: 'NEGATIVE_BALANCE', label: `Comp short ${round3(compUseRes.shortfall)}h` });
    }
    const tCompUseRes = consumeFifo(tCompLots, e.tCompUsed);
    if (tCompUseRes.shortfall > 0) {
      warnings.push({ code: 'NEGATIVE_BALANCE', label: `Travel Comp short ${round3(tCompUseRes.shortfall)}h` });
    }
    const toaUseRes = consumeFifo(toaLots, e.toaUsed);
    if (toaUseRes.shortfall > 0) {
      warnings.push({ code: 'NEGATIVE_BALANCE', label: `TOA short ${round3(toaUseRes.shortfall)}h` });
    }

    annual = round3(annual - e.annualUsed);
    sick = round3(sick - e.sickUsed);
    military = round3(military - e.milUsed);

    // Track LWOP (80-hour rule checked at PP close)
    const prevLwopBlocks = Math.floor(lwopInLeaveYear / 80);
    lwopInLeaveYear = round3(lwopInLeaveYear + e.lwopHours);
    ppLwopTotal = round3(ppLwopTotal + e.lwopHours);

    // 4. End-of-pay-period accruals and statutory caps (Saturday = dayIndex 13)
    let annualEarnedToday = 0;
    let sickEarnedToday = 0;
    let forfeitedAnnualToday = 0;
    let forfeitedCreditToday = 0;
    let lwopReductionHit = false;

    if (ppInfo.dayIndex === 13) {
      const yos = yearsOfService(profile.scdDate, ppInfo.ppStartDate);
      let baseAlRate = annualLeaveRateForYos(yos, isSesOverride);
      if (prevRate !== null && baseAlRate > prevRate) {
        auditEvents.push({
          date: cur, leaveYear: ly, type: 'TIER_UPGRADE', severity: 'success',
          amount: baseAlRate,
          message: `Annual Leave accrual upgraded from ${prevRate}h to ${baseAlRate}h/PP (${yos} years service)!`
        });
      }
      prevRate = baseAlRate;

      // 6h tier earns 10h on the last full biweekly pay period of the calendar year (OPM/DFAS rule -> 160h in 26 PPs, 166h in 27 PPs)
      annualEarnedToday = (baseAlRate === 6 && isLastFullPPInCalendarYear({ year: ly, endDate: cur })) ? 10 : baseAlRate;
      sickEarnedToday = 4;

      // 80-hour LWOP rule (5 CFR 630.208): each full 80h block in leave year reduces 1 PP accrual
      const newLwopBlocks = Math.floor((lwopInLeaveYear - ppLwopTotal) / 80);
      const curLwopBlocks = Math.floor(lwopInLeaveYear / 80);
      if (curLwopBlocks > newLwopBlocks) {
        const blocksCrossed = curLwopBlocks - newLwopBlocks;
        const lostAl = Math.min(annualEarnedToday, baseAlRate * blocksCrossed);
        const lostSl = Math.min(sickEarnedToday, 4 * blocksCrossed);
        annualEarnedToday = round3(annualEarnedToday - lostAl);
        sickEarnedToday = round3(sickEarnedToday - lostSl);
        lwopReductionHit = true;
        auditEvents.push({
          date: cur, leaveYear: ly, type: 'LWOP_REDUCTION', severity: 'warning',
          amount: lostAl + lostSl,
          message: `80h LWOP threshold reached (${lwopInLeaveYear}h YTD) — accrual reduced by ${lostAl}h AL and ${lostSl}h SL.`
        });
      }

      annual = round3(annual + annualEarnedToday);
      sick = round3(sick + sickEarnedToday);
      ppAnnualAccrued = annualEarnedToday;
      ppSickAccrued = sickEarnedToday;

      // 24-hour Credit Hour carryover cap at end of pay period
      if (credit > 24) {
        forfeitedCreditToday = round3(credit - 24);
        credit = 24;
        warnings.push({ code: 'CREDIT_CAP', label: `Credit >24h (-${forfeitedCreditToday}h forfeited)` });
        auditEvents.push({
          date: cur, leaveYear: ly, type: 'CREDIT_FORFEIT', severity: 'warning',
          amount: forfeitedCreditToday,
          message: `Credit Hours exceeded 24h PP carryover cap — ${forfeitedCreditToday.toFixed(1)}h forfeited.`
        });
      }

      // Annual Leave Use-or-Lose rollover at end of Leave Year
      if (ppInfo.isLastPP && annual > carryoverCap) {
        forfeitedAnnualToday = round3(annual - carryoverCap);
        annual = carryoverCap;
        auditEvents.push({
          date: cur, leaveYear: ly, type: 'USE_OR_LOSE_FORFEIT', severity: 'error',
          amount: forfeitedAnnualToday,
          message: `End of Leave Year ${ly}: ${forfeitedAnnualToday.toFixed(1)}h Annual Leave forfeited above ${carryoverCap}h cap.`
        });
      }

      ppLwopTotal = 0;
    }

    // 5. Daily validations & auto start time
    const hasPremium = (e.creditEarned + e.compEarned + e.dCompEarned + e.tCompEarned + e.otHours + e.diffOtHours) > 0;
    if (e.lwopHours > 0 && hasPremium) {
      warnings.push({ code: 'LWOP_CONFLICT', label: 'LWOP + Premium hrs' });
    }
    const netWorkHours = sched.effectiveWorkHours + e.creditEarned + e.compEarned + e.dCompEarned + e.tCompEarned + e.otHours + e.diffOtHours
      - e.creditUsed - e.compUsed - e.tCompUsed - e.toaUsed - e.annualUsed - e.sickUsed - e.milUsed - e.lwopHours;
    if (!sched.isWeekend && netWorkHours > hoursWarnThreshold) {
      warnings.push({ code: 'TOO_MANY_HOURS', label: `>${hoursWarnThreshold}h logged` });
    }
    if (annual < 0) warnings.push({ code: 'NEGATIVE_BALANCE', label: `AL ${annual.toFixed(1)}h` });
    if (sick < 0) warnings.push({ code: 'NEGATIVE_BALANCE', label: `SL ${sick.toFixed(1)}h` });
    if (credit < 0) warnings.push({ code: 'NEGATIVE_BALANCE', label: `Credit ${credit.toFixed(1)}h` });
    if (military < 0) warnings.push({ code: 'NEGATIVE_BALANCE', label: `Mil ${military.toFixed(1)}h` });
    if (showNoActivityWarn && !sched.isWeekend && !sched.isRdo && !sched.isHoliday && !hasPremium &&
        (e.creditUsed + e.compUsed + e.annualUsed + e.sickUsed + e.milUsed + e.lwopHours) === 0) {
      warnings.push({ code: 'NO_ACTIVITY', label: 'No leave/OT' });
    }

    const extraBeforeShift = e.creditEarned + e.compEarned + e.dCompEarned + e.otHours + e.diffOtHours + e.breakHours;
    const autoStartMinutes = sched.effectiveWorkHours > 0 ? startMinutes - extraBeforeShift * 60 : null;

    const compTotal = sumLots(compLots);
    const tCompTotal = sumLots(tCompLots);
    const toaTotal = sumLots(toaLots);
    const useOrLoseProjected = Math.max(0, round3(annual - carryoverCap));
    const nonCarryover = round3(credit + compTotal + tCompTotal + toaTotal + useOrLoseProjected);
    const totalLeave = round3(annual + credit + compTotal + tCompTotal + toaTotal);

    const refYr = getReferenceYear(state.referenceYears, Number(cur.slice(0, 4)));
    const rates = computePayRates(profile, refYr);
    const otPayToday = round3(e.otHours * rates.otRate + e.diffOtHours * rates.diffOtRate);

    const dayRec = {
      date: cur,
      leaveYear: ly,
      ppNumber: ppInfo.ppNumber,
      dayIndex: ppInfo.dayIndex,
      isLastDayOfPP: ppInfo.dayIndex === 13,
      isLastDayOfLY: ppInfo.dayIndex === 13 && ppInfo.isLastPP,
      sched,
      entry: e,
      hasEntry: !isEntryEmpty(rawEntry),
      // Accruals/events
      annualEarned: annualEarnedToday,
      sickEarned: sickEarnedToday,
      milAdded: milAddedToday,
      milForfeited: milForfeitedToday,
      forfeitedAnnual: forfeitedAnnualToday,
      forfeitedCredit: forfeitedCreditToday,
      expiredComp: round3(compExp.expired),
      expiredTComp: round3(tCompExp.expired),
      expiredToa: round3(toaExp.expired),
      lwopReductionHit,
      // Ending balances
      credit,
      comp: compTotal,
      tComp: tCompTotal,
      toa: toaTotal,
      annual,
      sick,
      military,
      useOrLose: useOrLoseProjected,
      nonCarryover,
      totalLeave,
      otPayToday,
      autoStartTime: autoStartMinutes !== null ? formatMinutesToClock(autoStartMinutes) : '—',
      autoStartMinutes,
      warnings
    };

    dayMap.set(cur, dayRec);
    prevDateMil = military;

    if (ppRec) {
      ppRec.annualEarned = round3(ppRec.annualEarned + annualEarnedToday);
      ppRec.sickEarned = round3(ppRec.sickEarned + sickEarnedToday);
      ppRec.annualUsed = round3(ppRec.annualUsed + e.annualUsed);
      ppRec.sickUsed = round3(ppRec.sickUsed + e.sickUsed);
      ppRec.creditEarned = round3(ppRec.creditEarned + e.creditEarned);
      ppRec.creditUsed = round3(ppRec.creditUsed + e.creditUsed);
      ppRec.compEarned = round3(ppRec.compEarned + e.compEarned);
      ppRec.dCompEarned = round3(ppRec.dCompEarned + e.dCompEarned);
      ppRec.compUsed = round3(ppRec.compUsed + e.compUsed);
      ppRec.tCompEarned = round3(ppRec.tCompEarned + e.tCompEarned);
      ppRec.tCompUsed = round3(ppRec.tCompUsed + e.tCompUsed);
      ppRec.toaEarned = round3(ppRec.toaEarned + e.timeOffAward);
      ppRec.toaUsed = round3(ppRec.toaUsed + e.toaUsed);
      ppRec.otHours = round3(ppRec.otHours + e.otHours);
      ppRec.diffOtHours = round3(ppRec.diffOtHours + e.diffOtHours);
      ppRec.lwopHours = round3(ppRec.lwopHours + e.lwopHours);
      ppRec.moneyAward = round3(ppRec.moneyAward + e.moneyAward);
      ppRec.milUsed = round3(ppRec.milUsed + e.milUsed);
      ppRec.atDays = round3(ppRec.atDays + e.atDays);
      ppRec.adosDays = round3(ppRec.adosDays + e.adosDays);
      ppRec.rmpPeriods = round3(ppRec.rmpPeriods + e.rmpPeriods);
      ppRec.forfeitedCredit = round3(ppRec.forfeitedCredit + forfeitedCreditToday);
      ppRec.forfeitedAnnual = round3(ppRec.forfeitedAnnual + forfeitedAnnualToday);
      ppRec.endAnnual = annual;
      ppRec.endSick = sick;
      ppRec.endCredit = credit;
      ppRec.endComp = compTotal;
      ppRec.endTComp = tCompTotal;
      ppRec.endToa = toaTotal;
      ppRec.endMil = military;
    }

    cur = addDays(cur, 1);
  }

  // Extract requested targetLeaveYear slices
  const yearDays = [];
  let probe = targetBounds.startDate;
  while (probe <= targetBounds.endDate) {
    if (dayMap.has(probe)) yearDays.push(dayMap.get(probe));
    probe = addDays(probe, 1);
  }
  const yearPPs = payPeriods.filter((p) => p.year === targetLeaveYear);

  // Starting snapshot (day before targetBounds.startDate, or anchor starting balances)
  const dayBeforeStart = addDays(targetBounds.startDate, -1);
  const prevDayRec = dayMap.get(dayBeforeStart);
  const yearStartBal = prevDayRec
    ? {
        annual: prevDayRec.annual, sick: prevDayRec.sick, credit: prevDayRec.credit,
        comp: prevDayRec.comp, tComp: prevDayRec.tComp, toa: prevDayRec.toa, military: prevDayRec.military
      }
    : {
        annual: Number(startBal.annual) || 0, sick: Number(startBal.sick) || 0,
        credit: Number(startBal.credit) || 0, comp: Number(startBal.comp) || 0,
        tComp: Number(startBal.travelComp) || 0, toa: Number(startBal.timeOffAward) || 0,
        military: Number(startBal.military) || 0
      };

  // Current / "today" snapshot (clamped inside target year if today isn't in it)
  const snapDate = (today >= targetBounds.startDate && today <= targetBounds.endDate && dayMap.has(today))
    ? today
    : (yearDays.length ? yearDays[yearDays.length - 1].date : targetBounds.endDate);
  const todayRec = dayMap.get(snapDate) || null;
  const yearEndRec = yearDays.length ? yearDays[yearDays.length - 1] : null;

  // Year aggregates
  const sum = (fn) => round3(yearDays.reduce((a, d) => a + fn(d), 0));
  const peakAnnualBeforeRollover = yearDays.reduce((max, d) => {
    const val = d.isLastDayOfLY ? d.annual + d.forfeitedAnnual : d.annual;
    return Math.max(max, val);
  }, yearStartBal.annual);
  const preRolloverEndAnnual = yearEndRec ? round3(yearEndRec.annual + yearEndRec.forfeitedAnnual) : yearStartBal.annual;

  // Fiscal year AT/ADOS/RMP totals (Oct 1 prior year .. Sep 30 targetYear)
  const fyStart = `${targetLeaveYear - 1}-10-01`;
  const fyEnd = `${targetLeaveYear}-09-30`;
  let fyAtDays = 0, fyAdosDays = 0, fyRmpPeriods = 0;
  for (const [dt, dRec] of dayMap) {
    if (dt >= fyStart && dt <= fyEnd) {
      fyAtDays += dRec.entry.atDays;
      fyAdosDays += dRec.entry.adosDays;
      fyRmpPeriods += dRec.entry.rmpPeriods;
    }
  }
  const sept30Rec = dayMap.get(fyEnd);
  const fyMilCap = milAnnualLimitForDate(fyEnd);
  const milUseOrLoseOct1 = sept30Rec ? Math.max(0, round3(sept30Rec.military - fyMilCap)) : 0;
  const milAnnualGrant = milAnnualLimitForDate(`${targetLeaveYear}-10-01`);
  const fyAtBudgetDays = Math.round(fyMilCap / 8);

  // Expiring lots within 60 days of reference date
  const expRefDate = dayMap.has(today) ? today : (yearEndRec ? yearEndRec.date : today);
  const expiringSoon = [...compLots, ...tCompLots, ...toaLots]
    .filter((l) => l.remaining > 0.001 && l.expiresOn >= expRefDate && diffDays(expRefDate, l.expiresOn) <= 60)
    .map((l) => ({ ...l, daysLeft: diffDays(expRefDate, l.expiresOn) }))
    .sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));

  const yearAuditEvents = auditEvents.filter((ev) => ev.leaveYear === targetLeaveYear);
  const warningCount = yearDays.reduce((acc, d) => acc + d.warnings.length, 0);

  const curYos = yearsOfService(profile.scdDate, today);
  const nextMilestone = getNextScdMilestone(profile.scdDate, today);

  const yearSummary = {
    leaveYear: targetLeaveYear,
    bounds: targetBounds,
    beforeAnchor: targetBounds.endDate < anchorDate,
    partialStart: targetBounds.startDate < anchorDate && targetBounds.endDate >= anchorDate,
    anchorDate,
    startBalances: yearStartBal,
    todayDate: snapDate,
    todayBalances: todayRec ? {
      annual: todayRec.annual, sick: todayRec.sick, credit: todayRec.credit,
      comp: todayRec.comp, tComp: todayRec.tComp, toa: todayRec.toa, military: todayRec.military,
      useOrLose: todayRec.useOrLose, totalLeave: todayRec.totalLeave
    } : yearStartBal,
    endBalances: yearEndRec ? {
      annual: yearEndRec.annual, sick: yearEndRec.sick, credit: yearEndRec.credit,
      comp: yearEndRec.comp, tComp: yearEndRec.tComp, toa: yearEndRec.toa, military: yearEndRec.military,
      preRolloverAnnual: preRolloverEndAnnual
    } : { ...yearStartBal, preRolloverAnnual: yearStartBal.annual },
    carryoverCap,
    annualEarnedTotal: sum((d) => d.annualEarned),
    annualUsedTotal: sum((d) => d.entry.annualUsed),
    annualForfeitedTotal: sum((d) => d.forfeitedAnnual),
    useOrLoseUnallocated: Math.max(0, round3(preRolloverEndAnnual - carryoverCap)),
    peakAnnual: round3(peakAnnualBeforeRollover),
    sickEarnedTotal: sum((d) => d.sickEarned),
    sickUsedTotal: sum((d) => d.entry.sickUsed),
    sickRetirementCredit: fersSickCredit(todayRec ? todayRec.sick : yearStartBal.sick),
    creditEarnedTotal: sum((d) => d.entry.creditEarned),
    creditUsedTotal: sum((d) => d.entry.creditUsed),
    creditForfeitedTotal: sum((d) => d.forfeitedCredit),
    compEarnedTotal: sum((d) => d.entry.compEarned + d.entry.dCompEarned),
    compUsedTotal: sum((d) => d.entry.compUsed),
    tCompEarnedTotal: sum((d) => d.entry.tCompEarned),
    tCompUsedTotal: sum((d) => d.entry.tCompUsed),
    toaEarnedTotal: sum((d) => d.entry.timeOffAward),
    toaUsedTotal: sum((d) => d.entry.toaUsed),
    moneyAwardTotal: sum((d) => d.entry.moneyAward),
    otHoursTotal: sum((d) => d.entry.otHours),
    diffOtHoursTotal: sum((d) => d.entry.diffOtHours),
    otPayTotal: sum((d) => d.otPayToday),
    lwopTotal: sum((d) => d.entry.lwopHours),
    milUsedTotal: sum((d) => d.entry.milUsed),
    milAnnualGrant,
    milCarryoverCap: fyMilCap,
    milUseOrLoseOct1,
    fyAtDays,
    fyAtBudgetDays,
    fyAtRemaining: profile.atWaived ? 0 : Math.max(0, fyAtBudgetDays - fyAtDays),
    fyAdosDays,
    fyRmpPeriods,
    currentYos: curYos,
    currentAccrualRate: annualLeaveRateForYos(curYos, isSesOverride),
    nextMilestone,
    warningCount
  };

  return {
    targetLeaveYear,
    yearBounds: targetBounds,
    yearDays,
    payPeriods: yearPPs,
    allPayPeriods: payPeriods,
    dayMap,
    yearSummary,
    expiringSoon,
    auditEvents: yearAuditEvents,
    allAuditEvents: auditEvents,
    activeLots: { compLots, tCompLots, toaLots },
    beforeAnchor: yearSummary.beforeAnchor
  };
}
