import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';

import {
  getLeaveYearBounds, getFederalHolidays, getDayScheduleInfo,
  getPayPeriodForDate, addDays
} from '../src/engine/dates.js';
import {
  DEFAULT_REFERENCE_YEARS, computePayRates, cloneReferenceYear,
  getMilitaryDailyRates, getLocalityPct, round2
} from '../src/engine/payTables.js';
import { simulateLedger } from '../src/engine/ledger.js';
import { evaluatePayPeriod, evaluateAnnualPayAndTsp, computeFersTspMatch, buildTspYearSchedule } from '../src/engine/paycheck.js';
import { evaluateDeployment } from '../src/engine/deployment.js';
import { exportLeaveYearToXlsx, importLegacyXlsx, unzipArchive, buildZip } from '../src/engine/xlsx.js';
import { createBlankProfile, createDefaultState, createDemoState } from '../src/engine/state.js';

const nodeInflateRaw = (buf) => zlib.inflateRawSync(buf);

function makeSyntheticLegacyXlsx() {
  const wbXml = `<?xml version="1.0" encoding="UTF-8"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Setup" sheetId="1" r:id="rId1"/>
    <sheet name="Credit-Comp-Annual-OT" sheetId="2" r:id="rId2"/>
    <sheet name="Sick-Mil-Bonus" sheetId="3" r:id="rId3"/>
    <sheet name="PP Planner" sheetId="4" r:id="rId4"/>
  </sheets>
</workbook>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet4.xml"/>
</Relationships>`;

  const sheetXml = (rows) => `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`;

  const setupXml = sheetXml(`
    <row r="8"><c r="C8"><v>12</v></c><c r="D8"><v>3</v></c><c r="F8"><v>42078</v></c><c r="G8"><v>9</v></c><c r="I8" t="inlineStr"><is><t>Second</t></is></c></row>
    <row r="9"><c r="G9"><v>14</v></c></row>
    <row r="10"><c r="C10"><v>6</v></c><c r="D10"><v>12</v></c></row>
    <row r="11"><c r="C11" t="inlineStr"><is><t>Enlisted</t></is></c><c r="G11"><v>1</v></c></row>
    <row r="12"><c r="D12"><v>7</v></c><c r="G12"><v>0.22</v></c></row>
    <row r="13"><c r="D13"><v>30</v></c><c r="G13"><v>0</v></c></row>
  `);

  const mainXml = sheetXml(`
    <row r="2"><c r="A2"><v>43835</v></c><c r="M2"><v>130</v></c></row>
    <row r="3"><c r="A3"><v>43845</v></c><c r="K3"><v>8</v></c></row>
  `);

  const sickXml = sheetXml(`
    <row r="2"><c r="A2"><v>43835</v></c><c r="D2"><v>210</v></c><c r="K2"><v>160</v></c></row>
    <row r="3"><c r="A3"><v>44105</v></c><c r="I3"><v>120</v></c></row>
  `);

  const ppXml = sheetXml(`
    <row r="2"><c r="O2"><v>100</v></c><c r="P2"><v>0.05</v></c><c r="Q2"><v>180</v></c></row>
  `);

  return buildZip([
    { name: 'xl/workbook.xml', content: wbXml },
    { name: 'xl/_rels/workbook.xml.rels', content: relsXml },
    { name: 'xl/worksheets/sheet1.xml', content: setupXml },
    { name: 'xl/worksheets/sheet2.xml', content: mainXml },
    { name: 'xl/worksheets/sheet3.xml', content: sickXml },
    { name: 'xl/worksheets/sheet4.xml', content: ppXml }
  ]);
}

