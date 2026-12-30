/**
 * Typed API client for SupplyCast AI Express backend.
 */

import type {
  AuditLogEntry,
  ForecastMethod,
  ForecastResponse,
  ForecastResult,
  ForecastRun,
  KitRequirementRule,
  ReconciliationReport,
  Scenario,
  ScenarioAssumptions,
  StudyDetailPayload,
  SupplyAlert,
} from '../shared/types';

async function jsonRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers ?? {}) },
    ...options,
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const errBody = (await res.json()) as { error?: string };
      if (errBody.error) msg = errBody.error;
    } catch {
      // keep default message
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export async function fetchStudies(): Promise<{
  studies: StudyDetailPayload[];
  advisory_banner: string;
  methodology_note: string;
  privacy_statement: string;
}> {
  return jsonRequest('/api/studies');
}

export async function runForecast(params: {
  study_id: string;
  country_site_group: string;
  method: ForecastMethod;
  save_snapshot?: boolean;
}): Promise<ForecastResponse> {
  return jsonRequest('/api/forecast/run', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function fetchForecastRuns(studyId?: string): Promise<{ runs: ForecastRun[] }> {
  const q = studyId ? `?study_id=${encodeURIComponent(studyId)}` : '';
  return jsonRequest(`/api/forecast/runs${q}`);
}

export async function fetchReconciliation(runId: string): Promise<ReconciliationReport> {
  return jsonRequest(`/api/forecast/reconcile/${encodeURIComponent(runId)}`);
}

export async function updateStudyRules(
  studyId: string,
  updates: { rule_id: string; quantity: number; allocation_ratio: number }[]
): Promise<{ study_id: string; assumptions_version: string; rules: KitRequirementRule[] }> {
  return jsonRequest(`/api/rules/${encodeURIComponent(studyId)}`, {
    method: 'PUT',
    body: JSON.stringify({ updates }),
  });
}

export async function fetchScenarios(studyId?: string): Promise<{ scenarios: Scenario[] }> {
  const q = studyId ? `?study_id=${encodeURIComponent(studyId)}` : '';
  return jsonRequest(`/api/scenarios${q}`);
}

export async function runScenario(params: {
  study_id: string;
  country_site_group: string;
  method: ForecastMethod;
  assumptions: ScenarioAssumptions;
  save: boolean;
}): Promise<{
  scenario: Scenario;
  baseline_results: ForecastResult[];
  saved: boolean;
  isolation_notice: string;
}> {
  return jsonRequest('/api/scenarios/run', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function deleteScenario(scenarioId: string): Promise<{ deleted: boolean }> {
  return jsonRequest(`/api/scenarios/${encodeURIComponent(scenarioId)}`, {
    method: 'DELETE',
  });
}

export async function fetchAlerts(params?: {
  study_id?: string;
  alert_type?: string;
  status?: string;
}): Promise<{
  alerts: SupplyAlert[];
  summary: { total: number; open: number; critical: number; warning: number; advisory: number };
  advisory_notice: string;
}> {
  const search = new URLSearchParams();
  if (params?.study_id) search.set('study_id', params.study_id);
  if (params?.alert_type) search.set('alert_type', params.alert_type);
  if (params?.status) search.set('status', params.status);
  return jsonRequest(`/api/alerts?${search.toString()}`);
}

export async function acknowledgeAlert(
  alertId: string,
  payload: { study_id: string; reviewed_by: string; review_note: string }
): Promise<void> {
  await jsonRequest(`/api/alerts/${encodeURIComponent(alertId)}/acknowledge`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchAuditLog(studyId?: string): Promise<{ entries: AuditLogEntry[] }> {
  const q = studyId ? `?study_id=${encodeURIComponent(studyId)}` : '';
  return jsonRequest(`/api/audit-log${q}`);
}

export function getCsvExportUrl(params: {
  type: 'forecast' | 'alerts';
  study_id: string;
  country_site_group: string;
  method: ForecastMethod;
}): string {
  const search = new URLSearchParams({
    type: params.type,
    study_id: params.study_id,
    country_site_group: params.country_site_group,
    method: params.method,
  });
  return `/api/export/csv?${search.toString()}`;
}
