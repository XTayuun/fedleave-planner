// FedLeave Planner Application Controller, Modals, Event Delegation & Persistence

import {
  todayIso, getPayPeriodForDate, getLeaveYearBounds, getHolidaysForRange,
  getDayScheduleInfo, addDays, formatDateMedium, dayNameShort
} from '../engine/dates.js';
import { simulateLedger, normalizeEntry, isEntryEmpty } from '../engine/ledger.js';
import { evaluatePayPeriod, evaluateAnnualPayAndTsp } from '../engine/paycheck.js';
import { evaluateDeployment, buildDeploymentEntries } from '../engine/deployment.js';
import { STATE_TAX_PRESETS, cloneReferenceYear, getReferenceYear } from '../engine/payTables.js';
import { exportLeaveYearToXlsx, importLegacyXlsx } from '../engine/xlsx.js';
import {
  loadState, saveState, createDefaultState, createDemoState, createCleanTemplateState, THEME_KEY
} from '../engine/state.js';

import { renderOverview } from './renderOverview.js';
import { renderCalendar } from './renderCalendar.js';
import { renderLedger } from './renderLedger.js';
import { renderPaycheck } from './renderPaycheck.js';
import { renderDeploy } from './renderDeploy.js';
import { renderSetup } from './renderSetup.js';
import { esc, fmtHrs, triggerDownload } from './helpers.js';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'ledger', label: 'Daily Ledger' },
  { id: 'paycheck', label: 'Paycheck & TSP' },
  { id: 'deploy', label: 'Deployment' },
  { id: 'setup', label: 'Setup & Import' }
];

const isStandalone = typeof window !== 'undefined' && Boolean(window.__FEDLEAVE_STANDALONE__);

let state = loadState();
let uiState = {
  tab: 'overview',
  calMode: 'month',
  calMonth: getInitialMonth(state.selectedYear),
  ledgerFilter: 'pp',
  ledgerPp: resolveActivePp(state),
  ledgerMonth: getInitialMonth(state.selectedYear),
  modal: null // { type: 'day', date } | { type: 'range' }
};

let lastSim = null;
let lastPpEval = null;
let lastAnnualPay = null;
let lastDeploy = null;

function getInitialMonth(year) {
  const t = todayIso();
  return Number(t.slice(0, 4)) === Number(year) ? Number(t.slice(5, 7)) : 1;
}

function resolveActivePp(st) {
  const offset = Number(st.profile.payCycleOffsetDays) || 0;
  const bounds = getLeaveYearBounds(st.selectedYear, offset);
  if (st.selectedPayPeriod && st.selectedPayPeriod >= 1 && st.selectedPayPeriod <= bounds.numPayPeriods) {
    return st.selectedPayPeriod;
  }
  const t = st.todayOverride || todayIso();
  if (t >= bounds.startDate && t <= bounds.endDate) {
    return getPayPeriodForDate(t, offset).ppNumber;
  }
  return 1;
}

function recompute() {
  lastSim = simulateLedger(state, state.selectedYear);
  const ppNum = resolveActivePp(state);
  lastPpEval = evaluatePayPeriod(state, lastSim, state.selectedYear, ppNum);
  lastAnnualPay = evaluateAnnualPayAndTsp(state, lastSim, state.selectedYear);
  lastDeploy = evaluateDeployment(state.deploymentDraft, state, lastSim);
  if (!uiState.ledgerPp || uiState.ledgerPp > lastSim.yearBounds.numPayPeriods) {
    uiState.ledgerPp = ppNum;
  }
}

function toast(msg) {
  let wrap = document.getElementById('fl-toast-wrap');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.id = 'fl-toast-wrap';
    wrap.className = 'fl-toast-wrap';
    document.body.appendChild(wrap);
  }
  const el = document.createElement('div');
  el.className = 'fl-toast';
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function getTheme() {
  try {
    return localStorage.getItem(THEME_KEY) || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  } catch {
    return 'light';
  }
}

function applyStandaloneTheme(theme) {
  if (!isStandalone) return;
  document.documentElement.setAttribute('data-theme', theme);
  try { localStorage.setItem(THEME_KEY, theme); } catch {}
}

