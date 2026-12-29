// Year-Versioned Federal Pay Tables, Locality Areas, Military Pay & Tax Presets
// Base data reflects official 2026 OPM GS Table, 58 OPM Locality Pay Areas, 2026 DFAS Military Pay & BAS, and IRS 2025-2027 TSP limits.

export const OPM_HOURS_PER_YEAR = 2087;

export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

// Official 2026 OPM Base General Schedule Annual Rates (GS-1..GS-15, Steps 1..10)
export const GS_BASE_2026 = {
  1:  [22584, 23341, 24092, 24840, 25589, 26028, 26771, 27519, 27550, 28248],
  2:  [25393, 25997, 26839, 27550, 27858, 28677, 29496, 30315, 31134, 31953],
  3:  [27708, 28632, 29556, 30480, 31404, 32328, 33252, 34176, 35100, 36024],
  4:  [31103, 32140, 33177, 34214, 35251, 36288, 37325, 38362, 39399, 40436],
  5:  [34799, 35959, 37119, 38279, 39439, 40599, 41759, 42919, 44079, 45239],
  6:  [38791, 40084, 41377, 42670, 43963, 45256, 46549, 47842, 49135, 50428],
  7:  [43106, 44543, 45980, 47417, 48854, 50291, 51728, 53165, 54602, 56039],
  8:  [47738, 49329, 50920, 52511, 54102, 55693, 57284, 58875, 60466, 62057],
  9:  [52727, 54485, 56243, 58001, 59759, 61517, 63275, 65033, 66791, 68549],
  10: [58064, 59999, 61934, 63869, 65804, 67739, 69674, 71609, 73544, 75479],
  11: [63795, 65922, 68049, 70176, 72303, 74430, 76557, 78684, 80811, 82938],
  12: [76463, 79012, 81561, 84110, 86659, 89208, 91757, 94306, 96855, 99404],
  13: [90925, 93956, 96987, 100018, 103049, 106080, 109111, 112142, 115173, 118204],
  14: [107446, 111028, 114610, 118192, 121774, 125356, 128938, 132520, 136102, 139684],
  15: [126384, 130597, 134810, 139023, 143236, 147449, 151662, 155875, 160088, 164301]
};

