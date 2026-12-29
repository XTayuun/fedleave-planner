// Application State Schema, Generic Federal Demo Scenario & localStorage Persistence

import { getLeaveYearBounds, getDayScheduleInfo, getHolidaysForRange, addDays, todayIso } from './dates.js';
import { DEFAULT_REFERENCE_YEARS } from './payTables.js';

export const STORAGE_KEY = 'fedleave_planner_v2';
export const THEME_KEY = 'fedleave_planner_theme';

// Generic default profile for public users (zero personal data)
export function createBlankProfile() {
  return {
    name: 'Federal Employee',
    scdDate: '2019-06-15',
    payCycleOffsetDays: 0, // 0 = OPM Standard Cycle A
    annualCarryoverCap: 240,
    sesLeaveOverride: false,
    scheduleType: '9', // '8', '9', '10', 'flex'
    rdoFriday: 2, // 1 = 1st Friday off, 2 = 2nd Friday off
    customHours: [0, 8, 8, 8, 8, 8, 0, 0, 8, 8, 8, 8, 8, 0],
    normalStartHour: 7,
    normalStartMinute: 30,
    hasScheduledDiff: false,
    diffHoursByWeekday: [0, 0, 0, 0, 0, 0, 0],
    hoursWarnThreshold: 14,
    showNoActivityWarning: false,
    paySystem: 'GS', // 'GS', 'GS_SPECIAL', 'ACQDEMO', 'CUSTOM'
    grade: 11,
    step: 4,
    localityCode: 'RUS', // Rest of U.S.
    customLocalityPct: '',
    specialRatePct: 28,
    acqBand: 'NH-03',
    customAnnualSalary: 0,
    customHourlyRate: 0,
    flsaNonExempt: false,
    annualPremiumWaiver: false,
    fedTaxRate: 0.22,
    stateCode: 'VA',
    stateTaxRate: 0.05,
    tspMode: 'dollars', // 'dollars' ($/PP) or 'percent' (% of base)
    tspTradDollars: 250,
    tspRothDollars: 250,
    tspTradPct: 0.05,
    tspRothPct: 0.05,
    tspPayDatesPerYear: 26, // 26 standard or 27 leap paycheck year
    tspAgeGroup: 'under50', // 'under50', '50plus', '60to63'
    fersRateOverride: null, // null = auto-infer from SCD
    insuranceBiweekly: 215,
    tspLoanBiweekly: 0,
    allotmentsBiweekly: 0,
    milEnabled: true,
    milGrade: 'E-6',
    milYos: 12,
    milMonthlyBah: 1850,
    atWaived: false
  };
}

export function buildDemoEntries(profile) {
  const entries = {};
  const cycleOffset = Number(profile.payCycleOffsetDays) || 0;

  const fillLeave = (startIso, endIso, field, note) => {
    const hols = getHolidaysForRange(addDays(startIso, -2), addDays(endIso, 2));
    let cur = startIso;
    while (cur <= endIso) {
      const info = getDayScheduleInfo(cur, profile, hols, cycleOffset);
      if (!info.isWeekend && !info.isRdo && !info.isHoliday && info.scheduledHours > 0) {
        entries[cur] = { ...(entries[cur] || {}), [field]: info.scheduledHours, note };
      }
      cur = addDays(cur, 1);
    }
  };

  entries['2026-02-11'] = { creditEarned: 2, note: 'Evening release support' };
  entries['2026-02-18'] = { creditEarned: 2, note: 'Extended lab check' };
  entries['2026-03-11'] = { otHours: 4, note: 'Q1 surge OT' };
  entries['2026-03-18'] = { compEarned: 3, note: 'Weekend test prep' };
  entries['2026-03-25'] = { tCompEarned: 8, note: 'TDY flight travel day' };
  entries['2026-04-06'] = { timeOffAward: 8, moneyAward: 750, note: 'Spot performance award' };
  fillLeave('2026-05-18', '2026-05-22', 'annualUsed', 'Spring road trip');
  entries['2026-06-15'] = { sickUsed: 4, note: 'Dental appointment' };
  const atHols = getHolidaysForRange('2026-07-10', '2026-07-30');
  let cur = '2026-07-13';
  while (cur <= '2026-07-24') {
    const info = getDayScheduleInfo(cur, profile, atHols, cycleOffset);
    entries[cur] = {
      ...(entries[cur] || {}),
      atDays: 1,
      milUsed: (!info.isWeekend && !info.isRdo && !info.isHoliday) ? info.scheduledHours : 0,
      note: 'FY26 Annual Tour'
    };
    cur = addDays(cur, 1);
  }
  entries['2026-08-19'] = { compUsed: 3, creditUsed: 2, note: 'Half day family errand' };
  entries['2026-09-14'] = { diffOtHours: 4, note: 'Overnight maintenance window' };
  entries['2026-10-19'] = { tCompUsed: 8, note: 'Use Travel Comp before expiry' };
  fillLeave('2026-11-23', '2026-11-25', 'annualUsed', 'Thanksgiving week');
  fillLeave('2026-12-21', '2026-12-31', 'annualUsed', 'Holiday break (Use-or-Lose)');
  entries['2026-12-16'] = { rmpPeriods: 2, note: 'Reserve readiness RMP' };
  fillLeave('2027-06-14', '2027-06-18', 'annualUsed', 'Summer vacation 2027');
  fillLeave('2027-12-27', '2027-12-30', 'annualUsed', 'Winter holidays 2027');
  entries['2027-03-10'] = { otHours: 4, note: 'FY27 integration OT' };

  return entries;
}

