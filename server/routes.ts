/**
 * Express REST API routes for SupplyCast AI (NEST3-PS-04).
 * Advisory-Only · Zero PII · Strictly isolated scenarios.
 */

import { Router, type Request, type Response } from 'express';
import type {
  ForecastMethod,
  ForecastResponse,
  ForecastRun,
  Scenario,
  ScenarioAssumptions,
  SupplyAlert,
} from '../shared/types';
import { db } from './db';
import { METHOD_LABELS, runRecruitmentForecast, type MonthlySeriesPoint } from './forecasting';
import { ALL_MONTHS, ORIGIN_PERIOD } from './seed';
import {
  assertNoPii,
  buildForecastResultsAndAlerts,
  buildReconciliationReport,
  buildScenarioSummary,
} from './supplyEngine';

export const apiRouter = Router();

const ADVISORY_BANNER =
  'SupplyCast AI · Advisory-Only Supply Planning · Synthetic Demo Data (Zero PII)';
const METHODOLOGY_NOTE =
  'CFG (Classifier-Free Guidance) Forecast Generation is the challenge brief’s label for the forecast-generation step. It is modeled here via transparent Planning Baseline vs. regularized Ridge Regression and Gradient Boosted Trees comparison until official challenge datasets are supplied.';
const PRIVACY_STATEMENT =
  'Aggregated study and country/site-group counts only. No patient names, IDs, or individual clinical records are stored or processed. No live IRT/iCSM/S4/RapidResponse integrations.';

function validMethod(raw: unknown): ForecastMethod {
  if (raw === 'baseline' || raw === 'sklearn_ridge' || raw === 'sklearn_gbr') {
    return raw;
  }
  return 'sklearn_gbr';
}

function aggregateSeries(studyId: string, group: string): MonthlySeriesPoint[] {
  const rows = db.getRecruitmentAggregates(studyId, group);
  const byPeriod = new Map<string, MonthlySeriesPoint>();

  for (const period of ALL_MONTHS) {
    byPeriod.set(period, { period, planned: 0, actual: null, activeSites: 0 });
  }

  for (const r of rows) {
    const pt = byPeriod.get(r.period);
    if (!pt) continue;
    pt.planned += r.planned_count;
    pt.activeSites += r.active_sites;
    if (r.actual_count !== null) {
      pt.actual = (pt.actual ?? 0) + r.actual_count;
    }
  }
  return ALL_MONTHS.map((p) => byPeriod.get(p)!);
}

function generateForecastPayload(
  studyId: string,
  group: string,
  method: ForecastMethod,
  persistRun = false
): ForecastResponse {
  const study = db.getStudy(studyId);
  if (!study) {
    throw new Error(`Study ${studyId} not found`);
  }

  const normalizedGroup = group && group !== 'ALL' ? group : 'ALL';
  const series = aggregateSeries(studyId, normalizedGroup);
  const fc = runRecruitmentForecast(series, method);

  const run: ForecastRun = {
    run_id: `RUN-${studyId}-${method.replace('sklearn_', '').toUpperCase()}-${Date.now().toString(36).toUpperCase()}`,
    study_id: studyId,
    country_site_group: normalizedGroup,
    period: ORIGIN_PERIOD,
    method,
    created_at: new Date().toISOString(),
    assumptions_version: study.assumptions_version,
    label: `${studyId} (${normalizedGroup}) · ${METHOD_LABELS[method]}`,
  };

  const actualByPeriod: Record<string, number | null> = {};
  const plannedByPeriod: Record<string, number> = {};
  for (const s of series) {
    actualByPeriod[s.period] = s.actual;
    plannedByPeriod[s.period] = s.planned;
  }

  const rules = db.getKitRules(studyId);
  const inventoryLots = db.getInventoryLots(studyId);
  const leadTimes = db.getLeadTimes(studyId);
  const reviewMap = db.getAlertReviewMap();

  const { results, alerts, expiring90d, totalUsableStock } = buildForecastResultsAndAlerts({
    run,
    studyId,
    group: normalizedGroup,
    periods: ALL_MONTHS,
    actualEnrolmentByPeriod: actualByPeriod,
    plannedEnrolmentByPeriod: plannedByPeriod,
    baselineEnrolmentByPeriod: fc.baselineByPeriod,
    projectedEnrolmentByPeriod: fc.projectedByPeriod,
    lower80ByPeriod: fc.lower80ByPeriod,
    upper80ByPeriod: fc.upper80ByPeriod,
    lower95ByPeriod: fc.lower95ByPeriod,
    upper95ByPeriod: fc.upper95ByPeriod,
    rules,
    inventoryLots,
    leadTimes,
    existingAlertStatuses: reviewMap,
  });

  if (persistRun) {
    db.saveForecastRun(run, results, true);
  }

  const futureResults = results.filter((r) => !r.is_actual);
  const totalProjectedKits = futureResults.reduce((acc, r) => acc + r.projected_kit_demand, 0);
  const baselineTotalKits = futureResults.reduce((acc, r) => acc + r.baseline_kit_demand, 0);
  let peakDemand = 0;
  let peakPeriod = ORIGIN_PERIOD;
  for (const r of futureResults) {
    if (r.projected_kit_demand > peakDemand) {
      peakDemand = r.projected_kit_demand;
      peakPeriod = r.period;
    }
  }

  const payload: ForecastResponse = {
    run,
    results,
    backtest: fc.backtest,
    comparison: fc.comparison,
    alerts,
    inventory_lots: inventoryLots.filter(
      (l) => normalizedGroup === 'ALL' || l.location_group === normalizedGroup
    ),
    lead_times: leadTimes.filter(
      (lt) => normalizedGroup === 'ALL' || lt.country_site_group === normalizedGroup
    ),
    rules,
    kpis: {
      total_projected_kits: totalProjectedKits,
      baseline_total_kits: baselineTotalKits,
      peak_monthly_demand: peakDemand,
      peak_period: peakPeriod,
      active_site_groups: normalizedGroup === 'ALL' ? study.site_groups.length : 1,
      open_alerts_count: alerts.filter((a) => a.status === 'open').length,
      expiring_kits_90d: expiring90d,
      total_usable_stock: totalUsableStock,
    },
    methodology_note: METHODOLOGY_NOTE,
    advisory_banner: ADVISORY_BANNER,
    privacy_statement: PRIVACY_STATEMENT,
  };

  assertNoPii(payload);
  return payload;
}

