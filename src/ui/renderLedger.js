// Power-User Inline Daily Ledger View (Unifies Credit-Comp-Annual-OT & Sick-Mil-Bonus)

import { fmtHrs, esc } from './helpers.js';
import { dayNameShort, formatDateShort, todayIso } from '../engine/dates.js';

function numInput(date, field, val) {
  const n = Number(val) || 0;
  return `<input class="fl-cell-input ${n > 0 ? 'nonzero' : ''}" type="number" min="0" step="0.25" value="${n > 0 ? n : ''}" placeholder="0" data-ledger-date="${date}" data-ledger-field="${field}" aria-label="${date} ${field}"/>`;
}

export function renderLedger(state, sim, uiState) {
  const filter = uiState.ledgerFilter || 'pp';
  const ppFilter = Number(uiState.ledgerPp) || 1;
  const monthFilter = Number(uiState.ledgerMonth) || 1;
  const showMil = Boolean(state.profile.milEnabled);
  const today = state.todayOverride || todayIso();

  let rows = sim.yearDays;
  if (filter === 'pp') rows = rows.filter((d) => d.ppNumber === ppFilter);
  else if (filter === 'month') rows = rows.filter((d) => Number(d.date.slice(5, 7)) === monthFilter);
  else if (filter === 'nonzero') rows = rows.filter((d) => d.hasEntry || d.annualEarned > 0 || d.milAdded > 0 || d.sched.isHoliday);
  else if (filter === 'warnings') rows = rows.filter((d) => d.warnings.length > 0);

  const ppOptions = sim.payPeriods.map((p) =>
    `<option value="${p.ppNumber}" ${p.ppNumber === ppFilter ? 'selected' : ''}>PP ${p.ppNumber} (${formatDateShort(p.startDate)} – ${formatDateShort(p.endDate)})</option>`
  ).join('');

  const monthOptions = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    .map((m, idx) => `<option value="${idx + 1}" ${idx + 1 === monthFilter ? 'selected' : ''}>${m} ${state.selectedYear}</option>`).join('');

  let lastPp = -1;
  const bodyRows = [];

  for (const d of rows) {
    if (d.ppNumber !== lastPp && filter !== 'pp') {
      const ppObj = sim.payPeriods.find((p) => p.ppNumber === d.ppNumber);
      bodyRows.push(`
        <tr class="fl-row-pp-header">
          <td colspan="${showMil ? 22 : 18}">
            Pay Period ${d.ppNumber}${ppObj ? ` · ${formatDateShort(ppObj.startDate)} – ${formatDateShort(ppObj.endDate)} · Pay Date ${formatDateShort(ppObj.paydayDate)}` : ''}
          </td>
        </tr>
      `);
      lastPp = d.ppNumber;
    }

    const trCls = [];
    if (d.sched.isHoliday) trCls.push('fl-row-holiday');
    else if (d.sched.isWeekend || d.sched.isRdo) trCls.push('fl-row-weekend');
    if (d.isLastDayOfPP) trCls.push('fl-row-pp-end');
    if (d.date === today) trCls.push('fl-row-today');

    const tag = d.sched.isHoliday
      ? `<span class="fl-pill fl-pill-info" style="font-size:12px;">Hol</span>`
      : d.sched.isRdo
        ? `<span class="fl-pill fl-pill-neutral" style="font-size:12px;">RDO</span>`
        : '';

    const warnHtml = d.warnings.length
      ? d.warnings.map((w) => `<span class="fl-pill fl-pill-warning" style="font-size:12px;margin-right:3px;">${esc(w.label)}</span>`).join('')
      : (d.annualEarned > 0 ? `<span class="fl-pill fl-pill-success" style="font-size:12px;">+${d.annualEarned}AL +${d.sickEarned}SL</span>` : '');

    bodyRows.push(`
      <tr class="${trCls.join(' ')}" data-ledger-row="${d.date}">
        <td style="white-space:nowrap;">
          <button class="fl-btn fl-btn-sm" style="padding:2px 6px;border-color:transparent;background:transparent;" data-open-day="${d.date}" title="Open full day editor">
            <strong>${d.date.slice(5)}</strong> <span class="fl-hint">${dayNameShort(d.date)}</span>
          </button>
          ${tag}
        </td>
        <td class="num">${d.sched.effectiveWorkHours || 0}</td>
        <td class="num">${numInput(d.date, 'creditEarned', d.entry.creditEarned)}</td>
        <td class="num">${numInput(d.date, 'creditUsed', d.entry.creditUsed)}</td>
        <td class="num" data-bal="${d.date}:credit"><strong>${fmtHrs(d.credit)}</strong></td>
        <td class="num">${numInput(d.date, 'compEarned', d.entry.compEarned)}</td>
        <td class="num">${numInput(d.date, 'compUsed', d.entry.compUsed)}</td>
        <td class="num" data-bal="${d.date}:comp"><strong>${fmtHrs(d.comp)}</strong></td>
        <td class="num">${numInput(d.date, 'tCompEarned', d.entry.tCompEarned)}</td>
        <td class="num">${numInput(d.date, 'tCompUsed', d.entry.tCompUsed)}</td>
        <td class="num">${numInput(d.date, 'annualUsed', d.entry.annualUsed)}</td>
        <td class="num" data-bal="${d.date}:annual"><strong>${fmtHrs(d.annual)}</strong>${d.useOrLose > 0 ? ` <span style="color:var(--error);font-size:12px;" title="Above carryover cap">(${fmtHrs(d.useOrLose)})</span>` : ''}</td>
        <td class="num">${numInput(d.date, 'sickUsed', d.entry.sickUsed)}</td>
        <td class="num" data-bal="${d.date}:sick">${fmtHrs(d.sick)}</td>
        <td class="num">${numInput(d.date, 'otHours', d.entry.otHours)}</td>
        <td class="num">${numInput(d.date, 'diffOtHours', d.entry.diffOtHours)}</td>
        <td class="num">${numInput(d.date, 'lwopHours', d.entry.lwopHours)}</td>
        ${showMil ? `
          <td class="num">${numInput(d.date, 'milUsed', d.entry.milUsed)}</td>
          <td class="num" data-bal="${d.date}:military">${fmtHrs(d.military)}</td>
          <td class="num">${numInput(d.date, 'atDays', d.entry.atDays)}</td>
          <td class="num">${numInput(d.date, 'adosDays', d.entry.adosDays)}</td>
        ` : ''}
        <td style="white-space:nowrap;" data-bal="${d.date}:start">${d.autoStartTime}</td>
        <td style="min-width:140px;" data-bal="${d.date}:warn">${warnHtml}</td>
      </tr>
    `);
  }

  return `
    <div class="fl-stack">
      <div class="fl-card">
        <div class="fl-card-header">
          <div>
            <h2 class="fl-card-title">Daily Leave &amp; Timekeeping Ledger — ${state.selectedYear}</h2>
            <p class="fl-card-sub">Edit any cell inline to recalculate running balances, accruals, caps, and pay period totals instantly. Click a date for TOA, Diff Comp, Money Awards, Break, and Notes.</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="fl-btn fl-btn-sm fl-btn-primary" data-action="open-range-modal">+ Plan Range</button>
            <button class="fl-btn fl-btn-sm" data-action="export-xlsx">Export .xlsx</button>
          </div>
        </div>

        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-bottom:12px;">
          <select class="fl-select" style="width:auto;" data-ledger-filter>
            <option value="pp" ${filter === 'pp' ? 'selected' : ''}>Single Pay Period</option>
            <option value="month" ${filter === 'month' ? 'selected' : ''}>Single Month</option>
            <option value="nonzero" ${filter === 'nonzero' ? 'selected' : ''}>Active / Accrual / Holidays</option>
            <option value="warnings" ${filter === 'warnings' ? 'selected' : ''}>Warnings Only (${sim.yearSummary.warningCount})</option>
            <option value="all" ${filter === 'all' ? 'selected' : ''}>All Days (${sim.yearDays.length})</option>
          </select>

          ${filter === 'pp' ? `<select class="fl-select" style="width:auto;" data-ledger-pp>${ppOptions}</select>` : ''}
          ${filter === 'month' ? `<select class="fl-select" style="width:auto;" data-ledger-month>${monthOptions}</select>` : ''}

          <span class="fl-hint">Showing <strong>${rows.length}</strong> days · Year-end AL carryover: <strong>${fmtHrs(sim.yearSummary.endBalances.annual)}h</strong></span>
        </div>

        <div class="fl-table-wrap" style="max-height:66vh;">
          <table class="fl-table">
            <thead>
              <tr>
                <th>Date</th>
                <th class="num">Sch</th>
                <th class="num">Cr+</th>
                <th class="num">Cr−</th>
                <th class="num">Cr Bal</th>
                <th class="num">Cmp+</th>
                <th class="num">Cmp−</th>
                <th class="num">Cmp Bal</th>
                <th class="num">TrC+</th>
                <th class="num">TrC−</th>
                <th class="num">AL−</th>
                <th class="num">AL Bal</th>
                <th class="num">SL−</th>
                <th class="num">SL Bal</th>
                <th class="num">OT</th>
                <th class="num">Diff OT</th>
                <th class="num">LWOP</th>
                ${showMil ? '<th class="num">Mil−</th><th class="num">Mil Bal</th><th class="num">AT</th><th class="num">ADOS</th>' : ''}
                <th>Start</th>
                <th>Status / Alerts</th>
              </tr>
            </thead>
            <tbody>
              ${bodyRows.length ? bodyRows.join('') : `<tr><td colspan="${showMil ? 22 : 18}" style="text-align:center;padding:20px;color:var(--muted-foreground);">No days match this filter.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}
