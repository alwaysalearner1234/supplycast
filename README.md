# SupplyCast AI — Clinical Trial Supply Demand Forecasting

**Track:** Novartis NEST 3.0 (`NEST3-PS-04`) / Hack On-Line 2027  
**Repository:** `https://github.com/alwaysalearner1234/Supplycastai`  
**Mode:** Advisory-Only Decision Support · Zero PII · Synthetic Data First

---

## Overview

**SupplyCast AI** is an interactive, advisory-only clinical trial supply-planning workbench that generates **time-phased medication kit-demand projections** at the **study** and **country/site-group** level.

It separates **statistical / machine-learning recruitment forecasting** from **deterministic, auditable supply math**—enabling clinical supply planners to compare a transparent **Planning Baseline** against **Ridge Regression (L2 Linear)** and **Gradient Boosted Regression Trees**, inspect expiry and lead-time exposure, run isolated What-If scenarios, reconcile historical forecasts against actuals, and triage risk alerts under a strict human-review gate.

---

## Non-Negotiable Guardrails

- **Zero Patient Identification (No PII):** Uses strictly aggregated study and country/site-group enrolment and visit counts. A recursive runtime guard (`assertNoPii` in `server/supplyEngine.ts`) rejects prohibited patient-level keys (`patient_id`, `patient_name`, `subject_id`, `ssn`, `dob`, `mrn`, `email`, etc.) across API responses and tests.
- **Zero Live System Integrations:** Never connects to live iCSM, IRT, NCV, S4, or RapidResponse systems.
- **Advisory-Only (Human Review Gate):** Every forecast, stockout alert, expiry replacement event, and scenario comparison requires human planner review. No automated orders, shipments, or stock allocations are triggered.
- **Synthetic Data First:** Pre-seeded with clearly labeled, reproducible synthetic datasets for three multi-country studies (`ONCO-101`, `CARD-204`, `DIAB-302`).
- **No Hard-Coded Kit Ratios:** Kit demand is computed dynamically from versioned `KitRequirementRule` records (`treatment_allocation × visit_kit_qty` across visit month offsets). Planners can edit rules directly in the UI and watch demand recalculate deterministically.
- **CFG Methodology Note:** *CFG (Classifier-Free Guidance) Forecast Generation* is the challenge brief’s label for the forecast-generation step. It is modeled transparently here via Planning Baseline vs. regularized Ridge Regression and Gradient Boosted Trees comparison until official challenge datasets are supplied.

---

## Architecture: Rule-Based vs. ML Split

```text
┌──────────────────────────────────────────────────────────────────────┐
│ React 19 + Tailwind CSS v4 + Recharts Workbench (src/)               │
│  Demand Forecast · Stock & Expiry · What-If · Reconciliation · Alerts│
└───────────────────────────────┬──────────────────────────────────────┘
                                │ REST JSON / CSV (/api/*)
┌───────────────────────────────▼──────────────────────────────────────┐
│ Express API Server (server.ts + server/routes.ts)                    │
├─────────────────────────────┬────────────────────────────────────────┤
│ ML Recruitment Layer        │ Deterministic Supply Layer             │
│ (server/forecasting.ts)     │ (server/supplyEngine.ts)               │
│ • Planning Baseline (WMA)   │ • KitRequirementRule engine            │
│ • Ridge Regression (L2)     │ • InventorySnapshot roll-forward       │
│ • Gradient Boosted Trees    │ • Expiry write-off & replacement math  │
│   (ratio-normalized ramps)  │ • Lead-time & safety buffer checks     │
│ • Holdout backtest (MAE/    │ • Safe Reconciliation (MAPE excl. 0)   │
│   RMSE/MAPE) & 80%/95% PI   │ • Recursive Zero-PII payload guard     │
└─────────────────────────────┴───────────────────┬────────────────────┘
                                                  │
┌─────────────────────────────────────────────────▼────────────────────┐
│ Structured Persistence Store (server/db.ts -> data/supplycast_store) │
│ 7 Core Entities + Alert Review Status + Append-Only Audit Log        │
│ Strict deep-clone isolation for Scenario runs                        │
└──────────────────────────────────────────────────────────────────────┘
```

