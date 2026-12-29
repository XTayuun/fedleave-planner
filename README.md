# FedLeave Planner

A perpetual, zero-dependency, offline-first leave, paycheck, TSP, and military deployment planner for U.S. federal civilian and National Guard / Reserve employees.

- **Live Web App (GitHub Pages):** https://xtayuun.github.io/fedleave-planner/
- **100% Offline Single-File Download:** Download [`docs/index.html`](docs/index.html) (click **Raw → Save As**) and open it directly in any modern browser — no server, account, or internet access required.

---

## Privacy First

- **100% client-side:** Zero backend servers, zero tracking, zero analytics, and zero external network requests.
- **Private local storage:** Your profile, pay settings, balances, and leave entries stay strictly inside your browser's `localStorage`.
- **Portable backups:** Use **Setup & Import → Export JSON Backup / Import JSON Backup** to move your data across computers or survive IT tech refreshes.

---

## Key Features

### Perpetual Multi-Year Leave Ledger
- Automatically generates official **OPM Leave Years** (including 27-pay-period years like 2023 and 2034) and all **11 federal holidays** with observed weekend & RDO in-lieu-of rules.
- Supports **5×8**, **5/4/9** (1st or 2nd Friday RDO), **4/10**, and **Custom/Maxiflex** schedules.
- Automatic **Service Computation Date (SCD)** accrual tiers (**4h → 6h → 8h/PP**) with mid-year tier upgrades and OPM's **10h year-end accrual** on the last full biweekly pay period of the calendar year for the 6h tier.
- Tracks **Annual Leave** (240h / 360h / 720h Use-or-Lose carryover caps & scheduling deadlines), **Sick Leave** (with FERS retirement credit conversion), **Credit Hours** (24h biweekly cap), **Comp Time**, **Travel Comp**, and **Time-Off Awards** (1-year FIFO expiration), plus **5 CFR 630.208** 80-hour LWOP accrual reductions.

### Guard / Reserve & Deployment Planner
- Implements **FY2025 NDAA Sec. 1109** Military Leave (**160h / 20 days** annual grant and carryover cap, **320h** max effective Oct 1, 2024; preserves 120h for pre-FY2025 years).
- Tracks **Annual Tour (AT)**, **ADOS**, and **RMP** periods alongside civilian schedules.
- Dedicated **Deployment Planner** walks the exact calendar day-by-day (accounting for weekends, RDOs, holidays, Oct 1 FY rollovers, presidential/Bush leave, military leave accrual, and tax-free/BAH/BAS/HFP/FSA pay differentials).

### Biweekly Paycheck & TSP Match Optimizer
- Supports **General Schedule (GS)** across all **58 official OPM locality pay areas**, **GS Special Rate Tables**, **AcqDemo (NH bands)**, and **Custom Salary/Hourly** rates with year-versioned COLA cloning.
- Calculates **5 U.S.C. 5547** biweekly premium pay cap headroom (correctly excluding Travel Comp and Credit Hours) and FLSA exempt/non-exempt overtime caps.
- Supports **Whole-Dollar (`$/PP`)** and **Percentage (`%`)** Traditional/Roth TSP contributions, **26 or 27 pay dates per year**, exact **FERS 1% auto + 4% match** simulation per pay date, **Early-Cap Match Loss Warnings**, and **Safe Whole-Dollar Max / PP** calculations.
- Includes editable effective Federal & State tax rates, FERS rate auto-inference (0.8% / 3.1% / 4.4%), pre-tax insurance, post-tax TSP loan repayments, and allotments.

### Import & Export
- Export any Leave Year to a formatted 3-sheet **Excel (`.xlsx`)** workbook (Summary, Daily Leave Ledger, and Pay Periods) generated natively in the browser.
- Full **JSON Backup / Restore** and legacy Excel Leave Planner import support.

---

## Local Development

Requires **Node.js 20+** (zero npm packages required):

```bash
# Run unit tests
npm test

# Rebuild dist/FedLeave_Planner.html and docs/index.html
npm run build
```

---

## Disclaimer

FedLeave Planner is an independent planning aid and is not affiliated with OPM, DFAS, DoD, or any U.S. government agency. Always verify official leave balances, tax withholding, pay caps, and TSP elections against your official LES and agency HR guidance.

## License

[MIT](LICENSE)
