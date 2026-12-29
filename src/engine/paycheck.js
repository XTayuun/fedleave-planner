// Pay Period & Calendar/Leave Year Compensation & TSP Optimizer Engine
// Supports both Whole-Dollar ($/PP) and Percentage (% of Base Pay) TSP contributions,
// 26 or 27 pay-date tax years, and post-tax TSP loan repayments.

import { getPayPeriodsForLeaveYear, getLeaveYearBounds, getHolidaysForRange, getDayScheduleInfo } from './dates.js';
import {
  getReferenceYear, computePayRates, getMilitaryDailyRates,
  inferFersRate, getTspMaxLimit, round2
} from './payTables.js';
import { EMPTY_ENTRY } from './ledger.js';

function getStateTaxRate(profile) {
  if (profile.stateTaxRate !== undefined && profile.stateTaxRate !== null && profile.stateTaxRate !== '') {
    return Number(profile.stateTaxRate) || 0;
  }
  return 0.0455;
}

function getFersRate(profile) {
  if (profile.fersRateOverride !== null && profile.fersRateOverride !== undefined && profile.fersRateOverride !== '') {
    return Number(profile.fersRateOverride);
  }
  return inferFersRate(profile.scdDate);
}

// Compute exact FERS agency TSP matching (1% auto + 100% of first 3% + 50% of next 2%, max 5%)
export function computeFersTspMatch(basePay, employeePct) {
  const auto1 = basePay * 0.01;
  const pct = Math.max(0, Number(employeePct) || 0);
  const first3 = Math.min(pct, 0.03);
  const next2 = Math.max(0, Math.min(pct - 0.03, 0.02));
  const match = basePay * (first3 + next2 * 0.5);
  return { auto1: round2(auto1), match: round2(match), total: round2(auto1 + match) };
}

export function computeDesiredTspPerPp(profile, baseForTsp) {
  const mode = profile.tspMode === 'dollars' ? 'dollars' : 'percent';
  let trad = 0;
  let roth = 0;
  if (mode === 'dollars') {
    trad = Math.max(0, Math.round(Number(profile.tspTradDollars) || 0));
    roth = Math.max(0, Math.round(Number(profile.tspRothDollars) || 0));
    const sum = trad + roth;
    if (sum > baseForTsp && sum > 0) {
      const ratio = baseForTsp / sum;
      trad = round2(trad * ratio);
      roth = round2(baseForTsp - trad);
    }
  } else {
    trad = round2(baseForTsp * Math.max(0, Number(profile.tspTradPct) || 0));
    roth = round2(baseForTsp * Math.max(0, Number(profile.tspRothPct) || 0));
  }
  const total = round2(trad + roth);
  return {
    mode,
    trad,
    roth,
    total,
    equivPct: baseForTsp > 0 ? total / baseForTsp : 0
  };
}