// All 58 official 2026 OPM Locality Pay Areas [code, name, pct]
export const LOCALITY_2026 = [
  ['RUS', 'Rest of U.S.', 17.06],
  ['AL', 'Albany-Schenectady, NY-MA', 20.77],
  ['AQ', 'Albuquerque-Santa Fe-Las Vegas, NM', 18.33],
  ['ATL', 'Atlanta--Athens-Clarke County--Sandy Springs, GA-AL', 23.79],
  ['AU', 'Austin-Round Rock-Georgetown, TX', 20.35],
  ['BH', 'Birmingham-Hoover-Talladega, AL', 18.24],
  ['BOS', 'Boston-Worcester-Providence, MA-RI-NH-CT-ME-VT', 32.58],
  ['BU', 'Buffalo-Cheektowaga-Olean, NY', 22.41],
  ['BN', 'Burlington-South Burlington-Barre, VT', 19.45],
  ['CT', 'Charlotte-Concord, NC-SC', 19.67],
  ['CHI', 'Chicago-Naperville, IL-IN-WI', 30.86],
  ['CIN', 'Cincinnati-Wilmington-Maysville, OH-KY-IN', 21.93],
  ['CLE', 'Cleveland-Akron-Canton, OH-PA', 22.23],
  ['CS', 'Colorado Springs, CO', 20.15],
  ['COL', 'Columbus-Marion-Zanesville, OH', 22.15],
  ['CC', 'Corpus Christi-Kingsville-Alice, TX', 17.63],
  ['DFW', 'Dallas-Fort Worth, TX-OK', 27.26],
  ['DV', 'Davenport-Moline, IA-IL', 18.93],
  ['DAY', 'Dayton-Springfield-Kettering, OH', 21.42],
  ['DEN', 'Denver-Aurora, CO', 30.52],
  ['DM', 'Des Moines-Ames-West Des Moines, IA', 18.01],
  ['DET', 'Detroit-Warren-Ann Arbor, MI', 29.12],
  ['FN', 'Fresno-Madera-Hanford, CA', 17.65],
  ['HB', 'Harrisburg-Lebanon, PA', 19.43],
  ['HAR', 'Hartford-East Hartford, CT-MA', 32.08],
  ['HOU', 'Houston-The Woodlands, TX', 35.00],
  ['HNT', 'Huntsville-Decatur, AL-TN', 21.91],
  ['IND', 'Indianapolis-Carmel-Muncie, IN', 18.15],
  ['KC', 'Kansas City-Overland Park-Kansas City, MO-KS', 18.97],
  ['LR', 'Laredo, TX', 21.59],
  ['LV', 'Las Vegas-Henderson, NV-AZ', 19.57],
  ['LA', 'Los Angeles-Long Beach, CA', 36.47],
  ['MFL', 'Miami-Port St. Lucie-Fort Lauderdale, FL', 24.67],
  ['MIL', 'Milwaukee-Racine-Waukesha, WI', 22.42],
  ['MSP', 'Minneapolis-St. Paul, MN-WI', 27.62],
  ['NY', 'New York-Newark, NY-NJ-CT-PA', 37.95],
  ['OM', 'Omaha-Council Bluffs-Fremont, NE-IA', 18.23],
  ['PB', 'Palm Bay-Melbourne-Titusville, FL', 17.93],
  ['PHL', 'Philadelphia-Reading-Camden, PA-NJ-DE-MD', 28.99],
  ['PX', 'Phoenix-Mesa, AZ', 22.45],
  ['PIT', 'Pittsburgh-New Castle-Weirton, PA-OH-WV', 21.03],
  ['POR', 'Portland-Vancouver-Salem, OR-WA', 26.13],
  ['RA', 'Raleigh-Durham-Cary, NC', 22.24],
  ['RN', 'Reno-Fernley, NV', 17.52],
  ['RCH', 'Richmond, VA', 22.28],
  ['RT', 'Rochester-Batavia-Seneca Falls, NY', 17.88],
  ['SAC', 'Sacramento-Roseville, CA-NV', 29.76],
  ['SO', 'San Antonio-New Braunfels-Pearsall, TX', 18.78],
  ['SD', 'San Diego-Chula Vista-Carlsbad, CA', 33.72],
  ['SF', 'San Jose-San Francisco-Oakland, CA', 46.34],
  ['SEA', 'Seattle-Tacoma, WA', 31.57],
  ['SN', 'Spokane-Spokane Valley-Coeur d\'Alene, WA-ID', 17.67],
  ['SL', 'St. Louis-St. Charles-Farmington, MO-IL', 20.03],
  ['AK', 'State of Alaska', 32.36],
  ['HI', 'State of Hawaii', 22.21],
  ['TU', 'Tucson-Nogales, AZ', 19.28],
  ['VB', 'Virginia Beach-Norfolk, VA-NC', 18.80],
  ['DCB', 'Washington-Baltimore-Arlington, DC-MD-VA-WV-PA', 33.94]
];

export const MIL_YOS_BRACKETS = [0, 2, 3, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 30];

