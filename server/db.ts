/**
 * Structured persistence store for all 7 core SupplyCast AI entities:
 *   1. ForecastRun
 *   2. RecruitmentAggregate
 *   3. KitRequirementRule
 *   4. InventorySnapshot
 *   5. SupplyLeadTime
 *   6. ForecastResult
 *   7. Scenario (strictly isolated from baseline & actual tables)
 * Plus SupplyAlert review statuses and append-only AuditLogEntry.
 *
 * Persists safely to data/supplycast_store.json so state survives server restarts
 * with zero native addon dependencies.
 */

import fs from 'node:fs';
import path from 'node:path';
import type {
  AuditLogEntry,
  ForecastResult,
  ForecastRun,
  InventorySnapshot,
  KitRequirementRule,
  RecruitmentAggregate,
  Scenario,
  StudyMeta,
  SupplyLeadTime,
} from '../shared/types';
import { buildSeedData } from './seed';

interface StoreState {
  studies: StudyMeta[];
  recruitmentAggregates: RecruitmentAggregate[];
  kitRequirementRules: KitRequirementRule[];
  inventorySnapshots: InventorySnapshot[];
  supplyLeadTimes: SupplyLeadTime[];
  forecastRuns: ForecastRun[];
  forecastResultsByRun: Record<string, ForecastResult[]>;
  historicalPredictionsByRun: Record<string, Record<string, number>>;
  scenarios: Scenario[];
  alertReviews: Record<
    string,
    { status: 'open' | 'acknowledged'; reviewed_by?: string; reviewed_at?: string; review_note?: string }
  >;
  auditLog: AuditLogEntry[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'supplycast_store.json');

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

class SupplyCastDB {
  private state: StoreState;

  constructor(persist = true) {
    this.persistEnabled = persist;
    this.state = this.initialize();
  }

  private persistEnabled: boolean;

  private initialize(): StoreState {
    if (this.persistEnabled && fs.existsSync(STORE_PATH)) {
      try {
        const raw = fs.readFileSync(STORE_PATH, 'utf-8');
        const parsed = JSON.parse(raw) as StoreState;
        if (parsed && Array.isArray(parsed.studies) && parsed.studies.length > 0) {
          return parsed;
        }
      } catch {
        // Re-seed if persisted file is corrupted
      }
    }

    const seed = buildSeedData();
    const fresh: StoreState = {
      studies: seed.studies,
      recruitmentAggregates: seed.recruitmentAggregates,
      kitRequirementRules: seed.kitRequirementRules,
      inventorySnapshots: seed.inventorySnapshots,
      supplyLeadTimes: seed.supplyLeadTimes,
      forecastRuns: seed.historicalRuns,
      forecastResultsByRun: {},
      historicalPredictionsByRun: seed.historicalPredictions,
      scenarios: [],
      alertReviews: {},
      auditLog: [
        {
          entry_id: 'AUD-INIT-01',
          timestamp: '2026-12-28T08:00:00Z',
          action: 'forecast_generated',
          actor: 'SupplyCast Seed Engine',
          study_id: 'ONCO-101',
          target_id: 'HIST-ONCO-Q2-GBR',
          summary: 'Loaded synthetic multi-country baseline snapshots (Zero PII · Advisory Only).',
        },
      ],
    };
    this.state = fresh;
    this.save();
    return fresh;
  }

  private save(): void {
    if (!this.persistEnabled) return;
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_PATH, JSON.stringify(this.state, null, 2), 'utf-8');
  }

  getStudies(): StudyMeta[] {
    return clone(this.state.studies);
  }

  getStudy(studyId: string): StudyMeta | undefined {
    const s = this.state.studies.find((x) => x.study_id === studyId);
    return s ? clone(s) : undefined;
  }

  getRecruitmentAggregates(studyId: string, group?: string): RecruitmentAggregate[] {
    return clone(
      this.state.recruitmentAggregates.filter(
        (r) => r.study_id === studyId && (!group || group === 'ALL' || r.country_site_group === group)
      )
    );
  }

  getKitRules(studyId: string): KitRequirementRule[] {
    return clone(this.state.kitRequirementRules.filter((r) => r.study_id === studyId));
  }

  updateKitRules(studyId: string, updates: { rule_id: string; quantity: number; allocation_ratio: number }[]): KitRequirementRule[] {
    const study = this.state.studies.find((s) => s.study_id === studyId);
    if (!study) throw new Error(`Study ${studyId} not found`);

    // Bump assumptions version deterministically
    const vMatch = study.assumptions_version.match(/^v(\d+)\.(\d+)(.*)$/);
    const nextVersion = vMatch
      ? `v${vMatch[1]}.${Number(vMatch[2]) + 1}${vMatch[3]}`
      : `${study.assumptions_version}-rev`;
    study.assumptions_version = nextVersion;

    for (const u of updates) {
      const rule = this.state.kitRequirementRules.find(
        (r) => r.study_id === studyId && r.rule_id === u.rule_id
      );
      if (!rule) continue;
      if (Number.isFinite(u.quantity) && u.quantity >= 0 && u.quantity <= 20) {
        rule.quantity = Number(u.quantity.toFixed(2));
      }
      if (Number.isFinite(u.allocation_ratio) && u.allocation_ratio >= 0 && u.allocation_ratio <= 1) {
        rule.allocation_ratio = Number(u.allocation_ratio.toFixed(4));
      }
      rule.effective_version = nextVersion;
    }

    this.addAuditEntry({
      action: 'rule_updated',
      actor: 'Human Planner',
      study_id: studyId,
      target_id: nextVersion,
      summary: `Updated ${updates.length} KitRequirementRule record(s) to version ${nextVersion}.`,
    });
    this.save();
    return this.getKitRules(studyId);
  }