test('OPM Leave Year boundaries match official 2018-2034 schedule including 27-PP years', () => {
  const ly2023 = getLeaveYearBounds(2023, 0);
  assert.equal(ly2023.startDate, '2023-01-01');
  assert.equal(ly2023.endDate, '2024-01-13');
  assert.equal(ly2023.numPayPeriods, 27);

  const ly2025 = getLeaveYearBounds(2025, 0);
  assert.equal(ly2025.startDate, '2025-01-12');
  assert.equal(ly2025.endDate, '2026-01-10');
  assert.equal(ly2025.numPayPeriods, 26);

  const ly2026 = getLeaveYearBounds(2026, 0);
  assert.equal(ly2026.startDate, '2026-01-11');
  assert.equal(ly2026.endDate, '2027-01-09');
  assert.equal(ly2026.numPayPeriods, 26);
  assert.equal(ly2026.useOrLoseDeadline, '2026-11-28');

  const ly2027 = getLeaveYearBounds(2027, 0);
  assert.equal(ly2027.startDate, '2027-01-10');
  assert.equal(ly2027.endDate, '2028-01-08');
  assert.equal(ly2027.numPayPeriods, 26);
  assert.equal(ly2027.useOrLoseDeadline, '2027-11-27');

  const ly2034 = getLeaveYearBounds(2034, 0);
  assert.equal(ly2034.numPayPeriods, 27);
});

test('Federal holidays include all 11 holidays, observed rules, Dec 31 NYD, and RDO in-lieu-of', () => {
  const h2027 = getFederalHolidays(2027);
  // 2027: Juneteenth Sat Jun 19 -> Fri Jun 18; July 4 Sun -> Mon Jul 5; Christmas Sat Dec 25 -> Fri Dec 24
  assert.ok(h2027.has('2027-01-01'));
  assert.ok(h2027.has('2027-06-18'));
  assert.ok(h2027.has('2027-07-05'));
  assert.ok(h2027.has('2027-12-24'));
  assert.ok(h2027.has('2027-12-31')); // Jan 1, 2028 falls on Saturday -> observed Fri Dec 31, 2027
  assert.equal(h2027.size, 12);

  // 2021: Jan 1 2022 was Saturday -> observed Fri Dec 31, 2021
  const h2021 = getFederalHolidays(2021);
  assert.ok(h2021.has('2021-12-31'));

  // 2019: Juneteenth not yet a federal holiday
  const h2019 = getFederalHolidays(2019);
  assert.equal(h2019.size, 10);

  // RDO in-lieu-of: 2027-12-24 (Fri) — if 2027-12-24 is employee's RDO Friday, Thu 2027-12-23 gets in-lieu-of holiday
  const ppInfo = getPayPeriodForDate('2027-12-24', 0);
  const friIdx = ppInfo.dayIndex === 5 ? 1 : 2;
  const profile = { ...createBlankProfile(), scheduleType: '9', rdoFriday: friIdx };
  const thuInfo = getDayScheduleInfo('2027-12-23', profile, h2027, 0);
  assert.equal(thuInfo.isHoliday, true);
  assert.equal(thuInfo.isInLieuOfHoliday, true);
});

