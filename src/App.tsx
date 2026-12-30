/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import type {
  ForecastMethod,
  ForecastResponse,
  StudyDetailPayload,
} from '../shared/types';
import {
  fetchStudies,
  getCsvExportUrl,
  runForecast,
  updateStudyRules,
} from './api';
import { DemandForecastTab } from './components/DemandForecastTab';
import { ReconciliationTab } from './components/ReconciliationTab';
import { RiskAlertsTab } from './components/RiskAlertsTab';
import { StockExpiryTab } from './components/StockExpiryTab';
import { WhatIfSimulatorTab } from './components/WhatIfSimulatorTab';

type TabKey = 'demand' | 'stock' | 'whatif' | 'reconcile' | 'alerts';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'demand', label: 'Demand Forecast' },
  { key: 'stock', label: 'Stock & Expiry' },
  { key: 'whatif', label: 'What-If Simulator' },
  { key: 'reconcile', label: 'Reconciliation' },
  { key: 'alerts', label: 'Risk Alerts' },
];

export default function App() {
  const [studies, setStudies] = useState<StudyDetailPayload[]>([]);
  const [studyId, setStudyId] = useState<string>('ONCO-101');
  const [siteGroup, setSiteGroup] = useState<string>('ALL');
  const [method, setMethod] = useState<ForecastMethod>('sklearn_gbr');
  const [activeTab, setActiveTab] = useState<TabKey>('demand');
  const [forecastData, setForecastData] = useState<ForecastResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [savingSnapshot, setSavingSnapshot] = useState<boolean>(false);
  const [notice, setNotice] = useState<string | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3600);
  }, []);

  // Load studies catalog once
  useEffect(() => {
    fetchStudies()
      .then((res) => {
        setStudies(res.studies);
        if (res.studies.length > 0 && !res.studies.some((s) => s.meta.study_id === studyId)) {
          setStudyId(res.studies[0].meta.study_id);
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load studies');
      });
  }, []);

  const currentStudy = useMemo(
    () => studies.find((s) => s.meta.study_id === studyId)?.meta ?? null,
    [studies, studyId]
  );

  // Reset site group when study changes
  const handleStudyChange = (nextStudyId: string) => {
    setStudyId(nextStudyId);
    setSiteGroup('ALL');
  };

  const refreshForecast = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await runForecast({
        study_id: studyId,
        country_site_group: siteGroup,
        method,
        save_snapshot: false,
      });
      setForecastData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to compute forecast');
    } finally {
      setLoading(false);
    }
  }, [studyId, siteGroup, method]);

  useEffect(() => {
    refreshForecast();
  }, [refreshForecast]);

  const handleSaveSnapshot = async () => {
    setSavingSnapshot(true);
    try {
      const saved = await runForecast({
        study_id: studyId,
        country_site_group: siteGroup,
        method,
        save_snapshot: true,
      });
      setForecastData(saved);
      showNotice(`Saved forecast snapshot ${saved.run.run_id} for reconciliation.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save snapshot');
    } finally {
      setSavingSnapshot(false);
    }
  };

  const handleUpdateRules = async (
    updates: { rule_id: string; quantity: number; allocation_ratio: number }[]
  ) => {
    await updateStudyRules(studyId, updates);
    await refreshForecast();
    // Refresh study metadata version
    const refreshed = await fetchStudies();
    setStudies(refreshed.studies);
  };

  const csvUrl = getCsvExportUrl({
    type: activeTab === 'alerts' ? 'alerts' : 'forecast',
    study_id: studyId,
    country_site_group: siteGroup,
    method,
  });

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F8FA] text-[#111827]">
      {/* Primary Top Bar — 3-zone contract */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#E2E6EC]">
        <div className="max-w-[1440px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand wordmark only */}
          <button
            type="button"
            onClick={() => setActiveTab('demand')}
            className="text-lg font-bold tracking-tight text-[#111827] whitespace-nowrap shrink-0 cursor-pointer"
          >
            SupplyCast AI
          </button>

          {/* Zone 2: 5 concise single-line tab links */}
          <nav
            aria-label="Workbench navigation"
            className="hidden md:flex items-center gap-6 h-full overflow-x-auto"
          >
            {TABS.map((tab) => {
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`h-full inline-flex items-center text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#1D4ED8] text-[#111827]'
                      : 'border-transparent text-[#475569] hover:text-[#111827]'
                  }`}
                >
                  {tab.label}
                  {tab.key === 'alerts' && forecastData && forecastData.kpis.open_alerts_count > 0 && (
                    <span className="ml-1.5 text-xs font-mono tabular-nums text-[#B91C1C]">
                      ({forecastData.kpis.open_alerts_count})
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <a
            href={csvUrl}
            download
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </a>
        </div>

        {/* Mobile tab strip */}
        <nav
          aria-label="Mobile workbench navigation"
          className="md:hidden flex items-center gap-4 px-4 pb-2.5 overflow-x-auto border-t border-[#F0F3F7] pt-2"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`text-xs font-medium pb-1 border-b-2 whitespace-nowrap shrink-0 ${
                  active ? 'border-[#1D4ED8] text-[#111827]' : 'border-transparent text-[#64748B]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Persistent Advisory-Only Banner & Context Selectors */}
      <div className="bg-[#FFFFFF] border-b border-[#E2E6EC]">
        <div className="max-w-[1440px] mx-auto px-6 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs font-medium text-[#111827]">
              SupplyCast AI · Advisory-Only Supply Planning · Synthetic Demo Data (Zero PII)
            </p>
            {currentStudy && (
              <p className="text-xs text-[#64748B] truncate">
                {currentStudy.title} · {currentStudy.phase} · {currentStudy.randomization_label} ·{' '}
                {currentStudy.active_sites_total} active sites
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Study selector */}
            <label className="inline-flex items-center gap-1.5 text-xs text-[#475569]">
              <span className="font-medium">Study</span>
              <select
                value={studyId}
                onChange={(e) => handleStudyChange(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-mono font-medium text-[#111827] bg-[#F6F8FA] border border-[#CBD3DF] rounded-md"
              >
                {studies.map((s) => (
                  <option key={s.meta.study_id} value={s.meta.study_id}>
                    {s.meta.study_id} ({s.meta.therapeutic_area})
                  </option>
                ))}
              </select>
            </label>

            {/* Country/Site Group selector */}
            <label className="inline-flex items-center gap-1.5 text-xs text-[#475569]">
              <span className="font-medium">Group</span>
              <select
                value={siteGroup}
                onChange={(e) => setSiteGroup(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-medium text-[#111827] bg-[#F6F8FA] border border-[#CBD3DF] rounded-md"
              >
                <option value="ALL">All country groups</option>
                {(currentStudy?.site_groups ?? []).map((grp) => (
                  <option key={grp} value={grp}>
                    {grp}
                  </option>
                ))}
              </select>
            </label>

            {/* Forecast Model selector */}
            <div
              role="group"
              aria-label="Forecast model selector"
              className="flex items-center p-0.5 bg-[#F0F3F7] rounded-md border border-[#E2E6EC]"
            >
              {(
                [
                  { id: 'baseline', label: 'Baseline' },
                  { id: 'sklearn_ridge', label: 'Ridge' },
                  { id: 'sklearn_gbr', label: 'Boosted Trees' },
                ] as { id: ForecastMethod; label: string }[]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMethod(m.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    method === m.id
                      ? 'bg-white text-[#1D4ED8] shadow-xs'
                      : 'text-[#475569] hover:text-[#111827]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Transient confirmation notice */}
      {notice && (
        <div className="max-w-[1440px] w-full mx-auto px-6 pt-4">
          <div className="px-4 py-2.5 text-xs font-medium text-[#0F766E] bg-[#F0FDFA] border border-[#99F6E4] rounded-md">
            {notice}
          </div>
        </div>
      )}

      {/* Main Content Stage */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6">
        {error ? (
          <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-6 text-sm text-[#B91C1C]">
            <p className="font-semibold">Unable to load forecast data</p>
            <p className="mt-1">{error}</p>
            <button
              type="button"
              onClick={refreshForecast}
              className="mt-3 px-3 py-1.5 text-xs font-medium text-white bg-[#B91C1C] rounded-md"
            >
              Retry
            </button>
          </div>
        ) : loading && !forecastData ? (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-28 bg-white border border-[#E2E6EC] rounded-lg animate-pulse" />
              ))}
            </div>
            <div className="h-96 bg-white border border-[#E2E6EC] rounded-lg animate-pulse" />
          </div>
        ) : forecastData ? (
          <>
            {activeTab === 'demand' && (
              <DemandForecastTab
                data={forecastData}
                selectedMethod={method}
                onSelectMethod={setMethod}
                onUpdateRules={handleUpdateRules}
                onSaveSnapshot={handleSaveSnapshot}
                savingSnapshot={savingSnapshot}
              />
            )}
            {activeTab === 'stock' && <StockExpiryTab data={forecastData} />}
            {activeTab === 'whatif' && (
              <WhatIfSimulatorTab
                studyId={studyId}
                countrySiteGroup={siteGroup}
                method={method}
                baselineResults={forecastData.results}
                onScenarioSaved={() => showNotice('What-If scenario saved to isolated workspace.')}
              />
            )}
            {activeTab === 'reconcile' && <ReconciliationTab studyId={studyId} />}
            {activeTab === 'alerts' && (
              <RiskAlertsTab studyFilter={studyId} onAlertsChanged={refreshForecast} />
            )}
          </>
        ) : null}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E2E6EC] bg-white mt-auto">
        <div className="max-w-[1440px] mx-auto px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[#64748B]">
          <span>SupplyCast AI · Clinical Trial Supply Demand Forecasting (NEST3-PS-04)</span>
          <span>Synthetic Demo Data (Zero PII) · No live IRT/iCSM/S4 integration · Advisory only</span>
        </div>
      </footer>
    </div>
  );
}