  getInventoryLots(studyId: string): InventorySnapshot[] {
    return clone(this.state.inventorySnapshots.filter((l) => l.study_id === studyId));
  }

  getLeadTimes(studyId: string): SupplyLeadTime[] {
    return clone(this.state.supplyLeadTimes.filter((lt) => lt.study_id === studyId));
  }

  getForecastRuns(studyId?: string): ForecastRun[] {
    const runs = studyId
      ? this.state.forecastRuns.filter((r) => r.study_id === studyId)
      : this.state.forecastRuns;
    return clone(runs).sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  getForecastRun(runId: string): ForecastRun | undefined {
    const r = this.state.forecastRuns.find((x) => x.run_id === runId);
    return r ? clone(r) : undefined;
  }

  saveForecastRun(run: ForecastRun, results: ForecastResult[], recordAudit = false): void {
    this.state.forecastRuns.push(clone(run));
    this.state.forecastResultsByRun[run.run_id] = clone(results);
    // Keep historical predictions map updated so newly generated runs can also be reconciled later
    const predMap: Record<string, number> = {};
    for (const r of results) {
      predMap[r.period] = r.projected_enrolment;
    }
    this.state.historicalPredictionsByRun[run.run_id] = predMap;
    // Cap dynamic run history so file stays tidy
    const dynamicRuns = this.state.forecastRuns.filter((r) => !r.is_historical_snapshot);
    if (dynamicRuns.length > 24) {
      const oldest = dynamicRuns[0];
      this.state.forecastRuns = this.state.forecastRuns.filter((r) => r.run_id !== oldest.run_id);
      delete this.state.forecastResultsByRun[oldest.run_id];
      delete this.state.historicalPredictionsByRun[oldest.run_id];
    }
    if (recordAudit) {
      this.addAuditEntry({
        action: 'forecast_generated',
        actor: 'Human Planner',
        study_id: run.study_id,
        target_id: run.run_id,
        summary: `Generated ${run.method} forecast (${run.country_site_group}, ${run.assumptions_version}).`,
      });
    }
    this.save();
  }

  getHistoricalPredictions(runId: string): Record<string, number> | undefined {
    const p = this.state.historicalPredictionsByRun[runId];
    return p ? clone(p) : undefined;
  }

  // Strictly isolated Scenario storage — never touches baseline or actual tables
  getScenarios(studyId?: string): Scenario[] {
    const list = studyId
      ? this.state.scenarios.filter((s) => s.study_id === studyId)
      : this.state.scenarios;
    return clone(list).sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  saveScenario(scenario: Scenario): Scenario {
    this.state.scenarios.push(clone(scenario));
    this.addAuditEntry({
      action: 'scenario_saved',
      actor: 'Human Planner',
      study_id: scenario.study_id,
      target_id: scenario.scenario_id,
      summary: `Saved isolated What-If scenario "${scenario.changed_assumptions.name}" (baseline ${scenario.baseline_run_id} unchanged).`,
    });
    this.save();
    return clone(scenario);
  }

  deleteScenario(scenarioId: string): boolean {
    const prevLen = this.state.scenarios.length;
    this.state.scenarios = this.state.scenarios.filter((s) => s.scenario_id !== scenarioId);
    if (this.state.scenarios.length !== prevLen) {
      this.save();
      return true;
    }
    return false;
  }

  getAlertReviewMap(): Map<
    string,
    { status: 'open' | 'acknowledged'; reviewed_by?: string; reviewed_at?: string; review_note?: string }
  > {
    return new Map(Object.entries(clone(this.state.alertReviews)));
  }

  acknowledgeAlert(alertId: string, studyId: string, reviewedBy: string, reviewNote: string): void {
    const now = new Date().toISOString();
    this.state.alertReviews[alertId] = {
      status: 'acknowledged',
      reviewed_by: reviewedBy.trim() || 'Clinical Supply Planner',
      reviewed_at: now,
      review_note: reviewNote.trim(),
    };
    this.addAuditEntry({
      action: 'alert_acknowledged',
      actor: reviewedBy.trim() || 'Clinical Supply Planner',
      study_id: studyId,
      target_id: alertId,
      summary: `Marked advisory alert ${alertId} as reviewed (no automated order triggered).`,
      note: reviewNote.trim() || undefined,
    });
    this.save();
  }

  getAuditLog(studyId?: string): AuditLogEntry[] {
    const entries = studyId
      ? this.state.auditLog.filter((e) => e.study_id === studyId)
      : this.state.auditLog;
    return clone(entries).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }

  private addAuditEntry(entry: Omit<AuditLogEntry, 'entry_id' | 'timestamp'>): void {
    this.state.auditLog.push({
      entry_id: `AUD-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    });
  }
}

export const db = new SupplyCastDB(true);
export { SupplyCastDB };