test('SCD tier upgrades mid-year and 6h tier accrues 10h on last full PP of calendar year (160h in 26-PP, 166h in 27-PP)', () => {
  // 26-PP year 2026 in 6h tier -> exact 160h annual leave earned (10h on PP25 ending 2026-12-26, 6h on PP26)
  const st26 = {
    anchorDate: '2026-01-11',
    profile: { ...createBlankProfile(), scdDate: '2020-06-01', annualCarryoverCap: 240, milEnabled: false },
    startingBalances: { annual: 0, sick: 0, credit: 0, comp: 0, travelComp: 0, timeOffAward: 0, military: 0 },
    entries: {},
    referenceYears: DEFAULT_REFERENCE_YEARS
  };
  const sim26 = simulateLedger(st26, 2026);
  assert.equal(sim26.yearSummary.annualEarnedTotal, 160);
  assert.equal(sim26.payPeriods[24].endDate, '2026-12-26');
  assert.equal(sim26.payPeriods[24].annualEarned, 10);
  assert.equal(sim26.payPeriods[25].annualEarned, 6);

  // 27-PP year 2023 in 6h tier -> exact 166h annual leave earned
  const st27 = { ...st26, anchorDate: '2023-01-01', profile: { ...st26.profile, scdDate: '2015-01-01' } };
  const sim27 = simulateLedger(st27, 2023);
  assert.equal(sim27.yearSummary.annualEarnedTotal, 166);

  // Mid-year 15-year upgrade: SCD 2012-06-10 crosses 15 yrs in June 2027 -> bumps 6h -> 8h automatically
  const stUp = { ...st26, anchorDate: '2027-01-10', profile: { ...st26.profile, scdDate: '2012-06-10' } };
  const simUp = simulateLedger(stUp, 2027);
  const upgrades = simUp.auditEvents.filter((e) => e.type === 'TIER_UPGRADE');
  assert.equal(upgrades.length, 1);
  assert.equal(upgrades[0].amount, 8);
  assert.ok(simUp.yearSummary.annualEarnedTotal > 160 && simUp.yearSummary.annualEarnedTotal < 208);
});

test('80h LWOP accrual reduction rule reduces 1 PP AL and 4h SL per 80h block', () => {
  const st = {
    anchorDate: '2026-01-11',
    profile: { ...createBlankProfile(), scdDate: '2020-01-01', milEnabled: false },
    startingBalances: { annual: 0, sick: 0, credit: 0, comp: 0, travelComp: 0, timeOffAward: 0, military: 0 },
    entries: {
      '2026-01-12': { lwopHours: 40 },
      '2026-01-19': { lwopHours: 40 }, // hits 80h inside PP 1 -> loses 6h AL and 4h SL
      '2026-02-02': { lwopHours: 40 },
      '2026-02-09': { lwopHours: 40 }  // hits 160h -> loses another 6h AL and 4h SL
    },
    referenceYears: DEFAULT_REFERENCE_YEARS
  };
  const sim = simulateLedger(st, 2026);
  assert.equal(sim.yearSummary.annualEarnedTotal, 148); // 160 - 12
  assert.equal(sim.yearSummary.sickEarnedTotal, 96);    // 104 - 8
});

test('Use-or-Lose 240h rollover forfeits excess at LY end and carries 240h into next LY', () => {
  const st = {
    anchorDate: '2026-01-11',
    profile: { ...createBlankProfile(), scdDate: '2020-01-01', annualCarryoverCap: 240, milEnabled: false },
    startingBalances: { annual: 200, sick: 100, credit: 0, comp: 0, travelComp: 0, timeOffAward: 0, military: 0 },
    entries: {},
    referenceYears: DEFAULT_REFERENCE_YEARS
  };
  const sim26 = simulateLedger(st, 2026);
  assert.equal(sim26.yearSummary.annualForfeitedTotal, 120); // 200 + 160 - 240
  assert.equal(sim26.yearSummary.endBalances.annual, 240);

  const sim27 = simulateLedger(st, 2027);
  assert.equal(sim27.yearSummary.startBalances.annual, 240);
  assert.equal(sim27.yearSummary.annualForfeitedTotal, 160);
});