function renderModal() {
  if (!uiState.modal) return '';
  if (uiState.modal.type === 'day') {
    const iso = uiState.modal.date;
    const dayRec = lastSim.dayMap.get(iso);
    const hols = getHolidaysForRange(addDays(iso, -2), addDays(iso, 2));
    const sched = dayRec ? dayRec.sched : getDayScheduleInfo(iso, state.profile, hols, Number(state.profile.payCycleOffsetDays) || 0);
    const e = normalizeEntry(state.entries[iso]);
    const ppInfo = getPayPeriodForDate(iso, Number(state.profile.payCycleOffsetDays) || 0);

    return `
      <div class="fl-modal-backdrop" data-modal-backdrop>
        <div class="fl-modal" role="dialog" aria-modal="true" aria-labelledby="fl-day-title">
          <div class="fl-modal-head">
            <div>
              <h3 id="fl-day-title" style="margin:0;font-size:16px;font-weight:700;">${dayNameShort(iso)}, ${formatDateMedium(iso)}</h3>
              <div class="fl-hint">LY ${ppInfo.leaveYear} · PP ${ppInfo.ppNumber} · Scheduled: ${sched.effectiveWorkHours}h${sched.holidayName ? ` · ${esc(sched.holidayName)}` : sched.isRdo ? ' · RDO' : ''}</div>
            </div>
            <button class="fl-btn fl-btn-sm" data-action="close-modal">Close</button>
          </div>
          <form id="fl-day-form" data-date="${iso}">
            <div class="fl-modal-body">
              ${dayRec ? `
                <div style="display:flex;flex-wrap:wrap;gap:8px;font-size:12px;">
                  <span class="fl-pill fl-pill-info">AL ${fmtHrs(dayRec.annual)}h</span>
                  <span class="fl-pill fl-pill-neutral">SL ${fmtHrs(dayRec.sick)}h</span>
                  <span class="fl-pill fl-pill-neutral">Cr ${fmtHrs(dayRec.credit)}h</span>
                  <span class="fl-pill fl-pill-neutral">Cmp ${fmtHrs(dayRec.comp)}h</span>
                  <span class="fl-pill fl-pill-neutral">TrC ${fmtHrs(dayRec.tComp)}h</span>
                  <span class="fl-pill fl-pill-neutral">TOA ${fmtHrs(dayRec.toa)}h</span>
                  ${state.profile.milEnabled ? `<span class="fl-pill fl-pill-warning">Mil ${fmtHrs(dayRec.military)}h</span>` : ''}
                  ${dayRec.autoStartTime !== '—' ? `<span class="fl-pill fl-pill-success">Auto Start ${dayRec.autoStartTime}</span>` : ''}
                </div>
              ` : ''}

              <div class="fl-section-heading">Leave Taken (Hours)</div>
              <div class="fl-form-grid">
                <div class="fl-field"><label class="fl-label">Annual Leave Used</label><input class="fl-input" name="annualUsed" type="number" min="0" step="0.25" value="${e.annualUsed || ''}"/></div>
                <div class="fl-field"><label class="fl-label">Sick Leave Used</label><input class="fl-input" name="sickUsed" type="number" min="0" step="0.25" value="${e.sickUsed || ''}"/></div>
                <div class="fl-field"><label class="fl-label">Credit Used</label><input class="fl-input" name="creditUsed" type="number" min="0" step="0.25" value="${e.creditUsed || ''}"/></div>
                <div class="fl-field"><label class="fl-label">Comp Used</label><input class="fl-input" name="compUsed" type="number" min="0" step="0.25" value="${e.compUsed || ''}"/></div>
                <div class="fl-field"><label class="fl-label">Travel Comp Used</label><input class="fl-input" name="tCompUsed" type="number" min="0" step="0.25" value="${e.tCompUsed || ''}"/></div>
                <div class="fl-field"><label class="fl-label">TOA Used</label><input class="fl-input" name="toaUsed" type="number" min="0" step="0.25" value="${e.toaUsed || ''}"/></div>
                <div class="fl-field"><label class="fl-label">LWOP Hours</label><input class="fl-input" name="lwopHours" type="number" min="0" step="0.25" value="${e.lwopHours || ''}"/></div>
                ${state.profile.milEnabled ? `<div class="fl-field"><label class="fl-label">Military Leave Used</label><input class="fl-input" name="milUsed" type="number" min="0" step="0.25" value="${e.milUsed || ''}"/></div>` : ''}
              </div>

              <div class="fl-section-heading">Earned, Overtime &amp; Awards</div>
              <div class="fl-form-grid">
                <div class="fl-field"><label class="fl-label">Credit Earned (h)</label><input class="fl-input" name="creditEarned" type="number" min="0" step="0.25" value="${e.creditEarned || ''}"/></div>
                <div class="fl-field"><label class="fl-label">Comp Earned (h)</label><input class="fl-input" name="compEarned" type="number" min="0" step="0.25" value="${e.compEarned || ''}"/></div>
                <div class="fl-field"><label class="fl-label">Diff Comp Earned (h)</label><input class="fl-input" name="dCompEarned" type="number" min="0" step="0.25" value="${e.dCompEarned || ''}"/></div>
                <div class="fl-field"><label class="fl-label">Travel Comp Earned (h)</label><input class="fl-input" name="tCompEarned" type="number" min="0" step="0.25" value="${e.tCompEarned || ''}"/></div>
                <div class="fl-field"><label class="fl-label">OT Hours</label><input class="fl-input" name="otHours" type="number" min="0" step="0.25" value="${e.otHours || ''}"/></div>
                <div class="fl-field"><label class="fl-label">Diff OT Hours</label><input class="fl-input" name="diffOtHours" type="number" min="0" step="0.25" value="${e.diffOtHours || ''}"/></div>
                <div class="fl-field"><label class="fl-label">Time-Off Award (h)</label><input class="fl-input" name="timeOffAward" type="number" min="0" step="0.25" value="${e.timeOffAward || ''}"/></div>
                <div class="fl-field"><label class="fl-label">Monetary Award ($)</label><input class="fl-input" name="moneyAward" type="number" min="0" step="1" value="${e.moneyAward || ''}"/></div>
                <div class="fl-field"><label class="fl-label">Break Before Shift (h)</label><input class="fl-input" name="breakHours" type="number" min="0" step="0.25" value="${e.breakHours || ''}"/></div>
              </div>

              ${state.profile.milEnabled ? `
                <div class="fl-section-heading">Guard / Reserve Status</div>
                <div class="fl-form-grid">
                  <div class="fl-field"><label class="fl-label">AT Days (0 or 1)</label><input class="fl-input" name="atDays" type="number" min="0" max="1" step="1" value="${e.atDays || ''}"/></div>
                  <div class="fl-field"><label class="fl-label">ADOS Orders (0 or 1)</label><input class="fl-input" name="adosDays" type="number" min="0" max="1" step="1" value="${e.adosDays || ''}"/></div>
                  <div class="fl-field"><label class="fl-label">RMP Periods (0–2)</label><input class="fl-input" name="rmpPeriods" type="number" min="0" max="2" step="1" value="${e.rmpPeriods || ''}"/></div>
                </div>
              ` : ''}

              <div class="fl-field">
                <label class="fl-label">Notes</label>
                <input class="fl-input" name="note" type="text" placeholder="Optional trip, appointment, or order reference" value="${esc(e.note)}"/>
              </div>
            </div>
            <div class="fl-modal-foot">
              <button type="button" class="fl-btn fl-btn-danger" data-action="clear-day" data-date="${iso}">Clear Day</button>
              <button type="button" class="fl-btn" data-action="close-modal">Cancel</button>
              <button type="submit" class="fl-btn fl-btn-primary">Save Day</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  if (uiState.modal.type === 'range') {
    const defStart = `${state.selectedYear}-06-15`;
    const defEnd = `${state.selectedYear}-06-19`;
    return `
      <div class="fl-modal-backdrop" data-modal-backdrop>
        <div class="fl-modal" role="dialog" aria-modal="true" aria-labelledby="fl-range-title">
          <div class="fl-modal-head">
            <div>
              <h3 id="fl-range-title" style="margin:0;font-size:16px;font-weight:700;">Plan Multi-Day Leave or Orders Range</h3>
              <div class="fl-hint">Automatically fills your scheduled work hours per day while skipping weekends, federal holidays, and RDO Fridays.</div>
            </div>
            <button class="fl-btn fl-btn-sm" data-action="close-modal">Close</button>
          </div>
          <form id="fl-range-form">
            <div class="fl-modal-body">
              <div class="fl-form-grid">
                <div class="fl-field"><label class="fl-label">Start Date</label><input class="fl-input" name="startDate" type="date" value="${defStart}" required/></div>
                <div class="fl-field"><label class="fl-label">End Date</label><input class="fl-input" name="endDate" type="date" value="${defEnd}" required/></div>
                <div class="fl-field">
                  <label class="fl-label">Type</label>
                  <select class="fl-select" name="kind">
                    <option value="annualUsed">Annual Leave (Vacation)</option>
                    <option value="sickUsed">Sick Leave</option>
                    <option value="compUsed">Comp Time</option>
                    <option value="tCompUsed">Travel Comp</option>
                    <option value="toaUsed">Time-Off Award</option>
                    <option value="creditUsed">Credit Hours</option>
                    <option value="lwopHours">LWOP</option>
                    ${state.profile.milEnabled ? '<option value="at">Guard/Reserve Annual Tour (AT + Mil Leave)</option><option value="milUsed">Military Leave Only</option>' : ''}
                  </select>
                </div>
              </div>
              <div class="fl-field">
                <label class="fl-label">Label / Note</label>
                <input class="fl-input" name="note" type="text" placeholder="e.g., Family vacation, FY27 AT orders"/>
              </div>
            </div>
            <div class="fl-modal-foot">
              <button type="button" class="fl-btn" data-action="close-modal">Cancel</button>
              <button type="submit" class="fl-btn fl-btn-primary">Apply Range</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }
  return '';
}

