// Zero-Dependency OOXML (.xlsx) Multi-Sheet Exporter & Legacy Excel Importer
// Uses pure JS ZIP (STORE) + CRC-32 for export and Central-Directory ZIP reader + DecompressionStream for import.

import { addDays, formatIso, parseIso, dayNameShort } from './dates.js';

// ---------- CRC-32 ----------
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const enc = new TextEncoder();
const dec = new TextDecoder('utf-8');

function xmlEsc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(colIdx1) {
  let n = colIdx1;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

// ---------- Minimal ZIP Writer (STORE method 0) ----------
export function buildZip(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = enc.encode(file.name);
    const data = typeof file.content === 'string' ? enc.encode(file.content) : file.content;
    const crc = crc32(data);
    const size = data.length;

    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lfh.set(nameBytes, 30);

    localParts.push(lfh, data);

    const cdh = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdh.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cdh.set(nameBytes, 46);
    centralParts.push(cdh);

    offset += lfh.length + size;
  }

  const cdSize = centralParts.reduce((a, b) => a + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + cdSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let p = 0;
  for (const part of localParts) { out.set(part, p); p += part.length; }
  for (const part of centralParts) { out.set(part, p); p += part.length; }
  out.set(eocd, p);
  return out;
}

// ---------- Worksheet XML Builder ----------
// style indices: 0=default, 1=header(bold navy fill white text), 2=section bold, 3=number 0.00, 4=currency, 5=percent, 6=title
function buildSheetXml(rows, colWidths = []) {
  let xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
  if (colWidths.length) {
    xml += '<cols>' + colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols>';
  }
  xml += '<sheetData>';
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (!row || !row.length) continue;
    xml += `<row r="${r + 1}">`;
    for (let c = 0; c < row.length; c++) {
      const cell = row[c];
      if (cell === null || cell === undefined || cell === '') continue;
      const ref = `${colLetter(c + 1)}${r + 1}`;
      let val = cell;
      let s = 0;
      if (typeof cell === 'object' && cell !== null && 'v' in cell) {
        val = cell.v;
        s = cell.s || 0;
      }
      if (val === null || val === undefined || val === '') continue;
      const sAttr = s ? ` s="${s}"` : '';
      if (typeof val === 'number' && Number.isFinite(val)) {
        xml += `<c r="${ref}"${sAttr}><v>${val}</v></c>`;
      } else {
        xml += `<c r="${ref}" t="inlineStr"${sAttr}><is><t>${xmlEsc(val)}</t></is></c>`;
      }
    }
    xml += '</row>';
  }
  xml += '</sheetData></worksheet>';
  return xml;
}