// Simulate pay dates 1..payDatesCount to compute exact capped TSP deposits, FERS match, and safe whole-dollar max/PP
export function buildTspYearSchedule(profile, basePerPp, tspMaxLimit, payDatesCount) {
  const count = Math.max(1, Number(payDatesCount) || 26);
  const desired = computeDesiredTspPerPp(profile, basePerPp);
  const desiredTotal = desired.total;

  let cumulative = 0;
  let tradAnnual = 0;
  let rothAnnual = 0;
  let agencyMatchAnnual = 0;
  let capHitPp = null;
  const schedule = [];

  for (let p = 1; p <= count; p++) {
    const allowedTotal = round2(Math.max(0, Math.min(desiredTotal, tspMaxLimit - cumulative)));
    let trad = 0;
    let roth = 0;
    if (allowedTotal > 0 && desiredTotal > 0) {
      if (allowedTotal >= desiredTotal - 0.001) {
        trad = desired.trad;
        roth = desired.roth;
      } else {
        trad = round2(allowedTotal * (desired.trad / desiredTotal));
        roth = round2(allowedTotal - trad);
      }
    }
    const effPct = basePerPp > 0 ? allowedTotal / basePerPp : 0;
    const matchInfo = computeFersTspMatch(basePerPp, effPct);

    tradAnnual = round2(tradAnnual + trad);
    rothAnnual = round2(rothAnnual + roth);
    cumulative = round2(cumulative + allowedTotal);
    agencyMatchAnnual = round2(agencyMatchAnnual + matchInfo.total);

    if (capHitPp === null && desiredTotal > 0 && cumulative >= tspMaxLimit - 0.01 && p < count) {
      capHitPp = p;
    }

    schedule.push({
      ppNumber: p,
      trad,
      roth,
      total: allowedTotal,
      cumulative,
      auto1: matchInfo.auto1,
      match: matchInfo.match,
      agencyTotal: matchInfo.total
    });
  }

  const fullYearMaxMatch = round2(computeFersTspMatch(basePerPp, 0.05).total * count);
  const lostMatchDueToEarlyCap = capHitPp !== null
    ? Math.max(0, round2(fullYearMaxMatch - agencyMatchAnnual))
    : 0;

  // Also check if the final pay date contribution drops below 5% of base pay (partial match loss)
  const lastRow = schedule[schedule.length - 1];
  const minForFullMatch = basePerPp * 0.05;
  const finalPartialLoss = lastRow && desiredTotal >= minForFullMatch && lastRow.total < minForFullMatch - 0.01
    ? Math.max(0, round2(computeFersTspMatch(basePerPp, 0.05).total - lastRow.agencyTotal))
    : 0;
  const totalLostMatch = Math.max(lostMatchDueToEarlyCap, round2(fullYearMaxMatch - agencyMatchAnnual));
  const effectiveEarlyLoss = (desiredTotal >= minForFullMatch - 0.01 && totalLostMatch > 0.5)
    ? totalLostMatch
    : 0;

  // Safe max whole-dollar contribution/PP so ALL pay dates receive >= 5% of base pay and reach IRS limit
  const ceilVal = Math.ceil(tspMaxLimit / count);
  const floorVal = Math.floor(tspMaxLimit / count);
  const remAtCeil = tspMaxLimit - (count - 1) * ceilVal;
  let safeMaxWholeDollarsPerPp = remAtCeil >= minForFullMatch ? ceilVal : floorVal;
  // Guard if even ceil drops final PP below 5% (ensure > 0)
  while (safeMaxWholeDollarsPerPp > floorVal && (tspMaxLimit - (count - 1) * safeMaxWholeDollarsPerPp) < minForFullMatch) {
    safeMaxWholeDollarsPerPp -= 1;
  }

  return {
    mode: desired.mode,
    desired,
    payDatesCount: count,
    schedule,
    employeeAnnual: cumulative,
    tradAnnual,
    rothAnnual,
    agencyMatchAnnual,
    fullYearMaxMatch,
    lostMatchDueToEarlyCap: effectiveEarlyLoss,
    finalPartialLoss,
    capHitPp,
    safeMaxWholeDollarsPerPp,
    exactPerPpToMax: round2(tspMaxLimit / count),
    earlyCapWarning: desiredTotal >= minForFullMatch - 0.01 && (capHitPp !== null || effectiveEarlyLoss > 0.5) && effectiveEarlyLoss > 0.5
  };
}

function getTspPayDatesCount(profile, leaveYear, numPPs) {
  const pref = Number(profile.tspPayDatesPerYear);
  if (pref === 26 || pref === 27) return pref;
  return numPPs;
}

