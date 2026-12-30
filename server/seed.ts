/**
 * Deterministic synthetic multi-country clinical trial dataset generator.
 * ZERO PII: Strictly aggregated study / country-site-group counts only.
 * Clearly labeled synthetic demo data for Novartis NEST 3.0 (NEST3-PS-04).
 */

import type {
  ForecastRun,
  InventorySnapshot,
  KitRequirementRule,
  RecruitmentAggregate,
  StudyMeta,
  SupplyLeadTime,
} from '../shared/types';

// Generate YYYY-MM labels starting from startYear-startMonth
export function generateMonths(startYear: number, startMonth: number, count: number): string[] {
  const out: string[] = [];
  let y = startYear;
  let m = startMonth;
  for (let i = 0; i < count; i++) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

// Deterministic pseudo-random helper (Mulberry32) so seeds are 100% reproducible
function seededRand(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const HISTORICAL_MONTHS = generateMonths(2025, 7, 18); // 2025-07 .. 2026-12
export const FORECAST_MONTHS = generateMonths(2027, 1, 12); // 2027-01 .. 2027-12
export const ALL_MONTHS = [...HISTORICAL_MONTHS, ...FORECAST_MONTHS];
export const ORIGIN_PERIOD = '2026-12';

export function buildSeedData(): {
  studies: StudyMeta[];
  recruitmentAggregates: RecruitmentAggregate[];
  kitRequirementRules: KitRequirementRule[];
  inventorySnapshots: InventorySnapshot[];
  supplyLeadTimes: SupplyLeadTime[];
  historicalRuns: ForecastRun[];
  historicalPredictions: Record<string, Record<string, number>>; // run_id -> period -> predicted_enrolment
} {
  const studies: StudyMeta[] = [
    {
      study_id: 'ONCO-101',
      title: 'Solid Tumor Immunotherapy Phase III',
      phase: 'Phase III',
      therapeutic_area: 'Oncology',
      randomization_label: '2:1 (Active : Placebo)',
      countries: ['United States', 'Germany', 'Switzerland', 'Japan', 'Sweden'],
      site_groups: ['US-East', 'EU-DACH', 'APAC-JP', 'EU-Nordic'],
      kit_types: [
        { kit_type: 'ONCO-IV-250', description: '250mg IV Infusion Vial Pack', storage: '2–8°C Cold Chain' },
        { kit_type: 'ONCO-CTRL-PBO', description: 'Matched Placebo Infusion Pack', storage: '2–8°C Cold Chain' },
      ],
      assumptions_version: 'v2.4-2026-12',
      data_classification: 'Synthetic Demo Data (Zero PII)',
      active_sites_total: 48,
      target_enrolment: 720,
    },
    {
      study_id: 'CARD-204',
      title: 'Heart Failure Oral Modulator Phase IIb',
      phase: 'Phase IIb',
      therapeutic_area: 'Cardiovascular',
      randomization_label: '1:1 (Titration : Maintenance)',
      countries: ['United States', 'France', 'United Kingdom', 'Brazil'],
      site_groups: ['US-Midwest', 'EU-West', 'UK-Central', 'LATAM-BR'],
      kit_types: [
        { kit_type: 'CARD-TAB-10', description: '10mg Oral Titration Blister Kit', storage: '15–25°C Ambient' },
        { kit_type: 'CARD-TAB-25', description: '25mg Oral Maintenance Pack', storage: '15–25°C Ambient' },
      ],
      assumptions_version: 'v1.9-2026-12',
      data_classification: 'Synthetic Demo Data (Zero PII)',
      active_sites_total: 36,
      target_enrolment: 540,
    },
    {
      study_id: 'DIAB-302',
      title: 'Metabolic GLP-1 Analog Phase III',
      phase: 'Phase III',
      therapeutic_area: 'Metabolic',
      randomization_label: '3:1 (Active Pen : Comparator)',
      countries: ['United States', 'Spain', 'Italy', 'South Korea'],
      site_groups: ['US-West', 'EU-South', 'APAC-KR'],
      kit_types: [
        { kit_type: 'DIAB-PEN-10', description: 'Weekly Auto-Injector Pen Pack', storage: '2–8°C Cold Chain' },
        { kit_type: 'DIAB-CTRL-00', description: 'Comparator Injector Pen Pack', storage: '2–8°C Cold Chain' },
      ],
      assumptions_version: 'v3.1-2026-12',
      data_classification: 'Synthetic Demo Data (Zero PII)',
      active_sites_total: 41,
      target_enrolment: 610,
    },
  ];

  // Dynamic, editable KitRequirementRule records (no hard-coded global ratios)
  const kitRequirementRules: KitRequirementRule[] = [
    // ONCO-101: 2:1 Active:Placebo, visits at W0, W4, W8, W12, W16
    {
      rule_id: 'ONCO-R1',
      study_id: 'ONCO-101',
      treatment_group: 'Active Immunotherapy',
      allocation_ratio: 0.6667,
      visit_code: 'W0',
      visit_month_offset: 0,
      kit_type: 'ONCO-IV-250',
      quantity: 2,
      effective_version: 'v2.4-2026-12',
      treatment_duration_months: 6,
    },
    {
      rule_id: 'ONCO-R2',
      study_id: 'ONCO-101',
      treatment_group: 'Active Immunotherapy',
      allocation_ratio: 0.6667,
      visit_code: 'W4',
      visit_month_offset: 1,
      kit_type: 'ONCO-IV-250',
      quantity: 1,
      effective_version: 'v2.4-2026-12',
      treatment_duration_months: 6,
    },
    {
      rule_id: 'ONCO-R3',
      study_id: 'ONCO-101',
      treatment_group: 'Active Immunotherapy',
      allocation_ratio: 0.6667,
      visit_code: 'W8',
      visit_month_offset: 2,
      kit_type: 'ONCO-IV-250',
      quantity: 2,
      effective_version: 'v2.4-2026-12',
      treatment_duration_months: 6,
    },
    {
      rule_id: 'ONCO-R4',
      study_id: 'ONCO-101',
      treatment_group: 'Matched Placebo',
      allocation_ratio: 0.3333,
      visit_code: 'W0',
      visit_month_offset: 0,
      kit_type: 'ONCO-CTRL-PBO',
      quantity: 2,
      effective_version: 'v2.4-2026-12',
      treatment_duration_months: 6,
    },
    {
      rule_id: 'ONCO-R5',
      study_id: 'ONCO-101',
      treatment_group: 'Matched Placebo',
      allocation_ratio: 0.3333,
      visit_code: 'W4',
      visit_month_offset: 1,
      kit_type: 'ONCO-CTRL-PBO',
      quantity: 1,
      effective_version: 'v2.4-2026-12',
      treatment_duration_months: 6,
    },

    // CARD-204: 1:1 split titration vs maintenance
    {
      rule_id: 'CARD-R1',
      study_id: 'CARD-204',
      treatment_group: 'Low-Dose Titration Arm',
      allocation_ratio: 0.5,
      visit_code: 'W0',
      visit_month_offset: 0,
      kit_type: 'CARD-TAB-10',
      quantity: 2,
      effective_version: 'v1.9-2026-12',
      treatment_duration_months: 4,
    },
    {
      rule_id: 'CARD-R2',
      study_id: 'CARD-204',
      treatment_group: 'Low-Dose Titration Arm',
      allocation_ratio: 0.5,
      visit_code: 'W4',
      visit_month_offset: 1,
      kit_type: 'CARD-TAB-10',
      quantity: 2,
      effective_version: 'v1.9-2026-12',
      treatment_duration_months: 4,
    },
    {
      rule_id: 'CARD-R3',
      study_id: 'CARD-204',
      treatment_group: 'High-Dose Maintenance Arm',
      allocation_ratio: 0.5,
      visit_code: 'W0',
      visit_month_offset: 0,
      kit_type: 'CARD-TAB-25',
      quantity: 1,
      effective_version: 'v1.9-2026-12',
      treatment_duration_months: 4,
    },
    {
      rule_id: 'CARD-R4',
      study_id: 'CARD-204',
      treatment_group: 'High-Dose Maintenance Arm',
      allocation_ratio: 0.5,
      visit_code: 'W8',
      visit_month_offset: 2,
      kit_type: 'CARD-TAB-25',
      quantity: 3,
      effective_version: 'v1.9-2026-12',
      treatment_duration_months: 4,
    },

    // DIAB-302: 3:1 Active Pen : Comparator
    {
      rule_id: 'DIAB-R1',
      study_id: 'DIAB-302',
      treatment_group: 'Active GLP-1 Arm',
      allocation_ratio: 0.75,
      visit_code: 'W0',
      visit_month_offset: 0,
      kit_type: 'DIAB-PEN-10',
      quantity: 2,
      effective_version: 'v3.1-2026-12',
      treatment_duration_months: 5,
    },
    {
      rule_id: 'DIAB-R2',
      study_id: 'DIAB-302',
      treatment_group: 'Active GLP-1 Arm',
      allocation_ratio: 0.75,
      visit_code: 'W4',
      visit_month_offset: 1,
      kit_type: 'DIAB-PEN-10',
      quantity: 2,
      effective_version: 'v3.1-2026-12',
      treatment_duration_months: 5,
    },
    {
      rule_id: 'DIAB-R3',
      study_id: 'DIAB-302',
      treatment_group: 'Comparator Arm',
      allocation_ratio: 0.25,
      visit_code: 'W0',
      visit_month_offset: 0,
      kit_type: 'DIAB-CTRL-00',
      quantity: 2,
      effective_version: 'v3.1-2026-12',
      treatment_duration_months: 5,
    },
  ];

  // RecruitmentAggregate: 18 historical months + 12 planned forecast months
  const recruitmentAggregates: RecruitmentAggregate[] = [];
  const rand = seededRand(202704);

  const groupConfigs: Record<
    string,
    { base: number; growth: number; surge: number; sites: number; zeroPeriod?: string }
  > = {
    'ONCO-101:US-East': { base: 14, growth: 0.45, surge: 1.18, sites: 16 },
    'ONCO-101:EU-DACH': { base: 11, growth: 0.35, surge: 0.94, sites: 14 },
    'ONCO-101:APAC-JP': { base: 8, growth: 0.3, surge: 1.24, sites: 10 },
    'ONCO-101:EU-Nordic': { base: 6, growth: 0.2, surge: 1.05, sites: 8 },
    'CARD-204:US-Midwest': { base: 12, growth: 0.4, surge: 1.32, sites: 12 },
    'CARD-204:EU-West': { base: 9, growth: 0.25, surge: 0.98, sites: 10 },
    'CARD-204:UK-Central': { base: 7, growth: 0.22, surge: 1.08, sites: 7 },
    'CARD-204:LATAM-BR': { base: 8, growth: 0.32, surge: 0.88, sites: 7 },
    'DIAB-302:US-West': { base: 16, growth: 0.5, surge: 1.16, sites: 18 },
    'DIAB-302:EU-South': { base: 11, growth: 0.3, surge: 1.04, sites: 13, zeroPeriod: '2026-08' }, // intentional zero-actual month for safe MAPE testing
    'DIAB-302:APAC-KR': { base: 10, growth: 0.42, surge: 1.28, sites: 10 },
  };

  for (const study of studies) {
    for (const group of study.site_groups) {
      const cfg = groupConfigs[`${study.study_id}:${group}`];
      ALL_MONTHS.forEach((period, idx) => {
        const monthNum = parseInt(period.slice(5, 7), 10);
        // Subtle clinical trial seasonality (dip in Aug/Dec holidays, ramp in spring/fall)
        const seasonal = 1 + 0.14 * Math.sin(((monthNum - 2) / 12) * Math.PI * 2);
        const planned = Math.max(2, Math.round((cfg.base + cfg.growth * Math.min(idx, 18)) * seasonal));
        let actual: number | null = null;

        if (idx < HISTORICAL_MONTHS.length) {
          if (cfg.zeroPeriod && period === cfg.zeroPeriod) {
            actual = 0; // Explicitly zero actual enrolment (site pause) for reconciliation testing
          } else {
            const trendDrift = idx > 9 ? cfg.surge : 0.96 + idx * 0.012;
            const noise = 0.88 + rand() * 0.24;
            actual = Math.max(0, Math.round(planned * trendDrift * noise));
          }
        }

        recruitmentAggregates.push({
          study_id: study.study_id,
          country_site_group: group,
          period,
          planned_count: planned,
          actual_count: actual,
          active_sites: Math.min(cfg.sites, Math.max(2, Math.round(cfg.sites * (0.45 + Math.min(idx, 12) / 22)))),
        });
      });
    }
  }

  // SupplyLeadTime records
  const supplyLeadTimes: SupplyLeadTime[] = [
    // ONCO-101
    {
      study_or_supply_group: 'ONCO-101:US-East',
      study_id: 'ONCO-101',
      country_site_group: 'US-East',
      kit_type: 'ONCO-IV-250',
      lead_time_days: 42,
      buffer_rule: { type: 'percent', value: 25 },
    },
    {
      study_or_supply_group: 'ONCO-101:EU-DACH',
      study_id: 'ONCO-101',
      country_site_group: 'EU-DACH',
      kit_type: 'ONCO-IV-250',
      lead_time_days: 35,
      buffer_rule: { type: 'percent', value: 25 },
    },
    {
      study_or_supply_group: 'ONCO-101:APAC-JP',
      study_id: 'ONCO-101',
      country_site_group: 'APAC-JP',
      kit_type: 'ONCO-IV-250',
      lead_time_days: 68, // long cold-chain customs lead time
      buffer_rule: { type: 'days', value: 60 },
    },
    {
      study_or_supply_group: 'ONCO-101:EU-Nordic',
      study_id: 'ONCO-101',
      country_site_group: 'EU-Nordic',
      kit_type: 'ONCO-IV-250',
      lead_time_days: 40,
      buffer_rule: { type: 'percent', value: 20 },
    },
    // CARD-204
    {
      study_or_supply_group: 'CARD-204:US-Midwest',
      study_id: 'CARD-204',
      country_site_group: 'US-Midwest',
      kit_type: 'CARD-TAB-10',
      lead_time_days: 35,
      buffer_rule: { type: 'percent', value: 25 },
    },
    {
      study_or_supply_group: 'CARD-204:EU-West',
      study_id: 'CARD-204',
      country_site_group: 'EU-West',
      kit_type: 'CARD-TAB-10',
      lead_time_days: 30,
      buffer_rule: { type: 'percent', value: 20 },
    },
    {
      study_or_supply_group: 'CARD-204:UK-Central',
      study_id: 'CARD-204',
      country_site_group: 'UK-Central',
      kit_type: 'CARD-TAB-25',
      lead_time_days: 45,
      buffer_rule: { type: 'days', value: 45 },
    },
    {
      study_or_supply_group: 'CARD-204:LATAM-BR',
      study_id: 'CARD-204',
      country_site_group: 'LATAM-BR',
      kit_type: 'CARD-TAB-10',
      lead_time_days: 62,
      buffer_rule: { type: 'days', value: 55 },
    },
    // DIAB-302
    {
      study_or_supply_group: 'DIAB-302:US-West',
      study_id: 'DIAB-302',
      country_site_group: 'US-West',
      kit_type: 'DIAB-PEN-10',
      lead_time_days: 38,
      buffer_rule: { type: 'percent', value: 25 },
    },
    {
      study_or_supply_group: 'DIAB-302:EU-South',
      study_id: 'DIAB-302',
      country_site_group: 'EU-South',
      kit_type: 'DIAB-PEN-10',
      lead_time_days: 35,
      buffer_rule: { type: 'percent', value: 20 },
    },
    {
      study_or_supply_group: 'DIAB-302:APAC-KR',
      study_id: 'DIAB-302',
      country_site_group: 'APAC-KR',
      kit_type: 'DIAB-PEN-10',
      lead_time_days: 72, // intentional tight customs lead-time risk
      buffer_rule: { type: 'days', value: 65 },
    },
  ];

  // InventorySnapshot lots (with seeded near-expiry lots & realistic replenishments)
  const inventorySnapshots: InventorySnapshot[] = [
    // ONCO-101
    {
      snapshot_id: 'INV-O1',
      study_id: 'ONCO-101',
      location_group: 'US-East',
      kit_type: 'ONCO-IV-250',
      lot_code: 'SYN-O26A',
      available_qty: 210,
      expiry_date: '2027-08-31',
      snapshot_date: '2026-12-28',
      planned_replenishment_qty: 260,
      replenishment_period: '2027-04',
    },
    {
      snapshot_id: 'INV-O2',
      study_id: 'ONCO-101',
      location_group: 'US-East',
      kit_type: 'ONCO-CTRL-PBO',
      lot_code: 'SYN-O26B',
      available_qty: 120,
      expiry_date: '2027-10-31',
      snapshot_date: '2026-12-28',
      planned_replenishment_qty: 150,
      replenishment_period: '2027-06',
    },
    {
      snapshot_id: 'INV-O3',
      study_id: 'ONCO-101',
      location_group: 'EU-DACH',
      kit_type: 'ONCO-IV-250',
      lot_code: 'SYN-O25X', // Seeded near-expiry lot (expires Feb 2027)
      available_qty: 96,
      expiry_date: '2027-02-28',
      snapshot_date: '2026-12-28',
      planned_replenishment_qty: 190,
      replenishment_period: '2027-05',
    },
    {
      snapshot_id: 'INV-O4',
      study_id: 'ONCO-101',
      location_group: 'EU-DACH',
      kit_type: 'ONCO-CTRL-PBO',
      lot_code: 'SYN-O26C',
      available_qty: 115,
      expiry_date: '2027-11-30',
      snapshot_date: '2026-12-28',
    },
    {
      snapshot_id: 'INV-O5',
      study_id: 'ONCO-101',
      location_group: 'APAC-JP',
      kit_type: 'ONCO-IV-250',
      lot_code: 'SYN-O26D',
      available_qty: 110, // tight relative to 68-day lead time & surge demand
      expiry_date: '2027-09-30',
      snapshot_date: '2026-12-28',
      planned_replenishment_qty: 180,
      replenishment_period: '2027-07',
    },
    {
      snapshot_id: 'INV-O6',
      study_id: 'ONCO-101',
      location_group: 'EU-Nordic',
      kit_type: 'ONCO-IV-250',
      lot_code: 'SYN-O26E',
      available_qty: 145,
      expiry_date: '2027-12-31',
      snapshot_date: '2026-12-28',
      planned_replenishment_qty: 140,
      replenishment_period: '2027-06',
    },
    {
      snapshot_id: 'INV-O7',
      study_id: 'ONCO-101',
      location_group: 'US-East',
      kit_type: 'ONCO-IV-250',
      lot_code: 'SYN-O27R',
      available_qty: 180,
      expiry_date: '2028-02-28',
      snapshot_date: '2026-12-28',
      planned_replenishment_qty: 280,
      replenishment_period: '2027-08',
    },

    // CARD-204
    {
      snapshot_id: 'INV-C1',
      study_id: 'CARD-204',
      location_group: 'US-Midwest',
      kit_type: 'CARD-TAB-10',
      lot_code: 'SYN-C26A',
      available_qty: 130, // intentionally lean to surface stockout alert
      expiry_date: '2027-07-31',
      snapshot_date: '2026-12-28',
      planned_replenishment_qty: 160,
      replenishment_period: '2027-05',
    },
    {
      snapshot_id: 'INV-C2',
      study_id: 'CARD-204',
      location_group: 'EU-West',
      kit_type: 'CARD-TAB-10',
      lot_code: 'SYN-C26B',
      available_qty: 185,
      expiry_date: '2027-10-31',
      snapshot_date: '2026-12-28',
      planned_replenishment_qty: 170,
      replenishment_period: '2027-06',
    },
    {
      snapshot_id: 'INV-C3',
      study_id: 'CARD-204',
      location_group: 'UK-Central',
      kit_type: 'CARD-TAB-25',
      lot_code: 'SYN-C26C',
      available_qty: 160,
      expiry_date: '2027-09-30',
      snapshot_date: '2026-12-28',
      planned_replenishment_qty: 150,
      replenishment_period: '2027-07',
    },
    {
      snapshot_id: 'INV-C4',
      study_id: 'CARD-204',
      location_group: 'LATAM-BR',
      kit_type: 'CARD-TAB-10',
      lot_code: 'SYN-C25X', // Seeded near-expiry lot (expires Mar 2027)
      available_qty: 84,
      expiry_date: '2027-03-15',
      snapshot_date: '2026-12-28',
      planned_replenishment_qty: 150,
      replenishment_period: '2027-04',
    },
    {
      snapshot_id: 'INV-C5',
      study_id: 'CARD-204',
      location_group: 'US-Midwest',
      kit_type: 'CARD-TAB-25',
      lot_code: 'SYN-C26D',
      available_qty: 150,
      expiry_date: '2027-11-30',
      snapshot_date: '2026-12-28',
      planned_replenishment_qty: 180,
      replenishment_period: '2027-08',
    },

    // DIAB-302
    {
      snapshot_id: 'INV-D1',
      study_id: 'DIAB-302',
      location_group: 'US-West',
      kit_type: 'DIAB-PEN-10',
      lot_code: 'SYN-D26A',
      available_qty: 280,
      expiry_date: '2027-09-30',
      snapshot_date: '2026-12-28',
      planned_replenishment_qty: 310,
      replenishment_period: '2027-05',
    },
    {
      snapshot_id: 'INV-D2',
      study_id: 'DIAB-302',
      location_group: 'EU-South',
      kit_type: 'DIAB-PEN-10',
      lot_code: 'SYN-D26B',
      available_qty: 190,
      expiry_date: '2027-10-31',
      snapshot_date: '2026-12-28',
      planned_replenishment_qty: 200,
      replenishment_period: '2027-06',
    },
    {
      snapshot_id: 'INV-D3',
      study_id: 'DIAB-302',
      location_group: 'APAC-KR',
      kit_type: 'DIAB-PEN-10',
      lot_code: 'SYN-D25X', // Seeded near-expiry + lead time breach lot
      available_qty: 108,
      expiry_date: '2027-02-20',
      snapshot_date: '2026-12-28',
      planned_replenishment_qty: 210,
      replenishment_period: '2027-06',
    },
    {
      snapshot_id: 'INV-D4',
      study_id: 'DIAB-302',
      location_group: 'US-West',
      kit_type: 'DIAB-CTRL-00',
      lot_code: 'SYN-D26C',
      available_qty: 165,
      expiry_date: '2027-12-31',
      snapshot_date: '2026-12-28',
      planned_replenishment_qty: 170,
      replenishment_period: '2027-07',
    },
  ];

  // Historical saved forecast runs for Reconciliation tab
  const historicalRuns: ForecastRun[] = [
    {
      run_id: 'HIST-ONCO-Q2-BASE',
      study_id: 'ONCO-101',
      country_site_group: 'ALL',
      period: '2026-06',
      method: 'baseline',
      created_at: '2026-06-30T09:15:00Z',
      assumptions_version: 'v2.2-2026-06',
      is_historical_snapshot: true,
      label: 'ONCO-101 · 2026-Q2 Baseline Snapshot',
    },
    {
      run_id: 'HIST-ONCO-Q2-GBR',
      study_id: 'ONCO-101',
      country_site_group: 'ALL',
      period: '2026-06',
      method: 'sklearn_gbr',
      created_at: '2026-06-30T09:20:00Z',
      assumptions_version: 'v2.2-2026-06',
      is_historical_snapshot: true,
      label: 'ONCO-101 · 2026-Q2 Gradient Boosted Snapshot',
    },
    {
      run_id: 'HIST-CARD-Q2-RIDGE',
      study_id: 'CARD-204',
      country_site_group: 'ALL',
      period: '2026-06',
      method: 'sklearn_ridge',
      created_at: '2026-06-29T14:10:00Z',
      assumptions_version: 'v1.8-2026-06',
      is_historical_snapshot: true,
      label: 'CARD-204 · 2026-Q2 Ridge Snapshot',
    },
    {
      run_id: 'HIST-DIAB-Q2-EUSOUTH',
      study_id: 'DIAB-302',
      country_site_group: 'EU-South',
      period: '2026-06',
      method: 'baseline',
      created_at: '2026-06-28T11:45:00Z',
      assumptions_version: 'v3.0-2026-06',
      is_historical_snapshot: true,
      label: 'DIAB-302 EU-South · Zero-Actual Pause Snapshot',
    },
  ];

  // Build realistic past predictions for 2026-07 .. 2027-02 (so 6 months have actuals & 2 are pending)
  const historicalPredictions: Record<string, Record<string, number>> = {};
  const reconcileHorizon = generateMonths(2026, 7, 8);

  const sumActualFor = (studyId: string, group: string, period: string): number => {
    const rows = recruitmentAggregates.filter(
      (r) =>
        r.study_id === studyId &&
        (group === 'ALL' || r.country_site_group === group) &&
        r.period === period
    );
    return rows.reduce((acc, r) => acc + (r.actual_count ?? r.planned_count), 0);
  };

  for (const hr of historicalRuns) {
    const preds: Record<string, number> = {};
    reconcileHorizon.forEach((p, idx) => {
      const ref = sumActualFor(hr.study_id, hr.country_site_group, p);
      if (hr.method === 'baseline') {
        preds[p] = Math.max(4, Math.round(ref * (0.87 + (idx % 3) * 0.04)));
      } else if (hr.method === 'sklearn_ridge') {
        preds[p] = Math.max(4, Math.round(ref * (0.94 + (idx % 2 === 0 ? 0.05 : -0.04))));
      } else {
        preds[p] = Math.max(4, Math.round(ref * (0.97 + (idx % 2 === 0 ? 0.03 : -0.025))));
      }
      // For DIAB-302 EU-South zero-actual pause month, keep a positive historical forecast
      if (hr.run_id === 'HIST-DIAB-Q2-EUSOUTH' && p === '2026-08') {
        preds[p] = 12;
      }
    });
    historicalPredictions[hr.run_id] = preds;
  }

  return {
    studies,
    recruitmentAggregates,
    kitRequirementRules,
    inventorySnapshots,
    supplyLeadTimes,
    historicalRuns,
    historicalPredictions,
  };
}
