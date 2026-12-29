// Interactive Month & Full-Year Calendar View

import {
  daysInMonth, dayOfWeek, monthName, formatIso,
  getHolidaysForRange, getDayScheduleInfo, getPayPeriodForDate, todayIso
} from '../engine/dates.js';
import { fmtHrs, esc } from './helpers.js';

function dayChips(dayRec) {
  const chips = [];
  if (dayRec.sched.isHoliday) {
    chips.push(`<div class="fl-chip fl-chip-hol" title="${esc(dayRec.sched.holidayName)}">${esc(dayRec.sched.holidayName)}</div>`);
  }
  const e = dayRec.entry;
  if (e.annualUsed > 0) chips.push(`<div class="fl-chip fl-chip-al">AL ${fmtHrs(e.annualUsed)}h</div>`);
  if (e.sickUsed > 0) chips.push(`<div class="fl-chip fl-chip-sl">SL ${fmtHrs(e.sickUsed)}h</div>`);
  if (e.milUsed > 0 || e.atDays > 0 || e.adosDays > 0 || e.rmpPeriods > 0) {
    const lbl = e.atDays > 0 ? 'AT' : e.adosDays > 0 ? 'ADOS' : e.rmpPeriods > 0 ? `RMP×${e.rmpPeriods}` : 'MIL';
    chips.push(`<div class="fl-chip fl-chip-mil">${lbl}${e.milUsed > 0 ? ` ${fmtHrs(e.milUsed)}h` : ''}</div>`);
  }
  const premParts = [];
  if (e.creditEarned > 0) premParts.push(`+Cr${fmtHrs(e.creditEarned)}`);
  if (e.creditUsed > 0) premParts.push(`−Cr${fmtHrs(e.creditUsed)}`);
  if (e.compEarned + e.dCompEarned > 0) premParts.push(`+Cmp${fmtHrs(e.compEarned + e.dCompEarned)}`);
  if (e.compUsed > 0) premParts.push(`−Cmp${fmtHrs(e.compUsed)}`);
  if (e.tCompEarned > 0) premParts.push(`+TrC${fmtHrs(e.tCompEarned)}`);
  if (e.tCompUsed > 0) premParts.push(`−TrC${fmtHrs(e.tCompUsed)}`);
  if (e.otHours + e.diffOtHours > 0) premParts.push(`OT${fmtHrs(e.otHours + e.diffOtHours)}`);
  if (e.timeOffAward > 0) premParts.push(`+TOA${fmtHrs(e.timeOffAward)}`);
  if (e.toaUsed > 0) premParts.push(`−TOA${fmtHrs(e.toaUsed)}`);
  if (premParts.length) {
    chips.push(`<div class="fl-chip fl-chip-prem">${esc(premParts.slice(0, 2).join(' '))}</div>`);
  }
  if (e.lwopHours > 0) chips.push(`<div class="fl-chip fl-chip-lwop">LWOP ${fmtHrs(e.lwopHours)}h</div>`);
  if (dayRec.annualEarned > 0) chips.push(`<div class="fl-hint">+${dayRec.annualEarned}h AL · +${dayRec.sickEarned}h SL</div>`);
  if (dayRec.milAdded > 0) chips.push(`<div class="fl-chip fl-chip-mil">FY +120h MIL</div>`);
  return chips.join('');
}

function miniDayClass(dayRec, today) {
  if (!dayRec) return '';
  const e = dayRec.entry;
  const cls = [];
  if (dayRec.date === today) cls.push('today');
  if (e.lwopHours > 0) cls.push('lwop');
  else if (e.atDays > 0 || e.adosDays > 0 || e.milUsed > 0) cls.push('mil');
  else if (e.annualUsed > 0) cls.push('al');
  else if (e.sickUsed > 0) cls.push('sl');
  else if (e.creditEarned + e.creditUsed + e.compEarned + e.dCompEarned + e.compUsed + e.tCompEarned + e.tCompUsed + e.otHours + e.diffOtHours + e.timeOffAward + e.toaUsed > 0) cls.push('prem');
  else if (dayRec.sched.isHoliday) cls.push('hol');
  else if (dayRec.sched.isRdo) cls.push('rdo');
  else if (dayRec.sched.isWeekend) cls.push('wknd');
  return cls.join(' ');
}

