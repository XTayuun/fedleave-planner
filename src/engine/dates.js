// Perpetual OPM Leave Year, Pay Period & Federal Holiday Engine
// All calculations use UTC ISO-8601 strings ("YYYY-MM-DD") to avoid DST/timezone drift.

const MS_PER_DAY = 86400000;
const OPM_ANCHOR_ISO = '2026-01-11'; // Sunday, start of 2026 OPM Leave Year (Cycle A)

export function parseIso(iso) {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function formatIso(utcMs) {
  const dt = new Date(utcMs);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isValidIso(iso) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const ms = parseIso(iso);
  return Number.isFinite(ms) && formatIso(ms) === iso;
}

export function addDays(iso, days) {
  return formatIso(parseIso(iso) + days * MS_PER_DAY);
}

export function diffDays(aIso, bIso) {
  return Math.round((parseIso(bIso) - parseIso(aIso)) / MS_PER_DAY);
}

export function dayOfWeek(iso) {
  return new Date(parseIso(iso)).getUTCDay(); // 0=Sun..6=Sat
}

export function dayNameShort(iso) {
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dayOfWeek(iso)];
}

export function monthName(month1to12, short = false) {
  const full = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const s = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return (short ? s : full)[month1to12 - 1] || '';
}

export function formatDateShort(iso) {
  if (!isValidIso(iso)) return '';
  const [, m, d] = iso.split('-').map(Number);
  return `${monthName(m, true)} ${d}`;
}

