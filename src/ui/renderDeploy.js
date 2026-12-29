// Exact Calendar-Walking Deployment & Extended Orders Planner View

import { fmtHrs, fmtMoney, esc } from './helpers.js';
import { formatDateMedium, formatDateShort } from '../engine/dates.js';
import { renderCoverageStackedBar } from './charts.js';

export function renderDeploy(state, sim, deployResult) {
  const d = state.deploymentDraft;
  const dt = deployResult.dates;
  const cal = deployResult.calendar;
  const bal = deployResult.balancesBefore;
  const cov = deployResult.coverage;
  const earn = deployResult.earnings;

  const holListHtml = cal.holidayList.length
    ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">${cal.holidayList.map((h) => `<span class="fl-pill fl-pill-info">${formatDateShort(h.date)}: ${esc(h.name)}</span>`).join('')}</div>`
    : '<span class="fl-hint">No federal holidays crossed during this window.</span>';

  const hasSimulatedInLedger = Object.values(state.entries || {}).some((e) => e && typeof e.note === 'string' && e.note.startsWith('DEPLOYMENT ('));

  return `
    <div class="fl-stack">
      <div class="fl-card">
        <div class="fl-card-header">
          <div>
            <h2 class="fl-card-title">Deployment &amp; Extended Orders Planner</h2>
            <p class="fl-card-sub">Walks every real calendar day across weekends, RDOs, federal holidays, PP accruals, and Oct 1 FY rollovers — eliminating the legacy spreadsheet's 6-hour estimate error.</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="fl-btn fl-btn-sm fl-btn-primary" data-action="apply-deployment">Apply to Ledger</button>
            ${hasSimulatedInLedger ? `<button class="fl-btn fl-btn-sm fl-btn-danger" data-action="clear-deployment">Clear Simulated Orders</button>` : ''}
          </div>
        </div>

        <div class="fl-form-grid">
          <div class="fl-field">
            <label class="fl-label" for="dep-date">Departure Date</label>
            <input id="dep-date" class="fl-input" type="date" value="${esc(d.departureDate)}" data-deploy-field="departureDate"/>
          </div>
          <div class="fl-field">
            <label class="fl-label" for="dep-dur">Duration in Country</label>
            <input id="dep-dur" class="fl-input" type="number" min="1" max="1095" step="1" value="${esc(d.durationValue)}" data-deploy-field="durationValue"/>
          </div>
          <div class="fl-field">
            <label class="fl-label" for="dep-unit">Duration Unit</label>
            <select id="dep-unit" class="fl-select" data-deploy-field="durationUnit">
              <option value="days" ${d.durationUnit === 'days' ? 'selected' : ''}>Days</option>
              <option value="months" ${d.durationUnit === 'months' ? 'selected' : ''}>Months</option>
            </select>
          </div>
          <div class="fl-field">
            <label class="fl-label" for="dep-rr">R&amp;R Days Override</label>
            <input id="dep-rr" class="fl-input" type="number" min="0" step="1" placeholder="Auto (${deployResult.inputs.autoRrDays}d)" value="${esc(d.rrDaysOverride)}" data-deploy-field="rrDaysOverride"/>
          </div>
          <div class="fl-field">
            <label class="fl-label" for="dep-pd">Per Diem ($/day)</label>
            <input id="dep-pd" class="fl-input" type="number" min="0" step="0.25" value="${esc(d.perDiemDaily)}" data-deploy-field="perDiemDaily"/>
          </div>
          <div class="fl-field">
            <label class="fl-label" for="dep-hf">Hostile Fire ($/mo)</label>
            <input id="dep-hf" class="fl-input" type="number" min="0" step="1" value="${esc(d.hostileFireMonthly)}" data-deploy-field="hostileFireMonthly"/>
          </div>
          <div class="fl-field">
            <label class="fl-label" for="dep-hd">Hardship Duty ($/mo)</label>
            <input id="dep-hd" class="fl-input" type="number" min="0" step="1" value="${esc(d.hardshipMonthly)}" data-deploy-field="hardshipMonthly"/>
          </div>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:18px;margin-top:12px;">
          <label class="fl-check"><input type="checkbox" data-deploy-bool="includeMilAccrual" ${d.includeMilAccrual !== false ? 'checked' : ''}/> Include 2.5d/mo Military Leave Accrual</label>
          <label class="fl-check"><input type="checkbox" data-deploy-bool="includeBushLeave" ${d.includeBushLeave !== false ? 'checked' : ''}/> Include 40h Admin/Returning ("Bush") Leave (&gt;41d orders)</label>
          <label class="fl-check"><input type="checkbox" data-deploy-bool="taxFree" ${d.taxFree ? 'checked' : ''}/> Combat Zone Tax Exclusion (CZTE)</label>
          <label class="fl-check"><input type="checkbox" data-deploy-bool="familySep" ${d.familySep ? 'checked' : ''}/> Family Separation Allowance ($250/mo)</label>
        </div>
      </div>

      <!-- KPI Strip -->
      <div class="fl-grid-4">
        <div class="fl-kpi">
          <div class="fl-kpi-label"><span>Total Time in Status</span><span class="fl-pill fl-pill-info">${dt.weeksInStatus} wks</span></div>
          <div class="fl-kpi-value">${dt.totalDaysInStatus}d</div>
          <div class="fl-kpi-meta">${dt.daysInCountry}d + ${dt.milLeaveAccrualDays}d ML + ${dt.rrDays}d R&amp;R</div>
        </div>
        <div class="fl-kpi">
          <div class="fl-kpi-label"><span>Exact Civ Hours Required</span><span class="fl-pill fl-pill-neutral">${cal.workdayCount} workdays</span></div>
          <div class="fl-kpi-value">${fmtHrs(cal.requiredHours)}h</div>
          <div class="fl-kpi-meta">${cal.weekendDays} wknd · ${cal.rdoDays} RDO · ${cal.holidayCount} hol</div>
        </div>
        <div class="fl-kpi">
          <div class="fl-kpi-label"><span>Leave Coverage Result</span><span class="fl-pill ${cov.lwopShortfall > 0 ? 'fl-pill-warning' : 'fl-pill-success'}">${cov.lwopShortfall > 0 ? 'LWOP Needed' : 'Fully Covered'}</span></div>
          <div class="fl-kpi-value">${cov.lwopShortfall > 0 ? `−${fmtHrs(cov.lwopShortfall)}h` : `+${fmtHrs(cov.surplusOrShortfall)}h`}</div>
          <div class="fl-kpi-meta">${cov.lwopShortfall > 0 ? 'Shortfall enters KG / LWOP-US' : 'Surplus remaining after orders'}</div>
        </div>
        <div class="fl-kpi">
          <div class="fl-kpi-label"><span>Est. Combined Net Pay</span><span class="fl-pill fl-pill-success">${d.taxFree ? 'CZTE' : 'Taxed'}</span></div>
          <div class="fl-kpi-value">${fmtMoney(earn.combinedNet, 0)}</div>
          <div class="fl-kpi-meta">Mil ${fmtMoney(earn.milNetTotal, 0)} + Civ ${fmtMoney(earn.civNet, 0)}</div>
        </div>
      </div>

      <!-- Coverage Waterfall -->
      <div class="fl-card">
        <div class="fl-card-header" style="margin-bottom:8px;">
          <div>
            <h2 class="fl-card-title">Leave Coverage Waterfall</h2>
            <p class="fl-card-sub">
              Orders: <strong>${formatDateMedium(dt.departureDate)}</strong> through <strong>${formatDateMedium(dt.lastDayInStatus)}</strong> · Return to Duty: <strong>${formatDateMedium(dt.returnToDutyDate)}</strong>
              ${cal.oct1RolloverCount > 0 ? ` · <strong style="color:var(--success);">Oct 1 FY Rollover crossed (+${fmtHrs(bal.milRolloverBonus + bal.milForfeitedBeforeOct1)}h Mil Leave)</strong>` : ''}
            </p>
          </div>
        </div>
        ${renderCoverageStackedBar(deployResult)}

        <div class="fl-table-wrap" style="margin-top:14px;">
          <table class="fl-table">
            <thead>
              <tr>
                <th>Leave Bank (Priority Order)</th>
                <th class="num">Available Pre-Deploy</th>
                <th class="num">Earned / Rollover During</th>
                <th class="num">Applied to Orders</th>
                <th class="num">Remaining After</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Military Leave</strong></td>
                <td class="num">${fmtHrs(bal.military)}h</td>
                <td class="num">${cal.oct1RolloverCount > 0 ? `+${fmtHrs(bal.milRolloverBonus)}h` : '0h'}</td>
                <td class="num"><strong>${fmtHrs(cov.milUsed)}h</strong></td>
                <td class="num">${fmtHrs(Math.max(0, bal.availableMil - cov.milUsed))}h</td>
              </tr>
              <tr>
                <td><strong>Admin / Returning ("Bush") Leave</strong></td>
                <td class="num">${fmtHrs(bal.bushLeaveHours)}h</td>
                <td class="num">0h</td>
                <td class="num"><strong>${fmtHrs(cov.bushUsed)}h</strong></td>
                <td class="num">${fmtHrs(Math.max(0, bal.bushLeaveHours - cov.bushUsed))}h</td>
              </tr>
              <tr>
                <td><strong>Time-Off Awards</strong></td>
                <td class="num">${fmtHrs(bal.toa)}h</td>
                <td class="num">0h</td>
                <td class="num"><strong>${fmtHrs(cov.toaUsed)}h</strong></td>
                <td class="num">${fmtHrs(Math.max(0, bal.toa - cov.toaUsed))}h</td>
              </tr>
              <tr>
                <td><strong>Comp Time &amp; Travel Comp</strong></td>
                <td class="num">${fmtHrs(bal.comp + bal.tComp)}h</td>
                <td class="num">0h</td>
                <td class="num"><strong>${fmtHrs(cov.compUsed + cov.tCompUsed)}h</strong></td>
                <td class="num">${fmtHrs(Math.max(0, bal.comp + bal.tComp - cov.compUsed - cov.tCompUsed))}h</td>
              </tr>
              <tr>
                <td><strong>Credit Hours</strong></td>
                <td class="num">${fmtHrs(bal.credit)}h</td>
                <td class="num">0h</td>
                <td class="num"><strong>${fmtHrs(cov.creditUsed)}h</strong></td>
                <td class="num">${fmtHrs(Math.max(0, bal.credit - cov.creditUsed))}h</td>
              </tr>
              <tr>
                <td><strong>Annual Leave</strong></td>
                <td class="num">${fmtHrs(bal.annual)}h</td>
                <td class="num">+${fmtHrs(cal.alEarnedDuring)}h (${cal.completedPayPeriods} PPs)</td>
                <td class="num"><strong>${fmtHrs(cov.annualUsed)}h</strong></td>
                <td class="num">${fmtHrs(Math.max(0, bal.annual + cal.alEarnedDuring - cov.annualUsed))}h</td>
              </tr>
              ${cov.lwopShortfall > 0 ? `
                <tr>
                  <td><strong style="color:var(--error);">KG / LWOP-US Shortfall</strong></td>
                  <td class="num">—</td><td class="num">—</td>
                  <td class="num"><strong style="color:var(--error);">${fmtHrs(cov.lwopShortfall)}h</strong></td>
                  <td class="num">—</td>
                </tr>
              ` : ''}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Bottom Split: Holidays + Earnings -->
      <div class="fl-grid-2">
        <div class="fl-card">
          <h3 class="fl-card-title" style="margin-bottom:8px;">Federal Holidays Crossed (${cal.holidayCount})</h3>
          ${holListHtml}
          <div class="fl-kv-list" style="margin-top:14px;">
            <div class="fl-kv"><span class="fl-kv-key">Departure Date</span><span class="fl-kv-val">${formatDateMedium(dt.departureDate)}</span></div>
            <div class="fl-kv"><span class="fl-kv-key">Last Day in Status</span><span class="fl-kv-val">${formatDateMedium(dt.lastDayInStatus)}</span></div>
            <div class="fl-kv"><span class="fl-kv-key">Return to Duty</span><span class="fl-kv-val">${formatDateMedium(dt.returnToDutyDate)}</span></div>
            <div class="fl-kv"><span class="fl-kv-key">Pay Periods Completed During Orders</span><span class="fl-kv-val">${cal.completedPayPeriods} (+${fmtHrs(cal.alEarnedDuring)}h AL)</span></div>
          </div>
        </div>

        <div class="fl-card">
          <h3 class="fl-card-title" style="margin-bottom:8px;">Estimated Dual-Status Earnings</h3>
          <div class="fl-kv-list">
            <div class="fl-kv"><span class="fl-kv-key">Military Base Pay (${earn.milRates.grade}, ${earn.milRates.yos}y)</span><span class="fl-kv-val">${fmtMoney(earn.milBasePay)}</span></div>
            <div class="fl-kv"><span class="fl-kv-key">Military BAH + BAS (Tax-Free)</span><span class="fl-kv-val">${fmtMoney(earn.milBah + earn.milBas)}</span></div>
            <div class="fl-kv"><span class="fl-kv-key">Per Diem + HFP + HDP + FSA</span><span class="fl-kv-val">${fmtMoney(earn.perDiem + earn.hostileFire + earn.hardship + earn.familySep)}</span></div>
            <div class="fl-kv"><span class="fl-kv-key">Military Est. Taxes / FICA</span><span class="fl-kv-val">−${fmtMoney(earn.milTaxes)}</span></div>
            <div class="fl-kv"><span class="fl-kv-key">Military Est. Net Total</span><span class="fl-kv-val"><strong>${fmtMoney(earn.milNetTotal)}</strong></span></div>
            <div class="fl-kv"><span class="fl-kv-key">Civilian Paid Leave + Hol (${fmtHrs(earn.civPaidHours)}h)</span><span class="fl-kv-val">${fmtMoney(earn.civGross)} (Net ~${fmtMoney(earn.civNet)})</span></div>
            <div class="fl-kv fl-kv-total"><span>Total Combined Est. Net</span><span>${fmtMoney(earn.combinedNet)}</span></div>
          </div>
        </div>
      </div>
    </div>
  `;
}
