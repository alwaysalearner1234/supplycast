# Google AI Studio Build Prompt: SupplyCast AI (`NEST3-PS-04`)

**Target Repository:** `https://github.com/alwaysalearner1234/Supplycastai`  
**Project Name:** **SupplyCast AI** — *Clinical Trial Supply Demand Forecasting*  
**Hackathon Track:** Novartis NEST 3.0 (`NEST3-PS-04`) / Hack On-Line 2027  
**Mode:** Advisory-Only Decision Support · Zero PII · Synthetic Data First

---

## Copy-Paste Prompt for Google AI Studio

> **Role:** You are a senior full-stack, data, and ML engineer. Build **SupplyCast AI**, a complete, runnable web prototype for **NEST3-PS-04: Clinical Trial Supply Demand Forecasting**, structured cleanly for the repository `https://github.com/alwaysalearner1234/Supplycastai`.
>
> ### 1. Core Objective
> Build an interactive, advisory-only supply-planning web application that generates **time-phased clinical trial medication kit-demand projections** at the **study** and **country/site-group** level. The application must compare a transparent **planning baseline** against **statistical / machine-learning recruitment models (`scikit-learn`)** using aggregated enrolment, visit schedules, study design, and configurable kit-requirement rules.
>
> ### 2. Non-Negotiable Scope & Privacy Guardrails
> - **ZERO Patient Identification (No PII):** Use **only** aggregated, non-identifiable study/country/site-group enrolment and visit counts. Never store or display patient names, IDs, or individual clinical records.
> - **ZERO Live System Integration:** Do **not** connect to live iCSM, IRT, NCV, S4, or RapidResponse systems.
> - **Advisory-Only (No Automated Decisions):** Every forecast, stock alert, and scenario comparison is informational and requires human planner review. Never trigger automated orders, shipments, or stock allocations.
> - **Synthetic Data First:** Seed realistic, clearly labeled **synthetic** datasets for 2–3 multi-country studies until official challenge datasets are supplied.
> - **No Hard-Coded Kit Ratios:** Never hard-code a single universal kit-per-patient number. Kit demand must be computed dynamically from configurable `KitRequirementRule` records (treatment arm, randomization ratio, visit schedule, medication quantity per visit, treatment duration, and site activation dates).
> - **CFG Note:** Display a clear methodology note explaining that *"CFG (Classifier-Free Guidance) Forecast Generation"* is the challenge brief's label for the forecast-generation step and is modeled here via transparent baseline + `scikit-learn` comparison until dataset-specific details are confirmed.
>
> ### 3. System Architecture & Rule-Based vs. ML Split
> Design a clean, modular architecture with strict separation between **deterministic supply math** and **ML recruitment forecasting**:
>
> - **Deterministic / Rule-Based Layer (Auditable & Repeatable):**
>   - `KitRequirementRule` engine: `projected_enrolment × treatment_allocation × visit_kit_qty`
>   - `InventorySnapshot` & `SupplyLeadTime` projection: usable stock minus demand, plus planned replenishment, expiry replacement, and configurable buffer rules
>   - Transparent threshold checks for shortage, near-expiry, and lead-time risk alerts
>   - Forecast-vs-Actual error calculation (`MAE`, `RMSE`, `MAPE` only when actuals > 0)
> - **AI / ML Layer (`scikit-learn`):**
>   - Recruitment pace forecasting (comparing a moving-average / planned-curve **Baseline** against `scikit-learn` regression / gradient boosting models on historical holdout periods)
>   - Uncertainty intervals around projected enrolment
> - **Human Review Gate:**
>   - All outputs include assumptions version, timestamp, and `Advisory Only — Requires Human Review` status.
>
> ### 4. Tech Stack
> - **Frontend:** React (Vite + TypeScript or JavaScript), Tailwind CSS, `Recharts` for interactive charts, `Lucide` icons.
> - **Backend:** Python 3.12 + FastAPI + Pydantic v2.
> - **Data & ML:** `pandas`, `numpy`, `scikit-learn`.
> - **Database:** SQLite (default for 1-command local/hackathon run) with SQLAlchemy models compatible with PostgreSQL.
> - **Testing:** `pytest` unit and evaluation suite.
>
> ### 5. Required Data Model (7 Core Entities)
> Implement all 7 entities in the database and API schemas:
> 1. **`ForecastRun`**: `run_id`, `study_id`, `period`, `method` (`baseline` | `sklearn_gbr` | `sklearn_ridge`), `created_at`, `assumptions_version`
> 2. **`RecruitmentAggregate`**: `study_id`, `country_site_group`, `period`, `planned_count`, `actual_count`
> 3. **`KitRequirementRule`**: `study_id`, `treatment_group`, `visit_code`, `kit_type`, `quantity`, `effective_version`
> 4. **`InventorySnapshot`**: `study_id`, `location_group`, `kit_type`, `available_qty`, `expiry_date`, `snapshot_date`
> 5. **`SupplyLeadTime`**: `study_or_supply_group`, `kit_type`, `lead_time_days`, `buffer_rule`
> 6. **`ForecastResult`**: `run_id`, `period`, `study_site_group`, `projected_enrolment`, `projected_kit_demand`, `projected_stock`
> 7. **`Scenario`**: `scenario_id`, `baseline_run_id`, `changed_assumptions` (JSON), `scenario_result_id` *(must remain strictly isolated from baseline & actual tables)*
>
> ### 6. UI Layout & 5-Tab Workbench Specification
> Include a persistent top banner: **`SupplyCast AI · Advisory-Only Supply Planning · Synthetic Demo Data (Zero PII)`**, study/country-group selectors, and **5 interactive tabs**:
> 1. **Demand Forecast:**
>    - KPI cards: Total Projected Kits, Peak Monthly Demand, Active Study/Site Groups, Model Selected (`Baseline` vs. `scikit-learn`).
>    - Interactive chart: **Planned vs. Actual vs. Baseline vs. ML Forecast** recruitment and kit demand over time (with uncertainty band).
> 2. **Stock & Expiry Projection:**
>    - Stacked/line chart comparing **Projected Kit Demand vs. Usable Stock** over monthly buckets, showing safety/buffer threshold line and **Expiry Replacement** events.
> 3. **What-If Scenario Simulator:**
>    - Interactive sliders/inputs: **Recruitment Pace (`-50%` to `+50%`)**, **Site Activation Delay (`0` to `+12 weeks`)**, **Buffer Rule (`%` or fixed days)**, and **Treatment Schedule Adjustment**.
>    - Side-by-side **Baseline vs. Scenario** comparison chart + delta table. Saving a scenario must never overwrite baseline or actual records.
> 4. **Forecast vs. Actual Reconciliation:**
>    - Historical forecast run selector comparing saved past predictions against actual enrolment/consumption, showing absolute and percentage error (with explicit handling when actuals are missing or zero).
> 5. **Advisory Supply Risk Alerts:**
>    - Filterable alert table flagging **Projected Stockout**, **Near-Expiry Exposure**, and **Lead-Time Breach** with study/group, period, reason, timestamp, and a human **`Acknowledge / Mark Reviewed`** action (stored in audit log; no auto-ordering).
>
> ### 7. Prioritized Hackathon Build Plan (`P0` Core MVP vs. `P1` Stretch)
> - **P0 (Must-Have Core MVP — Build & Verify First):**
>   - 7-entity SQLite/PostgreSQL schema + synthetic seed script for 3 multi-country studies (`ONCO-101`, `CARD-204`, `DIAB-302`)
>   - FastAPI backend: `/studies`, `/forecast/run`, `/scenarios/run`, `/alerts`, `/health`
>   - Deterministic `KitRequirementRule` + `InventorySnapshot` + `SupplyLeadTime` calculation engine
>   - Planning Baseline vs. `scikit-learn` recruitment model comparison
>   - React UI with Tabs 1, 2, 3, and 5 working end-to-end
> - **P1 (Stretch Layer-On — After P0 Passes):**
>   - Tab 4: Forecast-vs-Actual historical run reconciliation
>   - CSV/Excel export of time-phased kit demand & alert reports
>   - Multi-scenario comparison overlay
>
> ### 8. Evaluation & Verification Suite (`pytest`)
> Write automated tests in `backend/tests/` covering:
> 1. **Holdout Backtest:** Compare Baseline vs. `scikit-learn` on synthetic historical holdout periods (`MAE`, `RMSE`).
> 2. **Kit-Rule Math:** Verify `KitRequirementRule` changes (e.g., dose/visit updates) deterministically change kit demand without hard-coded ratios.
> 3. **Seeded Risk Recall:** Verify injected near-expiry lots and lead-time delays trigger the expected shortage/expiry alerts.
> 4. **Privacy & Isolation:** Verify zero PII fields exist in any API response and that `Scenario` runs never mutate `RecruitmentAggregate` or `ForecastRun` baseline records.
>
> ### 9. Required Repository Structure (`alwaysalearner1234/Supplycastai`)
> Generate clean, well-documented code organized as:
> ```text
> Supplycastai/
> ├── README.md                  # Setup, architecture, guardrails, and demo steps
> ├── backend/
> │   ├── app/
> │   │   ├── main.py            # FastAPI entrypoint & CORS
> │   │   ├── models.py          # SQLAlchemy models (7 entities)
> │   │   ├── schemas.py         # Pydantic v2 request/response schemas
> │   │   ├── seed.py            # Synthetic multi-country trial data generator
> │   │   ├── forecasting.py     # Baseline + scikit-learn recruitment models
> │   │   ├── supply_engine.py   # Deterministic kit-rule, stock, expiry & alert math
> │   │   └── routes.py          # REST API endpoints
> │   ├── tests/
> │   │   └── test_supplycast.py # Unit, backtest, alert & isolation tests
> │   └── requirements.txt
> └── frontend/
>     ├── package.json
>     ├── src/
>     │   ├── App.tsx            # 5-tab workbench + Advisory-Only banner
>     │   ├── api.ts             # Typed API client
>     │   └── components/        # DemandForecast, StockExpiry, WhatIfSimulator, Reconciliation, RiskAlerts
>     └── index.html
> ```
>
> Provide complete, working files with zero placeholders (`TODO` or `pass`), clear setup commands (`uvicorn` + `npm run dev` + `pytest`), and a 2-minute live demo walkthrough.