function computeSinglePayPeriod(state, simulation, leaveYear, ppNumber) {
  const profile = state.profile;
  const cycleOffset = Number(profile.payCycleOffsetDays) || 0;
  const bounds = getLeaveYearBounds(leaveYear, cycleOffset);
  const pps = getPayPeriodsForLeaveYear(leaveYear, cycleOffset);
  const pp = pps.find((p) => p.ppNumber === ppNumber) || pps[0];
  const refYear = getReferenceYear(state.referenceYears, Number(pp.endDate.slice(0, 4)));
  const rates = computePayRates(profile, refYear);
  const milRates = getMilitaryDailyRates(profile, refYear);
  const holidays = getHolidaysForRange(pp.days[0], pp.days[13]);

  const rows = [];
  let totSched = 0, totSchedDiff = 0, totComp = 0, totDiffComp = 0;
  let totOt = 0, totDiffOt = 0, totTComp = 0, totCredit = 0;
  let totLwop = 0, totMoneyAward = 0, totAt = 0, totAdos = 0, totRmp = 0;
  let lwopWarnings = 0;

  for (const iso of pp.days) {
    const dayRec = simulation.dayMap.get(iso);
    const sched = dayRec ? dayRec.sched : getDayScheduleInfo(iso, profile, holidays, cycleOffset);
    const e = dayRec ? dayRec.entry : EMPTY_ENTRY;

    const paidSched = Math.max(0, sched.scheduledHours - e.lwopHours);
    const schedDiff = paidSched > 0 ? Math.min(sched.scheduledDiffHours, paidSched) : 0;
    const lwopConflict = e.lwopHours > 0 && (e.compEarned + e.dCompEarned + e.otHours + e.diffOtHours + e.tCompEarned) > 0;
    if (lwopConflict) lwopWarnings += 1;

    totSched += paidSched;
    totSchedDiff += schedDiff;
    totComp += e.compEarned;
    totDiffComp += e.dCompEarned;
    totOt += e.otHours;
    totDiffOt += e.diffOtHours;
    totTComp += e.tCompEarned;
    totCredit += e.creditEarned;
    totLwop += e.lwopHours;
    totMoneyAward += e.moneyAward;
    totAt += e.atDays;
    totAdos += e.adosDays;
    totRmp += e.rmpPeriods;

    rows.push({
      date: iso,
      dayIndex: sched.dayIndex,
      isHoliday: sched.isHoliday,
      holidayName: sched.holidayName,
      isRdo: sched.isRdo,
      isWeekend: sched.isWeekend,
      scheduledHours: paidSched,
      scheduledDiffHours: schedDiff,
      compEarned: e.compEarned,
      dCompEarned: e.dCompEarned,
      otHours: e.otHours,
      diffOtHours: e.diffOtHours,
      tCompEarned: e.tCompEarned,
      creditEarned: e.creditEarned,
      lwopHours: e.lwopHours,
      moneyAward: e.moneyAward,
      atDays: e.atDays,
      adosDays: e.adosDays,
      rmpPeriods: e.rmpPeriods,
      lwopConflict
    });
  }

  // Biweekly regular + differential + overtime dollars
  const baseSchedPay = round2((totSched - totSchedDiff) * rates.hourlyRate);
  const schedDiffPay = round2(totSchedDiff * rates.diffRate);
  const scheduledGross = round2(baseSchedPay + schedDiffPay);
  const otPay = round2(totOt * rates.otRate);
  const diffOtPay = round2(totDiffOt * rates.diffOtRate);
  const compValue = round2(totComp * rates.otRate);
  const diffCompValue = round2(totDiffComp * rates.diffOtRate);

  // Statutory Biweekly Pay Cap (5 U.S.C. 5547): counts base + diff + OT + Comp, excludes Credit Hours & Travel Comp!
  const capCountableGross = round2(scheduledGross + otPay + diffOtPay + compValue + diffCompValue);
  const remainingCapDollars = round2(rates.biweeklyPayCap - capCountableGross);
  const capUtilizationPct = rates.biweeklyPayCap > 0 ? round2((capCountableGross / rates.biweeklyPayCap) * 100) : 0;

  // Cash received from civilian payroll (Comp is time, not cash)
  const civCashGross = round2(scheduledGross + otPay + diffOtPay + totMoneyAward);

  // Guard/Reserve pay this PP (37 U.S.C. 206: 1 RMP period = 1/30th monthly basic pay)
  const milActive = Boolean(profile.milEnabled);
  const milBaseDays = totAt + totAdos + totRmp;
  const milBasePay = milActive ? round2(milBaseDays * milRates.dailyBase) : 0;
  const milBahBasDays = totAt + totAdos;
  const milBahBas = milActive ? round2(milBahBasDays * (milRates.dailyBah + milRates.dailyBas)) : 0;

  // Deductions — look up this PP in the year's TSP schedule to reflect early IRS caps accurately
  const baseForTspFers = round2(Math.min(80, totSched) * rates.hourlyRate);
  const tspMaxLimit = getTspMaxLimit(profile, refYear);
  const tspPayDatesCount = getTspPayDatesCount(profile, leaveYear, bounds.numPayPeriods);
  const tspYr = buildTspYearSchedule(profile, round2(rates.hourlyRate * 80), tspMaxLimit, tspPayDatesCount);
  const ppTsp = tspYr.schedule[pp.ppNumber - 1] || { trad: 0, roth: 0, total: 0, agencyTotal: 0 };

  const tspTrad = ppTsp.trad;
  const tspRoth = ppTsp.roth;
  const fersRate = getFersRate(profile);
  const fersDed = round2(baseForTspFers * fersRate);
  const insurance = Number(profile.insuranceBiweekly) || 0;
  const tspLoan = Number(profile.tspLoanBiweekly) || 0;
  const allotments = Number(profile.allotmentsBiweekly) || 0;

  const fedRate = profile.fedTaxRate !== undefined && profile.fedTaxRate !== null && profile.fedTaxRate !== ''
    ? Number(profile.fedTaxRate)
    : 0.22;
  const stateRate = getStateTaxRate(profile);

  // Pre-tax Section 125 (health/dental insurance) + Traditional TSP reduce taxable wages
  const civTaxable = Math.max(0, round2(civCashGross - tspTrad - insurance));
  const ficaWages = Math.max(0, round2(civCashGross - insurance));
  const oasdi = round2(ficaWages * 0.062);
  const medicare = round2(ficaWages * 0.0145);
  const milTaxable = milBasePay;
  const totalTaxable = round2(civTaxable + milTaxable);

  const fedTax = round2(totalTaxable * fedRate);
  const stateTax = round2(totalTaxable * stateRate);
  const milFica = milActive ? round2(milBasePay * 0.0765) : 0;

  const grossIncludingMil = round2(civCashGross + milBasePay + milBahBas);
  const totalDeductions = round2(tspTrad + tspRoth + fersDed + insurance + fedTax + stateTax + oasdi + medicare + milFica + tspLoan + allotments);
  const netTakeHome = round2(grossIncludingMil - totalDeductions);

  return {
    pp,
    refYear,
    rates,
    milRates,
    rows,
    hours: {
      scheduled: round2(totSched),
      schedDiff: round2(totSchedDiff),
      comp: round2(totComp),
      diffComp: round2(totDiffComp),
      ot: round2(totOt),
      diffOt: round2(totDiffOt),
      travelComp: round2(totTComp),
      credit: round2(totCredit),
      lwop: round2(totLwop),
      atDays: totAt,
      adosDays: totAdos,
      rmpPeriods: totRmp
    },
    pay: {
      baseSchedPay,
      schedDiffPay,
      scheduledGross,
      otPay,
      diffOtPay,
      compValue,
      diffCompValue,
      moneyAward: round2(totMoneyAward),
      civCashGross,
      milBasePay,
      milBahBas,
      grossIncludingMil,
      capCountableGross,
      biweeklyPayCap: rates.biweeklyPayCap,
      remainingCapDollars,
      capUtilizationPct,
      capExceeded: remainingCapDollars < 0,
      remainingHours: {
        straight: round2(remainingCapDollars / rates.hourlyRate),
        diff: round2(remainingCapDollars / rates.diffRate),
        ot: round2(remainingCapDollars / rates.otRate),
        diffOt: round2(remainingCapDollars / rates.diffOtRate)
      }
    },
    deductions: {
      tspMode: tspYr.mode,
      tspTrad,
      tspRoth,
      tspMatchTotal: ppTsp.agencyTotal,
      tspCappedThisPp: ppTsp.total < tspYr.desired.total - 0.01 && tspYr.desired.total > 0,
      fersRate,
      fersDed,
      insurance,
      fedRate,
      fedTax,
      stateRate,
      stateTax,
      oasdi,
      medicare,
      milFica,
      tspLoan,
      allotments,
      totalDeductions
    },
    netTakeHome,
    lwopWarnings
  };
}