test('Credit 24h cap, Comp/TComp/TOA FIFO expiration, and Oct 1 Military Leave rollover', () => {
  const st = {
    anchorDate: '2026-01-11',
    profile: { ...createBlankProfile(), scdDate: '2020-01-01', milEnabled: true },
    startingBalances: { annual: 0, sick: 0, credit: 22, comp: 0, travelComp: 0, timeOffAward: 0, military: 180 },
    entries: {
      '2026-01-14': { creditEarned: 6, compEarned: 4, tCompEarned: 6, timeOffAward: 8 },
      '2026-02-10': { compUsed: 2 } // consumes 2h of Jan 14 comp lot -> 2h remains to expire Jan 13, 2027
    },
    referenceYears: DEFAULT_REFERENCE_YEARS
  };
  const sim26 = simulateLedger(st, 2026);
  // Credit 22 + 6 = 28 -> capped at 24 (-4h forfeited)
  assert.equal(sim26.yearSummary.creditForfeitedTotal, 4);
  assert.equal(sim26.yearSummary.endBalances.credit, 24);
  // FY2025 NDAA Sec. 1109: Military 180 on Sep 30, 2026 -> capped to 160 (-20h forfeited), then +160 -> 320h on Oct 1
  const oct1 = sim26.dayMap.get('2026-10-01');
  assert.equal(oct1.milForfeited, 20);
  assert.equal(oct1.milAdded, 160);
  assert.equal(oct1.military, 320);

  // Pre-FY2025 historical accuracy: 2023-10-01 still uses 120h grant & carryover cap
  const st23 = { ...st, anchorDate: '2023-01-01', startingBalances: { ...st.startingBalances, military: 180 } };
  const sim23 = simulateLedger(st23, 2023);
  const oct1_23 = sim23.dayMap.get('2023-10-01');
  assert.equal(oct1_23.milForfeited, 60);
  assert.equal(oct1_23.milAdded, 120);
  assert.equal(oct1_23.military, 240);

  // Comp lot (2h left) and TComp lot (6h left) expire +364 days (2027-01-13) in LY 2027
  const sim27 = simulateLedger(st, 2027);
  const compExps = sim27.auditEvents.filter((e) => e.type === 'COMP_EXPIRED');
  const tcExps = sim27.auditEvents.filter((e) => e.type === 'TCOMP_EXPIRED');
  assert.equal(compExps.length, 1);
  assert.equal(compExps[0].amount, 2);
  assert.equal(tcExps.length, 1);
  assert.equal(tcExps[0].amount, 6);
});

test('2026 OPM GS/Locality rates, EX-IV cap, FLSA OT cap, Biweekly Cap, and FERS TSP matching', () => {
  const ref26 = DEFAULT_REFERENCE_YEARS[2026];
  // GS-15 Step 10 in SF (46.34%) exceeds EX-IV $197,200 -> must be capped
  const sfProfile = { ...createBlankProfile(), paySystem: 'GS', grade: 15, step: 10, localityCode: 'SF' };
  const sfRates = computePayRates(sfProfile, ref26);
  assert.equal(sfRates.annualSalary, 197200);
  assert.equal(sfRates.salaryCapped, true);

  // GS-13 Step 5 RUS FLSA-exempt OT rate capped at 1.5x GS-10 Step 1 RUS
  const gs13Profile = { ...createBlankProfile(), paySystem: 'GS', grade: 13, step: 5, localityCode: 'RUS', flsaNonExempt: false };
  const gs13Rates = computePayRates(gs13Profile, ref26);
  assert.ok(gs13Rates.otRate < gs13Rates.hourlyRate * 1.5);
  assert.equal(gs13Rates.otRate, Math.max(gs13Rates.hourlyRate, Math.round(gs13Rates.gs10s1Hourly * 1.5 * 100) / 100));
  assert.equal(gs13Rates.otRate, gs13Rates.hourlyRate); // straight-time cap for GS-13 Step 5 RUS

  // Clone 2028 with 2% GS COLA
  const cloned = cloneReferenceYear(DEFAULT_REFERENCE_YEARS, 2027, 2028, { gsColaPct: 2, milColaPct: 3, tspElectiveLimit: 26000 });
  assert.equal(cloned[2028].tspElectiveLimit, 26000);
  assert.ok(cloned[2028].gsScaleFactor > 1.019);

  // Exact FERS TSP match: 5% employee -> 1% auto + 3% + 1% = 5% total
  const m = computeFersTspMatch(1000, 0.05);
  assert.equal(m.auto1, 10);
  assert.equal(m.match, 40);
  assert.equal(m.total, 50);

  // Early-cap match loss detection: contributing 50% hits $24,500 early in year
  const highTspState = createDemoState();
  highTspState.profile = { ...highTspState.profile, paySystem: 'GS', grade: 13, step: 5, tspMode: 'percent', tspTradPct: 0.50, tspRothPct: 0 };
  const sim = simulateLedger(highTspState, 2026);
  const annualPay = evaluateAnnualPayAndTsp(highTspState, sim, 2026);
  assert.equal(annualPay.tsp.earlyCapWarning, true);
  assert.ok(annualPay.tsp.lostMatchDueToEarlyCap > 0);
  assert.ok(annualPay.tsp.capHitPp < 26);

  // Travel Comp & Credit excluded from biweekly pay cap
  const tcState = createDemoState();
  tcState.entries = { '2026-01-12': { tCompEarned: 16, creditEarned: 4 } };
  const tcSim = simulateLedger(tcState, 2026);
  const ppEval = evaluatePayPeriod(tcState, tcSim, 2026, 1);
  assert.equal(ppEval.current.pay.capCountableGross, ppEval.current.pay.scheduledGross);

  // Military rate helper sanity check
  const milRates = getMilitaryDailyRates({ milGrade: 'E-6', milYos: 18, milMonthlyBah: 1800 }, ref26);
  assert.equal(milRates.monthlyBase, 5268);
  assert.equal(milRates.monthlyBas, 476.95);
  assert.equal(getLocalityPct('DCB'), 33.94);
});

