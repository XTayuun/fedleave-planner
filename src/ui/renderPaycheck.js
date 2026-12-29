// Pay Period Planner & Annual Compensation / TSP Optimizer View

import { fmtMoney, fmtSignedMoney, fmtHrs, fmtPct, esc } from './helpers.js';
import { formatDateShort, formatDateMedium, dayNameShort } from '../engine/dates.js';
import { renderPpCompareChart } from './charts.js';

export function renderPaycheck(state, sim, ppEval, annualPay) {
  const cur = ppEval.current;
  const prev = ppEval.previous;
  const deltas = ppEval.deltas;
  const pps = sim.payPeriods;
  const numPPs = sim.yearBounds.numPayPeriods;

  const ppOpts = pps.map((p) =>
    `<option value="${p.ppNumber}" ${p.ppNumber === cur.pp.ppNumber ? 'selected' : ''}>PP ${p.ppNumber} (${formatDateShort(p.startDate)} – ${formatDateShort(p.endDate)})</option>`
  ).join('');

  const capPct = Math.max(0, Math.min(100, cur.pay.capUtilizationPct));
  const capFillColor = cur.pay.capExceeded ? 'var(--error)' : capPct > 85 ? 'var(--warning)' : 'var(--primary)';

  const dayRows = cur.rows.map((r) => `
    <tr class="${r.isHoliday ? 'fl-row-holiday' : (r.isWeekend || r.isRdo) ? 'fl-row-weekend' : ''}">
      <td style="white-space:nowrap;">
        <button class="fl-btn fl-btn-sm" style="padding:2px 6px;border-color:transparent;background:transparent;" data-open-day="${r.date}">
          <strong>${dayNameShort(r.date)}</strong> <span class="fl-hint">${formatDateShort(r.date)}</span>
        </button>
        ${r.isHoliday ? `<span class="fl-pill fl-pill-info" style="font-size:12px;">Hol</span>` : r.isRdo ? `<span class="fl-pill fl-pill-neutral" style="font-size:12px;">RDO</span>` : ''}
      </td>
      <td class="num">${fmtHrs(r.scheduledHours)}</td>
      <td class="num">${fmtHrs(r.scheduledDiffHours)}</td>
      <td class="num">${fmtHrs(r.compEarned)}</td>
      <td class="num">${fmtHrs(r.dCompEarned)}</td>
      <td class="num">${fmtHrs(r.otHours)}</td>
      <td class="num">${fmtHrs(r.diffOtHours)}</td>
      <td class="num">${fmtHrs(r.tCompEarned)}</td>
      <td class="num">${fmtHrs(r.creditEarned)}</td>
      <td class="num">${r.lwopHours > 0 ? `<span style="color:var(--error);font-weight:700;">${fmtHrs(r.lwopHours)}</span>` : '0'}</td>
      <td>${r.lwopConflict ? '<span class="fl-pill fl-pill-error">LWOP Conflict</span>' : ''}</td>
    </tr>
  `).join('');

  const tsp = annualPay.tsp;
  const tspTrackPct = tsp.limit > 0 ? Math.min(100, (tsp.employeeAnnual / tsp.limit) * 100) : 0;

  return `
    <div class="fl-stack">
      <!-- Top Selector Bar -->
      <div class="fl-card fl-card-tight">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <button class="fl-btn fl-btn-sm" data-pp-step="-1" ${cur.pp.ppNumber <= 1 ? 'disabled' : ''}>◄ Prev</button>
            <select class="fl-select" style="width:auto;" data-pp-select>${ppOpts}</select>
            <button class="fl-btn fl-btn-sm" data-pp-step="1" ${cur.pp.ppNumber >= numPPs ? 'disabled' : ''}>Next ►</button>
            <button class="fl-btn fl-btn-sm" data-pp-today>Current PP</button>
          </div>
          <div class="fl-hint">
            Pay Date (Est.): <strong>${formatDateMedium(cur.pp.paydayDate)}</strong> · Rate Table: <strong>${cur.refYear.year}</strong>
            ${cur.refYear.inferredFrom ? ` (cloned from ${cur.refYear.inferredFrom})` : ''}
          </div>
        </div>
      </div>

      ${cur.pay.capExceeded ? `
        <div class="fl-alert fl-alert-error">
          <div><strong>Statutory Biweekly Pay Cap Exceeded!</strong> You are ${fmtMoney(Math.abs(cur.pay.remainingCapDollars))} over the ${fmtMoney(cur.pay.biweeklyPayCap)} biweekly limit (5 U.S.C. 5547). Excess OT/Comp may be forfeited unless an annual waiver applies.</div>
        </div>
      ` : ''}

      ${tsp.earlyCapWarning ? `
        <div class="fl-alert fl-alert-warning">
          <div>
            <strong>TSP Early-Cap Match Loss Warning:</strong> At ${tsp.mode === 'dollars' ? `${fmtMoney(tsp.perPpCurrent, 0)}/PP (${fmtPct(tsp.totalTspPct * 100, 1)})` : `${fmtPct(tsp.totalTspPct * 100, 1)} (${fmtMoney(tsp.perPpCurrent, 0)}/PP)`}, you hit the ${fmtMoney(tsp.limit, 0)} IRS cap in <strong>${tsp.capHitPp ? `PP ${tsp.capHitPp}` : `PP ${tsp.payDatesCount} (partial)`}</strong> across ${tsp.payDatesCount} pay dates.
            You forfeit approximately <strong>${fmtMoney(tsp.lostMatchDueToEarlyCap)}</strong> in FERS agency matching!
            Set your contribution to <strong>${fmtMoney(tsp.safeMaxWholeDollarsPerPp, 0)}/PP</strong> (or ${fmtPct(tsp.pctToMaxTsp, 2)}) to capture the full 5% match on every pay date.
          </div>
        </div>
      ` : ''}

      <!-- KPI Row -->
      <div class="fl-grid-4">
        <div class="fl-kpi">
          <div class="fl-kpi-label"><span>Est. Net Take-Home (PP${cur.pp.ppNumber})</span><span class="fl-pill ${deltas.netTakeHome >= 0 ? 'fl-pill-success' : 'fl-pill-warning'}">${fmtSignedMoney(deltas.netTakeHome)}</span></div>
          <div class="fl-kpi-value">${fmtMoney(cur.netTakeHome)}</div>
          <div class="fl-kpi-meta">vs. PP${prev.pp.ppNumber}: ${fmtMoney(prev.netTakeHome)}</div>
        </div>
        <div class="fl-kpi">
          <div class="fl-kpi-label"><span>Gross Cash (Civ + Mil)</span><span class="fl-pill fl-pill-info">${cur.rates.hourlyRate.toFixed(2)}/hr</span></div>
          <div class="fl-kpi-value">${fmtMoney(cur.pay.grossIncludingMil)}</div>
          <div class="fl-kpi-meta">Civ ${fmtMoney(cur.pay.civCashGross)} · Mil ${fmtMoney(cur.pay.milBasePay + cur.pay.milBahBas)}</div>
        </div>
        <div class="fl-kpi">
          <div class="fl-kpi-label"><span>Biweekly Pay Cap Headroom</span><span class="fl-pill ${cur.pay.capExceeded ? 'fl-pill-error' : 'fl-pill-neutral'}">${fmtPct(cur.pay.capUtilizationPct, 1)}</span></div>
          <div class="fl-kpi-value">${fmtMoney(cur.pay.remainingCapDollars)}</div>
          <div class="fl-kpi-meta">Cap: ${fmtMoney(cur.pay.biweeklyPayCap)} (Travel Comp &amp; Credit excluded)</div>
        </div>
        <div class="fl-kpi">
          <div class="fl-kpi-label"><span>${annualPay.leaveYear} Proj. Take-Home</span><span class="fl-pill fl-pill-neutral">${annualPay.payDatesCount} Pay Dates</span></div>
          <div class="fl-kpi-value">${fmtMoney(annualPay.approxTakeHome, 0)}</div>
          <div class="fl-kpi-meta">Gross: ${fmtMoney(annualPay.totalCivGross + annualPay.milBaseAnnual + annualPay.milBahBasAnnual, 0)}</div>
        </div>
      </div>

      <!-- Cap Bar + Hourly Rates + Take-Home Breakdown -->
      <div class="fl-grid-main">
        <div class="fl-stack">
          <div class="fl-card">
            <div class="fl-card-header">
              <div>
                <h2 class="fl-card-title">Current vs. Previous Pay Period Earnings</h2>
                <p class="fl-card-sub">PP ${cur.pp.ppNumber} compared to PP ${prev.pp.ppNumber} (${prev.pp.year})</p>
              </div>
            </div>
            ${renderPpCompareChart(ppEval)}
          </div>

          <div class="fl-card">
            <div class="fl-card-header" style="margin-bottom:8px;">
              <div>
                <h2 class="fl-card-title">Biweekly Premium Pay Cap (5 U.S.C. 5547)</h2>
                <p class="fl-card-sub">Credit Hours and Travel Comp do NOT count against this cap</p>
              </div>
              <span class="fl-hint"><strong>${fmtMoney(cur.pay.capCountableGross)}</strong> / ${fmtMoney(cur.pay.biweeklyPayCap)}</span>
            </div>
            <div class="fl-progress-track" style="margin-bottom:12px;">
              <div class="fl-progress-fill" style="width:${capPct.toFixed(1)}%;background:${capFillColor};"></div>
            </div>
            <div class="fl-grid-4">
              <div class="fl-kv" style="flex-direction:column;gap:2px;border:none;padding:0;">
                <span class="fl-kv-key">Rem. Straight Hrs</span>
                <span class="fl-kv-val" style="text-align:left;">${fmtHrs(cur.pay.remainingHours.straight)}h</span>
              </div>
              <div class="fl-kv" style="flex-direction:column;gap:2px;border:none;padding:0;">
                <span class="fl-kv-key">Rem. Diff Hrs (10%)</span>
                <span class="fl-kv-val" style="text-align:left;">${fmtHrs(cur.pay.remainingHours.diff)}h</span>
              </div>
              <div class="fl-kv" style="flex-direction:column;gap:2px;border:none;padding:0;">
                <span class="fl-kv-key">Rem. OT Hrs</span>
                <span class="fl-kv-val" style="text-align:left;">${fmtHrs(cur.pay.remainingHours.ot)}h</span>
              </div>
              <div class="fl-kv" style="flex-direction:column;gap:2px;border:none;padding:0;">
                <span class="fl-kv-key">Rem. Diff OT Hrs</span>
                <span class="fl-kv-val" style="text-align:left;">${fmtHrs(cur.pay.remainingHours.diffOt)}h</span>
              </div>
            </div>
            <div class="fl-hint" style="margin-top:10px;padding-top:8px;border-top:1px solid var(--card-border);">
              Hourly Rates — Basic: <strong>${fmtMoney(cur.rates.hourlyRate)}</strong> · Diff: <strong>${fmtMoney(cur.rates.diffRate)}</strong> · OT: <strong>${fmtMoney(cur.rates.otRate)}</strong>${cur.rates.flsaNonExempt ? ' (FLSA Non-Exempt)' : ' (FLSA Exempt / GS-10 S1 cap)'} · Diff OT: <strong>${fmtMoney(cur.rates.diffOtRate)}</strong>
            </div>
          </div>
        </div>

        <div class="fl-stack">
          <div class="fl-card">
            <div class="fl-card-header" style="margin-bottom:8px;">
              <div>
                <h2 class="fl-card-title">Pay Period ${cur.pp.ppNumber} Take-Home Breakdown</h2>
                <p class="fl-card-sub">Estimated from Setup tax &amp; deduction rates</p>
              </div>
            </div>
            <div class="fl-kv-list">
              <div class="fl-kv"><span class="fl-kv-key">Scheduled Regular (${fmtHrs(cur.hours.scheduled)}h)</span><span class="fl-kv-val">${fmtMoney(cur.pay.baseSchedPay)}</span></div>
              ${cur.pay.schedDiffPay > 0 ? `<div class="fl-kv"><span class="fl-kv-key">Shift Differential (${fmtHrs(cur.hours.schedDiff)}h)</span><span class="fl-kv-val">${fmtMoney(cur.pay.schedDiffPay)}</span></div>` : ''}
              ${(cur.pay.otPay + cur.pay.diffOtPay) > 0 ? `<div class="fl-kv"><span class="fl-kv-key">OT &amp; Diff OT Pay</span><span class="fl-kv-val">${fmtMoney(cur.pay.otPay + cur.pay.diffOtPay)}</span></div>` : ''}
              ${cur.pay.moneyAward > 0 ? `<div class="fl-kv"><span class="fl-kv-key">Monetary Award</span><span class="fl-kv-val">${fmtMoney(cur.pay.moneyAward)}</span></div>` : ''}
              ${cur.pay.milBasePay > 0 ? `<div class="fl-kv"><span class="fl-kv-key">Military Base Pay</span><span class="fl-kv-val">${fmtMoney(cur.pay.milBasePay)}</span></div>` : ''}
              ${cur.pay.milBahBas > 0 ? `<div class="fl-kv"><span class="fl-kv-key">Military BAH/BAS (Tax-Free)</span><span class="fl-kv-val">${fmtMoney(cur.pay.milBahBas)}</span></div>` : ''}
              <div class="fl-kv"><span class="fl-kv-key">Traditional TSP (${cur.deductions.tspMode === 'dollars' ? `${fmtMoney(state.profile.tspTradDollars || 0, 0)}/PP` : fmtPct((state.profile.tspTradPct || 0) * 100, 1)})${cur.deductions.tspCappedThisPp ? ' · Capped' : ''}</span><span class="fl-kv-val">−${fmtMoney(cur.deductions.tspTrad)}</span></div>
              ${(cur.deductions.tspRoth > 0 || (cur.deductions.tspMode === 'dollars' && (state.profile.tspRothDollars || 0) > 0)) ? `<div class="fl-kv"><span class="fl-kv-key">Roth TSP (${cur.deductions.tspMode === 'dollars' ? `${fmtMoney(state.profile.tspRothDollars || 0, 0)}/PP` : fmtPct((state.profile.tspRothPct || 0) * 100, 1)})${cur.deductions.tspCappedThisPp ? ' · Capped' : ''}</span><span class="fl-kv-val">−${fmtMoney(cur.deductions.tspRoth)}</span></div>` : ''}
              <div class="fl-kv"><span class="fl-kv-key">FERS (${fmtPct(cur.deductions.fersRate * 100, 1)})</span><span class="fl-kv-val">−${fmtMoney(cur.deductions.fersDed)}</span></div>
              ${cur.deductions.insurance > 0 ? `<div class="fl-kv"><span class="fl-kv-key">Insurance / Pre-Tax</span><span class="fl-kv-val">−${fmtMoney(cur.deductions.insurance)}</span></div>` : ''}
              <div class="fl-kv"><span class="fl-kv-key">Federal Tax (${fmtPct(cur.deductions.fedRate * 100, 2)})</span><span class="fl-kv-val">−${fmtMoney(cur.deductions.fedTax)}</span></div>
              <div class="fl-kv"><span class="fl-kv-key">State Tax (${fmtPct(cur.deductions.stateRate * 100, 2)})</span><span class="fl-kv-val">−${fmtMoney(cur.deductions.stateTax)}</span></div>
              <div class="fl-kv"><span class="fl-kv-key">OASDI (6.2%) + Medicare (1.45%)</span><span class="fl-kv-val">−${fmtMoney(cur.deductions.oasdi + cur.deductions.medicare + cur.deductions.milFica)}</span></div>
              ${cur.deductions.tspLoan > 0 ? `<div class="fl-kv"><span class="fl-kv-key">TSP Loan Repayment</span><span class="fl-kv-val">−${fmtMoney(cur.deductions.tspLoan)}</span></div>` : ''}
              ${cur.deductions.allotments > 0 ? `<div class="fl-kv"><span class="fl-kv-key">Allotments</span><span class="fl-kv-val">−${fmtMoney(cur.deductions.allotments)}</span></div>` : ''}
              <div class="fl-kv fl-kv-total"><span>Est. Net Take-Home</span><span>${fmtMoney(cur.netTakeHome)}</span></div>
            </div>
          </div>

          <div class="fl-card">
            <div class="fl-card-header" style="margin-bottom:8px;">
              <div>
                <h2 class="fl-card-title">${annualPay.leaveYear} TSP Match Optimizer</h2>
                <p class="fl-card-sub">IRS Limit ${fmtMoney(tsp.limit, 0)} · ${tsp.payDatesCount} pay dates${tsp.catchUpAllowed > 0 ? ` (incl. ${fmtMoney(tsp.catchUpAllowed, 0)} catch-up)` : ''}</p>
              </div>
              <span class="fl-pill ${tsp.earlyCapWarning ? 'fl-pill-warning' : 'fl-pill-success'}">${tsp.earlyCapWarning ? 'Early Cap' : 'Full Match'}</span>
            </div>
            <div class="fl-progress-track" style="margin-bottom:10px;">
              <div class="fl-progress-fill" style="width:${tspTrackPct.toFixed(1)}%;"></div>
            </div>
            <div class="fl-kv-list">
              <div class="fl-kv"><span class="fl-kv-key">Your Annual Contribution</span><span class="fl-kv-val">${fmtMoney(tsp.employeeAnnual, 0)} <span class="fl-hint">(${fmtMoney(tsp.tradAnnual, 0)} Trad / ${fmtMoney(tsp.rothAnnual, 0)} Roth)</span></span></div>
              <div class="fl-kv"><span class="fl-kv-key">FERS 1% Auto + Match</span><span class="fl-kv-val">${fmtMoney(tsp.agencyMatchAnnual, 0)}</span></div>
              <div class="fl-kv"><span class="fl-kv-key">Total Combined TSP</span><span class="fl-kv-val">${fmtMoney(tsp.combinedAnnual, 0)}</span></div>
              <div class="fl-kv"><span class="fl-kv-key">Remaining Cap Headroom</span><span class="fl-kv-val">${fmtMoney(tsp.remainingHeadroom, 0)}</span></div>
              <div class="fl-kv"><span class="fl-kv-key">Safe Whole-Dollar Max / PP</span><span class="fl-kv-val"><strong>${fmtMoney(tsp.safeMaxWholeDollarsPerPp, 0)}/PP</strong> <span class="fl-hint">(${tsp.payDatesCount} checks)</span></span></div>
              <div class="fl-kv"><span class="fl-kv-key">Exact Avg / Equivalent %</span><span class="fl-kv-val">${fmtMoney(tsp.perPpToMaxTsp)}/PP · ${fmtPct(tsp.pctToMaxTsp, 2)}</span></div>
              ${tsp.payDatesCount === 27 ? `<div class="fl-hint" style="margin-top:4px;color:var(--warning);">27-paycheck year: divide ${fmtMoney(tsp.limit, 0)} by 27 (${fmtMoney(tsp.safeMaxWholeDollarsPerPp, 0)}/PP) to avoid capping before PP27 and losing your final match.</div>` : ''}
            </div>
          </div>
        </div>
      </div>

      <!-- 14-Day Breakdown Table -->
      <div class="fl-card">
        <div class="fl-card-header">
          <div>
            <h2 class="fl-card-title">14-Day Pay Period Schedule &amp; Premium Time</h2>
            <p class="fl-card-sub">Click any row date to log hours, awards, or orders</p>
          </div>
        </div>
        <div class="fl-table-wrap">
          <table class="fl-table">
            <thead>
              <tr>
                <th>Day</th>
                <th class="num">Sched</th>
                <th class="num">Sched Diff</th>
                <th class="num">Comp</th>
                <th class="num">Diff Comp</th>
                <th class="num">OT</th>
                <th class="num">Diff OT</th>
                <th class="num">Travel Comp</th>
                <th class="num">Credit</th>
                <th class="num">LWOP</th>
                <th>Check</th>
              </tr>
            </thead>
            <tbody>
              ${dayRows}
              <tr class="fl-row-pp-header">
                <td>Pay Period Totals</td>
                <td class="num">${fmtHrs(cur.hours.scheduled)}</td>
                <td class="num">${fmtHrs(cur.hours.schedDiff)}</td>
                <td class="num">${fmtHrs(cur.hours.comp)}</td>
                <td class="num">${fmtHrs(cur.hours.diffComp)}</td>
                <td class="num">${fmtHrs(cur.hours.ot)}</td>
                <td class="num">${fmtHrs(cur.hours.diffOt)}</td>
                <td class="num">${fmtHrs(cur.hours.travelComp)}</td>
                <td class="num">${fmtHrs(cur.hours.credit)}</td>
                <td class="num">${fmtHrs(cur.hours.lwop)}</td>
                <td></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}
