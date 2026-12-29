// Overview Dashboard View

import { fmtHrs, fmtMoney, fmtPct, esc } from './helpers.js';
import { formatDateMedium, formatDateShort, todayIso } from '../engine/dates.js';
import { renderAnnualLeaveChart } from './charts.js';

export function renderOverview(state, sim, ppEval, annualPay) {
  const s = sim.yearSummary;
  const p = state.profile;
  const tb = s.todayBalances;
  const eb = s.endBalances;
  const today = state.todayOverride || todayIso();

  const premiumTotal = tb.credit + tb.comp + tb.tComp + tb.toa;
  const uolColor = s.useOrLoseUnallocated > 0 ? 'fl-pill-error' : 'fl-pill-success';
  const uolLabel = s.useOrLoseUnallocated > 0
    ? `${fmtHrs(s.useOrLoseUnallocated)}h Use/Lose Unallocated`
    : '0h Forfeited (On Track)';

  // Actionable Alerts
  const alerts = [];
  if (s.beforeAnchor) {
    alerts.push({
      sev: 'info',
      title: `Leave Year ${s.leaveYear} precedes your anchor date (${formatDateMedium(s.anchorDate)}).`,
      desc: 'Select an earlier anchor date in Setup if you want to track historical leave balances here.',
      action: { label: 'Open Setup', tab: 'setup' }
    });
  }
  if (s.useOrLoseUnallocated > 0) {
    alerts.push({
      sev: 'error',
      title: `${fmtHrs(s.useOrLoseUnallocated)}h Annual Leave exceeds the ${s.carryoverCap}h carryover cap`,
      desc: `Schedule in writing by ${formatDateMedium(s.bounds.useOrLoseDeadline)} to avoid forfeiture on ${formatDateMedium(s.bounds.endDate)}.`,
      action: { label: 'Plan Leave Range', act: 'open-range-modal' }
    });
  }
  if (sim.expiringSoon.length > 0) {
    const expHrs = sim.expiringSoon.reduce((a, l) => a + l.remaining, 0);
    const kindNames = { comp: 'Comp Time', tComp: 'Travel Comp', toa: 'Time-Off Award' };
    const first = sim.expiringSoon[0];
    alerts.push({
      sev: 'warning',
      title: `${fmtHrs(expHrs)}h Expiring Within 60 Days`,
      desc: `Soonest: ${fmtHrs(first.remaining)}h ${kindNames[first.kind] || first.kind} expires ${formatDateMedium(first.expiresOn)} (${first.daysLeft}d).`,
      action: { label: 'View Ledger', tab: 'ledger' }
    });
  }
  if (s.nextMilestone && s.nextMilestone.daysUntil > 0 && s.nextMilestone.daysUntil <= 365) {
    alerts.push({
      sev: 'success',
      title: `SCD Milestone: ${s.nextMilestone.targetYears}-Year Leave Tier Coming Up`,
      desc: `On ${formatDateMedium(s.nextMilestone.milestoneDate)} (${s.nextMilestone.daysUntil}d), accrual bumps automatically to ${s.nextMilestone.targetRate}h/PP.`,
      action: null
    });
  }
  if (p.milEnabled && s.milUseOrLoseOct1 > 0) {
    alerts.push({
      sev: 'warning',
      title: `${fmtHrs(s.milUseOrLoseOct1)}h Military Leave above ${s.milCarryoverCap}h FY carryover cap`,
      desc: `Use before Oct 1, ${s.leaveYear} or it forfeits during the annual FY rollover.`,
      action: { label: 'Open Calendar', tab: 'calendar' }
    });
  }
  if (annualPay.tsp.earlyCapWarning) {
    alerts.push({
      sev: 'warning',
      title: `TSP Early-Cap Warning (${annualPay.tsp.capHitPp ? `PP${annualPay.tsp.capHitPp}` : `PP${annualPay.tsp.payDatesCount}`})`,
      desc: `At ${annualPay.tsp.mode === 'dollars' ? `${fmtMoney(annualPay.tsp.perPpCurrent, 0)}/PP` : `${(annualPay.tsp.totalTspPct * 100).toFixed(1)}%`}, you miss ~${fmtMoney(annualPay.tsp.lostMatchDueToEarlyCap)} in FERS match. Safe max: ${fmtMoney(annualPay.tsp.safeMaxWholeDollarsPerPp, 0)}/PP across ${annualPay.tsp.payDatesCount} pay dates.`,
      action: { label: 'Review TSP', tab: 'paycheck' }
    });
  }
  if (s.creditForfeitedTotal > 0) {
    alerts.push({
      sev: 'warning',
      title: `${fmtHrs(s.creditForfeitedTotal)}h Credit Hours forfeited (24h biweekly cap)`,
      desc: 'OPM limits credit hour carryover to 24h at the end of any pay period.',
      action: { label: 'View Ledger', tab: 'ledger' }
    });
  }
  if (s.lwopTotal >= 80) {
    alerts.push({
      sev: 'warning',
      title: `80-Hour LWOP Accrual Reduction Active (${fmtHrs(s.lwopTotal)}h YTD)`,
      desc: 'Per 5 CFR 630.208, every 80h of LWOP in a leave year reduces AL & SL accrual by 1 pay period.',
      action: { label: 'Inspect LWOP', tab: 'ledger' }
    });
  }

  const alertsHtml = alerts.length
    ? `<div class="fl-stack" style="gap:8px;">${alerts.map((a) => `
        <div class="fl-alert fl-alert-${a.sev}">
          <div>
            <strong>${esc(a.title)}</strong>
            <div class="fl-hint" style="margin-top:2px;">${esc(a.desc)}</div>
          </div>
          ${a.action
            ? a.action.tab
              ? `<button class="fl-btn fl-btn-sm" data-nav-tab="${a.action.tab}">${esc(a.action.label)}</button>`
              : `<button class="fl-btn fl-btn-sm" data-action="${a.action.act}">${esc(a.action.label)}</button>`
            : ''}
        </div>`).join('')}
      </div>`
    : `<div class="fl-alert fl-alert-success">
        <div><strong>All Clear for Leave Year ${s.leaveYear}</strong> — No unallocated Use-or-Lose hours, cap forfeitures, or expiring leave alerts.</div>
       </div>`;

  // Audit Events (tier upgrades, forfeitures, Oct 1 grants)
  const eventsHtml = sim.auditEvents.length
    ? `<div class="fl-kv-list">${sim.auditEvents.slice(0, 8).map((ev) => `
        <div class="fl-kv">
          <span class="fl-kv-key">${formatDateShort(ev.date)}</span>
          <span class="fl-kv-val" style="font-weight:500;max-width:74%;text-align:right;">${esc(ev.message)}</span>
        </div>`).join('')}</div>`
    : '<div class="fl-hint">No automatic rollovers or threshold events recorded yet for this year.</div>';

  const tspPctProgress = annualPay.tsp.limit > 0
    ? Math.min(100, (annualPay.tsp.employeeAnnual / annualPay.tsp.limit) * 100)
    : 0;

  return `
    <div class="fl-stack">
      <!-- Top KPI Row -->
      <div class="fl-grid-4">
        <div class="fl-kpi">
          <div class="fl-kpi-label">
            <span>Annual Leave</span>
            <span class="fl-pill ${uolColor}">${s.useOrLoseUnallocated > 0 ? `${fmtHrs(s.useOrLoseUnallocated)}h UoL` : 'Cap Safe'}</span>
          </div>
          <div class="fl-kpi-row">
            <div class="fl-kpi-value">${fmtHrs(tb.annual)}h</div>
            <span class="fl-hint">→ ${fmtHrs(eb.annual)}h YE</span>
          </div>
          <div class="fl-kpi-meta">
            +${fmtHrs(s.annualEarnedTotal)}h earned · −${fmtHrs(s.annualUsedTotal)}h used · ${(() => {
              const pps = sim.payPeriods;
              if (!pps.length) return `${s.currentAccrualRate}h/PP`;
              const rStart = pps[0].annualEarned;
              const rEnd = pps[pps.length - 1].isLastPP && pps[pps.length - 1].annualEarned === 10 ? 6 : pps[pps.length - 1].annualEarned;
              return rStart !== rEnd ? `${rStart}→${rEnd}h/PP` : `${rStart}h/PP`;
            })()}
          </div>
        </div>

        <div class="fl-kpi">
          <div class="fl-kpi-label">
            <span>Sick Leave</span>
            <span class="fl-pill fl-pill-info">FERS Credit</span>
          </div>
          <div class="fl-kpi-row">
            <div class="fl-kpi-value">${fmtHrs(tb.sick)}h</div>
            <span class="fl-hint">(${fmtHrs(tb.sick / 8)}d)</span>
          </div>
          <div class="fl-kpi-meta">
            ${s.sickRetirementCredit.years}y ${s.sickRetirementCredit.months}m ${s.sickRetirementCredit.days}d retirement credit
          </div>
        </div>

        <div class="fl-kpi">
          <div class="fl-kpi-label">
            <span>Premium &amp; Award Bank</span>
            ${sim.expiringSoon.length
              ? `<span class="fl-pill fl-pill-warning">${sim.expiringSoon.length} Expiring</span>`
              : `<span class="fl-pill fl-pill-neutral">No Expiry</span>`}
          </div>
          <div class="fl-kpi-row">
            <div class="fl-kpi-value">${fmtHrs(premiumTotal)}h</div>
            <span class="fl-hint">(${fmtHrs(premiumTotal / 8)}d)</span>
          </div>
          <div class="fl-kpi-meta">
            Cr ${fmtHrs(tb.credit)} · Cmp ${fmtHrs(tb.comp)} · TrC ${fmtHrs(tb.tComp)} · TOA ${fmtHrs(tb.toa)}
          </div>
        </div>

        <div class="fl-kpi">
          <div class="fl-kpi-label">
            <span>${p.milEnabled ? 'Military Leave' : 'Money Awards & OT'}</span>
            ${p.milEnabled
              ? `<span class="fl-pill ${s.fyAtRemaining === 0 ? 'fl-pill-neutral' : 'fl-pill-success'}">${s.fyAtRemaining}d AT Left</span>`
              : `<span class="fl-pill fl-pill-info">LY ${s.leaveYear}</span>`}
          </div>
          <div class="fl-kpi-row">
            <div class="fl-kpi-value">${p.milEnabled ? `${fmtHrs(tb.military)}h` : fmtMoney(s.otPayTotal + s.moneyAwardTotal, 0)}</div>
            ${p.milEnabled ? `<span class="fl-hint">(${fmtHrs(tb.military / 8)}d)</span>` : ''}
          </div>
          <div class="fl-kpi-meta">
            ${p.milEnabled
              ? `FY AT used: ${s.fyAtDays}/${s.fyAtBudgetDays}d · ADOS: ${s.fyAdosDays}d · RMP: ${s.fyRmpPeriods}`
              : `OT: ${fmtHrs(s.otHoursTotal + s.diffOtHoursTotal)}h · Awards: ${fmtMoney(s.moneyAwardTotal, 0)}`}
          </div>
        </div>
      </div>

      <!-- Alerts -->
      ${alertsHtml}

      <!-- Main Analytics Grid -->
      <div class="fl-grid-main">
        <div class="fl-card">
          <div class="fl-card-header">
            <div>
              <h2 class="fl-card-title">Leave Year ${s.leaveYear} Annual Leave Trajectory</h2>
              <p class="fl-card-sub">${formatDateMedium(s.bounds.startDate)} – ${formatDateMedium(s.bounds.endDate)} · ${s.bounds.numPayPeriods} Pay Periods · UoL Deadline ${formatDateMedium(s.bounds.useOrLoseDeadline)}</p>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="fl-btn fl-btn-sm fl-btn-primary" data-action="open-range-modal">+ Plan Leave Range</button>
              <button class="fl-btn fl-btn-sm" data-action="export-xlsx">Export .xlsx</button>
            </div>
          </div>
          ${renderAnnualLeaveChart(sim, today)}
        </div>

        <div class="fl-stack">
          <div class="fl-card">
            <div class="fl-card-header" style="margin-bottom:8px;">
              <div>
                <h2 class="fl-card-title">Pay Period ${ppEval.current.pp.ppNumber} Snapshot</h2>
                <p class="fl-card-sub">${formatDateShort(ppEval.current.pp.startDate)} – ${formatDateShort(ppEval.current.pp.endDate)}</p>
              </div>
              <button class="fl-btn fl-btn-sm" data-nav-tab="paycheck">Details</button>
            </div>
            <div class="fl-kv-list">
              <div class="fl-kv"><span class="fl-kv-key">Est. Net Take-Home</span><span class="fl-kv-val">${fmtMoney(ppEval.current.netTakeHome)}</span></div>
              <div class="fl-kv"><span class="fl-kv-key">Civilian Gross Cash</span><span class="fl-kv-val">${fmtMoney(ppEval.current.pay.civCashGross)}</span></div>
              <div class="fl-kv"><span class="fl-kv-key">Biweekly Cap Used</span><span class="fl-kv-val">${fmtPct(ppEval.current.pay.capUtilizationPct, 1)}</span></div>
              <div class="fl-kv"><span class="fl-kv-key">Pay Date (Est.)</span><span class="fl-kv-val">${formatDateShort(ppEval.current.pp.paydayDate)}</span></div>
            </div>
          </div>

          <div class="fl-card">
            <div class="fl-card-header" style="margin-bottom:8px;">
              <div>
                <h2 class="fl-card-title">${s.leaveYear} TSP Progress</h2>
                <p class="fl-card-sub">IRS Limit: ${fmtMoney(annualPay.tsp.limit, 0)} · Safe max ${fmtMoney(annualPay.tsp.safeMaxWholeDollarsPerPp, 0)}/PP (${annualPay.tsp.payDatesCount} checks)</p>
              </div>
              <span class="fl-pill fl-pill-info">${annualPay.tsp.mode === 'dollars' ? `${fmtMoney(annualPay.tsp.perPpCurrent, 0)}/PP` : fmtPct(annualPay.tsp.totalTspPct * 100, 1)}</span>
            </div>
            <div class="fl-progress-track" style="margin-bottom:8px;">
              <div class="fl-progress-fill" style="width:${tspPctProgress.toFixed(1)}%;"></div>
            </div>
            <div class="fl-kv-list">
              <div class="fl-kv"><span class="fl-kv-key">Your Contribution</span><span class="fl-kv-val">${fmtMoney(annualPay.tsp.employeeAnnual, 0)}</span></div>
              <div class="fl-kv"><span class="fl-kv-key">FERS Agency Match</span><span class="fl-kv-val">${fmtMoney(annualPay.tsp.agencyMatchAnnual, 0)}</span></div>
              <div class="fl-kv"><span class="fl-kv-key">Remaining to Max</span><span class="fl-kv-val">${fmtMoney(annualPay.tsp.remainingHeadroom, 0)}</span></div>
            </div>
          </div>
        </div>
      </div>

      <!-- Bottom Row: Year Rollover & Milestone Log + Year Balance Sheet -->
      <div class="fl-grid-2">
        <div class="fl-card">
          <div class="fl-card-header">
            <div>
              <h2 class="fl-card-title">Leave Year ${s.leaveYear} Balance Sheet</h2>
              <p class="fl-card-sub">Automatic rollover carried from prior leave year</p>
            </div>
            <span class="fl-pill ${uolColor}">${esc(uolLabel)}</span>
          </div>
          <div class="fl-table-wrap">
            <table class="fl-table">
              <thead>
                <tr>
                  <th>Bank</th>
                  <th class="num">Start</th>
                  <th class="num">Earned</th>
                  <th class="num">Used</th>
                  <th class="num">Forfeit</th>
                  <th class="num">Carryover</th>
                </tr>
              </thead>
              <tbody>
                <tr><td><strong>Annual</strong></td><td class="num">${fmtHrs(s.startBalances.annual)}</td><td class="num">+${fmtHrs(s.annualEarnedTotal)}</td><td class="num">${fmtHrs(s.annualUsedTotal)}</td><td class="num">${s.annualForfeitedTotal > 0 ? `<span style="color:var(--error);font-weight:700;">−${fmtHrs(s.annualForfeitedTotal)}</span>` : '0'}</td><td class="num"><strong>${fmtHrs(eb.annual)}</strong></td></tr>
                <tr><td><strong>Sick</strong></td><td class="num">${fmtHrs(s.startBalances.sick)}</td><td class="num">+${fmtHrs(s.sickEarnedTotal)}</td><td class="num">${fmtHrs(s.sickUsedTotal)}</td><td class="num">0</td><td class="num"><strong>${fmtHrs(eb.sick)}</strong></td></tr>
                <tr><td><strong>Credit</strong></td><td class="num">${fmtHrs(s.startBalances.credit)}</td><td class="num">+${fmtHrs(s.creditEarnedTotal)}</td><td class="num">${fmtHrs(s.creditUsedTotal)}</td><td class="num">${s.creditForfeitedTotal > 0 ? `−${fmtHrs(s.creditForfeitedTotal)}` : '0'}</td><td class="num"><strong>${fmtHrs(eb.credit)}</strong></td></tr>
                <tr><td><strong>Comp</strong></td><td class="num">${fmtHrs(s.startBalances.comp)}</td><td class="num">+${fmtHrs(s.compEarnedTotal)}</td><td class="num">${fmtHrs(s.compUsedTotal)}</td><td class="num">—</td><td class="num"><strong>${fmtHrs(eb.comp)}</strong></td></tr>
                <tr><td><strong>Travel Comp</strong></td><td class="num">${fmtHrs(s.startBalances.tComp)}</td><td class="num">+${fmtHrs(s.tCompEarnedTotal)}</td><td class="num">${fmtHrs(s.tCompUsedTotal)}</td><td class="num">—</td><td class="num"><strong>${fmtHrs(eb.tComp)}</strong></td></tr>
                <tr><td><strong>Time-Off Award</strong></td><td class="num">${fmtHrs(s.startBalances.toa)}</td><td class="num">+${fmtHrs(s.toaEarnedTotal)}</td><td class="num">${fmtHrs(s.toaUsedTotal)}</td><td class="num">—</td><td class="num"><strong>${fmtHrs(eb.toa)}</strong></td></tr>
                ${p.milEnabled ? `<tr><td><strong>Military</strong></td><td class="num">${fmtHrs(s.startBalances.military)}</td><td class="num">+${fmtHrs(s.milAnnualGrant)}</td><td class="num">${fmtHrs(s.milUsedTotal)}</td><td class="num">—</td><td class="num"><strong>${fmtHrs(eb.military)}</strong></td></tr>` : ''}
              </tbody>
            </table>
          </div>
        </div>

        <div class="fl-card">
          <div class="fl-card-header">
            <div>
              <h2 class="fl-card-title">Automated Rule Log &amp; Milestones</h2>
              <p class="fl-card-sub">SCD tier bumps, Oct 1 Mil Leave grants, caps &amp; expirations</p>
            </div>
            <button class="fl-btn fl-btn-sm" data-nav-tab="calendar">Calendar →</button>
          </div>
          ${eventsHtml}
          <div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--card-border);display:flex;flex-wrap:wrap;gap:8px;font-size:12px;color:var(--muted-foreground);">
            <span><strong>Service:</strong> ${s.currentYos} yrs (SCD ${p.scdDate})</span>
            <span>·</span>
            <span><strong>Rate:</strong> ${fmtMoney(annualPay.rates.hourlyRate)}/hr</span>
            <span>·</span>
            <span><strong>Est. Annual Gross:</strong> ${fmtMoney(annualPay.totalCivGross, 0)}</span>
          </div>
        </div>
      </div>
    </div>
  `;
}