### Core Data Model (7 Entities)

1. **`ForecastRun`**: `run_id`, `study_id`, `country_site_group`, `period`, `method` (`baseline` | `sklearn_ridge` | `sklearn_gbr`), `created_at`, `assumptions_version`, optional historical snapshot metadata.
2. **`RecruitmentAggregate`**: `study_id`, `country_site_group`, `period` (`YYYY-MM`), `planned_count`, `actual_count` (`null` for future horizon), `active_sites`.
3. **`KitRequirementRule`**: `rule_id`, `study_id`, `treatment_group`, `allocation_ratio`, `visit_code`, `visit_month_offset`, `kit_type`, `quantity`, `effective_version`, `treatment_duration_months`.
4. **`InventorySnapshot`**: `snapshot_id`, `study_id`, `location_group`, `kit_type`, `lot_code`, `available_qty`, `expiry_date`, `snapshot_date`, optional `planned_replenishment_qty` and `replenishment_period`.
5. **`SupplyLeadTime`**: `study_or_supply_group`, `study_id`, `country_site_group`, `kit_type`, `lead_time_days`, `buffer_rule` (`percent` or fixed `days`).
6. **`ForecastResult`**: `run_id`, `period`, `study_site_group`, enrolment & kit projections with 80%/95% uncertainty bounds, `opening_stock`, `replenishment_qty`, `expiring_qty`, `expiry_replacement_qty`, `projected_stock`, `safety_buffer_qty`, `days_of_cover`, `stock_status`.
7. **`Scenario`**: `scenario_id`, `study_id`, `country_site_group`, `baseline_run_id`, `method`, `created_at`, `changed_assumptions` (JSON), `scenario_result_id`, `results`, `summary` *(strictly isolated—never mutates `RecruitmentAggregate` or baseline `ForecastRun` records)*.

Plus **`SupplyAlert`** and append-only **`AuditLogEntry`** records for human review traceability.

---

## Seeded Synthetic Studies

All studies include **18 months of historical actuals** (`2025-07` through `2026-12`) and a **12-month forward forecast horizon** (`2027-01` through `2027-12`), plus **4 historical forecast snapshots** for immediate reconciliation:

| Study ID | Therapeutic Area & Phase | Randomization | Site Groups | Seeded Risk / Testing Highlights |
| :--- | :--- | :--- | :--- | :--- |
| **`ONCO-101`** | Oncology · Phase III | `2:1` Active : Placebo | `US-East`, `EU-DACH`, `APAC-JP`, `EU-Nordic` | Near-expiry lot `SYN-O25X` in `EU-DACH`; 68-day cold-chain lead time in `APAC-JP` |
| **`CARD-204`** | Cardiovascular · Phase IIb | `1:1` Titration : Maintenance | `US-Midwest`, `EU-West`, `UK-Central`, `LATAM-BR` | Lean opening stock / surge demand in `US-Midwest`; near-expiry lot `SYN-C25X` in `LATAM-BR` |
| **`DIAB-302`** | Metabolic · Phase III | `3:1` Active Pen : Comparator | `US-West`, `EU-South`, `APAC-KR` | Zero-actual pause month (`2026-08`) in `EU-South` for safe MAPE division-by-zero handling; 72-day lead time + near-expiry lot `SYN-D25X` in `APAC-KR` |

---

## 5-Tab Workbench Features

