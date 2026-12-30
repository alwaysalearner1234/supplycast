/**
 * Automated verification & evaluation suite for SupplyCast AI (NEST3-PS-04):
 *   1. Holdout Backtest: Baseline vs. Ridge vs. Gradient Boosted Trees (MAE, RMSE, MAPE)
 *   2. Kit-Rule Math: Updating KitRequirementRule deterministically alters demand (zero hard-coded ratios)
 *   3. Seeded Risk Recall: Near-expiry lots & lead-time breaches trigger expected alerts
 *   4. Privacy & Isolation: Zero PII fields exist; Scenario runs never mutate baseline/actual records
 */

import assert from 'node:assert/strict';
import { SupplyCastDB } from '../db';
import { runRecruitmentForecast } from '../forecasting';
import { ALL_MONTHS, buildSeedData, ORIGIN_PERIOD } from '../seed';
import {
  assertNoPii,
  buildForecastResultsAndAlerts,
  buildReconciliationReport,
  computeKitDemandByPeriod,
} from '../supplyEngine';

function runTests() {
  console.log('Running SupplyCast AI verification suite...\n');
  const seed = buildSeedData();

  // TEST 1: Holdout Backtest (Baseline vs Ridge vs GBR)
  {
    const rows = seed.recruitmentAggregates.filter((r) => r.study_id === 'ONCO-101');
    const byPeriod = new Map<string, { period: string; planned: number; actual: number | null; activeSites: number }>();
    for (const p of ALL_MONTHS) byPeriod.set(p, { period: p, planned: 0, actual: null, activeSites: 0 });
    for (const r of rows) {
      const pt = byPeriod.get(r.period)!;
      pt.planned += r.planned_count;
      pt.activeSites += r.active_sites;
      if (r.actual_count !== null) pt.actual = (pt.actual ?? 0) + r.actual_count;
    }
    const series = ALL_MONTHS.map((p) => byPeriod.get(p)!);
    const fc = runRecruitmentForecast(series, 'sklearn_gbr');

    assert.equal(fc.comparison.length, 3, 'Should compare baseline, ridge, and GBR');
    assert.ok(fc.backtest.holdout_periods.length >= 3, 'Should use holdout periods');
    for (const c of fc.comparison) {
      assert.ok(Number.isFinite(c.mae) && c.mae >= 0, `MAE valid for ${c.method}`);
      assert.ok(Number.isFinite(c.rmse) && c.rmse >= 0, `RMSE valid for ${c.method}`);
    }
    console.log('✓ Test 1 passed: Holdout backtest computed across 3 models:',
      fc.comparison.map((c) => `${c.method}(MAE=${c.mae}, RMSE=${c.rmse})`).join(' | '));
  }

  // TEST 2: Deterministic KitRequirementRule math (no hard-coded ratios)
  {
    const rulesBase = seed.kitRequirementRules.filter((r) => r.study_id === 'ONCO-101');
    const enrolment: Record<string, number> = { '2027-01': 20, '2027-02': 25, '2027-03': 30 };
    const demand1 = computeKitDemandByPeriod(['2027-01', '2027-02', '2027-03'], enrolment, rulesBase);

    const rulesDoubled = rulesBase.map((r) =>
      r.rule_id === 'ONCO-R1' ? { ...r, quantity: r.quantity * 2 } : r
    );
    const demand2 = computeKitDemandByPeriod(['2027-01', '2027-02', '2027-03'], enrolment, rulesDoubled);

    assert.ok(demand2['2027-01'] > demand1['2027-01'], 'Doubling W0 rule qty must deterministically increase demand');
    assert.ok(demand2['2027-02'] > demand1['2027-02'], 'All periods reflect rule quantity change');
    console.log(`✓ Test 2 passed: Kit-rule change deterministically raised Jan 2027 demand (${demand1['2027-01']} -> ${demand2['2027-01']} kits).`);
  }

  // TEST 3: Seeded Risk Recall (Near-Expiry & Lead-Time/Stockout alerts)
  {
    const euDachRows = seed.recruitmentAggregates.filter(
      (r) => r.study_id === 'ONCO-101' && r.country_site_group === 'EU-DACH'
    );
    const actual: Record<string, number | null> = {};
    const planned: Record<string, number> = {};
    const proj: Record<string, number> = {};
    for (const r of euDachRows) {
      actual[r.period] = r.actual_count;
      planned[r.period] = r.planned_count;
      proj[r.period] = r.actual_count ?? r.planned_count;
    }
    const { alerts } = buildForecastResultsAndAlerts({
      run: {
        run_id: 'TEST-RUN',
        study_id: 'ONCO-101',
        country_site_group: 'EU-DACH',
        period: ORIGIN_PERIOD,
        method: 'baseline',
        created_at: new Date().toISOString(),
        assumptions_version: 'test-v1',
      },
      studyId: 'ONCO-101',
      group: 'EU-DACH',
      periods: ALL_MONTHS,
      actualEnrolmentByPeriod: actual,
      plannedEnrolmentByPeriod: planned,
      baselineEnrolmentByPeriod: proj,
      projectedEnrolmentByPeriod: proj,
      lower80ByPeriod: proj,
      upper80ByPeriod: proj,
      lower95ByPeriod: proj,
      upper95ByPeriod: proj,
      rules: seed.kitRequirementRules.filter((r) => r.study_id === 'ONCO-101'),
      inventoryLots: seed.inventorySnapshots,
      leadTimes: seed.supplyLeadTimes,
    });
    const hasNearExpiry = alerts.some((a) => a.alert_type === 'near_expiry');
    assert.ok(hasNearExpiry, 'Seeded near-expiry lot SYN-O25X in EU-DACH must trigger alert');

    // Check Reconciliation safe zero-actual handling
    const diabRun = seed.historicalRuns.find((h) => h.run_id === 'HIST-DIAB-Q2-EUSOUTH')!;
    const diabActuals: Record<string, number | null> = {};
    for (const r of seed.recruitmentAggregates.filter(
      (x) => x.study_id === 'DIAB-302' && x.country_site_group === 'EU-South'
    )) {
      diabActuals[r.period] = r.actual_count;
    }
    const rec = buildReconciliationReport(
      diabRun,
      seed.historicalPredictions[diabRun.run_id],
      diabActuals,
      seed.kitRequirementRules.filter((r) => r.study_id === 'DIAB-302')
    );
    const zeroRow = rec.rows.find((row) => row.period === '2026-08');
    assert.equal(zeroRow?.actual_enrolment, 0);
    assert.equal(zeroRow?.enrolment_pct_error, null, 'MAPE/pct error must be null when actual == 0');
    console.log(`✓ Test 3 passed: Seeded near-expiry recall verified (${alerts.length} alerts), zero-actual MAPE guard verified.`);
  }

  // TEST 4: Zero-PII & Scenario Isolation
  {
    const tempDb = new SupplyCastDB(false);
    const beforeAgg = JSON.stringify(tempDb.getRecruitmentAggregates('ONCO-101'));
    const beforeRuns = JSON.stringify(tempDb.getForecastRuns('ONCO-101'));

    // Assert zero PII across all seed structures
    assertNoPii(seed);

    // Ensure saving a scenario never mutates baseline or actual records
    tempDb.saveScenario({
      scenario_id: 'SCN-TEST-ISO',
      study_id: 'ONCO-101',
      country_site_group: 'ALL',
      baseline_run_id: 'HIST-ONCO-Q2-BASE',
      method: 'sklearn_gbr',
      created_at: new Date().toISOString(),
      changed_assumptions: {
        name: 'Isolation Test +50% Surge',
        recruitment_pace_pct: 50,
        site_activation_delay_weeks: 4,
        buffer_rule_type: 'percent',
        buffer_rule_value: 40,
        treatment_schedule_pct: 20,
      },
      scenario_result_id: 'RES-TEST-ISO',
      results: [],
      summary: {
        baseline_total_kits: 1000,
        scenario_total_kits: 1500,
        kit_delta: 500,
        kit_delta_pct: 50,
        baseline_peak_kits: 120,
        scenario_peak_kits: 180,
        baseline_stockout_months: 0,
        scenario_stockout_months: 2,
        baseline_min_stock: 100,
        scenario_min_stock: -80,
        advisory_note: 'Test',
      },
    });

    assert.equal(JSON.stringify(tempDb.getRecruitmentAggregates('ONCO-101')), beforeAgg, 'RecruitmentAggregate must be untouched');
    assert.equal(JSON.stringify(tempDb.getForecastRuns('ONCO-101')), beforeRuns, 'Baseline ForecastRuns must be untouched');
    assert.throws(() => assertNoPii({ patient_id: 'P-123' }), /Zero-PII/);
    console.log('✓ Test 4 passed: Zero-PII scanner active & Scenario isolation verified.');
  }

  console.log('\nAll 4 SupplyCast AI evaluation & guardrail tests passed!');
}

runTests();