test('Deployment Planner exact calendar walk has 0-hour discrepancy vs manual daily sum', () => {
  const state = createDefaultState();
  const sim = simulateLedger(state, 2027);
  const plan = {
    departureDate: '2027-05-03',
    durationValue: 160, // spans Memorial Day, Juneteenth, July 4, Labor Day, AND Oct 1 FY rollover
    durationUnit: 'days',
    includeMilAccrual: true,
    rrDaysOverride: '',
    includeBushLeave: true,
    taxFree: true,
    perDiemDaily: 3.5,
    hostileFireMonthly: 225,
    hardshipMonthly: 150,
    familySep: true
  };
  const res = evaluateDeployment(plan, state, sim);

  // Independently verify required hours by summing every day directly
  let manualHours = 0;
  let cur = res.dates.departureDate;
  while (cur <= res.dates.lastDayInStatus) {
    const info = getDayScheduleInfo(cur, state.profile, null, 0);
    if (!info.isWeekend && !info.isRdo && !info.isHoliday) manualHours += info.scheduledHours;
    cur = addDays(cur, 1);
  }
  assert.equal(res.calendar.requiredHours, manualHours);
  assert.ok(res.calendar.oct1RolloverCount >= 1);
  assert.ok(res.calendar.holidayCount >= 4);
  assert.equal(res.coverage.bushUsed, 40);
});

test('XLSX exporter produces valid 3-sheet ZIP archive parseable cleanly', async () => {
  const state = createDefaultState();
  const sim = simulateLedger(state, 2026);
  const annualPay = evaluateAnnualPayAndTsp(state, sim, 2026);
  const bytes = exportLeaveYearToXlsx(state, sim, annualPay);
  assert.ok(bytes instanceof Uint8Array && bytes.length > 5000);

  const zip = await unzipArchive(bytes.buffer, nodeInflateRaw);
  const names = zip.names();
  assert.ok(names.includes('xl/workbook.xml'));
  assert.ok(names.includes('xl/worksheets/sheet1.xml'));
  assert.ok(names.includes('xl/worksheets/sheet2.xml'));
  assert.ok(names.includes('xl/worksheets/sheet3.xml'));
  const wb = await zip.readText('xl/workbook.xml');
  assert.ok(wb.includes('Summary 2026'));
  assert.ok(wb.includes('Daily Leave Ledger'));
  assert.ok(wb.includes('Pay Periods'));
});