// Official 2026 DFAS Monthly Military Basic Pay (rounded whole dollars, matches 2026 3.8% chart)
// Indexed strictly by MIL_YOS_BRACKETS (16 entries each)
export const MIL_PAY_2026 = {
  'E-1': [2407, 2407, 2407, 2407, 2407, 2407, 2407, 2407, 2407, 2407, 2407, 2407, 2407, 2407, 2407, 2407],
  'E-2': [2698, 2698, 2698, 2698, 2698, 2698, 2698, 2698, 2698, 2698, 2698, 2698, 2698, 2698, 2698, 2698],
  'E-3': [2837, 3015, 3198, 3198, 3198, 3198, 3198, 3198, 3198, 3198, 3198, 3198, 3198, 3198, 3198, 3198],
  'E-4': [3142, 3303, 3482, 3659, 3815, 3815, 3815, 3815, 3815, 3815, 3815, 3815, 3815, 3815, 3815, 3815],
  'E-5': [3343, 3598, 3776, 3947, 4110, 4300, 4395, 4422, 4422, 4422, 4422, 4422, 4422, 4422, 4422, 4422],
  'E-6': [3401, 3743, 3908, 4069, 4236, 4613, 4760, 5043, 5130, 5194, 5268, 5268, 5268, 5268, 5268, 5268],
  'E-7': [3932, 4292, 4456, 4673, 4844, 5136, 5300, 5592, 5835, 6001, 6177, 6246, 6475, 6598, 7067, 7067],
  'E-8': [5657, 5657, 5657, 5657, 5657, 5657, 5907, 6062, 6247, 6448, 6811, 6995, 7308, 7482, 7909, 8067],
  'E-9': [6910, 6910, 6910, 6910, 6910, 6910, 6910, 7067, 7264, 7496, 7731, 8105, 8423, 8757, 9268, 9730],
  'W-1': [4057, 4494, 4611, 4859, 5152, 5584, 5786, 6069, 6347, 6565, 6766, 7010, 7010, 7010, 7010, 7010],
  'W-2': [4622, 5059, 5193, 5286, 5585, 6051, 6283, 6509, 6788, 7005, 7202, 7437, 7592, 7714, 7714, 7714],
  'W-3': [5223, 5441, 5664, 5737, 5971, 6431, 6911, 7136, 7398, 7666, 8150, 8477, 8672, 8880, 9163, 9163],
  'W-4': [5720, 6152, 6329, 6502, 6802, 7098, 7398, 7848, 8244, 8620, 8929, 9229, 9670, 10032, 10445, 10654],
  'W-5': [10170, 10170, 10170, 10170, 10170, 10170, 10170, 10170, 10170, 10170, 10170, 10170, 10686, 11070, 11495, 12071],
  'O-1': [4150, 4320, 5222, 5222, 5222, 5222, 5222, 5222, 5222, 5222, 5222, 5222, 5222, 5222, 5222, 5222],
  'O-1E': [5222, 5222, 5222, 5222, 5577, 5783, 5994, 6201, 6485, 6485, 6485, 6485, 6485, 6485, 6485, 6485],
  'O-2': [4782, 5446, 6272, 6485, 6618, 6618, 6618, 6618, 6618, 6618, 6618, 6618, 6618, 6618, 6618, 6618],
  'O-2E': [6485, 6485, 6485, 6485, 6618, 6828, 7184, 7459, 7664, 7664, 7664, 7664, 7664, 7664, 7664, 7664],
  'O-3': [5534, 6274, 6770, 7383, 7737, 8126, 8376, 8788, 9004, 9004, 9004, 9004, 9004, 9004, 9004, 9004],
  'O-3E': [7383, 7383, 7383, 7383, 7737, 8126, 8376, 8788, 9137, 9337, 9610, 9610, 9610, 9610, 9610, 9610],
  'O-4': [6295, 7286, 7774, 7881, 8332, 8816, 9420, 9888, 10214, 10402, 10510, 10510, 10510, 10510, 10510, 10510],
  'O-5': [7295, 8218, 8787, 8894, 9250, 9461, 9929, 10272, 10715, 11391, 11714, 12033, 12395, 12395, 12395, 12395],
  'O-6': [8751, 9614, 10245, 10245, 10284, 10725, 10784, 10784, 11396, 12480, 13115, 13751, 14113, 14479, 15189, 15408],
  'O-7': [11540, 12076, 12324, 12522, 12879, 13232, 13639, 14046, 14454, 15735, 16818, 16818, 16818, 16818, 16904, 17242],
  'O-8': [13889, 14344, 14645, 14729, 15107, 15735, 15882, 16480, 16652, 17167, 17912, 18598, 19000, 19000, 19000, 19000],
  'O-9': [19000, 19000, 19000, 19000, 19000, 19000, 19000, 19000, 19000, 19000, 19000, 19000, 19000, 19000, 19000, 19000],
  'O-10': [19000, 19000, 19000, 19000, 19000, 19000, 19000, 19000, 19000, 19000, 19000, 19000, 19000, 19000, 19000, 19000]
};

export const MIL_GRADES = Object.keys(MIL_PAY_2026);