export function formatDateMedium(iso) {
  if (!isValidIso(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return `${monthName(m, true)} ${d}, ${y}`;
}

export function todayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function compareIso(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function daysInMonth(year, month1to12) {
  return new Date(Date.UTC(year, month1to12, 0)).getUTCDate();
}

export function addMonthsIso(iso, months) {
  const [y, m, d] = iso.split('-').map(Number);
  const totalM = (y * 12 + (m - 1)) + months;
  const ny = Math.floor(totalM / 12);
  const nm = (totalM % 12) + 1;
  const nd = Math.min(d, daysInMonth(ny, nm));
  return `${ny}-${String(nm).padStart(2, '0')}-${String(nd).padStart(2, '0')}`;
}

// Compute completed years of service as of `asOfIso` from `scdIso`
export function yearsOfService(scdIso, asOfIso) {
  if (!isValidIso(scdIso) || !isValidIso(asOfIso) || asOfIso < scdIso) return 0;
  const [sy, sm, sd] = scdIso.split('-').map(Number);
  const [ay, am, ad] = asOfIso.split('-').map(Number);
  let yrs = ay - sy;
  if (am < sm || (am === sm && ad < sd)) yrs -= 1;
  return Math.max(0, yrs);
}

// Compute exact annual leave accrual rate per pay period based on completed years of service
export function annualLeaveRateForYos(yos, isSesOrOverride = false) {
  if (isSesOrOverride) return 8;
  if (yos < 3) return 4;
  if (yos < 15) return 6;
  return 8;
}

// FY2025 NDAA Sec. 1109 (5 U.S.C. 6323(a)(1)): increased Military Leave grant & carryover cap from 15d (120h) to 20d (160h) effective Oct 1, 2024
export function milAnnualLimitForDate(isoDate) {
  return String(isoDate || '') >= '2024-10-01' ? 160 : 120;
}

// OPM/DFAS rule: 10h annual leave accrual (6h tier) occurs in the last full biweekly pay period of the calendar year
export function isLastFullPPInCalendarYear(pp) {
  const yr = String(pp.year);
  return pp.endDate.slice(0, 4) === yr && addDays(pp.endDate, 14).slice(0, 4) > yr;
}

// Compute leave year start date: Sunday of the first full biweekly pay period in calendar year
function leaveYearStart(year, cycleOffsetDays = 0) {
  const anchorMs = parseIso(OPM_ANCHOR_ISO) + cycleOffsetDays * MS_PER_DAY;
  const jan1Ms = Date.UTC(year, 0, 1);
  const diff = Math.round((jan1Ms - anchorMs) / MS_PER_DAY);
  const mod = ((diff % 14) + 14) % 14;
  const startOffset = mod === 0 ? 0 : 14 - mod;
  return formatIso(jan1Ms + startOffset * MS_PER_DAY);
}

export function getLeaveYearBounds(year, cycleOffsetDays = 0) {
  const startDate = leaveYearStart(year, cycleOffsetDays);
  const nextStart = leaveYearStart(year + 1, cycleOffsetDays);
  const endDate = addDays(nextStart, -1);
  const numPayPeriods = Math.round(diffDays(startDate, nextStart) / 14);
  // OPM Use-or-Lose written scheduling deadline: Saturday of the 3rd PP prior to end of leave year
  const useOrLoseDeadline = addDays(endDate, -42);
  return { year, startDate, endDate, numPayPeriods, useOrLoseDeadline };
}

export function getPayPeriodsForLeaveYear(year, cycleOffsetDays = 0) {
  const bounds = getLeaveYearBounds(year, cycleOffsetDays);
  const pps = [];
  for (let i = 0; i < bounds.numPayPeriods; i++) {
    const startDate = addDays(bounds.startDate, i * 14);
    const endDate = addDays(startDate, 13);
    const days = [];
    for (let d = 0; d < 14; d++) days.push(addDays(startDate, d));
    // Standard official pay date is second Tuesday after PP close (+10 days from Saturday)
    const paydayDate = addDays(endDate, 10);
    pps.push({
      year,
      ppNumber: i + 1,
      startDate,
      endDate,
      paydayDate,
      isLastPP: i === bounds.numPayPeriods - 1,
      days
    });
  }
  return pps;
}

export function getPayPeriodForDate(isoDate, cycleOffsetDays = 0) {
  const calYear = Number(isoDate.slice(0, 4));
  let ly = calYear;
  let bounds = getLeaveYearBounds(ly, cycleOffsetDays);
  if (isoDate < bounds.startDate) {
    ly = calYear - 1;
    bounds = getLeaveYearBounds(ly, cycleOffsetDays);
  } else if (isoDate > bounds.endDate) {
    ly = calYear + 1;
    bounds = getLeaveYearBounds(ly, cycleOffsetDays);
  }
  const offset = diffDays(bounds.startDate, isoDate);
  const ppIndex = Math.floor(offset / 14);
  const dayIndex = offset % 14;
  const ppStartDate = addDays(bounds.startDate, ppIndex * 14);
  const ppEndDate = addDays(ppStartDate, 13);
  return {
    leaveYear: ly,
    ppNumber: ppIndex + 1,
    dayIndex,
    ppStartDate,
    ppEndDate,
    paydayDate: addDays(ppEndDate, 10),
    isLastPP: ppIndex + 1 === bounds.numPayPeriods,
    numPayPeriods: bounds.numPayPeriods
  };
}

// Return nth weekday of month (1-based n; weekday 0=Sun..6=Sat; n=-1 for last)
function nthWeekday(year, month1to12, weekday, n) {
  if (n > 0) {
    const firstDow = new Date(Date.UTC(year, month1to12 - 1, 1)).getUTCDay();
    const day = 1 + ((weekday - firstDow + 7) % 7) + (n - 1) * 7;
    return formatIso(Date.UTC(year, month1to12 - 1, day));
  }
  const dim = daysInMonth(year, month1to12);
  const lastDow = new Date(Date.UTC(year, month1to12 - 1, dim)).getUTCDay();
  const day = dim - ((lastDow - weekday + 7) % 7);
  return formatIso(Date.UTC(year, month1to12 - 1, day));
}

function observeFixedHoliday(year, month1to12, day) {
  const actual = formatIso(Date.UTC(year, month1to12 - 1, day));
  const dow = dayOfWeek(actual);
  if (dow === 6) return { actualDate: actual, observedDate: addDays(actual, -1), observed: true };
  if (dow === 0) return { actualDate: actual, observedDate: addDays(actual, 1), observed: true };
  return { actualDate: actual, observedDate: actual, observed: false };
}

const holidayCache = new Map();

export function getFederalHolidays(calYear) {
  if (holidayCache.has(calYear)) return holidayCache.get(calYear);
  const map = new Map();
  const add = (name, actualDate, observedDate, observed) => {
    map.set(observedDate, { name, actualDate, observedDate, observed });
  };

  // Fixed-date holidays (check Sat->Fri, Sun->Mon)
  const nyd = observeFixedHoliday(calYear, 1, 1);
  add("New Year's Day", nyd.actualDate, nyd.observedDate, nyd.observed);

  add('MLK Jr. Day', nthWeekday(calYear, 1, 1, 3), nthWeekday(calYear, 1, 1, 3), false);
  add("Washington's Birthday", nthWeekday(calYear, 2, 1, 3), nthWeekday(calYear, 2, 1, 3), false);
  add('Memorial Day', nthWeekday(calYear, 5, 1, -1), nthWeekday(calYear, 5, 1, -1), false);

  if (calYear >= 2021) {
    const jun = observeFixedHoliday(calYear, 6, 19);
    add('Juneteenth', jun.actualDate, jun.observedDate, jun.observed);
  }

  const ind = observeFixedHoliday(calYear, 7, 4);
  add('Independence Day', ind.actualDate, ind.observedDate, ind.observed);

  add('Labor Day', nthWeekday(calYear, 9, 1, 1), nthWeekday(calYear, 9, 1, 1), false);
  add('Columbus Day', nthWeekday(calYear, 10, 1, 2), nthWeekday(calYear, 10, 1, 2), false);

  const vet = observeFixedHoliday(calYear, 11, 11);
  add('Veterans Day', vet.actualDate, vet.observedDate, vet.observed);

  const thx = nthWeekday(calYear, 11, 4, 4);
  add('Thanksgiving Day', thx, thx, false);

  const xmas = observeFixedHoliday(calYear, 12, 25);
  add('Christmas Day', xmas.actualDate, xmas.observedDate, xmas.observed);

  // If Jan 1 of next year falls on Saturday, OPM observes it on Dec 31 of calYear
  const nextNydDow = dayOfWeek(`${calYear + 1}-01-01`);
  if (nextNydDow === 6) {
    add("New Year's Day (Observed)", `${calYear + 1}-01-01`, `${calYear}-12-31`, true);
  }

  holidayCache.set(calYear, map);
  return map;
}

export function getHolidaysForRange(startIso, endIso) {
  const sy = Number(startIso.slice(0, 4)) - 1;
  const ey = Number(endIso.slice(0, 4)) + 1;
  const merged = new Map();
  for (let y = sy; y <= ey; y++) {
    for (const [dt, info] of getFederalHolidays(y)) {
      if (dt >= startIso && dt <= endIso) merged.set(dt, info);
    }
  }
  return merged;
}

// Compute base scheduled hours for a given day index (0=Sun..13=Sat) before holiday adjustment
function baseScheduleForDayIndex(dayIndex, profile) {
  const type = String(profile.scheduleType || '9');
  const dow = dayIndex % 7; // 0=Sun, 1=Mon..5=Fri, 6=Sat
  const isWknd = dow === 0 || dow === 6;

  if (type === 'flex' && Array.isArray(profile.customHours) && profile.customHours.length === 14) {
    const hrs = Number(profile.customHours[dayIndex]) || 0;
    return { scheduledHours: hrs, isRdo: !isWknd && hrs === 0, normalDayHours: hrs || 8 };
  }
  if (isWknd) return { scheduledHours: 0, isRdo: false, normalDayHours: type === '10' ? 10 : type === '9' ? 9 : 8 };

  if (type === '8') return { scheduledHours: 8, isRdo: false, normalDayHours: 8 };
  if (type === '10') {
    if (dow === 5) return { scheduledHours: 0, isRdo: true, normalDayHours: 10 };
    return { scheduledHours: 10, isRdo: false, normalDayHours: 10 };
  }
  // 5/4/9 compressed schedule
  const rdoFriday = Number(profile.rdoFriday) === 1 ? 1 : 2;
  if (dow === 5) {
    const isOff = (rdoFriday === 1 && dayIndex === 5) || (rdoFriday === 2 && dayIndex === 12);
    return { scheduledHours: isOff ? 0 : 8, isRdo: isOff, normalDayHours: 8 };
  }
  return { scheduledHours: 9, isRdo: false, normalDayHours: 9 };
}

// Determine whether a date is an OPM holiday or in-lieu-of holiday (when holiday falls on weekday RDO)
export function getDayScheduleInfo(isoDate, profile, holidaysMap = null, cycleOffsetDays = 0) {
  const ppInfo = getPayPeriodForDate(isoDate, cycleOffsetDays);
  const { dayIndex } = ppInfo;
  const dow = dayIndex % 7;
  const isWeekend = dow === 0 || dow === 6;
  const base = baseScheduleForDayIndex(dayIndex, profile);
  const hMap = holidaysMap || getHolidaysForRange(addDays(isoDate, -1), addDays(isoDate, 3));

  let holiday = hMap.get(isoDate) || null;
  let isInLieuOfHoliday = false;

  // If this is a scheduled workday, check if the next day (or across weekend) is an RDO holiday
  // Standard OPM rule: holiday on weekday RDO (Mon-Fri off) shifts "in lieu of" to the preceding scheduled workday.
  if (!holiday && base.scheduledHours > 0) {
    let probe = addDays(isoDate, 1);
    for (let step = 0; step < 3; step++) {
      const pDow = dayOfWeek(probe);
      if (pDow === 0 || pDow === 6) {
        probe = addDays(probe, 1);
        continue;
      }
      const pPp = getPayPeriodForDate(probe, cycleOffsetDays);
      const pBase = baseScheduleForDayIndex(pPp.dayIndex, profile);
      if (pBase.isRdo && hMap.has(probe)) {
        holiday = hMap.get(probe);
        isInLieuOfHoliday = true;
      }
      break;
    }
  }

  const diffSchedule = Array.isArray(profile.diffHoursByWeekday)
    ? (Number(profile.diffHoursByWeekday[dow]) || 0)
    : 0;
  const scheduledDiffHours = profile.hasScheduledDiff && base.scheduledHours > 0 && !holiday
    ? Math.min(diffSchedule, base.scheduledHours)
    : 0;

  return {
    isoDate,
    dow,
    dayIndex,
    ppNumber: ppInfo.ppNumber,
    leaveYear: ppInfo.leaveYear,
    isWeekend,
    isRdo: base.isRdo,
    isHoliday: Boolean(holiday),
    holidayName: holiday ? (isInLieuOfHoliday ? `${holiday.name} (in lieu of)` : holiday.name) : null,
    isInLieuOfHoliday,
    scheduledHours: base.scheduledHours,
    effectiveWorkHours: holiday ? 0 : base.scheduledHours,
    normalDayHours: base.normalDayHours,
    scheduledDiffHours
  };
}

// Compute the date of the next annual leave accrual tier milestone (3 yrs or 15 yrs)
export function getNextScdMilestone(scdIso, asOfIso) {
  if (!isValidIso(scdIso)) return null;
  const [sy, sm, sd] = scdIso.split('-').map(Number);
  const yos = yearsOfService(scdIso, asOfIso);
  if (yos >= 15) return null;
  const targetYears = yos < 3 ? 3 : 15;
  const targetRate = targetYears === 3 ? 6 : 8;
  const ny = sy + targetYears;
  const nd = Math.min(sd, daysInMonth(ny, sm));
  const milestoneDate = `${ny}-${String(sm).padStart(2, '0')}-${String(nd).padStart(2, '0')}`;
  return {
    targetYears,
    targetRate,
    milestoneDate,
    daysUntil: diffDays(asOfIso, milestoneDate)
  };
}

export function formatMinutesToClock(totalMinutes) {
  let m = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatClock12(totalMinutes) {
  let m = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h24 = Math.floor(m / 60);
  const mm = String(m % 60).padStart(2, '0');
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${mm} ${suffix}`;
}
