// Theme-Aware Responsive SVG Charts (>=12px labels, semantic CSS tokens only)

import { fmtHrs, fmtMoney, esc } from './helpers.js';
import { formatDateShort } from '../engine/dates.js';

// 1. Annual Leave Trajectory Chart across 26/27 Pay Periods
export function renderAnnualLeaveChart(sim, todayDate) {
  const pps = sim.payPeriods;
  if (!pps.length) {
    return '<div class="fl-hint">No pay periods in range (year precedes anchor date).</div>';
  }
  const cap = sim.yearSummary.carryoverCap;
  const startBal = sim.yearSummary.startBalances.annual;

  const points = [{ label: 'Start', date: sim.yearBounds.startDate, val: startBal }];
  for (const pp of pps) {
    const val = pp.isLastPP ? pp.endAnnual + pp.forfeitedAnnual : pp.endAnnual;
    points.push({ label: `PP${pp.ppNumber}`, ppNumber: pp.ppNumber, date: pp.endDate, val: Math.max(0, val), endCarried: pp.endAnnual, forfeited: pp.forfeitedAnnual });
  }

  const W = 760, H = 268;
  const padL = 48, padR = 20, padT = 28, padB = 36;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxValRaw = Math.max(cap * 1.15, ...points.map((p) => p.val), 100);
  const yMax = Math.ceil(maxValRaw / 40) * 40;

  const xOf = (i) => padL + (i / Math.max(1, points.length - 1)) * plotW;
  const yOf = (v) => padT + plotH - (Math.max(0, v) / yMax) * plotH;

  const capY = yOf(cap);
  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(p.val).toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${xOf(points.length - 1).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${xOf(0).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  // Horizontal grid lines
  let yTicks = '';
  const step = yMax <= 280 ? 40 : 80;
  for (let v = 0; v <= yMax; v += step) {
    const y = yOf(v);
    yTicks += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="var(--card-border)" stroke-width="1"/>`;
    yTicks += `<text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="12" fill="var(--muted-foreground)">${v}h</text>`;
  }

  // X-axis labels every 4 PPs
  let xTicks = '';
  for (let i = 0; i < points.length; i++) {
    if (i === 0 || i === points.length - 1 || i % 4 === 0) {
      xTicks += `<text x="${xOf(i).toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="12" fill="var(--muted-foreground)">${points[i].label}</text>`;
    }
  }

  // Use-or-Lose deadline vertical line
  const dlDate = sim.yearBounds.useOrLoseDeadline;
  let dlIdx = -1;
  for (let i = 1; i < points.length; i++) {
    if (points[i].date >= dlDate) { dlIdx = i; break; }
  }
  const dlMarkup = dlIdx > 0
    ? `<line x1="${xOf(dlIdx).toFixed(1)}" y1="${padT}" x2="${xOf(dlIdx).toFixed(1)}" y2="${padT + plotH}" stroke="var(--warning)" stroke-width="1.5" stroke-dasharray="4 4"/>
       <text x="${Math.min(W - padR - 2, xOf(dlIdx) + 4).toFixed(1)}" y="16" text-anchor="end" font-size="12" font-weight="600" fill="var(--warning)">UoL Deadline: ${formatDateShort(dlDate)}</text>`
    : '';

  // Today marker
  let todayMarkup = '';
  if (todayDate >= sim.yearBounds.startDate && todayDate <= sim.yearBounds.endDate) {
    let tIdx = points.findIndex((p, i) => i > 0 && p.date >= todayDate);
    if (tIdx > 0) {
      const tx = xOf(tIdx);
      const ty = yOf(points[tIdx].val);
      todayMarkup = `<line x1="${tx.toFixed(1)}" y1="${padT}" x2="${tx.toFixed(1)}" y2="${padT + plotH}" stroke="var(--accent)" stroke-width="1.5"/>
        <circle cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="5" fill="var(--accent)" stroke="var(--card)" stroke-width="2"/>`;
    }
  }

  // Interactive point dots
  let dots = '';
  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    const above = p.val > cap;
    const fill = above ? 'var(--error)' : 'var(--chart-1)';
    dots += `<circle cx="${xOf(i).toFixed(1)}" cy="${yOf(p.val).toFixed(1)}" r="3.5" fill="${fill}" opacity="0.9">
      <title>${esc(p.label)} (${p.date}): ${fmtHrs(p.val)}h${p.forfeited > 0 ? ` — ${fmtHrs(p.forfeited)}h forfeited` : ''}</title>
    </circle>`;
  }

  const riskZoneHeight = Math.max(0, capY - padT);

  const earlyAboveOrNearCap = points.slice(0, 8).some((p) => Math.abs(yOf(p.val) - capY) < 18 || p.val > cap);
  const capLabelY = earlyAboveOrNearCap ? Math.min(padT + plotH - 6, capY + 16) : Math.max(padT + 12, capY - 6);

  return `
    <svg viewBox="0 0 ${W} ${H}" class="w-full" style="width:100%;height:auto;display:block;" role="img" aria-label="Annual leave balance trajectory across pay periods">
      <defs>
        <linearGradient id="flAlGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--chart-1)" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="var(--chart-1)" stop-opacity="0.02"/>
        </linearGradient>
      </defs>
      ${riskZoneHeight > 0 ? `<rect x="${padL}" y="${padT}" width="${plotW}" height="${riskZoneHeight.toFixed(1)}" fill="var(--error)" opacity="0.07"/>` : ''}
      ${yTicks}
      <line x1="${padL}" y1="${capY.toFixed(1)}" x2="${W - padR}" y2="${capY.toFixed(1)}" stroke="var(--error)" stroke-width="1.5" stroke-dasharray="6 4"/>
      <text x="${padL + 6}" y="${capLabelY.toFixed(1)}" font-size="12" font-weight="600" fill="var(--error)" stroke="var(--card)" stroke-width="4" stroke-linejoin="round" style="paint-order:stroke fill;">${cap}h Carryover Cap</text>
      ${dlMarkup}
      <path d="${areaPath}" fill="url(#flAlGrad)"/>
      <path d="${linePath}" fill="none" stroke="var(--chart-1)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
      ${todayMarkup}
      ${dots}
      ${xTicks}
    </svg>
    <div style="display:flex;flex-wrap:wrap;gap:14px;font-size:12px;color:var(--muted-foreground);margin-top:6px;">
      <span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:12px;height:3px;background:var(--chart-1);display:inline-block;border-radius:2px;"></span>Projected Annual Leave</span>
      <span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:12px;height:2px;border-top:2px dashed var(--error);display:inline-block;"></span>${cap}h Cap (Use-or-Lose Zone Above)</span>
      <span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:10px;height:10px;border-radius:999px;background:var(--accent);display:inline-block;"></span>Active / Today PP</span>
    </div>
  `;
}