export function evaluatePayPeriod(state, simulation, leaveYear, ppNumber) {
  const current = computeSinglePayPeriod(state, simulation, leaveYear, ppNumber);
  const cycleOffset = Number(state.profile.payCycleOffsetDays) || 0;
  let prevLy = leaveYear;
  let prevPp = ppNumber - 1;
  if (prevPp < 1) {
    prevLy = leaveYear - 1;
    prevPp = getLeaveYearBounds(prevLy, cycleOffset).numPayPeriods;
  }
  const previous = computeSinglePayPeriod(state, simulation, prevLy, prevPp);
  return {
    current,
    previous,
    deltas: {
      scheduled: round2(current.pay.scheduledGross - previous.pay.scheduledGross),
      ot: round2(current.pay.otPay + current.pay.diffOtPay - (previous.pay.otPay + previous.pay.diffOtPay)),
      compValue: round2(current.pay.compValue + current.pay.diffCompValue - (previous.pay.compValue + previous.pay.diffCompValue)),
      mil: round2(current.pay.milBasePay + current.pay.milBahBas - (previous.pay.milBasePay + previous.pay.milBahBas)),
      netTakeHome: round2(current.netTakeHome - previous.netTakeHome)
    }
  };
}

export function evaluateAnnualPayAndTsp(state, simulation, leaveYear) {
  const profile = state.profile;
  const cycleOffset = Number(profile.payCycleOffsetDays) || 0;
  const bounds = getLeaveYearBounds(leaveYear, cycleOffset);
  const numPPs = bounds.numPayPeriods;
  const payDatesCount = getTspPayDatesCount(profile, leaveYear, numPPs);
  const refYear = getReferenceYear(state.referenceYears, leaveYear);
  const rates = computePayRates(profile, refYear);
  const sum = simulation.yearSummary;

  const baseAnnualGross = round2(rates.hourlyRate * 80 * numPPs);
  const lwopLoss = round2(sum.lwopTotal * rates.hourlyRate);
  const adjustedBase = Math.max(0, round2(baseAnnualGross - lwopLoss));
  const otAndDiffPay = round2(sum.otPayTotal);
  const awardsPay = round2(sum.moneyAwardTotal);
  const totalCivGross = round2(adjustedBase + otAndDiffPay + awardsPay);

  const milRates = getMilitaryDailyRates(profile, refYear);
  const milEnabled = Boolean(profile.milEnabled);
  const milBaseAnnual = milEnabled ? round2((sum.fyAtDays + sum.fyAdosDays + sum.fyRmpPeriods) * milRates.dailyBase) : 0;
  const milBahBasAnnual = milEnabled ? round2((sum.fyAtDays + sum.fyAdosDays) * (milRates.dailyBah + milRates.dailyBas)) : 0;

  // TSP elective deferral tracking & exact FERS matching across pay dates
  const tspMaxLimit = getTspMaxLimit(profile, refYear);
  const basePerPp = round2(rates.hourlyRate * 80);
  const tspYr = buildTspYearSchedule(profile, basePerPp, tspMaxLimit, payDatesCount);

  const tspBaseAnnual = Math.max(0, round2(basePerPp * payDatesCount - lwopLoss));
  const pctToMaxTsp = tspBaseAnnual > 0 ? Math.min(1, tspMaxLimit / tspBaseAnnual) : 0;
  const fedRate = profile.fedTaxRate !== undefined && profile.fedTaxRate !== null && profile.fedTaxRate !== ''
    ? Number(profile.fedTaxRate)
    : 0.22;

  // Approximate annual take-home
  const annualIns = round2((Number(profile.insuranceBiweekly) || 0) * payDatesCount);
  const annualTspLoan = round2((Number(profile.tspLoanBiweekly) || 0) * payDatesCount);
  const annualAllotments = round2((Number(profile.allotmentsBiweekly) || 0) * payDatesCount);
  const annualTradTsp = tspYr.tradAnnual;
  const annualRothTsp = tspYr.rothAnnual;
  const fersRate = getFersRate(profile);
  const annualFers = round2(adjustedBase * fersRate);
  const ficaWages = Math.max(0, totalCivGross - annualIns);
  const oasdi = round2(Math.min(ficaWages, refYear.oasdiWageBase) * 0.062);
  const medicare = round2(ficaWages * 0.0145);
  const taxable = Math.max(0, totalCivGross + milBaseAnnual - annualTradTsp - annualIns);
  const fedTax = round2(taxable * fedRate);
  const stateTax = round2(taxable * getStateTaxRate(profile));
  const milFica = milEnabled ? round2(milBaseAnnual * 0.0765) : 0;
  const approxTakeHome = round2(
    totalCivGross + milBaseAnnual + milBahBasAnnual
    - annualTradTsp - annualRothTsp - annualFers - annualIns - fedTax - stateTax - oasdi - medicare - milFica - annualTspLoan - annualAllotments
  );

  return {
    leaveYear,
    numPPs,
    payDatesCount,
    refYear,
    rates,
    baseAnnualGross,
    lwopLoss,
    adjustedBase,
    otAndDiffPay,
    awardsPay,
    totalCivGross,
    milBaseAnnual,
    milBahBasAnnual,
    approxTakeHome,
    tsp: {
      mode: tspYr.mode,
      tradPct: Number(profile.tspTradPct) || 0,
      rothPct: Number(profile.tspRothPct) || 0,
      tradDollars: Number(profile.tspTradDollars) || 0,
      rothDollars: Number(profile.tspRothDollars) || 0,
      totalTspPct: tspYr.desired.equivPct,
      payDatesCount,
      limit: tspMaxLimit,
      baseLimit: refYear.tspElectiveLimit,
      catchUpAllowed: tspMaxLimit - refYear.tspElectiveLimit,
      employeeAnnual: tspYr.employeeAnnual,
      tradAnnual: tspYr.tradAnnual,
      rothAnnual: tspYr.rothAnnual,
      agencyMatchAnnual: tspYr.agencyMatchAnnual,
      combinedAnnual: round2(tspYr.employeeAnnual + tspYr.agencyMatchAnnual),
      remainingHeadroom: Math.max(0, round2(tspMaxLimit - tspYr.employeeAnnual)),
      pctToMaxTsp: round2(pctToMaxTsp * 100),
      perPpToMaxTsp: tspYr.exactPerPpToMax,
      safeMaxWholeDollarsPerPp: tspYr.safeMaxWholeDollarsPerPp,
      perPpCurrent: tspYr.desired.total,
      capHitPp: tspYr.capHitPp,
      lostMatchDueToEarlyCap: tspYr.lostMatchDueToEarlyCap,
      earlyCapWarning: tspYr.earlyCapWarning,
      schedule: tspYr.schedule
    },
    taxes: { annualIns, annualTspLoan, annualAllotments, annualFers, fersRate, oasdi, medicare, fedTax, stateTax, milFica }
  };
}