// Compute all alerts across all studies (for Alert workbench)
function computeAllAlerts(studyFilter?: string): SupplyAlert[] {
  const studies = studyFilter && studyFilter !== 'ALL' ? [db.getStudy(studyFilter)].filter(Boolean) : db.getStudies();
  const collected: SupplyAlert[] = [];
  const seen = new Set<string>();

  for (const s of studies) {
    if (!s) continue;
    // Evaluate at site-group granularity so localized shortages/lead-time risks surface cleanly
    for (const grp of s.site_groups) {
      const payload = generateForecastPayload(s.study_id, grp, 'sklearn_gbr', false);
      for (const a of payload.alerts) {
        if (!seen.has(a.alert_id)) {
          seen.add(a.alert_id);
          collected.push(a);
        }
      }
    }
  }
  const sevOrder = { critical: 0, warning: 1, advisory: 2 };
  collected.sort((a, b) => sevOrder[a.severity] - sevOrder[b.severity] || a.period.localeCompare(b.period));
  return collected;
}

// 1. Health endpoint
apiRouter.get('/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'SupplyCast AI',
    mode: 'advisory_only',
    data_mode: 'synthetic_zero_pii',
    studies_loaded: db.getStudies().length,
    timestamp: new Date().toISOString(),
  });
});

// 2. Studies catalog
apiRouter.get('/studies', (_req: Request, res: Response) => {
  const studies = db.getStudies().map((meta) => ({
    meta,
    rules: db.getKitRules(meta.study_id),
    lead_times: db.getLeadTimes(meta.study_id),
    inventory_lots: db.getInventoryLots(meta.study_id),
    historical_run_count: db.getForecastRuns(meta.study_id).length,
  }));
  assertNoPii(studies);
  res.json({
    studies,
    advisory_banner: ADVISORY_BANNER,
    methodology_note: METHODOLOGY_NOTE,
    privacy_statement: PRIVACY_STATEMENT,
  });
});

// 3. Run forecast (baseline | sklearn_ridge | sklearn_gbr)
apiRouter.post('/forecast/run', (req: Request, res: Response) => {
  try {
    const studyId = String(req.body?.study_id ?? 'ONCO-101');
    const group = String(req.body?.country_site_group ?? 'ALL');
    const method = validMethod(req.body?.method);
    const saveSnapshot = Boolean(req.body?.save_snapshot);

    const payload = generateForecastPayload(studyId, group, method, saveSnapshot);
    res.json(payload);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to generate forecast' });
  }
});