// 2. Current vs. Previous Pay Period Earnings Grouped Bar Chart
export function renderPpCompareChart(evalPp) {
  const cur = evalPp.current;
  const prev = evalPp.previous;
  const cats = [
    { label: 'Scheduled', c: cur.pay.scheduledGross, p: prev.pay.scheduledGross },
    { label: 'OT + Diff OT', c: cur.pay.otPay + cur.pay.diffOtPay, p: prev.pay.otPay + prev.pay.diffOtPay },
    { label: 'Comp Val', c: cur.pay.compValue + cur.pay.diffCompValue, p: prev.pay.compValue + prev.pay.diffCompValue },
    { label: 'Mil Pay', c: cur.pay.milBasePay + cur.pay.milBahBas, p: prev.pay.milBasePay + prev.pay.milBahBas },
    { label: 'Take Home', c: cur.netTakeHome, p: prev.netTakeHome }
  ];

  const W = 680, H = 240;
  const padL = 62, padR = 16, padT = 18, padB = 38;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const maxV = Math.max(500, ...cats.flatMap((k) => [k.c, k.p])) * 1.12;
  const yOf = (v) => padT + plotH - (Math.max(0, v) / maxV) * plotH;

  let grid = '';
  for (let i = 0; i <= 4; i++) {
    const v = (maxV / 4) * i;
    const y = yOf(v);
    grid += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="var(--card-border)" stroke-width="1"/>`;
    grid += `<text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="12" fill="var(--muted-foreground)">$${Math.round(v).toLocaleString()}</text>`;
  }

  const slotW = plotW / cats.length;
  const barW = Math.min(34, slotW * 0.3);
  let bars = '';
  cats.forEach((cat, idx) => {
    const cx = padL + slotW * idx + slotW / 2;
    const hC = Math.max(0, padT + plotH - yOf(cat.c));
    const hP = Math.max(0, padT + plotH - yOf(cat.p));
    bars += `<rect x="${(cx - barW - 2).toFixed(1)}" y="${yOf(cat.c).toFixed(1)}" width="${barW.toFixed(1)}" height="${hC.toFixed(1)}" rx="3" fill="var(--chart-1)">
      <title>Current PP${cur.pp.ppNumber} ${cat.label}: ${fmtMoney(cat.c)}</title>
    </rect>`;
    bars += `<rect x="${(cx + 2).toFixed(1)}" y="${yOf(cat.p).toFixed(1)}" width="${barW.toFixed(1)}" height="${hP.toFixed(1)}" rx="3" fill="var(--chart-6)" opacity="0.72">
      <title>Previous PP${prev.pp.ppNumber} ${cat.label}: ${fmtMoney(cat.p)}</title>
    </rect>`;
    bars += `<text x="${cx.toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="12" fill="var(--foreground)">${esc(cat.label)}</text>`;
  });

  return `
    <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" role="img" aria-label="Current vs previous pay period earnings chart">
      ${grid}
      ${bars}
    </svg>
    <div style="display:flex;flex-wrap:wrap;gap:14px;font-size:12px;color:var(--muted-foreground);margin-top:6px;">
      <span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:11px;height:11px;border-radius:2px;background:var(--chart-1);display:inline-block;"></span>Current (PP${cur.pp.ppNumber})</span>
      <span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:11px;height:11px;border-radius:2px;background:var(--chart-6);opacity:0.72;display:inline-block;"></span>Previous (PP${prev.pp.ppNumber})</span>
    </div>
  `;
}