function renderApp() {
  recompute();
  const root = document.getElementById('app');
  if (!root) return;

  const warnBadge = lastSim.yearSummary.warningCount > 0
    ? `<span class="fl-tab-badge">${lastSim.yearSummary.warningCount}</span>` : '';

  const tabsHtml = TABS.map((t) => {
    const active = uiState.tab === t.id ? 'active' : '';
    const extra = t.id === 'ledger' ? warnBadge : '';
    return `<button class="fl-tab ${active}" data-nav-tab="${t.id}" role="tab" aria-selected="${active ? 'true' : 'false'}">${esc(t.label)}${extra}</button>`;
  }).join('');

  let viewHtml = '';
  if (uiState.tab === 'overview') viewHtml = renderOverview(state, lastSim, lastPpEval, lastAnnualPay);
  else if (uiState.tab === 'calendar') viewHtml = renderCalendar(state, lastSim, uiState);
  else if (uiState.tab === 'ledger') viewHtml = renderLedger(state, lastSim, uiState);
  else if (uiState.tab === 'paycheck') viewHtml = renderPaycheck(state, lastSim, lastPpEval, lastAnnualPay);
  else if (uiState.tab === 'deploy') viewHtml = renderDeploy(state, lastSim, lastDeploy);
  else if (uiState.tab === 'setup') viewHtml = renderSetup(state);

  const curTheme = getTheme();
  const themeBtn = isStandalone
    ? `<button class="fl-btn fl-btn-sm" data-action="toggle-theme" title="Switch light or dark theme">${curTheme === 'dark' ? 'Light' : 'Dark'}</button>`
    : '';

  root.innerHTML = `
    <header class="fl-header">
      <div class="fl-header-inner">
        <div class="fl-topbar">
          <div class="fl-brand">
            <div class="fl-brand-mark" aria-hidden="true">FL</div>
            <div style="min-width:0;">
              <h1 class="fl-brand-title">FedLeave Planner</h1>
              <div class="fl-brand-sub">Perpetual Federal &amp; Guard/Reserve Leave · ${esc(state.profile.name)} · ${lastSim.yearBounds.numPayPeriods} PPs in ${state.selectedYear}</div>
            </div>
          </div>
          <div class="fl-controls">
            <div class="fl-year-switcher" aria-label="Leave Year Switcher">
              <button class="fl-year-btn" data-year-step="-1" title="Previous Leave Year">◄</button>
              <span class="fl-year-label">LY ${state.selectedYear}</span>
              <button class="fl-year-btn" data-year-step="1" title="Next Leave Year">►</button>
            </div>
            <button class="fl-btn fl-btn-sm" data-action="export-xlsx">Export .xlsx</button>
            ${themeBtn}
          </div>
        </div>
        <nav class="fl-tabs" role="tablist" aria-label="Primary navigation">${tabsHtml}</nav>
      </div>
    </header>
    <main class="fl-main">${viewHtml}</main>
    ${renderModal()}
  `;
}