// All 50 US States + DC flat/effective tax rate presets (editable in Setup)
export const STATE_TAX_PRESETS = [
  { code: 'NONE', name: 'None / 0% Tax State', rate: 0 },
  { code: 'AK', name: 'Alaska', rate: 0 },
  { code: 'AL', name: 'Alabama', rate: 0.05 },
  { code: 'AR', name: 'Arkansas', rate: 0.039 },
  { code: 'AZ', name: 'Arizona', rate: 0.025 },
  { code: 'CA', name: 'California', rate: 0.08 },
  { code: 'CO', name: 'Colorado', rate: 0.044 },
  { code: 'CT', name: 'Connecticut', rate: 0.055 },
  { code: 'DC', name: 'District of Columbia', rate: 0.065 },
  { code: 'DE', name: 'Delaware', rate: 0.055 },
  { code: 'FL', name: 'Florida', rate: 0 },
  { code: 'GA', name: 'Georgia', rate: 0.0519 },
  { code: 'HI', name: 'Hawaii', rate: 0.0725 },
  { code: 'IA', name: 'Iowa', rate: 0.038 },
  { code: 'ID', name: 'Idaho', rate: 0.0569 },
  { code: 'IL', name: 'Illinois', rate: 0.0495 },
  { code: 'IN', name: 'Indiana', rate: 0.03 },
  { code: 'KS', name: 'Kansas', rate: 0.0558 },
  { code: 'KY', name: 'Kentucky', rate: 0.04 },
  { code: 'LA', name: 'Louisiana', rate: 0.03 },
  { code: 'MA', name: 'Massachusetts', rate: 0.05 },
  { code: 'MD', name: 'Maryland', rate: 0.0475 },
  { code: 'ME', name: 'Maine', rate: 0.0675 },
  { code: 'MI', name: 'Michigan', rate: 0.0425 },
  { code: 'MN', name: 'Minnesota', rate: 0.068 },
  { code: 'MO', name: 'Missouri', rate: 0.047 },
  { code: 'MS', name: 'Mississippi', rate: 0.044 },
  { code: 'MT', name: 'Montana', rate: 0.059 },
  { code: 'NC', name: 'North Carolina', rate: 0.0425 },
  { code: 'ND', name: 'North Dakota', rate: 0.0195 },
  { code: 'NE', name: 'Nebraska', rate: 0.052 },
  { code: 'NH', name: 'New Hampshire', rate: 0 },
  { code: 'NJ', name: 'New Jersey', rate: 0.0553 },
  { code: 'NM', name: 'New Mexico', rate: 0.049 },
  { code: 'NV', name: 'Nevada', rate: 0 },
  { code: 'NY', name: 'New York', rate: 0.06 },
  { code: 'OH', name: 'Ohio', rate: 0.035 },
  { code: 'OK', name: 'Oklahoma', rate: 0.0475 },
  { code: 'OR', name: 'Oregon', rate: 0.0875 },
  { code: 'PA', name: 'Pennsylvania', rate: 0.0307 },
  { code: 'RI', name: 'Rhode Island', rate: 0.0475 },
  { code: 'SC', name: 'South Carolina', rate: 0.062 },
  { code: 'SD', name: 'South Dakota', rate: 0 },
  { code: 'TN', name: 'Tennessee', rate: 0 },
  { code: 'TX', name: 'Texas', rate: 0 },
  { code: 'UT', name: 'Utah', rate: 0.0455 },
  { code: 'VA', name: 'Virginia', rate: 0.0575 },
  { code: 'VT', name: 'Vermont', rate: 0.066 },
  { code: 'WA', name: 'Washington', rate: 0 },
  { code: 'WI', name: 'Wisconsin', rate: 0.053 },
  { code: 'WV', name: 'West Virginia', rate: 0.0482 },
  { code: 'WY', name: 'Wyoming', rate: 0 }
];

export const FEDERAL_TAX_PRESETS = [0.10, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37];

export const DEFAULT_REFERENCE_YEARS = {
  2025: {
    year: 2025,
    label: '2025 Reference (~1% below 2026)',
    gsScaleFactor: 1 / 1.01,
    milScaleFactor: 1 / 1.038,
    ex4Cap: 195200,
    ex5Cap: 183100,
    tspElectiveLimit: 23500,
    tspCatchUpLimit: 7500,
    tspSuperCatchUpLimit: 11250,
    oasdiWageBase: 176100,
    basEnlistedMonthly: 465.77,
    basOfficerMonthly: 320.78
  },
  2026: {
    year: 2026,
    label: '2026 Official OPM / DFAS / IRS',
    gsScaleFactor: 1.0,
    milScaleFactor: 1.0,
    ex4Cap: 197200,
    ex5Cap: 184900,
    tspElectiveLimit: 24500,
    tspCatchUpLimit: 8000,
    tspSuperCatchUpLimit: 11250,
    oasdiWageBase: 184500,
    basEnlistedMonthly: 476.95,
    basOfficerMonthly: 328.48
  },
  2027: {
    year: 2027,
    label: '2027 OPM Freeze Plan / Official IRS TSP',
    gsScaleFactor: 1.0,
    milScaleFactor: 1.0,
    ex4Cap: 197200,
    ex5Cap: 184900,
    tspElectiveLimit: 25500,
    tspCatchUpLimit: 8500,
    tspSuperCatchUpLimit: 11750,
    oasdiWageBase: 192000,
    basEnlistedMonthly: 476.95,
    basOfficerMonthly: 328.48
  }
};