export function exportLeaveYearToXlsx(state, sim, annualPay) {
  const s = sim.yearSummary;
  const p = state.profile;
  const ly = sim.targetLeaveYear;

  // Sheet 1: Summary
  const summaryRows = [
    [{ v: `FedLeave Planner — Leave Year ${ly} Summary`, s: 6 }],
    [{ v: 'Employee', s: 2 }, p.name || 'Federal Employee', { v: 'SCD Date', s: 2 }, p.scdDate],
    [{ v: 'Leave Year Bounds', s: 2 }, `${s.bounds.startDate} to ${s.bounds.endDate}`, { v: 'Pay Periods', s: 2 }, s.bounds.numPayPeriods],
    [{ v: 'Use-or-Lose Deadline', s: 2 }, s.bounds.useOrLoseDeadline, { v: 'Annual Carryover Cap (h)', s: 2 }, s.carryoverCap],
    [{ v: 'Pay System / Grade', s: 2 }, p.paySystem === 'ACQDEMO' ? p.acqBand || 'NH-03' : `GS-${p.grade} Step ${p.step} (${p.localityCode})`, { v: 'Schedule', s: 2 }, p.scheduleType === '9' ? `5/4/9 (Fri ${p.rdoFriday} off)` : p.scheduleType === '10' ? '4/10' : p.scheduleType === '8' ? '5x8' : 'Flex'],
    [],
    [{ v: 'Leave Balance Summary (Hours)', s: 1 }, { v: 'Year Start', s: 1 }, { v: 'Earned', s: 1 }, { v: 'Used', s: 1 }, { v: 'Forfeited', s: 1 }, { v: 'Year End (Carryover)', s: 1 }],
    ['Annual Leave', { v: s.startBalances.annual, s: 3 }, { v: s.annualEarnedTotal, s: 3 }, { v: s.annualUsedTotal, s: 3 }, { v: s.annualForfeitedTotal, s: 3 }, { v: s.endBalances.annual, s: 3 }],
    ['Sick Leave', { v: s.startBalances.sick, s: 3 }, { v: s.sickEarnedTotal, s: 3 }, { v: s.sickUsedTotal, s: 3 }, { v: 0, s: 3 }, { v: s.endBalances.sick, s: 3 }],
    ['Credit Hours', { v: s.startBalances.credit, s: 3 }, { v: s.creditEarnedTotal, s: 3 }, { v: s.creditUsedTotal, s: 3 }, { v: s.creditForfeitedTotal, s: 3 }, { v: s.endBalances.credit, s: 3 }],
    ['Comp Time', { v: s.startBalances.comp, s: 3 }, { v: s.compEarnedTotal, s: 3 }, { v: s.compUsedTotal, s: 3 }, { v: 0, s: 3 }, { v: s.endBalances.comp, s: 3 }],
    ['Travel Comp', { v: s.startBalances.tComp, s: 3 }, { v: s.tCompEarnedTotal, s: 3 }, { v: s.tCompUsedTotal, s: 3 }, { v: 0, s: 3 }, { v: s.endBalances.tComp, s: 3 }],
    ['Time-Off Awards', { v: s.startBalances.toa, s: 3 }, { v: s.toaEarnedTotal, s: 3 }, { v: s.toaUsedTotal, s: 3 }, { v: 0, s: 3 }, { v: s.endBalances.toa, s: 3 }],
    ['Military Leave', { v: s.startBalances.military, s: 3 }, { v: s.milAnnualGrant ?? 160, s: 3 }, { v: s.milUsedTotal, s: 3 }, { v: 0, s: 3 }, { v: s.endBalances.military, s: 3 }],
    [],
    [{ v: 'Annual Compensation & TSP Projection', s: 1 }, { v: 'Amount', s: 1 }],
    ['Annual Base Salary', { v: annualPay.rates.annualSalary, s: 4 }],
    ['Hourly Rate', { v: annualPay.rates.hourlyRate, s: 4 }],
    ['Biweekly Premium Pay Cap', { v: annualPay.rates.biweeklyPayCap, s: 4 }],
    ['Projected Gross Civilian Pay', { v: annualPay.totalCivGross, s: 4 }],
    ['Overtime & Diff OT Pay', { v: annualPay.otAndDiffPay, s: 4 }],
    ['Monetary Awards', { v: annualPay.awardsPay, s: 4 }],
    ['Military Base Pay (Est.)', { v: annualPay.milBaseAnnual, s: 4 }],
    ['Military BAH/BAS Tax-Free (Est.)', { v: annualPay.milBahBasAnnual, s: 4 }],
    ['Approx. Annual Take-Home', { v: annualPay.approxTakeHome, s: 4 }],
    ['Employee TSP Contributions', { v: annualPay.tsp.employeeAnnual, s: 4 }],
    ['Agency FERS TSP Match (1%+match)', { v: annualPay.tsp.agencyMatchAnnual, s: 4 }],
    ['IRS TSP Limit', { v: annualPay.tsp.limit, s: 4 }],
    ['% to Max TSP', { v: annualPay.tsp.pctToMaxTsp / 100, s: 5 }]
  ];

  // Sheet 2: Daily Leave Ledger
  const dailyRows = [[
    'Date', 'Day', 'PP', 'Holiday/RDO', 'Sched (h)', 'AL Earned', 'AL Used', 'AL Bal',
    'Use/Lose', 'SL Earned', 'SL Used', 'SL Bal', 'Credit +', 'Credit -', 'Credit Bal',
    'Comp +', 'DComp +', 'Comp -', 'Comp Bal', 'TComp +', 'TComp -', 'TComp Bal',
    'TOA +', 'TOA -', 'TOA Bal', 'OT (h)', 'Diff OT (h)', 'OT Pay ($)', 'LWOP (h)',
    'Mil Used', 'Mil Bal', 'AT', 'ADOS', 'RMP', 'Award ($)', 'Start Time', 'Warnings', 'Notes'
  ].map((h) => ({ v: h, s: 1 }))];

  for (const d of sim.yearDays) {
    const e = d.entry;
    const tag = d.sched.isHoliday ? d.sched.holidayName : d.sched.isRdo ? 'RDO' : d.sched.isWeekend ? 'Wknd' : '';
    dailyRows.push([
      d.date,
      dayNameShort(d.date),
      d.ppNumber,
      tag,
      d.sched.effectiveWorkHours,
      d.annualEarned || '',
      e.annualUsed || '',
      { v: d.annual, s: 3 },
      { v: d.useOrLose, s: 3 },
      d.sickEarned || '',
      e.sickUsed || '',
      { v: d.sick, s: 3 },
      e.creditEarned || '',
      e.creditUsed || '',
      { v: d.credit, s: 3 },
      e.compEarned || '',
      e.dCompEarned || '',
      e.compUsed || '',
      { v: d.comp, s: 3 },
      e.tCompEarned || '',
      e.tCompUsed || '',
      { v: d.tComp, s: 3 },
      e.timeOffAward || '',
      e.toaUsed || '',
      { v: d.toa, s: 3 },
      e.otHours || '',
      e.diffOtHours || '',
      d.otPayToday ? { v: d.otPayToday, s: 4 } : '',
      e.lwopHours || '',
      e.milUsed || '',
      { v: d.military, s: 3 },
      e.atDays || '',
      e.adosDays || '',
      e.rmpPeriods || '',
      e.moneyAward ? { v: e.moneyAward, s: 4 } : '',
      d.autoStartTime,
      d.warnings.map((w) => w.label).join('; '),
      e.note || ''
    ]);
  }

  // Sheet 3: Pay Periods Summary
  const ppRows = [[
    'PP', 'Start Date', 'End Date', 'Pay Date', 'AL Earned', 'AL Used', 'End AL',
    'End SL', 'End Credit', 'End Comp', 'End TComp', 'End TOA', 'End Mil',
    'OT (h)', 'Diff OT (h)', 'LWOP (h)', 'Awards ($)', 'AT Days', 'ADOS Days', 'RMP'
  ].map((h) => ({ v: h, s: 1 }))];

  for (const pp of sim.payPeriods) {
    ppRows.push([
      pp.ppNumber, pp.startDate, pp.endDate, pp.paydayDate,
      { v: pp.annualEarned, s: 3 }, { v: pp.annualUsed, s: 3 }, { v: pp.endAnnual, s: 3 },
      { v: pp.endSick, s: 3 }, { v: pp.endCredit, s: 3 }, { v: pp.endComp, s: 3 },
      { v: pp.endTComp, s: 3 }, { v: pp.endToa, s: 3 }, { v: pp.endMil, s: 3 },
      pp.otHours, pp.diffOtHours, pp.lwopHours,
      { v: pp.moneyAward, s: 4 }, pp.atDays, pp.adosDays, pp.rmpPeriods
    ]);
  }

  const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    '</Types>';

  const rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const workbookXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheets>' +
    `<sheet name="Summary ${ly}" sheetId="1" r:id="rId1"/>` +
    '<sheet name="Daily Leave Ledger" sheetId="2" r:id="rId2"/>' +
    '<sheet name="Pay Periods" sheetId="3" r:id="rId3"/>' +
    '</sheets></workbook>';

  const wbRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>' +
    '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>' +
    '<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '</Relationships>';

  const stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="3">' +
    '<numFmt numFmtId="164" formatCode="#,##0.00"/>' +
    '<numFmt numFmtId="165" formatCode="$#,##0.00"/>' +
    '<numFmt numFmtId="166" formatCode="0.00%"/>' +
    '</numFmts>' +
    '<fonts count="4">' +
    '<font><sz val="11"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="14"/><color rgb="FF0F2942"/><name val="Calibri"/></font>' +
    '</fonts>' +
    '<fills count="3">' +
    '<fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FF0F2942"/></patternFill></fill>' +
    '</fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="7">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '</cellXfs></styleSheet>';

  return buildZip([
    { name: '[Content_Types].xml', content: contentTypes },
    { name: '_rels/.rels', content: rootRels },
    { name: 'xl/workbook.xml', content: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', content: wbRels },
    { name: 'xl/styles.xml', content: stylesXml },
    { name: 'xl/worksheets/sheet1.xml', content: buildSheetXml(summaryRows, [32, 16, 16, 16, 16, 20]) },
    { name: 'xl/worksheets/sheet2.xml', content: buildSheetXml(dailyRows, [12, 6, 5, 22, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 8, 9, 8, 9, 9, 8, 9, 8, 8, 9, 8, 10, 11, 8, 8, 9, 6, 7, 6, 10, 10, 24, 24]) },
    { name: 'xl/worksheets/sheet3.xml', content: buildSheetXml(ppRows, [6, 12, 12, 12, 10, 10, 10, 10, 10, 10, 10, 10, 10, 9, 10, 9, 11, 8, 9, 8]) }
  ]);
}

// ---------- Legacy .xlsx Reader (Central Directory + Browser DecompressionStream) ----------
async function defaultInflateRaw(compressedBytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser DecompressionStream is unavailable in this environment.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(compressedBytes);
  writer.close();
  const reader = ds.readable.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  const out = new Uint8Array(total);
  let pos = 0;
  for (const ch of chunks) { out.set(ch, pos); pos += ch.length; }
  return out;
}

export async function unzipArchive(arrayBuffer, inflateRawFn = defaultInflateRaw) {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Locate End of Central Directory (0x06054b50)
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocdOffset = i; break; }
  }
  if (eocdOffset < 0) throw new Error('Invalid .xlsx archive (missing ZIP EOCD signature).');

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const entries = new Map();

  for (let i = 0; i < totalEntries; i++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const method = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localOffset = view.getUint32(cdOffset + 42, true);
    const name = dec.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));

    const lfhNameLen = view.getUint16(localOffset + 26, true);
    const lfhExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lfhNameLen + lfhExtraLen;
    const compSlice = bytes.subarray(dataStart, dataStart + compSize);

    entries.set(name, { method, compSlice });
    cdOffset += 46 + nameLen + extraLen + commentLen;
  }

  return {
    names: () => Array.from(entries.keys()),
    has: (name) => entries.has(name),
    async readText(name) {
      const ent = entries.get(name);
      if (!ent) return null;
      if (ent.method === 0) return dec.decode(ent.compSlice);
      if (ent.method === 8) {
        const inflated = await inflateRawFn(ent.compSlice);
        return dec.decode(inflated);
      }
      throw new Error(`Unsupported ZIP compression method ${ent.method} for ${name}`);
    }
  };
}

