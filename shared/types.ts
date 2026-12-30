/**
 * Shared domain types for SupplyCast AI (NEST3-PS-04).
 * Strictly aggregated clinical supply entities — ZERO PII.
 */

export type ForecastMethod = 'baseline' | 'sklearn_ridge' | 'sklearn_gbr';

export type BufferRuleType = 'percent' | 'days';

export type AlertType = 'stockout' | 'near_expiry' | 'lead_time_breach';

export type AlertSeverity = 'critical' | 'warning' | 'advisory';

export type AlertStatus = 'open' | 'acknowledged';

// 1. ForecastRun entity
export interface ForecastRun {
  run_id: string;
  study_id: string;
  country_site_group: string; // 'ALL' or specific group
  period: string; // Forecast origin period (e.g., '2026-12')
  method: ForecastMethod;
  created_at: string;
  assumptions_version: string;
  is_historical_snapshot?: boolean;
  label?: string;
}

// 2. RecruitmentAggregate entity
export interface RecruitmentAggregate {
  study_id: string;
  country_site_group: string;
  period: string; // YYYY-MM
  planned_count: number;
  actual_count: number | null; // null for future forecast horizon
  active_sites: number;
}

// 3. KitRequirementRule entity
export interface KitRequirementRule {
  rule_id: string;
  study_id: string;
  treatment_group: string; // e.g., 'Active Immunotherapy', 'Matched Placebo'
  allocation_ratio: number; // e.g., 0.6667 for 2:1 randomization
  visit_code: string; // e.g., 'W0', 'W4', 'W8'
  visit_month_offset: number; // integer months from enrolment
  kit_type: string;
  quantity: number; // kits dispensed per randomized subject at this visit
  effective_version: string;
  treatment_duration_months: number;
}

// 4. InventorySnapshot entity
export interface InventorySnapshot {
  snapshot_id: string;
  study_id: string;
  location_group: string;
  kit_type: string;
  lot_code: string;
  available_qty: number;
  expiry_date: string; // YYYY-MM-DD
  snapshot_date: string; // YYYY-MM-DD
  planned_replenishment_qty?: number;
  replenishment_period?: string; // YYYY-MM
}

// 5. SupplyLeadTime entity
export interface SupplyLeadTime {
  study_or_supply_group: string; // `${study_id}:${group}` or `${study_id}:ALL`
  study_id: string;
  country_site_group: string;
  kit_type: string;
  lead_time_days: number;
  buffer_rule: {
    type: BufferRuleType;
    value: number; // % of monthly demand (e.g., 25) or fixed days of cover (e.g., 45)
  };
}

// 6. ForecastResult entity
export interface ForecastResult {
  run_id: string;
  period: string; // YYYY-MM
  study_site_group: string;
  is_actual: boolean;
  planned_enrolment: number;
  actual_enrolment: number | null;
  baseline_enrolment: number;
  projected_enrolment: number;
  lower_80: number;
  upper_80: number;
  lower_95: number;
  upper_95: number;
  baseline_kit_demand: number;
  projected_kit_demand: number;
  kit_demand_lower_80: number;
  kit_demand_upper_80: number;
  opening_stock: number;
  replenishment_qty: number;
  expiring_qty: number;
  expiry_replacement_qty: number;
  projected_stock: number; // closing usable stock
  safety_buffer_qty: number;
  days_of_cover: number | null;
  stock_status: 'healthy' | 'below_buffer' | 'stockout';
}

// 7. Scenario entity (strictly isolated from baseline & actual tables)
export interface ScenarioAssumptions {
  name: string;
  recruitment_pace_pct: number; // -50 to +50
  site_activation_delay_weeks: number; // 0 to 12
  buffer_rule_type: BufferRuleType;
  buffer_rule_value: number; // e.g., 10-80 (%) or 15-120 (days)
  treatment_schedule_pct: number; // -40 to +40
}