export function getReferenceYear(refYears, year) {
  const table = refYears && Object.keys(refYears).length ? refYears : DEFAULT_REFERENCE_YEARS;
  if (table[year]) return table[year];
  const years = Object.keys(table).map(Number).sort((a, b) => a - b);
  const prior = years.filter((y) => y <= year);
  const chosen = prior.length ? prior[prior.length - 1] : years[0];
  return { ...table[chosen], year, inferredFrom: chosen };
}

export function cloneReferenceYear(refYears, sourceYear, targetYear, opts = {}) {
  const src = getReferenceYear(refYears, sourceYear);
  const gsColaPct = Number(opts.gsColaPct ?? 0);
  const milColaPct = Number(opts.milColaPct ?? 0);
  const gsFactor = (src.gsScaleFactor || 1) * (1 + gsColaPct / 100);
  const milFactor = (src.milScaleFactor || 1) * (1 + milColaPct / 100);
  const next = {
    year: Number(targetYear),
    label: opts.label || `${targetYear} (cloned from ${sourceYear}, GS ${gsColaPct >= 0 ? '+' : ''}${gsColaPct}%, Mil ${milColaPct >= 0 ? '+' : ''}${milColaPct}%)`,
    gsScaleFactor: Number(gsFactor.toFixed(6)),
    milScaleFactor: Number(milFactor.toFixed(6)),
    ex4Cap: Math.round(opts.ex4Cap ?? src.ex4Cap * (1 + gsColaPct / 100)),
    ex5Cap: Math.round(opts.ex5Cap ?? src.ex5Cap * (1 + gsColaPct / 100)),
    tspElectiveLimit: Math.round(opts.tspElectiveLimit ?? src.tspElectiveLimit),
    tspCatchUpLimit: Math.round(opts.tspCatchUpLimit ?? src.tspCatchUpLimit),
    tspSuperCatchUpLimit: Math.round(opts.tspSuperCatchUpLimit ?? src.tspSuperCatchUpLimit),
    oasdiWageBase: Math.round(opts.oasdiWageBase ?? src.oasdiWageBase),
    basEnlistedMonthly: round2(src.basEnlistedMonthly * (1 + milColaPct / 100)),
    basOfficerMonthly: round2(src.basOfficerMonthly * (1 + milColaPct / 100))
  };
  return { ...refYears, [Number(targetYear)]: next };
}

export function getLocalityPct(code) {
  const found = LOCALITY_2026.find((l) => l[0] === code);
  return found ? found[2] : 17.06;
}

export function getLocalityName(code) {
  const found = LOCALITY_2026.find((l) => l[0] === code);
  return found ? found[1] : 'Rest of U.S.';
}

export function computeGsAnnual(grade, step, localityPct, refYear, specialRatePct = 0) {
  const g = Math.max(1, Math.min(15, Number(grade) || 11));
  const s = Math.max(1, Math.min(10, Number(step) || 1));
  const scale = refYear.gsScaleFactor || 1;
  const base = Math.round(GS_BASE_2026[g][s - 1] * scale);
  const effPct = specialRatePct > 0 ? Math.max(localityPct, specialRatePct) : localityPct;
  const rawTotal = Math.round(base * (1 + effPct / 100));
  const capped = rawTotal > refYear.ex4Cap;
  return { base, annual: capped ? refYear.ex4Cap : rawTotal, rawTotal, capped, effPct };
}