test('Legacy .xlsx importer parses synthetic 4-sheet workbook and skips manual Oct 1 +120h grant', async () => {
  const bytes = makeSyntheticLegacyXlsx();
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const imp = await importLegacyXlsx(ab, nodeInflateRaw);

  assert.equal(imp.profilePatch.scdDate, '2015-03-15');
  assert.equal(imp.profilePatch.grade, 12);
  assert.equal(imp.profilePatch.step, 3);
  assert.equal(imp.profilePatch.scheduleType, '9');
  assert.equal(imp.profilePatch.rdoFriday, 2);
  assert.equal(imp.profilePatch.normalStartHour, 7);
  assert.equal(imp.profilePatch.normalStartMinute, 30);
  assert.equal(imp.profilePatch.milEnabled, true);
  assert.equal(imp.profilePatch.milGrade, 'E-6');
  assert.equal(imp.profilePatch.milYos, 12);
  assert.equal(imp.profilePatch.fedTaxRate, 0.22);
  assert.equal(imp.profilePatch.tspTradPct, 0.05);
  assert.equal(imp.profilePatch.insuranceBiweekly, 180);
  assert.equal(imp.profilePatch.allotmentsBiweekly, 100);
  assert.equal(imp.anchorDate, '2020-01-05');
  assert.equal(imp.startingBalances.annual, 130);
  assert.equal(imp.startingBalances.sick, 210);
  assert.equal(imp.startingBalances.military, 160);
  assert.ok(imp.entries['2020-01-15']?.annualUsed === 8);
  // Manual Oct 1 +120h grants are skipped to avoid double-counting
  assert.ok(!Object.values(imp.entries).some((e) => e.note && e.note.includes('120h')));
});

test('Whole-dollar TSP mode handles 26 vs 27 pay dates, safe max/PP, and early-cap warnings', () => {
  const baseProf = { ...createBlankProfile(), tspMode: 'dollars', tspTradDollars: 500, tspRothDollars: 481 };
  // 2027: $25,500 across 26 pay dates at $981/PP (25 * 981 + 975 = $25,500) -> $0 lost match
  const sched27 = buildTspYearSchedule(baseProf, 4500, 25500, 26);
  assert.equal(sched27.employeeAnnual, 25500);
  assert.equal(sched27.lostMatchDueToEarlyCap, 0);
  assert.equal(sched27.earlyCapWarning, false);
  assert.equal(sched27.safeMaxWholeDollarsPerPp, 981);
  assert.equal(sched27.schedule[25].total, 975);

  // 2026: $24,500 across 27 pay dates at $943/PP -> caps on PP26, $0 on PP27, loses 4% match ($180)
  const prof26Early = { ...baseProf, tspTradDollars: 400, tspRothDollars: 543 };
  const sched26 = buildTspYearSchedule(prof26Early, 4500, 24500, 27);
  assert.equal(sched26.capHitPp, 26);
  assert.equal(sched26.schedule[25].total, 925);
  assert.equal(sched26.schedule[26].total, 0);
  assert.equal(sched26.earlyCapWarning, true);
  assert.equal(sched26.lostMatchDueToEarlyCap, 180);
  assert.equal(sched26.safeMaxWholeDollarsPerPp, 908);

  // Final PP partial-drop below 5% of base ($125 < $225) triggers earlyCapWarning
  const profPartial = { ...baseProf, tspTradDollars: 500, tspRothDollars: 515 }; // $1,015/PP
  const schedPartial = buildTspYearSchedule(profPartial, 4500, 25500, 26);
  assert.equal(schedPartial.capHitPp, null);
  assert.equal(schedPartial.schedule[25].total, 125);
  assert.equal(schedPartial.earlyCapWarning, true);
  assert.ok(schedPartial.lostMatchDueToEarlyCap > 50);

  // evaluateAnnualPayAndTsp divides by payDatesCount (27) rather than numPPs (26) for pctToMaxTsp
  const st27 = createDefaultState();
  st27.profile = { ...st27.profile, tspPayDatesPerYear: 27 };
  const sim27 = simulateLedger(st27, 2027);
  const annual27 = evaluateAnnualPayAndTsp(st27, sim27, 2027);
  const basePerPp27 = round2(annual27.rates.hourlyRate * 80);
  const expectedPct27 = round2((annual27.tsp.limit / (basePerPp27 * 27)) * 100);
  assert.equal(annual27.tsp.payDatesCount, 27);
  assert.equal(annual27.tsp.safeMaxWholeDollarsPerPp, 945);
  assert.equal(annual27.tsp.perPpToMaxTsp, 944.44);
  assert.equal(annual27.tsp.pctToMaxTsp, expectedPct27);
});