// 3. Deployment Leave Coverage Stacked Horizontal Bar
export function renderCoverageStackedBar(result) {
  const req = Math.max(1, result.calendar.requiredHours);
  const c = result.coverage;
  const segs = [
    { label: 'Military', val: c.milUsed, color: 'var(--chart-3)' },
    { label: 'Bush/Admin', val: c.bushUsed, color: 'var(--chart-2)' },
    { label: 'TOA', val: c.toaUsed, color: 'var(--chart-4)' },
    { label: 'Comp/TComp', val: c.compUsed + c.tCompUsed, color: 'var(--accent)' },
    { label: 'Credit', val: c.creditUsed, color: 'var(--chart-6)' },
    { label: 'Annual', val: c.annualUsed, color: 'var(--chart-1)' },
    { label: 'LWOP Shortfall', val: c.lwopShortfall, color: 'var(--error)' }
  ].filter((s) => s.val > 0.01);

  const W = 680, H = 56;
  let x = 0;
  let rects = '';
  for (const s of segs) {
    const w = (s.val / req) * W;
    rects += `<rect x="${x.toFixed(1)}" y="10" width="${Math.max(2, w).toFixed(1)}" height="28" fill="${s.color}">
      <title>${s.label}: ${fmtHrs(s.val)}h (${((s.val / req) * 100).toFixed(1)}%)</title>
    </rect>`;
    x += w;
  }

  const legend = segs.map((s) =>
    `<span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:10px;height:10px;border-radius:2px;background:${s.color};display:inline-block;"></span>${esc(s.label)}: <strong>${fmtHrs(s.val)}h</strong></span>`
  ).join('');

  return `
    <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" role="img" aria-label="Deployment leave coverage breakdown">
      <rect x="0" y="10" width="${W}" height="28" rx="6" fill="var(--secondary)"/>
      <clipPath id="flCovClip"><rect x="0" y="10" width="${W}" height="28" rx="6"/></clipPath>
      <g clip-path="url(#flCovClip)">${rects}</g>
      <text x="0" y="52" font-size="12" fill="var(--muted-foreground)">0h</text>
      <text x="${W}" y="52" text-anchor="end" font-size="12" fill="var(--muted-foreground)">${fmtHrs(req)}h Required</text>
    </svg>
    <div style="display:flex;flex-wrap:wrap;gap:12px;font-size:12px;color:var(--foreground);margin-top:8px;">
      ${legend || '<span class="fl-hint">No hours required.</span>'}
    </div>
  `;
}
