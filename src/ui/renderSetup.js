// Setup, Pay Tables Manager, and Import / Export Hub View

import {
  LOCALITY_2026, MIL_GRADES, STATE_TAX_PRESETS, FEDERAL_TAX_PRESETS,
  computePayRates, getReferenceYear, inferFersRate, getTspMaxLimit
} from '../engine/payTables.js';
import { getLeaveYearBounds } from '../engine/dates.js';
import { buildTspYearSchedule } from '../engine/paycheck.js';
import { fmtMoney, fmtPct, esc } from './helpers.js';

export function renderSetup(state) {
  const p = state.profile;
  const b = state.startingBalances;
  const curRef = getReferenceYear(state.referenceYears, state.selectedYear);
  const rates = computePayRates(p, curRef);
  const inferredFers = inferFersRate(p.scdDate);
  const refYearsSorted = Object.keys(state.referenceYears).map(Number).sort((a, b) => a - b);
  const nextSuggestedYear = (refYearsSorted[refYearsSorted.length - 1] || 2027) + 1;
  const tspMaxLimit = getTspMaxLimit(p, curRef);
  const bounds = getLeaveYearBounds(state.selectedYear, Number(p.payCycleOffsetDays) || 0);
  const tspPayDates = (Number(p.tspPayDatesPerYear) === 26 || Number(p.tspPayDatesPerYear) === 27)
    ? Number(p.tspPayDatesPerYear)
    : bounds.numPayPeriods;
  const tspPreview = buildTspYearSchedule(p, Math.round(rates.hourlyRate * 80 * 100) / 100, tspMaxLimit, tspPayDates);

  const localityOpts = LOCALITY_2026.map(([code, name, pct]) =>
    `<option value="${code}" ${p.localityCode === code ? 'selected' : ''}>${code} — ${esc(name)} (${pct.toFixed(2)}%)</option>`
  ).join('');

  const gradeOpts = Array.from({ length: 15 }, (_, i) => i + 1)
    .map((g) => `<option value="${g}" ${Number(p.grade) === g ? 'selected' : ''}>GS-${g}</option>`).join('');

  const stepOpts = Array.from({ length: 10 }, (_, i) => i + 1)
    .map((s) => `<option value="${s}" ${Number(p.step) === s ? 'selected' : ''}>Step ${s}</option>`).join('');

  const milGradeOpts = MIL_GRADES.map((g) => `<option value="${g}" ${p.milGrade === g ? 'selected' : ''}>${g}</option>`).join('');

  const stateOpts = STATE_TAX_PRESETS.map((st) =>
    `<option value="${st.code}" ${p.stateCode === st.code ? 'selected' : ''}>${st.code} — ${esc(st.name)} (${(st.rate * 100).toFixed(2)}%)</option>`
  ).join('');

  const fedOpts = FEDERAL_TAX_PRESETS.map((r) =>
    `<option value="${r}" ${Math.abs((Number(p.fedTaxRate) || 0.22) - r) < 0.001 ? 'selected' : ''}>${Math.round(r * 100)}%</option>`
  ).join('');

  const refRows = refYearsSorted.map((y) => {
    const ry = state.referenceYears[y];
    return `
      <tr>
        <td><strong>${y}</strong></td>
        <td class="num">${((ry.gsScaleFactor - 1) * 100).toFixed(2)}%</td>
        <td class="num">${((ry.milScaleFactor - 1) * 100).toFixed(2)}%</td>
        <td class="num">${fmtMoney(ry.ex4Cap, 0)}</td>
        <td class="num">${fmtMoney(ry.tspElectiveLimit, 0)}</td>
        <td class="num">${fmtMoney(ry.tspCatchUpLimit, 0)}</td>
        <td class="num">${fmtMoney(ry.tspSuperCatchUpLimit, 0)}</td>
        <td class="num">${fmtMoney(ry.basEnlistedMonthly)}</td>
      </tr>
    `;
  }).join('');

  const weekdayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  const diffInputs = weekdayNames.map((wd, idx) => `
    <div class="fl-field">
      <label class="fl-label">${wd} Diff (h)</label>
      <input class="fl-input" type="number" min="0" max="10" step="0.25" value="${p.diffHoursByWeekday?.[idx + 1] || 0}" data-diff-weekday="${idx + 1}"/>
    </div>
  `).join('');

  return `
    <div class="fl-stack">
      <!-- Import / Export Hub -->
      <div class="fl-card">
        <div class="fl-card-header">
          <div>
            <h2 class="fl-card-title">Backup, Excel Export &amp; Legacy Workbook Import</h2>
            <p class="fl-card-sub">All data stays private in your browser's localStorage — export anytime to JSON or formatted Excel (.xlsx).</p>
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;">
          <button class="fl-btn fl-btn-primary" data-action="export-xlsx">Export Leave Year ${state.selectedYear} (.xlsx)</button>
          <button class="fl-btn" data-action="export-json">Export JSON Backup</button>
          <label class="fl-btn" style="cursor:pointer;">
            Import JSON Backup
            <input type="file" accept=".json,application/json" data-import-json style="display:none;"/>
          </label>
          <label class="fl-btn" style="cursor:pointer;">
            Import Legacy Excel (.xlsx)
            <input type="file" accept=".xlsx" data-import-xlsx style="display:none;"/>
          </label>
          <button class="fl-btn" data-action="load-demo">Load Demo Scenario</button>
          <button class="fl-btn fl-btn-danger" data-action="reset-blank">Start Fresh (Blank Template)</button>
        </div>
      </div>

      <!-- Employee Profile & Leave Year Anchor -->
      <div class="fl-grid-2">
        <div class="fl-card">
          <h2 class="fl-card-title" style="margin-bottom:10px;">Employee Profile &amp; Accrual Rules</h2>
          <div class="fl-form-grid">
            <div class="fl-field">
              <label class="fl-label" for="prof-name">Display Name / Label</label>
              <input id="prof-name" class="fl-input" type="text" value="${esc(p.name)}" data-profile-field="name"/>
            </div>
            <div class="fl-field">
              <label class="fl-label" for="prof-scd">Service Computation Date (SCD)</label>
              <input id="prof-scd" class="fl-input" type="date" value="${esc(p.scdDate)}" data-profile-field="scdDate"/>
            </div>
            <div class="fl-field">
              <label class="fl-label" for="prof-cycle">Pay Period Schedule</label>
              <select id="prof-cycle" class="fl-select" data-profile-num="payCycleOffsetDays">
                <option value="0" ${Number(p.payCycleOffsetDays) === 0 ? 'selected' : ''}>OPM Cycle A (Standard)</option>
                <option value="7" ${Number(p.payCycleOffsetDays) === 7 ? 'selected' : ''}>Cycle B (+7d Offset)</option>
              </select>
            </div>
            <div class="fl-field">
              <label class="fl-label" for="prof-cap">Annual Carryover Cap (h)</label>
              <select id="prof-cap" class="fl-select" data-profile-num="annualCarryoverCap">
                <option value="240" ${Number(p.annualCarryoverCap) === 240 ? 'selected' : ''}>240h (CONUS)</option>
                <option value="360" ${Number(p.annualCarryoverCap) === 360 ? 'selected' : ''}>360h (OCONUS)</option>
                <option value="720" ${Number(p.annualCarryoverCap) === 720 ? 'selected' : ''}>720h (SES / SL / ST)</option>
              </select>
            </div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:16px;margin-top:12px;">
            <label class="fl-check"><input type="checkbox" data-profile-bool="sesLeaveOverride" ${p.sesLeaveOverride ? 'checked' : ''}/> SES 8h/PP Accrual Override</label>
            <label class="fl-check"><input type="checkbox" data-profile-bool="showNoActivityWarning" ${p.showNoActivityWarning ? 'checked' : ''}/> Show "No Leave/OT" reminders</label>
          </div>
        </div>

        <div class="fl-card">
          <h2 class="fl-card-title" style="margin-bottom:4px;">Starting LES Balances &amp; Anchor Date</h2>
          <p class="fl-card-sub" style="margin-bottom:10px;">Set once from your LES — every future year rolls over automatically forever.</p>
          <div class="fl-form-grid">
            <div class="fl-field">
              <label class="fl-label" for="anc-date">Anchor Start Date</label>
              <input id="anc-date" class="fl-input" type="date" value="${esc(state.anchorDate)}" data-anchor-date/>
            </div>
            <div class="fl-field"><label class="fl-label">Annual Leave (h)</label><input class="fl-input" type="number" step="0.25" value="${b.annual}" data-start-bal="annual"/></div>
            <div class="fl-field"><label class="fl-label">Sick Leave (h)</label><input class="fl-input" type="number" step="0.25" value="${b.sick}" data-start-bal="sick"/></div>
            <div class="fl-field"><label class="fl-label">Credit Hours (h)</label><input class="fl-input" type="number" step="0.25" value="${b.credit}" data-start-bal="credit"/></div>
            <div class="fl-field"><label class="fl-label">Comp Time (h)</label><input class="fl-input" type="number" step="0.25" value="${b.comp}" data-start-bal="comp"/></div>
            <div class="fl-field"><label class="fl-label">Travel Comp (h)</label><input class="fl-input" type="number" step="0.25" value="${b.travelComp}" data-start-bal="travelComp"/></div>
            <div class="fl-field"><label class="fl-label">Time-Off Award (h)</label><input class="fl-input" type="number" step="0.25" value="${b.timeOffAward}" data-start-bal="timeOffAward"/></div>
            <div class="fl-field"><label class="fl-label">Military Leave (h)</label><input class="fl-input" type="number" step="0.25" value="${b.military}" data-start-bal="military"/></div>
          </div>
          <div class="fl-hint" style="margin-top:8px;">Note: Opening Travel Comp and Time-Off Award balances default to expiring 1 year from the Anchor Start Date unless logged on their original earn dates.</div>
        </div>
      </div>

      <!-- Work Schedule & Shift Diff -->
      <div class="fl-card">
        <h2 class="fl-card-title" style="margin-bottom:10px;">Work Schedule, Start Time &amp; Shift Differential</h2>
        <div class="fl-form-grid">
          <div class="fl-field">
            <label class="fl-label">Schedule Type</label>
            <select class="fl-select" data-profile-field="scheduleType">
              <option value="8" ${p.scheduleType === '8' ? 'selected' : ''}>5×8 Standard (Mon–Fri 8h)</option>
              <option value="9" ${p.scheduleType === '9' ? 'selected' : ''}>5/4/9 Compressed (9h + 8h Fri)</option>
              <option value="10" ${p.scheduleType === '10' ? 'selected' : ''}>4/10 Compressed (Mon–Thu 10h)</option>
              <option value="flex" ${p.scheduleType === 'flex' ? 'selected' : ''}>Custom / Maxiflex</option>
            </select>
          </div>
          ${p.scheduleType === '9' ? `
            <div class="fl-field">
              <label class="fl-label">RDO Friday Off</label>
              <select class="fl-select" data-profile-num="rdoFriday">
                <option value="1" ${Number(p.rdoFriday) === 1 ? 'selected' : ''}>First Friday of PP Off</option>
                <option value="2" ${Number(p.rdoFriday) === 2 ? 'selected' : ''}>Second Friday of PP Off</option>
              </select>
            </div>
          ` : ''}
          <div class="fl-field">
            <label class="fl-label">Normal Start Hour (0–23)</label>
            <input class="fl-input" type="number" min="0" max="23" value="${p.normalStartHour}" data-profile-num="normalStartHour"/>
          </div>
          <div class="fl-field">
            <label class="fl-label">Normal Start Minute</label>
            <input class="fl-input" type="number" min="0" max="59" step="15" value="${p.normalStartMinute}" data-profile-num="normalStartMinute"/>
          </div>
          <div class="fl-field">
            <label class="fl-label">Daily Hours Warning Threshold</label>
            <input class="fl-input" type="number" min="8" max="24" step="0.5" value="${p.hoursWarnThreshold}" data-profile-num="hoursWarnThreshold"/>
          </div>
        </div>
        <div style="margin-top:12px;">
          <label class="fl-check"><input type="checkbox" data-profile-bool="hasScheduledDiff" ${p.hasScheduledDiff ? 'checked' : ''}/> Include Scheduled Night Shift Differential (10%)</label>
        </div>
        ${p.hasScheduledDiff ? `<div class="fl-form-grid" style="margin-top:10px;">${diffInputs}</div>` : ''}
      </div>

      <!-- Civilian Pay, Taxes & TSP -->
      <div class="fl-grid-2">
        <div class="fl-card">
          <div class="fl-card-header" style="margin-bottom:10px;">
            <h2 class="fl-card-title">Civilian Pay &amp; Grade</h2>
            <span class="fl-pill fl-pill-info">${fmtMoney(rates.annualSalary, 0)}/yr · ${fmtMoney(rates.hourlyRate)}/hr</span>
          </div>
          <div class="fl-form-grid">
            <div class="fl-field">
              <label class="fl-label">Pay System</label>
              <select class="fl-select" data-profile-field="paySystem">
                <option value="GS" ${p.paySystem === 'GS' ? 'selected' : ''}>General Schedule (GS)</option>
                <option value="GS_SPECIAL" ${p.paySystem === 'GS_SPECIAL' ? 'selected' : ''}>GS Special Rate Table</option>
                <option value="ACQDEMO" ${p.paySystem === 'ACQDEMO' ? 'selected' : ''}>AcqDemo (NH Band)</option>
                <option value="CUSTOM" ${p.paySystem === 'CUSTOM' ? 'selected' : ''}>Custom Salary / Hourly</option>
              </select>
            </div>
            ${(p.paySystem === 'GS' || p.paySystem === 'GS_SPECIAL') ? `
              <div class="fl-field"><label class="fl-label">Grade</label><select class="fl-select" data-profile-num="grade">${gradeOpts}</select></div>
              <div class="fl-field"><label class="fl-label">Step</label><select class="fl-select" data-profile-num="step">${stepOpts}</select></div>
              <div class="fl-field" style="grid-column:span 2;"><label class="fl-label">OPM Locality Pay Area (58 Official Areas)</label><select class="fl-select" data-profile-field="localityCode">${localityOpts}</select></div>
              <div class="fl-field"><label class="fl-label">Locality % Override (blank=auto)</label><input class="fl-input" type="number" step="0.01" placeholder="Auto" value="${esc(p.customLocalityPct)}" data-profile-field="customLocalityPct"/></div>
              ${p.paySystem === 'GS_SPECIAL' ? `<div class="fl-field"><label class="fl-label">Special Rate Supplement %</label><input class="fl-input" type="number" step="0.1" value="${p.specialRatePct}" data-profile-num="specialRatePct"/></div>` : ''}
            ` : `
              <div class="fl-field"><label class="fl-label">Band / Label</label><input class="fl-input" type="text" value="${esc(p.acqBand)}" data-profile-field="acqBand"/></div>
              <div class="fl-field"><label class="fl-label">Annual Salary ($)</label><input class="fl-input" type="number" step="100" value="${p.customAnnualSalary || ''}" placeholder="Or enter hourly below" data-profile-num="customAnnualSalary"/></div>
              <div class="fl-field"><label class="fl-label">Hourly Rate Override ($/hr)</label><input class="fl-input" type="number" step="0.01" value="${p.customHourlyRate || ''}" data-profile-num="customHourlyRate"/></div>
            `}
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:16px;margin-top:12px;">
            <label class="fl-check"><input type="checkbox" data-profile-bool="flsaNonExempt" ${p.flsaNonExempt ? 'checked' : ''}/> FLSA Non-Exempt (uncapped 1.5× OT)</label>
            <label class="fl-check"><input type="checkbox" data-profile-bool="annualPremiumWaiver" ${p.annualPremiumWaiver ? 'checked' : ''}/> Annual Aggregate Cap Waiver</label>
          </div>
          ${rates.salaryCapped ? `<div class="fl-hint" style="margin-top:8px;color:var(--warning);">Salary capped at EX-IV (${fmtMoney(curRef.ex4Cap, 0)}).</div>` : ''}
        </div>

        <div class="fl-card">
          <h2 class="fl-card-title" style="margin-bottom:10px;">Taxes, TSP, FERS &amp; Deductions</h2>
          <div class="fl-form-grid">
            <div class="fl-field"><label class="fl-label">Federal Tax Effective (%)</label><input class="fl-input" type="number" min="0" max="50" step="0.01" value="${((Number(p.fedTaxRate) || 0) * 100).toFixed(2)}" data-fed-rate-pct/></div>
            <div class="fl-field"><label class="fl-label">Fed Bracket Quick-Fill</label><select class="fl-select" data-fed-preset><option value="">Custom (${((Number(p.fedTaxRate) || 0) * 100).toFixed(2)}%)</option>${fedOpts}</select></div>
            <div class="fl-field"><label class="fl-label">State Tax Preset</label><select class="fl-select" data-state-preset>${stateOpts}</select></div>
            <div class="fl-field"><label class="fl-label">State Tax Rate (%)</label><input class="fl-input" type="number" min="0" max="20" step="0.01" value="${((Number(p.stateTaxRate) || 0) * 100).toFixed(2)}" data-state-rate-pct/></div>
            <div class="fl-field">
              <label class="fl-label">TSP Contribution Mode</label>
              <select class="fl-select" data-profile-field="tspMode">
                <option value="dollars" ${p.tspMode === 'dollars' ? 'selected' : ''}>Whole Dollars ($ / PP)</option>
                <option value="percent" ${p.tspMode !== 'dollars' ? 'selected' : ''}>Percentage (% of Base)</option>
              </select>
            </div>
            <div class="fl-field">
              <label class="fl-label">TSP Pay Dates / Year</label>
              <select class="fl-select" data-profile-num="tspPayDatesPerYear">
                <option value="26" ${Number(p.tspPayDatesPerYear) !== 27 ? 'selected' : ''}>26 (Standard)</option>
                <option value="27" ${Number(p.tspPayDatesPerYear) === 27 ? 'selected' : ''}>27 (Leap Year)</option>
              </select>
            </div>
            ${p.tspMode === 'dollars' ? `
              <div class="fl-field"><label class="fl-label">Traditional TSP ($ / PP)</label><input class="fl-input" type="number" min="0" step="1" value="${Math.round(Number(p.tspTradDollars) || 0)}" data-profile-int="tspTradDollars"/></div>
              <div class="fl-field"><label class="fl-label">Roth TSP ($ / PP)</label><input class="fl-input" type="number" min="0" step="1" value="${Math.round(Number(p.tspRothDollars) || 0)}" data-profile-int="tspRothDollars"/></div>
            ` : `
              <div class="fl-field"><label class="fl-label">Traditional TSP (%)</label><input class="fl-input" type="number" min="0" max="100" step="0.5" value="${((Number(p.tspTradPct) || 0) * 100).toFixed(1)}" data-pct-field="tspTradPct"/></div>
              <div class="fl-field"><label class="fl-label">Roth TSP (%)</label><input class="fl-input" type="number" min="0" max="100" step="0.5" value="${((Number(p.tspRothPct) || 0) * 100).toFixed(1)}" data-pct-field="tspRothPct"/></div>
            `}
            <div class="fl-field">
              <label class="fl-label">TSP Age Tier</label>
              <select class="fl-select" data-profile-field="tspAgeGroup">
                <option value="under50" ${p.tspAgeGroup === 'under50' ? 'selected' : ''}>Under 50 (Standard)</option>
                <option value="50plus" ${p.tspAgeGroup === '50plus' ? 'selected' : ''}>Age 50–59 / 64+ (Catch-Up)</option>
                <option value="60to63" ${p.tspAgeGroup === '60to63' ? 'selected' : ''}>Age 60–63 (Super Catch-Up)</option>
              </select>
            </div>
            <div class="fl-field">
              <label class="fl-label">FERS Rate Override</label>
              <select class="fl-select" data-fers-override>
                <option value="" ${p.fersRateOverride === null ? 'selected' : ''}>Auto from SCD (${fmtPct(inferredFers * 100, 1)})</option>
                <option value="0.008" ${p.fersRateOverride === 0.008 ? 'selected' : ''}>0.8% (FERS pre-2013)</option>
                <option value="0.031" ${p.fersRateOverride === 0.031 ? 'selected' : ''}>3.1% (FERS-RAE 2013)</option>
                <option value="0.044" ${p.fersRateOverride === 0.044 ? 'selected' : ''}>4.4% (FERS-FRAE 2014+)</option>
              </select>
            </div>
            <div class="fl-field"><label class="fl-label">Insurance / Pre-Tax ($/PP)</label><input class="fl-input" type="number" min="0" step="0.01" value="${p.insuranceBiweekly}" data-profile-num="insuranceBiweekly"/></div>
            <div class="fl-field"><label class="fl-label">TSP Loan / Post-Tax ($/PP)</label><input class="fl-input" type="number" min="0" step="0.01" value="${p.tspLoanBiweekly || 0}" data-profile-num="tspLoanBiweekly"/></div>
            <div class="fl-field"><label class="fl-label">Allotments / PP ($)</label><input class="fl-input" type="number" min="0" step="0.01" value="${p.allotmentsBiweekly}" data-profile-num="allotmentsBiweekly"/></div>
          </div>
          <div class="fl-hint" style="margin-top:10px;padding-top:8px;border-top:1px solid var(--card-border);">
            Combined TSP: <strong>${fmtMoney(tspPreview.desired.total, 0)}/PP</strong> (≈${fmtPct(tspPreview.desired.equivPct * 100, 2)} of base) ·
            ${state.selectedYear} Limit <strong>${fmtMoney(tspMaxLimit, 0)}</strong> ·
            Safe max <strong>${fmtMoney(tspPreview.safeMaxWholeDollarsPerPp, 0)}/PP</strong> across ${tspPayDates} pay dates (${tspPreview.earlyCapWarning ? `<span style="color:var(--warning);font-weight:600;">loses ~${fmtMoney(tspPreview.lostMatchDueToEarlyCap)} match</span>` : '<span style="color:var(--success);font-weight:600;">$0 lost match</span>'}).
          </div>
        </div>
      </div>

      <!-- Guard/Reserve Profile -->
      <div class="fl-card">
        <div class="fl-card-header" style="margin-bottom:10px;">
          <h2 class="fl-card-title">National Guard / Reserve Profile</h2>
          <label class="fl-check"><input type="checkbox" data-profile-bool="milEnabled" ${p.milEnabled ? 'checked' : ''}/> Enable Military Leave &amp; Dual-Status Pay</label>
        </div>
        ${p.milEnabled ? `
          <div class="fl-form-grid">
            <div class="fl-field"><label class="fl-label">Military Pay Grade</label><select class="fl-select" data-profile-field="milGrade">${milGradeOpts}</select></div>
            <div class="fl-field"><label class="fl-label">Military Years of Service</label><input class="fl-input" type="number" min="0" max="40" step="1" value="${p.milYos}" data-profile-num="milYos"/></div>
            <div class="fl-field"><label class="fl-label">Monthly BAH ($)</label><input class="fl-input" type="number" min="0" step="10" value="${p.milMonthlyBah}" data-profile-num="milMonthlyBah"/></div>
            <div class="fl-field" style="justify-content:flex-end;">
              <label class="fl-check" style="padding:7px 0;"><input type="checkbox" data-profile-bool="atWaived" ${p.atWaived ? 'checked' : ''}/> Annual Tour (20d / 160h) Waived This FY</label>
            </div>
          </div>
        ` : '<div class="fl-hint">Toggle on to track Military Leave (Oct 1 +160h FY rollover per FY2025 NDAA), AT/ADOS/RMP orders, and deployment planning.</div>'}
      </div>

      <!-- Multi-Year Reference Table Manager -->
      <div class="fl-card">
        <div class="fl-card-header">
          <div>
            <h2 class="fl-card-title">Year-Versioned OPM / DFAS / IRS Reference Tables</h2>
            <p class="fl-card-sub">Spin up future years with annual COLA % and updated TSP limits without altering historical pay calculations.</p>
          </div>
        </div>
        <div class="fl-table-wrap" style="margin-bottom:14px;">
          <table class="fl-table">
            <thead>
              <tr>
                <th>Year</th>
                <th class="num">GS Adj vs 2026</th>
                <th class="num">Mil Adj vs 2026</th>
                <th class="num">EX-IV Cap</th>
                <th class="num">TSP Limit</th>
                <th class="num">Catch-Up 50+</th>
                <th class="num">Super 60–63</th>
                <th class="num">Enl BAS/mo</th>
              </tr>
            </thead>
            <tbody>${refRows}</tbody>
          </table>
        </div>
        <div class="fl-form-grid" style="align-items:end;">
          <div class="fl-field"><label class="fl-label">New Year</label><input id="clone-yr" class="fl-input" type="number" min="2018" max="2060" value="${nextSuggestedYear}"/></div>
          <div class="fl-field"><label class="fl-label">GS COLA (%)</label><input id="clone-gs" class="fl-input" type="number" step="0.1" value="2.0"/></div>
          <div class="fl-field"><label class="fl-label">Military COLA (%)</label><input id="clone-mil" class="fl-input" type="number" step="0.1" value="3.0"/></div>
          <div class="fl-field"><label class="fl-label">IRS TSP Limit ($)</label><input id="clone-tsp" class="fl-input" type="number" step="500" value="${curRef.tspElectiveLimit + 500}"/></div>
          <div><button class="fl-btn fl-btn-primary" style="width:100%;" data-action="clone-ref-year">+ Add / Update Year</button></div>
        </div>
      </div>
    </div>
  `;
}