// Fast inline DOM balance patcher for Ledger numeric editing (keeps input focus smooth!)
function patchLedgerBalances() {
  recompute();
  document.querySelectorAll('[data-bal]').forEach((el) => {
    const [dt, kind] = el.dataset.bal.split(':');
    const d = lastSim.dayMap.get(dt);
    if (!d) return;
    if (kind === 'credit') el.innerHTML = `<strong>${fmtHrs(d.credit)}</strong>`;
    else if (kind === 'comp') el.innerHTML = `<strong>${fmtHrs(d.comp)}</strong>`;
    else if (kind === 'annual') el.innerHTML = `<strong>${fmtHrs(d.annual)}</strong>${d.useOrLose > 0 ? ` <span style="color:var(--error);font-size:12px;">(${fmtHrs(d.useOrLose)})</span>` : ''}`;
    else if (kind === 'sick') el.textContent = fmtHrs(d.sick);
    else if (kind === 'military') el.innerHTML = `<strong>${fmtHrs(d.military)}</strong>`;
    else if (kind === 'start') el.textContent = d.autoStartTime;
    else if (kind === 'warn') {
      el.innerHTML = d.warnings.length
        ? d.warnings.map((w) => `<span class="fl-pill fl-pill-warning" style="font-size:12px;margin-right:3px;">${esc(w.label)}</span>`).join('')
        : (d.annualEarned > 0 ? `<span class="fl-pill fl-pill-success" style="font-size:12px;">+${d.annualEarned}AL +${d.sickEarned}SL</span>` : '');
    }
  });
}