1. **Demand Forecast:** KPI summary strip (Total Projected Kits, Peak Monthly Demand, Active Study/Site Groups, Selected Model + Holdout MAE/RMSE), interactive **Planned vs. Actual vs. Baseline vs. ML Forecast** chart with 80% prediction interval (toggleable between **Kit Demand** and **Enrolment**), clickable holdout model comparison table, inline **Kit-Requirement Rule Editor** (`Apply & recalculate`), `Save run snapshot`, and the **CFG Methodology Note**.
2. **Stock & Expiry:** Monthly roll-forward chart plotting **Projected Kit Demand**, **Expiry Replacement Events**, **Planned Replenishment**, **Closing Usable Stock**, and **Safety / Buffer Threshold Line**, paired with synthetic inventory lot and regional lead-time tables.
3. **What-If Simulator:** Asymmetric split console with live sliders for **Recruitment Pace (`-50%` to `+50%`)**, **Site Activation Delay (`0` to `+12 weeks`)**, **Safety Buffer Rule (`%` or fixed `days`)**, and **Treatment Schedule Adjustment (`-40%` to `+40%`)**. Includes side-by-side **Baseline vs. Scenario** chart, **Multi-Scenario Overlay** checkboxes, impact delta table, and isolated saving.
4. **Reconciliation:** Historical saved forecast run selector comparing past predictions against actual enrolment and derived kit consumption, displaying `MAE`, `RMSE`, `MAPE` (explicitly excluding zero-actual periods and marking future periods pending), bias bar chart, and period-by-period audit table.
5. **Risk Alerts:** Filterable advisory alert table flagging **Projected Stockout**, **Near-Expiry Exposure**, and **Lead-Time Breach** across studies/groups with an inline **`Acknowledge / Mark Reviewed`** workflow (reviewer name + optional note) persisted to the **Human Review Audit Log**.

---

## REST API Endpoints

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service health & guardrail mode check |
| `GET` | `/api/studies` | Study catalog, active kit rules, lead times, and inventory lots |
| `POST` | `/api/forecast/run` | Run `baseline`, `sklearn_ridge`, or `sklearn_gbr` forecast (`save_snapshot` optional) |
| `GET` | `/api/forecast/runs` | List historical & saved forecast snapshots |
| `GET` | `/api/forecast/reconcile/:runId` | Reconcile saved forecast run against actuals (`MAE`, `RMSE`, safe `MAPE`) |
| `PUT` | `/api/rules/:studyId` | Update `KitRequirementRule` quantities/ratios and bump `assumptions_version` |
| `GET` | `/api/scenarios` | List saved isolated What-If scenarios |
| `POST` | `/api/scenarios/run` | Execute isolated What-If simulation (`save: true` persists separately) |
| `DELETE` | `/api/scenarios/:scenarioId` | Remove a saved scenario |
| `GET` | `/api/alerts` | Filterable supply risk alerts (`stockout`, `near_expiry`, `lead_time_breach`) |
| `POST` | `/api/alerts/:alertId/acknowledge` | Record human review & note in audit log (no automated ordering) |
| `GET` | `/api/audit-log` | Retrieve append-only human review & rule-change audit history |
| `GET` | `/api/export/csv` | Export time-phased forecast or risk alert report as RFC-4180 CSV |

---

## Getting Started

### Prerequisites
- Node.js 20+ (tested with Node 22)
- npm

### Install & Run Locally

```bash
npm install
npm run dev
```

The Express API and Vite React frontend start together on **`http://localhost:3000`**.

### Build, Lint & Test

```bash
# Run automated evaluation & guardrail verification suite
npm run test

# Type-check TypeScript across client, shared, and server
npm run lint

# Build production frontend bundle
npm run build

# Start production server
npm start
```

---

## Verification Suite Results (`npm run test`)

Automated checks in `server/tests/supplycast.test.ts` validate all four core requirements:

1. **Holdout Backtest (`ONCO-101` out-of-sample):**
   - `baseline`: `MAE = 3.50` · `RMSE = 3.81`
   - `sklearn_ridge`: `MAE = 1.50` · `RMSE = 1.58`
   - `sklearn_gbr` *(ratio-normalized)*: `MAE = 2.50` · `RMSE = 2.55`