function unescXml(s) {
  return s
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function parseSharedStrings(xml) {
  if (!xml) return [];
  const ss = [];
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let m;
  while ((m = siRe.exec(xml)) !== null) {
    let txt = '';
    const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tm;
    while ((tm = tRe.exec(m[1])) !== null) txt += unescXml(tm[1]);
    ss.push(txt);
  }
  return ss;
}

// Parse worksheet XML into a Map of rowNum -> Map of colLetter -> { val, hasFormula }
function parseSheetCells(xml, sharedStrings) {
  const rows = new Map();
  if (!xml) return rows;
  const rowRe = /<row\b[^>]*\br="(\d+)"[^>]*>([\s\S]*?)<\/row>/g;
  let rm;
  while ((rm = rowRe.exec(xml)) !== null) {
    const rnum = Number(rm[1]);
    const cellMap = new Map();
    const cRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm;
    while ((cm = cRe.exec(rm[2])) !== null) {
      const attrs = cm[1];
      const body = cm[2] || '';
      const refM = attrs.match(/\br="([A-Z]+)\d+"/);
      if (!refM) continue;
      const col = refM[1];
      const typeM = attrs.match(/\bt="([^"]+)"/);
      const t = typeM ? typeM[1] : '';
      const hasFormula = /<f\b/.test(body);
      let val = null;
      if (t === 'inlineStr') {
        const tm = body.match(/<t\b[^>]*>([\s\S]*?)<\/t>/);
        val = tm ? unescXml(tm[1]) : '';
      } else {
        const vm = body.match(/<v>([\s\S]*?)<\/v>/);
        if (vm) {
          const raw = vm[1];
          if (t === 's') val = sharedStrings[Number(raw)] ?? '';
          else if (t === 'str' || t === 'e') val = unescXml(raw);
          else if (t === 'b') val = raw === '1';
          else {
            const num = Number(raw);
            val = Number.isFinite(num) ? num : raw;
          }
        }
      }
      if (val !== null) cellMap.set(col, { val, hasFormula });
    }
    if (cellMap.size) rows.set(rnum, cellMap);
  }
  return rows;
}