// 4. List forecast runs for reconciliation
apiRouter.get('/forecast/runs', (req: Request, res: Response) => {
  const studyId = typeof req.query.study_id === 'string' && req.query.study_id !== 'ALL'
    ? req.query.study_id
    : undefined;
  const runs = db.getForecastRuns(studyId);
  assertNoPii(runs);
  res.json({ runs });
});

// 5. Reconcile historical forecast run vs actuals
apiRouter.get('/forecast/reconcile/:runId', (req: Request, res: Response) => {
  const runId = String(req.params.runId);
  const run = db.getForecastRun(runId);
  if (!run) {
    res.status(404).json({ error: `ForecastRun ${runId} not found` });
    return;
  }
  const predicted = db.getHistoricalPredictions(runId);
  if (!predicted) {
    res.status(404).json({ error: `No saved predictions found for ${runId}` });
    return;
  }
  const series = aggregateSeries(run.study_id, run.country_site_group);
  const actualByPeriod: Record<string, number | null> = {};
  for (const s of series) actualByPeriod[s.period] = s.actual;

  const rules = db.getKitRules(run.study_id);
  const report = buildReconciliationReport(run, predicted, actualByPeriod, rules);
  assertNoPii(report);
  res.json(report);
});

// 6. Configurable KitRequirementRule updates (proves zero hard-coded ratios)
apiRouter.put('/rules/:studyId', (req: Request, res: Response) => {
  try {
    const studyId = String(req.params.studyId);
    const updates = Array.isArray(req.body?.updates) ? req.body.updates : [];
    const rules = db.updateKitRules(studyId, updates);
    const study = db.getStudy(studyId);
    res.json({ study_id: studyId, assumptions_version: study?.assumptions_version, rules });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update kit rules' });
  }
});

// 7. Scenarios (strictly isolated from baseline & actual records)
apiRouter.get('/scenarios', (req: Request, res: Response) => {
  const studyId = typeof req.query.study_id === 'string' && req.query.study_id !== 'ALL'
    ? req.query.study_id
    : undefined;
  const scenarios = db.getScenarios(studyId);
  assertNoPii(scenarios);
  res.json({ scenarios });
});