test('AcqDemo multi-year rollover, mid-year tier bump, and paycheck deductions calculate accurately', () => {
  const st = {
    ...createDefaultState(),
    anchorDate: '2026-12-27',
    selectedYear: 2027,
    profile: {
      ...createBlankProfile(),
      paySystem: 'ACQDEMO',
      acqBand: 'NH-03',
      customAnnualSalary: 110000,
      scdDate: '2012-06-10',
      fedTaxRate: 0.18,
      stateCode: 'VA',
      stateTaxRate: 0.04,
      tspMode: 'dollars',
      tspTradDollars: 0,
      tspRothDollars: 0,
      insuranceBiweekly: 0,
      tspLoanBiweekly: 100,
      allotmentsBiweekly: 200
    },
    startingBalances: {
      annual: 234,
      sick: 400,
      credit: 0,
      comp: 0,
      travelComp: 0,
      timeOffAward: 0,
      military: 320
    },
    entries: {}
  };

  // LY 2026 PP26 (2026-12-27..2027-01-09) accrues +6h AL (234->240) and +4h SL (400->404)
  const sim26 = simulateLedger(st, 2026);
  assert.equal(sim26.yearSummary.endBalances.annual, 240);
  assert.equal(sim26.yearSummary.annualForfeitedTotal, 0);
  assert.equal(sim26.yearSummary.endBalances.sick, 404);

  // LY 2027 starts with 240h AL, hits 15-year SCD upgrade in June 2027 (6h->8h/PP), FY27 Mil Leave = 160h
  const sim27 = simulateLedger(st, 2027);
  assert.equal(sim27.yearSummary.startBalances.annual, 240);
  assert.equal(sim27.yearSummary.milAnnualGrant, 160);
  assert.equal(sim27.yearSummary.milUseOrLoseOct1, 160);
  const upgrades = sim27.auditEvents.filter((e) => e.type === 'TIER_UPGRADE');
  assert.equal(upgrades.length, 1);
  assert.equal(upgrades[0].amount, 8);

  // Verify biweekly paycheck deduction math (pre-2013 SCD -> 0.8% FERS)
  const ppEval = evaluatePayPeriod(st, sim27, 2027, 1);
  const d = ppEval.current.deductions;
  const gross = round2(round2(110000 / 2087) * 80);
  const expectedFers = round2(gross * 0.008);
  const expectedOasdi = round2(gross * 0.062);
  const expectedMed = round2(gross * 0.0145);
  const expectedFed = round2(gross * 0.18);
  const expectedState = round2(gross * 0.04);
  const expectedNet = round2(gross - expectedFers - expectedOasdi - expectedMed - expectedFed - expectedState - 100 - 200);
  assert.equal(ppEval.current.pay.civCashGross, gross);
  assert.equal(d.fersDed, expectedFers);
  assert.equal(d.oasdi, expectedOasdi);
  assert.equal(d.medicare, expectedMed);
  assert.equal(d.fedTax, expectedFed);
  assert.equal(d.stateTax, expectedState);
  assert.equal(d.tspLoan, 100);
  assert.equal(d.allotments, 200);
  assert.equal(ppEval.current.netTakeHome, expectedNet);
});