function excelSerialToIso(serial) {
  const n = Number(serial);
  if (!Number.isFinite(n) || n < 1000) return null;
  // Excel epoch 1899-12-30 UTC
  return formatIso(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000);
}

function getCell(rows, r, col, fallback = null) {
  const row = rows.get(r);
  if (!row || !row.has(col)) return fallback;
  return row.get(col).val;
}

function getManualNum(rows, r, col) {
  const row = rows.get(r);
  if (!row || !row.has(col)) return 0;
  const c = row.get(col);
  if (c.hasFormula) return 0;
  const n = Number(c.val);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export async function importLegacyXlsx(arrayBuffer, inflateRawFn) {
  const zip = await unzipArchive(arrayBuffer, inflateRawFn);
  const wbXml = await zip.readText('xl/workbook.xml');
  const relsXml = await zip.readText('xl/_rels/workbook.xml.rels');
  const ssXml = zip.has('xl/sharedStrings.xml') ? await zip.readText('xl/sharedStrings.xml') : '';
  const sharedStrings = parseSharedStrings(ssXml);

  if (!wbXml || !relsXml) throw new Error('Missing workbook.xml or workbook.xml.rels in .xlsx file.');

  const relMap = {};
  const relRe = /<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g;
  let relM;
  while ((relM = relRe.exec(relsXml)) !== null) {
    relMap[relM[1]] = relM[2].replace(/^\/?xl\//, '').replace(/^\//, '');
  }

  const sheetPaths = {};
  const shRe = /<sheet\b[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g;
  let shM;
  while ((shM = shRe.exec(wbXml)) !== null) {
    const name = unescXml(shM[1]);
    const target = relMap[shM[2]];
    if (target) sheetPaths[name] = `xl/${target}`;
  }

  const readSheet = async (name) => {
    const p = sheetPaths[name];
    if (!p || !zip.has(p)) return new Map();
    return parseSheetCells(await zip.readText(p), sharedStrings);
  };

  const setup = await readSheet('Setup');
  const main = await readSheet('Credit-Comp-Annual-OT');
  const sick = await readSheet('Sick-Mil-Bonus');
  const ppPlanner = await readSheet('PP Planner');

  if (!setup.size && !main.size) {
    throw new Error('Could not find expected Leave Planner tabs (Setup, Credit-Comp-Annual-OT).');
  }

  const gradeRaw = getCell(setup, 8, 'C', 11);
  const stepRaw = Number(getCell(setup, 8, 'D', 1)) || 1;
  const scdSerial = getCell(setup, 8, 'F', null);
  const scdDate = excelSerialToIso(scdSerial) || '2018-01-01';
  const schedHrs = Number(getCell(setup, 8, 'G', 9)) || 9;
  const friOffStr = String(getCell(setup, 8, 'I', 'Second')).toLowerCase();
  const rdoFriday = friOffStr.startsWith('f') ? 1 : 2;
  const hoursWarn = Number(getCell(setup, 9, 'G', 14)) || 14;
  const milEnabled = Number(getCell(setup, 11, 'G', 0)) === 1;
  const milGradeNum = Number(getCell(setup, 10, 'C', 6)) || 6;
  const milCat = String(getCell(setup, 11, 'C', 'Enlisted'));
  const milPrefix = milCat.toLowerCase().includes('warrant') ? 'W-' : milCat.toLowerCase().includes('officer') ? 'O-' : 'E-';
  const milGrade = `${milPrefix}${milGradeNum}`;
  const milYos = Number(getCell(setup, 10, 'D', 6)) || 6;
  const fedTaxRate = Number(getCell(setup, 12, 'G', 0.22)) || 0.22;
  const hasScheduledDiff = Number(getCell(setup, 13, 'G', 0)) === 1;
  const diffMon = Number(getCell(setup, 14, 'G', 0)) || 0;
  const diffTue = Number(getCell(setup, 15, 'G', 0)) || 0;
  const diffWed = Number(getCell(setup, 16, 'G', 0)) || 0;
  const diffThu = Number(getCell(setup, 17, 'G', 0)) || 0;
  const diffFri = Number(getCell(setup, 18, 'G', 0)) || 0;
  const startH = Number(getCell(setup, 12, 'D', 7));
  const startM = Number(getCell(setup, 13, 'D', 30));
  const nonUtState = String(getCell(setup, 11, 'I', 'N/A'));
  const caRate = Number(getCell(setup, 12, 'I', 0)) || 0;
  const idRate = Number(getCell(setup, 13, 'I', 0)) || 0;
  const stateCode = nonUtState === 'CA' ? 'CA' : nonUtState === 'ID' ? 'ID' : 'UT';
  const stateTaxRate = nonUtState === 'CA' ? caRate : nonUtState === 'ID' ? idRate : 0.0455;
  const internFlag = Number(getCell(setup, 9, 'E', 0)) === 1;

  const tspPct = Number(getCell(ppPlanner, 2, 'P', 0.05)) || 0.05;
  const insuranceBiweekly = Number(getCell(ppPlanner, 2, 'Q', 0)) || 0;
  const allotmentsBiweekly = Number(getCell(ppPlanner, 2, 'O', 0)) || 0;

  const anchorDate = excelSerialToIso(getCell(main, 2, 'A', null)) || '2018-01-03';
  const startAnnual = Number(getCell(main, 2, 'M', 0)) || 0;
  const startSick = Number(getCell(sick, 2, 'D', 0)) || 0;
  const startMil = Number(getCell(sick, 2, 'K', 0)) || 0;

  const importedEntries = {};
  let importedCount = 0;

  for (const [rnum, row] of main) {
    if (rnum < 2) continue;
    const dt = excelSerialToIso(row.get('A')?.val);
    if (!dt) continue;
    const e = {};
    const addField = (k, v) => { if (v > 0) e[k] = v; };
    addField('creditEarned', getManualNum(main, rnum, 'B'));
    addField('creditUsed', getManualNum(main, rnum, 'C'));
    addField('compEarned', getManualNum(main, rnum, 'D'));
    addField('dCompEarned', getManualNum(main, rnum, 'E'));
    addField('compUsed', getManualNum(main, rnum, 'F'));
    addField('tCompEarned', getManualNum(main, rnum, 'G'));
    addField('annualUsed', getManualNum(main, rnum, 'K'));
    addField('otHours', getManualNum(main, rnum, 'R'));
    addField('diffOtHours', getManualNum(main, rnum, 'S'));
    addField('breakHours', getManualNum(main, rnum, 'V'));
    if (Object.keys(e).length) {
      importedEntries[dt] = { ...(importedEntries[dt] || {}), ...e };
      importedCount += 1;
    }
  }

  for (const [rnum, row] of sick) {
    if (rnum < 2) continue;
    const dt = excelSerialToIso(row.get('A')?.val);
    if (!dt) continue;
    const e = {};
    const addField = (k, v) => { if (v > 0) e[k] = v; };
    addField('sickUsed', getManualNum(sick, rnum, 'B'));
    const lwopFlag = getManualNum(sick, rnum, 'F');
    if (lwopFlag > 0) e.lwopHours = lwopFlag <= 1 ? schedHrs : lwopFlag;
    addField('timeOffAward', getManualNum(sick, rnum, 'G'));
    addField('moneyAward', getManualNum(sick, rnum, 'H'));
    // Skip Oct 1 manual +120h Military Leave grant since engine applies it automatically every year
    const milEarned = getManualNum(sick, rnum, 'I');
    if (milEarned > 0 && !(dt.endsWith('-10-01') && milEarned === 120)) {
      e.note = `Legacy Mil Earned +${milEarned}h`;
    }
    addField('milUsed', getManualNum(sick, rnum, 'J'));
    addField('atDays', getManualNum(sick, rnum, 'O'));
    addField('adosDays', getManualNum(sick, rnum, 'P'));
    addField('rmpPeriods', getManualNum(sick, rnum, 'Q'));
    if (Object.keys(e).length) {
      importedEntries[dt] = { ...(importedEntries[dt] || {}), ...e };
      importedCount += 1;
    }
  }

  const isAcq = typeof gradeRaw === 'string' && !/^\d+$/.test(gradeRaw.trim());

  return {
    meta: {
      importedFrom: 'Legacy Excel v5.x',
      anchorDate,
      entryDaysCount: Object.keys(importedEntries).length,
      nonZeroRecords: importedCount
    },
    profilePatch: {
      paySystem: isAcq ? 'ACQDEMO' : internFlag ? 'GS_SPECIAL' : 'GS',
      grade: isAcq ? 11 : Number(gradeRaw) || 11,
      step: stepRaw,
      scdDate,
      scheduleType: [8, 9, 10].includes(schedHrs) ? String(schedHrs) : '9',
      rdoFriday,
      hoursWarnThreshold: hoursWarn,
      normalStartHour: Number.isFinite(startH) ? startH : 7,
      normalStartMinute: Number.isFinite(startM) ? startM : 30,
      hasScheduledDiff,
      diffHoursByWeekday: [0, diffMon, diffTue, diffWed, diffThu, diffFri, 0],
      milEnabled,
      milGrade,
      milYos,
      fedTaxRate,
      stateCode,
      stateTaxRate,
      tspTradPct: tspPct,
      tspRothPct: 0,
      insuranceBiweekly,
      allotmentsBiweekly
    },
    anchorDate,
    startingBalances: {
      annual: startAnnual,
      sick: startSick,
      credit: 0,
      comp: 0,
      travelComp: 0,
      timeOffAward: 0,
      military: startMil
    },
    entries: importedEntries
  };
}