export function renderCalendar(state, sim, uiState) {
  const mode = uiState.calMode || 'month';
  const month = uiState.calMonth || 1;
  const year = state.selectedYear;
  const today = state.todayOverride || todayIso();
  const cycleOffset = Number(state.profile.payCycleOffsetDays) || 0;

  let bodyHtml = '';

  if (mode === 'year') {
    const months = [];
    for (let m = 1; m <= 12; m++) {
      const dim = daysInMonth(year, m);
      const firstIso = formatIso(Date.UTC(year, m - 1, 1));
      const firstDow = dayOfWeek(firstIso);
      const hols = getHolidaysForRange(firstIso, formatIso(Date.UTC(year, m - 1, dim)));
      let cells = '';
      for (let i = 0; i < firstDow; i++) cells += '<div></div>';
      for (let d = 1; d <= dim; d++) {
        const iso = formatIso(Date.UTC(year, m - 1, d));
        const dayRec = sim.dayMap.get(iso);
        const fallbackSched = dayRec ? dayRec.sched : getDayScheduleInfo(iso, state.profile, hols, cycleOffset);
        const cls = dayRec ? miniDayClass(dayRec, today) : (fallbackSched.isHoliday ? 'hol' : fallbackSched.isRdo ? 'rdo' : fallbackSched.isWeekend ? 'wknd' : '');
        const tip = dayRec
          ? `${iso}${fallbackSched.holidayName ? ' • ' + fallbackSched.holidayName : ''} • AL ${fmtHrs(dayRec.annual)}h`
          : `${iso}${fallbackSched.holidayName ? ' • ' + fallbackSched.holidayName : ''}`;
        cells += `<button class="fl-mini-cell ${cls}" data-open-day="${iso}" title="${esc(tip)}">${d}</button>`;
      }
      months.push(`
        <div class="fl-mini-month">
          <div class="fl-mini-title">
            <span>${monthName(m)}</span>
            <button class="fl-btn fl-btn-sm" style="padding:1px 6px;" data-cal-jump-month="${m}">Open</button>
          </div>
          <div class="fl-mini-grid" style="margin-bottom:4px;font-size:12px;color:var(--muted-foreground);text-align:center;">
            <span>S</span><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span>
          </div>
          <div class="fl-mini-grid">${cells}</div>
        </div>
      `);
    }
    bodyHtml = `<div class="fl-year-grid">${months.join('')}</div>`;
  } else {
    const dim = daysInMonth(year, month);
    const firstIso = formatIso(Date.UTC(year, month - 1, 1));
    const firstDow = dayOfWeek(firstIso);
    const lastIso = formatIso(Date.UTC(year, month - 1, dim));
    const hols = getHolidaysForRange(firstIso, lastIso);

    const dows = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      .map((d) => `<div class="fl-cal-dow">${d}</div>`).join('');

    let cells = '';
    for (let i = 0; i < firstDow; i++) {
      cells += '<div class="fl-cal-day outside" aria-hidden="true"></div>';
    }
    for (let d = 1; d <= dim; d++) {
      const iso = formatIso(Date.UTC(year, month - 1, d));
      const dayRec = sim.dayMap.get(iso);
      const sched = dayRec ? dayRec.sched : getDayScheduleInfo(iso, state.profile, hols, cycleOffset);
      const ppInfo = getPayPeriodForDate(iso, cycleOffset);
      const classes = ['fl-cal-day'];
      if (sched.isHoliday) classes.push('holiday');
      else if (sched.isRdo) classes.push('rdo');
      else if (sched.isWeekend) classes.push('weekend');
      if (iso === today) classes.push('today');

      const ppTag = (ppInfo.dayIndex === 0) ? `PP${ppInfo.ppNumber}` : (sched.isRdo ? 'RDO' : '');
      const warnDot = dayRec && dayRec.warnings.length
        ? `<span class="fl-pill fl-pill-warning" style="padding:0 5px;font-size:12px;" title="${esc(dayRec.warnings.map((w) => w.label).join('; '))}">!</span>`
        : '';

      cells += `
        <button class="${classes.join(' ')}" data-open-day="${iso}">
          <div class="fl-cal-day-top">
            <span class="fl-cal-num">${d}</span>
            <span style="display:flex;align-items:center;gap:3px;">
              ${warnDot}
              ${ppTag ? `<span class="fl-cal-pp-tag">${ppTag}</span>` : ''}
            </span>
          </div>
          ${dayRec ? dayChips(dayRec) : (sched.isHoliday ? `<div class="fl-chip fl-chip-hol">${esc(sched.holidayName)}</div>` : '')}
        </button>
      `;
    }

    bodyHtml = `
      <div class="fl-cal-month-grid">${dows}${cells}</div>
    `;
  }

  return `
    <div class="fl-stack">
      <div class="fl-card">
        <div class="fl-card-header">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            ${mode === 'month' ? `
              <button class="fl-btn fl-btn-sm" data-cal-prev>◄</button>
              <h2 class="fl-card-title" style="min-width:140px;text-align:center;">${monthName(month)} ${year}</h2>
              <button class="fl-btn fl-btn-sm" data-cal-next>►</button>
              <button class="fl-btn fl-btn-sm" data-cal-today>Today</button>
            ` : `<h2 class="fl-card-title">Full-Year Planner — ${year}</h2>`}
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <div class="fl-year-switcher">
              <button class="fl-year-btn ${mode === 'month' ? 'fl-btn-primary' : ''}" style="${mode === 'month' ? 'background:var(--primary);color:var(--primary-foreground);' : ''}" data-cal-mode="month">Month</button>
              <button class="fl-year-btn ${mode === 'year' ? 'fl-btn-primary' : ''}" style="${mode === 'year' ? 'background:var(--primary);color:var(--primary-foreground);' : ''}" data-cal-mode="year">Year</button>
            </div>
            <button class="fl-btn fl-btn-sm fl-btn-primary" data-action="open-range-modal">+ Plan Leave / Orders Range</button>
          </div>
        </div>

        ${bodyHtml}

        <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:14px;padding-top:12px;border-top:1px solid var(--card-border);font-size:12px;color:var(--muted-foreground);">
          <span class="fl-chip fl-chip-al">AL: Annual Leave</span>
          <span class="fl-chip fl-chip-sl">SL: Sick Leave</span>
          <span class="fl-chip fl-chip-prem">Cr/Cmp/TrC/OT/TOA</span>
          <span class="fl-chip fl-chip-mil">AT/ADOS/RMP/MIL</span>
          <span class="fl-chip fl-chip-lwop">LWOP</span>
          <span class="fl-chip fl-chip-hol">Federal Holiday / In-Lieu-Of</span>
          <span>· Click any day to edit hours, awards, or notes</span>
        </div>
      </div>
    </div>
  `;
}