function updateEntry(iso, patch, rerender = true) {
  const merged = normalizeEntry({ ...(state.entries[iso] || {}), ...patch });
  if (isEntryEmpty(merged)) delete state.entries[iso];
  else state.entries[iso] = merged;
  saveState(state);
  if (rerender) renderApp();
}

function handleExportXlsx() {
  recompute();
  const bytes = exportLeaveYearToXlsx(state, lastSim, lastAnnualPay);
  triggerDownload(`FedLeave_Planner_LY${state.selectedYear}.xlsx`, bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  toast(`Exported FedLeave_Planner_LY${state.selectedYear}.xlsx`);
}

function handleExportJson() {
  const json = JSON.stringify(state, null, 2);
  triggerDownload(`FedLeave_Backup_${todayIso()}.json`, json, 'application/json');
  toast('JSON backup exported.');
}

// ---------- Event Delegation ----------
function bindEvents() {
  const root = document.getElementById('app');

  root.addEventListener('click', (ev) => {
    const t = ev.target;

    // Close modal on backdrop click
    if (t.matches('[data-modal-backdrop]')) {
      uiState.modal = null;
      renderApp();
      return;
    }

    const tabBtn = t.closest('[data-nav-tab]');
    if (tabBtn) {
      uiState.tab = tabBtn.dataset.navTab;
      renderApp();
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }

    const yrStep = t.closest('[data-year-step]');
    if (yrStep) {
      state.selectedYear += Number(yrStep.dataset.yearStep);
      state.selectedPayPeriod = null;
      uiState.calMonth = getInitialMonth(state.selectedYear);
      uiState.ledgerMonth = uiState.calMonth;
      uiState.ledgerPp = resolveActivePp(state);
      saveState(state);
      renderApp();
      return;
    }

    const openDay = t.closest('[data-open-day]');
    if (openDay) {
      uiState.modal = { type: 'day', date: openDay.dataset.openDay };
      renderApp();
      return;
    }

    const calModeBtn = t.closest('[data-cal-mode]');
    if (calModeBtn) {
      uiState.calMode = calModeBtn.dataset.calMode;
      renderApp();
      return;
    }

    const calJump = t.closest('[data-cal-jump-month]');
    if (calJump) {
      uiState.calMonth = Number(calJump.dataset.calJumpMonth);
      uiState.calMode = 'month';
      renderApp();
      return;
    }

    if (t.closest('[data-cal-prev]')) {
      if (uiState.calMonth === 1) { state.selectedYear -= 1; uiState.calMonth = 12; }
      else uiState.calMonth -= 1;
      saveState(state);
      renderApp();
      return;
    }

    if (t.closest('[data-cal-next]')) {
      if (uiState.calMonth === 12) { state.selectedYear += 1; uiState.calMonth = 1; }
      else uiState.calMonth += 1;
      saveState(state);
      renderApp();
      return;
    }

    if (t.closest('[data-cal-today]')) {
      const now = todayIso();
      state.selectedYear = Number(now.slice(0, 4));
      uiState.calMonth = Number(now.slice(5, 7));
      saveState(state);
      renderApp();
      return;
    }

    const ppStep = t.closest('[data-pp-step]');
    if (ppStep && !ppStep.disabled) {
      const nextPp = resolveActivePp(state) + Number(ppStep.dataset.ppStep);
      const maxPp = lastSim.yearBounds.numPayPeriods;
      state.selectedPayPeriod = Math.max(1, Math.min(maxPp, nextPp));
      saveState(state);
      renderApp();
      return;
    }

    if (t.closest('[data-pp-today]')) {
      const now = todayIso();
      const pp = getPayPeriodForDate(now, Number(state.profile.payCycleOffsetDays) || 0);
      state.selectedYear = pp.leaveYear;
      state.selectedPayPeriod = pp.ppNumber;
      saveState(state);
      renderApp();
      return;
    }

    const actBtn = t.closest('[data-action]');
    if (!actBtn) return;
    const act = actBtn.dataset.action;

    if (act === 'close-modal') { uiState.modal = null; renderApp(); }
    else if (act === 'open-range-modal') { uiState.modal = { type: 'range' }; renderApp(); }
    else if (act === 'toggle-theme') {
      const next = getTheme() === 'dark' ? 'light' : 'dark';
      applyStandaloneTheme(next);
      renderApp();
    } else if (act === 'export-xlsx') handleExportXlsx();
    else if (act === 'export-json') handleExportJson();
    else if (act === 'clear-day') {
      delete state.entries[actBtn.dataset.date];
      saveState(state);
      uiState.modal = null;
      renderApp();
      toast('Day cleared.');
    } else if (act === 'apply-deployment') {
      const depEntries = buildDeploymentEntries(lastDeploy, state);
      let applied = 0;
      for (const [dt, entry] of Object.entries(depEntries)) {
        state.entries[dt] = normalizeEntry({ ...(state.entries[dt] || {}), ...entry });
        applied += 1;
      }
      saveState(state);
      renderApp();
      toast(`Applied ${applied} deployment days to your ledger.`);
    } else if (act === 'clear-deployment') {
      let removed = 0;
      for (const [dt, entry] of Object.entries(state.entries)) {
        if (entry && typeof entry.note === 'string' && entry.note.startsWith('DEPLOYMENT (')) {
          delete state.entries[dt];
          removed += 1;
        }
      }
      saveState(state);
      renderApp();
      toast(`Removed ${removed} simulated deployment days.`);
    } else if (act === 'load-demo') {
      state = createDemoState();
      uiState.calMonth = getInitialMonth(state.selectedYear);
      uiState.ledgerPp = resolveActivePp(state);
      saveState(state);
      renderApp();
      toast('Demo scenario loaded (2026–2027).');
    } else if (act === 'reset-blank') {
      state = createCleanTemplateState(state.profile);
      uiState.calMonth = getInitialMonth(state.selectedYear);
      uiState.ledgerPp = resolveActivePp(state);
      saveState(state);
      renderApp();
      toast('Blank template ready — enter your starting LES balances.');
    } else if (act === 'clone-ref-year') {
      const yr = Number(document.getElementById('clone-yr')?.value);
      const gs = Number(document.getElementById('clone-gs')?.value) || 0;
      const mil = Number(document.getElementById('clone-mil')?.value) || 0;
      const tsp = Number(document.getElementById('clone-tsp')?.value) || 25500;
      if (!Number.isFinite(yr) || yr < 2018 || yr > 2060) { toast('Enter a valid year (2018–2060).'); return; }
      const src = getReferenceYear(state.referenceYears, yr - 1).year;
      state.referenceYears = cloneReferenceYear(state.referenceYears, src, yr, { gsColaPct: gs, milColaPct: mil, tspLimit: tsp, tspElectiveLimit: tsp });
      saveState(state);
      renderApp();
      toast(`Reference year ${yr} added.`);
    }
  });

  // Live Ledger inline numeric updates without losing focus
  root.addEventListener('input', (ev) => {
    const t = ev.target;
    if (t.matches('[data-ledger-date]')) {
      const dt = t.dataset.ledgerDate;
      const field = t.dataset.ledgerField;
      const val = Math.max(0, Number(t.value) || 0);
      t.classList.toggle('nonzero', val > 0);
      updateEntry(dt, { [field]: val }, false);
      patchLedgerBalances();
    }
  });

  // Form changes across Setup, Ledger filters, Paycheck selector, Deployment draft, File imports
  root.addEventListener('change', async (ev) => {
    const t = ev.target;

    if (t.matches('[data-ledger-filter]')) { uiState.ledgerFilter = t.value; renderApp(); return; }
    if (t.matches('[data-ledger-pp]')) { uiState.ledgerPp = Number(t.value); renderApp(); return; }
    if (t.matches('[data-ledger-month]')) { uiState.ledgerMonth = Number(t.value); renderApp(); return; }
    if (t.matches('[data-pp-select]')) { state.selectedPayPeriod = Number(t.value); saveState(state); renderApp(); return; }

    if (t.matches('[data-profile-field]')) { state.profile[t.dataset.profileField] = t.value; saveState(state); renderApp(); return; }
    if (t.matches('[data-profile-num]')) { state.profile[t.dataset.profileNum] = Number(t.value) || 0; saveState(state); renderApp(); return; }
    if (t.matches('[data-profile-int]')) { state.profile[t.dataset.profileInt] = Math.max(0, Math.round(Number(t.value) || 0)); saveState(state); renderApp(); return; }
    if (t.matches('[data-profile-bool]')) { state.profile[t.dataset.profileBool] = t.checked; saveState(state); renderApp(); return; }
    if (t.matches('[data-pct-field]')) { state.profile[t.dataset.pctField] = (Number(t.value) || 0) / 100; saveState(state); renderApp(); return; }
    if (t.matches('[data-fed-rate-pct]')) { state.profile.fedTaxRate = Math.max(0, Math.min(0.5, (Number(t.value) || 0) / 100)); saveState(state); renderApp(); return; }
    if (t.matches('[data-fed-preset]')) { if (t.value !== '') { state.profile.fedTaxRate = Number(t.value); saveState(state); renderApp(); } return; }
    if (t.matches('[data-diff-weekday]')) {
      const arr = Array.isArray(state.profile.diffHoursByWeekday) ? [...state.profile.diffHoursByWeekday] : [0, 0, 0, 0, 0, 0, 0];
      arr[Number(t.dataset.diffWeekday)] = Number(t.value) || 0;
      state.profile.diffHoursByWeekday = arr;
      saveState(state);
      renderApp();
      return;
    }
    if (t.matches('[data-state-preset]')) {
      const preset = STATE_TAX_PRESETS.find((s) => s.code === t.value);
      state.profile.stateCode = t.value;
      if (preset) state.profile.stateTaxRate = preset.rate;
      saveState(state);
      renderApp();
      return;
    }
    if (t.matches('[data-state-rate-pct]')) { state.profile.stateTaxRate = (Number(t.value) || 0) / 100; saveState(state); renderApp(); return; }
    if (t.matches('[data-fers-override]')) { state.profile.fersRateOverride = t.value === '' ? null : Number(t.value); saveState(state); renderApp(); return; }
    if (t.matches('[data-anchor-date]')) { state.anchorDate = t.value; saveState(state); renderApp(); return; }
    if (t.matches('[data-start-bal]')) { state.startingBalances[t.dataset.startBal] = Number(t.value) || 0; saveState(state); renderApp(); return; }

    if (t.matches('[data-deploy-field]')) {
      const f = t.dataset.deployField;
      state.deploymentDraft[f] = ['departureDate', 'durationUnit', 'rrDaysOverride'].includes(f) ? t.value : (Number(t.value) || 0);
      saveState(state);
      renderApp();
      return;
    }
    if (t.matches('[data-deploy-bool]')) { state.deploymentDraft[t.dataset.deployBool] = t.checked; saveState(state); renderApp(); return; }

    if (t.matches('[data-import-json]') && t.files?.[0]) {
      try {
        const text = await t.files[0].text();
        const parsed = JSON.parse(text);
        const base = createDefaultState();
        state = {
          ...base,
          ...parsed,
          profile: { ...base.profile, ...(parsed.profile || {}) },
          startingBalances: { ...base.startingBalances, ...(parsed.startingBalances || {}) },
          referenceYears: { ...base.referenceYears, ...(parsed.referenceYears || {}) },
          entries: parsed.entries || {}
        };
        saveState(state);
        renderApp();
        toast('JSON backup restored.');
      } catch (err) {
        toast(`Import failed: ${err.message}`);
      }
      t.value = '';
      return;
    }

    if (t.matches('[data-import-xlsx]') && t.files?.[0]) {
      try {
        const buf = await t.files[0].arrayBuffer();
        const imp = await importLegacyXlsx(buf);
        state.profile = { ...state.profile, ...imp.profilePatch };
        state.anchorDate = imp.anchorDate;
        state.startingBalances = { ...state.startingBalances, ...imp.startingBalances };
        state.entries = imp.entries;
        state.selectedYear = Number(imp.anchorDate.slice(0, 4));
        state.selectedPayPeriod = null;
        uiState.calMonth = 1;
        saveState(state);
        renderApp();
        toast(`Imported ${imp.meta.entryDaysCount} legacy days (anchor ${imp.anchorDate}).`);
      } catch (err) {
        toast(`Excel import failed: ${err.message}`);
      }
      t.value = '';
    }
  });

  // Modal form submits
  root.addEventListener('submit', (ev) => {
    const form = ev.target;
    if (form.id === 'fl-day-form') {
      ev.preventDefault();
      const iso = form.dataset.date;
      const fd = new FormData(form);
      const patch = {};
      for (const [k, v] of fd.entries()) {
        patch[k] = k === 'note' ? String(v) : (Number(v) || 0);
      }
      updateEntry(iso, patch, false);
      uiState.modal = null;
      renderApp();
      toast(`Saved ${formatDateMedium(iso)}.`);
    } else if (form.id === 'fl-range-form') {
      ev.preventDefault();
      const fd = new FormData(form);
      const startDate = String(fd.get('startDate'));
      const endDate = String(fd.get('endDate'));
      const kind = String(fd.get('kind'));
      const note = String(fd.get('note') || '').trim();
      if (!startDate || !endDate || endDate < startDate) { toast('End date must be on or after start date.'); return; }

      const hols = getHolidaysForRange(addDays(startDate, -2), addDays(endDate, 2));
      const cycleOffset = Number(state.profile.payCycleOffsetDays) || 0;
      let cur = startDate;
      let count = 0;
      while (cur <= endDate) {
        const info = getDayScheduleInfo(cur, state.profile, hols, cycleOffset);
        if (kind === 'at') {
          const patch = { atDays: 1, note: note || 'Annual Tour' };
          if (!info.isWeekend && !info.isRdo && !info.isHoliday && info.scheduledHours > 0) patch.milUsed = info.scheduledHours;
          state.entries[cur] = normalizeEntry({ ...(state.entries[cur] || {}), ...patch });
          count += 1;
        } else if (!info.isWeekend && !info.isRdo && !info.isHoliday && info.scheduledHours > 0) {
          state.entries[cur] = normalizeEntry({ ...(state.entries[cur] || {}), [kind]: info.scheduledHours, ...(note ? { note } : {}) });
          count += 1;
        }
        cur = addDays(cur, 1);
      }
      state.selectedYear = Number(startDate.slice(0, 4));
      uiState.calMonth = Number(startDate.slice(5, 7));
      saveState(state);
      uiState.modal = null;
      renderApp();
      toast(`Filled ${count} day(s) across ${formatDateMedium(startDate)} – ${formatDateMedium(endDate)}.`);
    }
  });

  // Escape closes modal
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && uiState.modal) {
      uiState.modal = null;
      renderApp();
    }
  });
}

applyStandaloneTheme(getTheme());
bindEvents();
renderApp();