export interface Scenario {
  scenario_id: string;
  study_id: string;
  country_site_group: string;
  baseline_run_id: string;
  method: ForecastMethod;
  created_at: string;
  changed_assumptions: ScenarioAssumptions;
  scenario_result_id: string;
  results: ForecastResult[];
  summary: ScenarioSummary;
}

export interface ScenarioSummary {
  baseline_total_kits: number;
  scenario_total_kits: number;
  kit_delta: number;
  kit_delta_pct: number;
  baseline_peak_kits: number;
  scenario_peak_kits: number;
  baseline_stockout_months: number;
  scenario_stockout_months: number;
  baseline_min_stock: number;
  scenario_min_stock: number;
  advisory_note: string;
}

export interface StudyMeta {
  study_id: string;
  title: string;
  phase: string;
  therapeutic_area: string;
  randomization_label: string;
  countries: string[];
  site_groups: string[];
  kit_types: { kit_type: string; description: string; storage: string }[];
  assumptions_version: string;
  data_classification: 'Synthetic Demo Data (Zero PII)';
  active_sites_total: number;
  target_enrolment: number;
}

export interface BacktestMetrics {
  method: ForecastMethod;
  holdout_periods: string[];
  mae: number;
  rmse: number;
  mape: number | null; // null if all actuals are 0
  mape_excluded_zero_count: number;
  residual_std: number;
}

export interface MethodComparison {
  method: ForecastMethod;
  label: string;
  mae: number;
  rmse: number;
  mape: number | null;
}

export interface SupplyAlert {
  alert_id: string;
  study_id: string;
  country_site_group: string;
  kit_type: string;
  period: string;
  alert_type: AlertType;
  severity: AlertSeverity;
  reason: string;
  exposure_qty: number;
  threshold_label: string;
  created_at: string;
  status: AlertStatus;
  reviewed_by?: string;
  reviewed_at?: string;
  review_note?: string;
  advisory_only: true;
}

export interface AuditLogEntry {
  entry_id: string;
  timestamp: string;
  action: 'alert_acknowledged' | 'scenario_saved' | 'rule_updated' | 'forecast_generated';
  actor: string;
  study_id: string;
  target_id: string;
  summary: string;
  note?: string;
}

export interface ReconciliationRow {
  period: string;
  predicted_enrolment: number;
  actual_enrolment: number | null;
  enrolment_error: number | null;
  enrolment_abs_error: number | null;
  enrolment_pct_error: number | null; // null when actual === 0 or null
  predicted_kits: number;
  actual_kits: number | null;
  kit_error: number | null;
  kit_abs_error: number | null;
  kit_pct_error: number | null;
  note: string;
}

export interface ReconciliationReport {
  run: ForecastRun;
  rows: ReconciliationRow[];
  metrics: {
    evaluated_periods: number;
    missing_actual_periods: number;
    zero_actual_periods: number;
    enrolment_mae: number | null;
    enrolment_rmse: number | null;
    enrolment_mape: number | null;
    kit_mae: number | null;
    kit_rmse: number | null;
    kit_mape: number | null;
  };
}

export interface ForecastResponse {
  run: ForecastRun;
  results: ForecastResult[];
  backtest: BacktestMetrics;
  comparison: MethodComparison[];
  alerts: SupplyAlert[];
  inventory_lots: InventorySnapshot[];
  lead_times: SupplyLeadTime[];
  rules: KitRequirementRule[];
  kpis: {
    total_projected_kits: number;
    baseline_total_kits: number;
    peak_monthly_demand: number;
    peak_period: string;
    active_site_groups: number;
    open_alerts_count: number;
    expiring_kits_90d: number;
    total_usable_stock: number;
  };
  methodology_note: string;
  advisory_banner: string;
  privacy_statement: string;
}

export interface StudyDetailPayload {
  meta: StudyMeta;
  rules: KitRequirementRule[];
  lead_times: SupplyLeadTime[];
  inventory_lots: InventorySnapshot[];
  historical_run_count: number;
}