2. **Deterministic Kit-Rule Math:** Doubling a single visit rule (`ONCO-R1`) deterministically raises projected Jan 2027 demand (`40 -> 67 kits`) with zero hard-coded ratios.
3. **Seeded Risk Recall & Zero-Actual Guard:** Near-expiry lot `SYN-O25X` in `EU-DACH` triggers expected alerts, and `DIAB-302 / EU-South` zero-actual month (`2026-08`) yields `null` percent error instead of division by zero.
4. **Zero-PII & Scenario Isolation:** Recursive scanner confirms zero prohibited PII fields across seeded data and API outputs; saving a What-If scenario leaves `RecruitmentAggregate` and baseline `ForecastRun` records bit-for-bit unchanged.

---

## Project Structure

```text
├── README.md
├── package.json
├── server.ts                          # Express entrypoint + Vite middleware (port 3000)
├── shared/
│   └── types.ts                       # Shared TypeScript models for all 7 core entities
├── server/
│   ├── db.ts                          # Persistent JSON-backed store + strict scenario isolation
│   ├── seed.ts                        # Reproducible synthetic data (ONCO-101, CARD-204, DIAB-302)
│   ├── forecasting.ts                 # Baseline, L2 Ridge Regression & ratio-normalized GBR
│   ├── supplyEngine.ts                # Deterministic kit rules, stock/expiry, alerts, Zero-PII
│   ├── routes.ts                      # REST API & CSV export endpoints
│   └── tests/
│       └── supplycast.test.ts         # Automated backtest, math, recall & isolation tests
├── src/
│   ├── App.tsx                        # 3-zone header, Advisory-Only banner & 5-tab shell
│   ├── api.ts                         # Typed REST client
│   ├── index.css                      # Tailwind v4 theme tokens & tabular numeral styles
│   ├── main.tsx                       # Self-hosted font imports & app mount
│   └── components/
│       ├── DemandForecastTab.tsx      # KPIs, forecast chart, model table, editable kit rules
│       ├── StockExpiryTab.tsx         # Usable stock vs. demand/expiry chart & lot tables
│       ├── WhatIfSimulatorTab.tsx     # Isolated sliders, overlays & impact delta table
│       ├── ReconciliationTab.tsx      # Historical run vs. actual accuracy & bias chart
│       └── RiskAlertsTab.tsx          # Filterable alerts, human review gate & audit log
└── data/
    └── supplycast_store.json          # Auto-generated local persistence file
```

---

## 2-Minute Live Demo Walkthrough

1. **Demand Forecast (0:00–0:30):** Note the persistent **`Advisory-Only Supply Planning · Synthetic Demo Data (Zero PII)`** banner. Toggle between **Baseline**, **Ridge**, and **Boosted Trees** in the top bar (or click rows in the Holdout Model Comparison table) and switch the chart between **Kit demand** and **Enrolment**. Open **Edit rules**, increase `W0` kits/visit, and click **Apply & recalculate** to prove demand updates deterministically.
2. **Stock & Expiry (0:30–0:55):** Switch to `CARD-204` or `ONCO-101` (`EU-DACH`) to inspect closing usable stock dipping toward the dashed safety buffer, orange **Expiry replacement events**, and the flagged near-expiry synthetic lot.
3. **What-If Simulator (0:55–1:25):** Drag **Recruitment pace** to `+35%` and **Site activation delay** to `+4 wk`. Click **Save isolated scenario**, then check the saved scenario box to overlay multiple trajectories while confirming baseline records remain unchanged.
4. **Reconciliation (1:25–1:45):** Select **`DIAB-302 EU-South · Zero-Actual Pause Snapshot`** to show explicit `N/A (0)` safe MAPE handling for zero actuals and `Pending actuals` for future months.
5. **Risk Alerts & Export (1:45–2:00):** Filter by **Projected Stockout** or **Near-Expiry Exposure**, click **Acknowledge / Mark Reviewed**, record a planner note into the **Human Review Audit Log**, and click **Export CSV** in the top right.

---

## Disclaimer

SupplyCast AI is a prototype decision-support workbench built for the **Novartis NEST 3.0 (`NEST3-PS-04`)** challenge using synthetic, non-identifiable data only. All forecasts and alerts are strictly advisory and require human supply-planner validation before any operational action.