export function createDemoState() {
  const profile = createBlankProfile();
  const bounds2026 = getLeaveYearBounds(2026, 0);
  return {
    version: 2,
    anchorDate: bounds2026.startDate,
    selectedYear: 2026,
    selectedPayPeriod: null,
    profile,
    startingBalances: {
      annual: 192,
      sick: 248,
      credit: 4,
      comp: 0,
      travelComp: 0,
      timeOffAward: 0,
      military: 160
    },
    entries: buildDemoEntries(profile),
    referenceYears: JSON.parse(JSON.stringify(DEFAULT_REFERENCE_YEARS)),
    deploymentDraft: {
      departureDate: '2027-05-03',
      durationValue: 120,
      durationUnit: 'days',
      includeMilAccrual: true,
      rrDaysOverride: '',
      includeBushLeave: true,
      taxFree: true,
      perDiemDaily: 3.5,
      hostileFireMonthly: 225,
      hardshipMonthly: 150,
      familySep: true
    }
  };
}

// Public default state opens into the generic GS-11 Step 4 demo scenario
export function createDefaultState() {
  return createDemoState();
}

export function createCleanTemplateState(existingProfile) {
  const profile = existingProfile ? { ...createBlankProfile(), ...existingProfile } : createBlankProfile();
  const ly = Number(todayIso().slice(0, 4));
  const bounds = getLeaveYearBounds(ly, Number(profile.payCycleOffsetDays) || 0);
  return {
    version: 2,
    anchorDate: bounds.startDate,
    selectedYear: ly,
    selectedPayPeriod: null,
    profile,
    startingBalances: {
      annual: 0, sick: 0, credit: 0, comp: 0, travelComp: 0, timeOffAward: 0, military: 0
    },
    entries: {},
    referenceYears: JSON.parse(JSON.stringify(DEFAULT_REFERENCE_YEARS)),
    deploymentDraft: {
      departureDate: addDays(bounds.startDate, 90),
      durationValue: 90,
      durationUnit: 'days',
      includeMilAccrual: true,
      rrDaysOverride: '',
      includeBushLeave: true,
      taxFree: true,
      perDiemDaily: 3.5,
      hostileFireMonthly: 0,
      hardshipMonthly: 150,
      familySep: false
    }
  };
}

export function loadState() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw);
    const base = createDefaultState();
    return {
      ...base,
      ...parsed,
      profile: { ...base.profile, ...(parsed.profile || {}) },
      startingBalances: { ...base.startingBalances, ...(parsed.startingBalances || {}) },
      referenceYears: { ...DEFAULT_REFERENCE_YEARS, ...(parsed.referenceYears || {}) },
      deploymentDraft: { ...base.deploymentDraft, ...(parsed.deploymentDraft || {}) },
      entries: parsed.entries && typeof parsed.entries === 'object' ? parsed.entries : {}
    };
  } catch {
    return createDefaultState();
  }
}

export function saveState(state) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage quota errors gracefully
  }
}