apiRouter.post('/scenarios/run', (req: Request, res: Response) => {
  try {
    const studyId = String(req.body?.study_id ?? 'ONCO-101');
    const group = String(req.body?.country_site_group ?? 'ALL');
    const method = validMethod(req.body?.method);
    const shouldSave = Boolean(req.body?.save);

    const rawAssump = req.body?.assumptions ?? {};
    const pacePct = Math.max(-50, Math.min(50, Number(rawAssump.recruitment_pace_pct ?? 0)));
    const delayWeeks = Math.max(0, Math.min(12, Math.round(Number(rawAssump.site_activation_delay_weeks ?? 0))));
    const bufferType = rawAssump.buffer_rule_type === 'days' ? 'days' : 'percent';
    const bufferValue = Math.max(
      bufferType === 'days' ? 10 : 5,
      Math.min(bufferType === 'days' ? 150 : 100, Number(rawAssump.buffer_rule_value ?? (bufferType === 'days' ? 45 : 25)))
    );
    const schedPct = Math.max(-40, Math.min(40, Number(rawAssump.treatment_schedule_pct ?? 0)));
    const name = String(rawAssump.name ?? `What-If (${pacePct >= 0 ? '+' : ''}${pacePct}% pace)`).slice(0, 60);

    const assumptions: ScenarioAssumptions = {
      name,
      recruitment_pace_pct: pacePct,
      site_activation_delay_weeks: delayWeeks,
      buffer_rule_type: bufferType,
      buffer_rule_value: bufferValue,
      treatment_schedule_pct: schedPct,
    };

    // Baseline computation (read-only — never mutated)
    const baselinePayload = generateForecastPayload(studyId, group, method, false);
    const series = aggregateSeries(studyId, group);
    const fc = runRecruitmentForecast(series, method);

    const actualByPeriod: Record<string, number | null> = {};
    const plannedByPeriod: Record<string, number> = {};
    for (const s of series) {
      actualByPeriod[s.period] = s.actual;
      plannedByPeriod[s.period] = s.planned;
    }

    // Apply scenario adjustments ONLY to future forecast horizon in cloned maps
    const paceFactor = 1 + pacePct / 100;
    const delayMonths = delayWeeks / 4; // fractional month ramp shift
    const scheduleMultiplier = 1 + schedPct / 100;

    const scenProj: Record<string, number> = { ...fc.projectedByPeriod };
    const scenL80: Record<string, number> = { ...fc.lower80ByPeriod };
    const scenU80: Record<string, number> = { ...fc.upper80ByPeriod };
    const scenL95: Record<string, number> = { ...fc.lower95ByPeriod };
    const scenU95: Record<string, number> = { ...fc.upper95ByPeriod };

    const futurePeriods = series.filter((s) => s.actual === null).map((s) => s.period);
    futurePeriods.forEach((p, idx) => {
      // Activation delay shifts early-horizon ramp smoothly by shifting lookup back
      const shiftedIdx = idx - delayMonths;
      const whole = Math.floor(shiftedIdx);
      let baseVal = fc.projectedByPeriod[p] ?? 0;
      if (delayMonths > 0) {
        if (whole < 0) {
          // Attenuate first months proportionally during activation hold
          const rampOpen = Math.max(0.18, 1 - (delayMonths - idx) * 0.3);
          baseVal = Math.round(baseVal * rampOpen);
        } else {
          const refPeriod = futurePeriods[Math.min(futurePeriods.length - 1, whole)];
          baseVal = fc.projectedByPeriod[refPeriod] ?? baseVal;
        }
      }
      scenProj[p] = Math.max(0, Math.round(baseVal * paceFactor));
      scenL80[p] = Math.max(0, Math.round((fc.lower80ByPeriod[p] ?? baseVal) * paceFactor));
      scenU80[p] = Math.max(0, Math.round((fc.upper80ByPeriod[p] ?? baseVal) * paceFactor));
      scenL95[p] = Math.max(0, Math.round((fc.lower95ByPeriod[p] ?? baseVal) * paceFactor));
      scenU95[p] = Math.max(0, Math.round((fc.upper95ByPeriod[p] ?? baseVal) * paceFactor));
    });

    const scenarioId = `SCN-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 90 + 10)}`;
    const scenarioRun: ForecastRun = {
      run_id: `RES-${scenarioId}`,
      study_id: studyId,
      country_site_group: group,
      period: ORIGIN_PERIOD,
      method,
      created_at: new Date().toISOString(),
      assumptions_version: `${baselinePayload.run.assumptions_version}-whatif`,
    };

    const { results: scenResults } = buildForecastResultsAndAlerts({
      run: scenarioRun,
      studyId,
      group,
      periods: ALL_MONTHS,
      actualEnrolmentByPeriod: actualByPeriod,
      plannedEnrolmentByPeriod: plannedByPeriod,
      baselineEnrolmentByPeriod: fc.baselineByPeriod,
      projectedEnrolmentByPeriod: scenProj,
      lower80ByPeriod: scenL80,
      upper80ByPeriod: scenU80,
      lower95ByPeriod: scenL95,
      upper95ByPeriod: scenU95,
      rules: db.getKitRules(studyId),
      inventoryLots: db.getInventoryLots(studyId),
      leadTimes: db.getLeadTimes(studyId),
      bufferOverride: { type: bufferType, value: bufferValue },
      scheduleMultiplier,
    });

    const summary = buildScenarioSummary(baselinePayload.results, scenResults, assumptions);
    const scenario: Scenario = {
      scenario_id: scenarioId,
      study_id: studyId,
      country_site_group: group,
      baseline_run_id: baselinePayload.run.run_id,
      method,
      created_at: new Date().toISOString(),
      changed_assumptions: assumptions,
      scenario_result_id: scenarioRun.run_id,
      results: scenResults,
      summary,
    };

    if (shouldSave) {
      db.saveScenario(scenario);
    }

    assertNoPii(scenario);
    res.json({
      scenario,
      baseline_results: baselinePayload.results,
      saved: shouldSave,
      isolation_notice:
        'Scenario simulation is strictly isolated. No RecruitmentAggregate, actual, or baseline ForecastRun records were modified.',
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to run scenario' });
  }
});

apiRouter.delete('/scenarios/:scenarioId', (req: Request, res: Response) => {
  const ok = db.deleteScenario(String(req.params.scenarioId));
  res.json({ deleted: ok });
});

// 8. Advisory Risk Alerts + human review acknowledgement
apiRouter.get('/alerts', (req: Request, res: Response) => {
  const studyId = typeof req.query.study_id === 'string' ? req.query.study_id : 'ALL';
  const alertType = typeof req.query.alert_type === 'string' ? req.query.alert_type : 'ALL';
  const status = typeof req.query.status === 'string' ? req.query.status : 'ALL';

  let alerts = computeAllAlerts(studyId);
  if (alertType !== 'ALL') alerts = alerts.filter((a) => a.alert_type === alertType);
  if (status !== 'ALL') alerts = alerts.filter((a) => a.status === status);

  assertNoPii(alerts);
  res.json({
    alerts,
    summary: {
      total: alerts.length,
      open: alerts.filter((a) => a.status === 'open').length,
      critical: alerts.filter((a) => a.severity === 'critical').length,
      warning: alerts.filter((a) => a.severity === 'warning').length,
      advisory: alerts.filter((a) => a.severity === 'advisory').length,
    },
    advisory_notice: 'All alerts require human planner review. No automated ordering or shipment allocation is performed.',
  });
});

apiRouter.post('/alerts/:alertId/acknowledge', (req: Request, res: Response) => {
  const alertId = String(req.params.alertId);
  const studyId = String(req.body?.study_id ?? 'ONCO-101');
  const reviewedBy = String(req.body?.reviewed_by ?? 'Clinical Supply Planner');
  const reviewNote = String(req.body?.review_note ?? '');

  db.acknowledgeAlert(alertId, studyId, reviewedBy, reviewNote);
  res.json({
    alert_id: alertId,
    status: 'acknowledged',
    reviewed_by: reviewedBy,
    reviewed_at: new Date().toISOString(),
    review_note: reviewNote,
    advisory_only: true,
  });
});

// 9. Audit Log
apiRouter.get('/audit-log', (req: Request, res: Response) => {
  const studyId = typeof req.query.study_id === 'string' && req.query.study_id !== 'ALL'
    ? req.query.study_id
    : undefined;
  const entries = db.getAuditLog(studyId);
  assertNoPii(entries);
  res.json({ entries });
});

// 10. CSV Export (forecast or alerts)
function csvEscape(v: string | number | boolean | null | undefined): string {
  const s = v === null || v === undefined ? '' : String(v);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

apiRouter.get('/export/csv', (req: Request, res: Response) => {
  const kind = req.query.type === 'alerts' ? 'alerts' : 'forecast';
  const studyId = typeof req.query.study_id === 'string' ? req.query.study_id : 'ONCO-101';
  const group = typeof req.query.country_site_group === 'string' ? req.query.country_site_group : 'ALL';
  const method = validMethod(req.query.method);

  if (kind === 'alerts') {
    const alerts = computeAllAlerts(studyId);
    const header = [
      'alert_id',
      'study_id',
      'country_site_group',
      'kit_type',
      'period',
      'alert_type',
      'severity',
      'exposure_qty',
      'threshold_label',
      'status',
      'reviewed_by',
      'reason',
      'advisory_only',
    ];
    const lines = [
      header.join(','),
      ...alerts.map((a) =>
        [
          a.alert_id,
          a.study_id,
          a.country_site_group,
          a.kit_type,
          a.period,
          a.alert_type,
          a.severity,
          a.exposure_qty,
          a.threshold_label,
          a.status,
          a.reviewed_by ?? '',
          a.reason,
          'true',
        ]
          .map(csvEscape)
          .join(',')
      ),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="supplycast_alerts_${studyId}.csv"`);
    res.send(lines.join('\n'));
    return;
  }

  const payload = generateForecastPayload(studyId, group, method, false);
  const header = [
    'run_id',
    'study_id',
    'site_group',
    'method',
    'assumptions_version',
    'period',
    'is_actual',
    'planned_enrolment',
    'actual_enrolment',
    'baseline_enrolment',
    'projected_enrolment',
    'lower_80',
    'upper_80',
    'projected_kit_demand',
    'opening_stock',
    'replenishment_qty',
    'expiry_replacement_qty',
    'projected_closing_stock',
    'safety_buffer_qty',
    'days_of_cover',
    'stock_status',
  ];
  const lines = [
    header.join(','),
    ...payload.results.map((r) =>
      [
        r.run_id,
        studyId,
        r.study_site_group,
        method,
        payload.run.assumptions_version,
        r.period,
        r.is_actual,
        r.planned_enrolment,
        r.actual_enrolment ?? '',
        r.baseline_enrolment,
        r.projected_enrolment,
        r.lower_80,
        r.upper_80,
        r.projected_kit_demand,
        r.opening_stock,
        r.replenishment_qty,
        r.expiry_replacement_qty,
        r.projected_stock,
        r.safety_buffer_qty,
        r.days_of_cover ?? '',
        r.stock_status,
      ]
        .map(csvEscape)
        .join(',')
    ),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="supplycast_forecast_${studyId}_${group}_${method}.csv"`
  );
  res.send(lines.join('\n'));
});