export function computePayRates(profile, refYear) {
  const locPct = profile.customLocalityPct !== null && profile.customLocalityPct !== undefined && profile.customLocalityPct !== ''
    ? Number(profile.customLocalityPct)
    : getLocalityPct(profile.localityCode || 'RUS');
  const specialPct = profile.paySystem === 'GS_SPECIAL' ? (Number(profile.specialRatePct) || 0) : 0;

  let annualSalary = 0;
  let hourlyRate = 0;
  let baseAnnual = 0;
  let salaryCapped = false;

  if (profile.paySystem === 'ACQDEMO' || profile.paySystem === 'CUSTOM') {
    if (Number(profile.customAnnualSalary) > 0) {
      annualSalary = Number(profile.customAnnualSalary);
      hourlyRate = round2(annualSalary / OPM_HOURS_PER_YEAR);
    } else {
      hourlyRate = round2(Number(profile.customHourlyRate) || 35);
      annualSalary = round2(hourlyRate * OPM_HOURS_PER_YEAR);
    }
    baseAnnual = annualSalary;
  } else {
    const gs = computeGsAnnual(profile.grade, profile.step, locPct, refYear, specialPct);
    annualSalary = gs.annual;
    baseAnnual = gs.base;
    salaryCapped = gs.capped;
    hourlyRate = round2(annualSalary / OPM_HOURS_PER_YEAR);
  }

  // OPM overtime rate: 5 U.S.C. 5542
  const gs10s1 = computeGsAnnual(10, 1, locPct, refYear, 0);
  const gs10s1Hourly = round2(gs10s1.annual / OPM_HOURS_PER_YEAR);
  const flsaNonExempt = Boolean(profile.flsaNonExempt);
  const otRate = flsaNonExempt
    ? round2(hourlyRate * 1.5)
    : Math.max(hourlyRate, Math.min(round2(hourlyRate * 1.5), round2(gs10s1Hourly * 1.5)));

  const diffRate = round2(hourlyRate * 1.10);
  const diffOtRate = round2(otRate + hourlyRate * 0.10);

  // Biweekly premium pay cap: greater of GS-15 Step 10 locality rate or EX-V (5 U.S.C. 5547)
  const gs15s10 = computeGsAnnual(15, 10, locPct, refYear, 0);
  const gs15s10Hourly = round2(gs15s10.annual / OPM_HOURS_PER_YEAR);
  const gs15s10Biweekly = round2(gs15s10Hourly * 80);
  const exVBiweekly = round2((refYear.ex5Cap / OPM_HOURS_PER_YEAR) * 80);
  const annualAggregateCap = Boolean(profile.annualPremiumWaiver) || (profile.paySystem === 'GS' && Number(profile.grade) >= 15) || profile.acqBand === 'NH-04';
  const biweeklyPayCap = annualAggregateCap
    ? round2(Math.max(gs15s10Biweekly, exVBiweekly))
    : Math.max(gs15s10Biweekly, exVBiweekly);

  return {
    annualSalary,
    baseAnnual,
    salaryCapped,
    localityPct: locPct,
    hourlyRate,
    diffRate,
    otRate,
    diffOtRate,
    gs10s1Hourly,
    gs15s10Hourly,
    biweeklyPayCap,
    annualCapEstimate: round2(Math.max(gs15s10.annual, refYear.ex5Cap)),
    flsaNonExempt,
    annualAggregateCap
  };
}

export function getMilitaryDailyRates(profile, refYear) {
  const grade = MIL_PAY_2026[profile.milGrade] ? profile.milGrade : 'E-6';
  const yos = Number(profile.milYos) || 0;
  let idx = 0;
  for (let i = 0; i < MIL_YOS_BRACKETS.length; i++) {
    if (yos >= MIL_YOS_BRACKETS[i]) idx = i;
  }
  const scale = refYear.milScaleFactor || 1;
  const monthlyBase = round2(MIL_PAY_2026[grade][idx] * scale);
  const isOfficer = grade.startsWith('O-') || grade.startsWith('W-');
  const monthlyBas = isOfficer ? refYear.basOfficerMonthly : refYear.basEnlistedMonthly;
  const monthlyBah = Number(profile.milMonthlyBah) >= 0 ? Number(profile.milMonthlyBah) : 0;
  return {
    grade,
    yos,
    isOfficer,
    monthlyBase,
    dailyBase: round2(monthlyBase / 30),
    monthlyBah,
    dailyBah: round2(monthlyBah / 30),
    monthlyBas,
    dailyBas: round2(monthlyBas / 30)
  };
}

export function inferFersRate(scdIso) {
  if (!scdIso || typeof scdIso !== 'string') return 0.044;
  if (scdIso < '2013-01-01') return 0.008;
  if (scdIso < '2014-01-01') return 0.031;
  return 0.044;
}

export function getTspMaxLimit(profile, refYear) {
  const ageGroup = profile.tspAgeGroup || 'under50';
  if (ageGroup === '60to63') return refYear.tspElectiveLimit + refYear.tspSuperCatchUpLimit;
  if (ageGroup === '50plus') return refYear.tspElectiveLimit + refYear.tspCatchUpLimit;
  return refYear.tspElectiveLimit;
}
