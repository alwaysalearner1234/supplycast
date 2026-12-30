import React, { useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RotateCcw, Save, ShieldCheck, Trash2 } from 'lucide-react';
import type {
  BufferRuleType,
  ForecastMethod,
  ForecastResult,
  Scenario,
  ScenarioAssumptions,
} from '../../shared/types';
import { deleteScenario, fetchScenarios, runScenario } from '../api';

interface Props {
  studyId: string;
  countrySiteGroup: string;
  method: ForecastMethod;
  baselineResults: ForecastResult[];
  onScenarioSaved: () => void;
}

const DEFAULT_ASSUMPTIONS: ScenarioAssumptions = {
  name: 'Accelerated Enrollment (+20%)',
  recruitment_pace_pct: 20,
  site_activation_delay_weeks: 0,
  buffer_rule_type: 'percent',
  buffer_rule_value: 25,
  treatment_schedule_pct: 0,
};

const OVERLAY_COLORS = ['#0F766E', '#B45309', '#7C3AED', '#BE185D'];

export const WhatIfSimulatorTab: React.FC<Props> = ({
  studyId,
  countrySiteGroup,
  method,
  baselineResults,
  onScenarioSaved,
}) => {
  const [assumptions, setAssumptions] = useState<ScenarioAssumptions>(DEFAULT_ASSUMPTIONS);
  const [activeScenario, setActiveScenario] = useState<Scenario | null>(null);
  const [savedScenarios, setSavedScenarios] = useState<Scenario[]>([]);
  const [overlayIds, setOverlayIds] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadSaved = async () => {
    try {
      const res = await fetchScenarios(studyId);
      setSavedScenarios(res.scenarios);
    } catch {
      // ignore transient
    }
  };

  useEffect(() => {
    loadSaved();
    setOverlayIds([]);
  }, [studyId]);

  // Run live isolated preview whenever sliders settle (debounced 180ms)
  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(async () => {
      setRunning(true);
      try {
        const res = await runScenario({
          study_id: studyId,
          country_site_group: countrySiteGroup,
          method,
          assumptions,
          save: false,
        });
        if (!cancelled) setActiveScenario(res.scenario);
      } catch {
        // silent preview failure
      } finally {
        if (!cancelled) setRunning(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [studyId, countrySiteGroup, method, assumptions]);

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await runScenario({
        study_id: studyId,
        country_site_group: countrySiteGroup,
        method,
        assumptions,
        save: true,
      });
      setActiveScenario(res.scenario);
      setStatusMsg('Scenario saved in isolated workspace. Baseline & actual records remain untouched.');
      await loadSaved();
      onScenarioSaved();
      setTimeout(() => setStatusMsg(null), 4000);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (scenarioId: string) => {
    await deleteScenario(scenarioId);
    setOverlayIds((prev) => prev.filter((id) => id !== scenarioId));
    await loadSaved();
  };

  const chartData = useMemo(() => {
    const baseFuture = baselineResults.filter((r) => !r.is_actual);
    const scenByPeriod = new Map((activeScenario?.results ?? []).map((r) => [r.period, r]));

    const overlays = savedScenarios.filter((s) => overlayIds.includes(s.scenario_id));

    return baseFuture.map((b) => {
      const s = scenByPeriod.get(b.period);
      const row: Record<string, string | number> = {
        period: b.period.slice(2),
        fullPeriod: b.period,
        baseline: b.projected_kit_demand,
        scenario: s?.projected_kit_demand ?? b.projected_kit_demand,
      };
      overlays.forEach((ov) => {
        const match = ov.results.find((r) => r.period === b.period);
        row[ov.scenario_id] = match?.projected_kit_demand ?? b.projected_kit_demand;
      });
      return row;
    });
  }, [baselineResults, activeScenario, savedScenarios, overlayIds]);

  const summary = activeScenario?.summary;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left parameter control column */}
      <section className="xl:col-span-4 bg-white border border-[#E2E6EC] rounded-lg p-6 space-y-5">
        <div className="pb-4 border-b border-[#E2E6EC]">
          <h2 className="text-base font-semibold text-[#111827]">Scenario assumptions</h2>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Adjust operational levers without modifying baseline data
          </p>
        </div>

        <div>
          <label htmlFor="scenario-name" className="block text-xs font-medium text-[#475569] mb-1.5">
            Scenario label
          </label>
          <input
            id="scenario-name"
            type="text"
            value={assumptions.name}
            onChange={(e) => setAssumptions((a) => ({ ...a, name: e.target.value }))}
            className="w-full px-3 py-2 text-sm text-[#111827] bg-[#F6F8FA] border border-[#CBD3DF] rounded-md"
          />
        </div>

        {/* Recruitment Pace slider */}
        <div>
          <div className="flex items-center justify-between text-xs mb-2">
            <label htmlFor="pace-slider" className="font-medium text-[#111827]">
              Recruitment pace
            </label>
            <span className="font-mono font-semibold tabular-nums text-[#1D4ED8]">
              {assumptions.recruitment_pace_pct >= 0 ? '+' : ''}
              {assumptions.recruitment_pace_pct}%
            </span>
          </div>
          <input
            id="pace-slider"
            type="range"
            min={-50}
            max={50}
            step={5}
            value={assumptions.recruitment_pace_pct}
            onChange={(e) =>
              setAssumptions((a) => ({ ...a, recruitment_pace_pct: Number(e.target.value) }))
            }
            className="precision-slider"
          />
          <div className="flex justify-between text-[11px] font-mono text-[#64748B] mt-1">
            <span>-50%</span>
            <span>0%</span>
            <span>+50%</span>
          </div>
        </div>

        {/* Site Activation Delay */}
        <div>
          <div className="flex items-center justify-between text-xs mb-2">
            <label htmlFor="delay-slider" className="font-medium text-[#111827]">
              Site activation delay
            </label>
            <span className="font-mono font-semibold tabular-nums text-[#1D4ED8]">
              +{assumptions.site_activation_delay_weeks} wk
            </span>
          </div>
          <input
            id="delay-slider"
            type="range"
            min={0}
            max={12}
            step={1}
            value={assumptions.site_activation_delay_weeks}
            onChange={(e) =>
              setAssumptions((a) => ({ ...a, site_activation_delay_weeks: Number(e.target.value) }))
            }
            className="precision-slider"
          />
          <div className="flex justify-between text-[11px] font-mono text-[#64748B] mt-1">
            <span>0 wk</span>
            <span>6 wk</span>
            <span>12 wk</span>
          </div>
        </div>

        {/* Buffer Rule */}
        <div>
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="font-medium text-[#111827]">Safety buffer rule</span>
            <div className="flex items-center p-0.5 bg-[#F0F3F7] rounded border border-[#E2E6EC]">
              {(['percent', 'days'] as BufferRuleType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() =>
                    setAssumptions((a) => ({
                      ...a,
                      buffer_rule_type: t,
                      buffer_rule_value: t === 'days' ? 45 : 25,
                    }))
                  }
                  className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
                    assumptions.buffer_rule_type === t
                      ? 'bg-white text-[#111827] shadow-xs'
                      : 'text-[#64748B]'
                  }`}
                >
                  {t === 'percent' ? '% demand' : 'Fixed days'}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-[#64748B]">Threshold value</span>
            <span className="font-mono font-semibold tabular-nums text-[#1D4ED8]">
              {assumptions.buffer_rule_value}
              {assumptions.buffer_rule_type === 'percent' ? '%' : ' days'}
            </span>
          </div>
          <input
            type="range"
            min={assumptions.buffer_rule_type === 'percent' ? 5 : 15}
            max={assumptions.buffer_rule_type === 'percent' ? 80 : 120}
            step={5}
            value={assumptions.buffer_rule_value}
            onChange={(e) =>
              setAssumptions((a) => ({ ...a, buffer_rule_value: Number(e.target.value) }))
            }
            className="precision-slider"
          />
        </div>

        {/* Treatment Schedule Adjustment */}
        <div>
          <div className="flex items-center justify-between text-xs mb-2">
            <label htmlFor="sched-slider" className="font-medium text-[#111827]">
              Treatment schedule adjustment
            </label>
            <span className="font-mono font-semibold tabular-nums text-[#1D4ED8]">
              {assumptions.treatment_schedule_pct >= 0 ? '+' : ''}
              {assumptions.treatment_schedule_pct}%
            </span>
          </div>
          <input
            id="sched-slider"
            type="range"
            min={-40}
            max={40}
            step={5}
            value={assumptions.treatment_schedule_pct}
            onChange={(e) =>
              setAssumptions((a) => ({ ...a, treatment_schedule_pct: Number(e.target.value) }))
            }
            className="precision-slider"
          />
          <div className="flex justify-between text-[11px] font-mono text-[#64748B] mt-1">
            <span>-40%</span>
            <span>0%</span>
            <span>+40%</span>
          </div>
        </div>

        <div className="pt-3 border-t border-[#E2E6EC] flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAssumptions(DEFAULT_ASSUMPTIONS)}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#475569] bg-white border border-[#CBD3DF] rounded-md hover:bg-[#F6F8FA] transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save isolated scenario'}
          </button>
        </div>

        <p className="flex items-start gap-1.5 text-[11px] text-[#64748B] leading-relaxed">
          <ShieldCheck className="w-3.5 h-3.5 text-[#0F766E] shrink-0 mt-0.5" />
          Strict isolation: saved scenarios are written separately and never overwrite baseline forecasts or actuals.
        </p>

        {statusMsg && <p className="text-xs font-medium text-[#0F766E]">{statusMsg}</p>}
      </section>

      {/* Right comparison stage */}
      <div className="xl:col-span-8 space-y-6">
        <section className="bg-white border border-[#E2E6EC] rounded-lg p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-[#E2E6EC]">
            <div>
              <h3 className="text-base font-semibold text-[#111827]">
                Baseline vs. what-if kit demand
              </h3>
              <p className="mt-0.5 text-xs text-[#64748B]">
                {running ? 'Recalculating scenario...' : `Comparing ${studyId} (${countrySiteGroup}) over 12 forecast months`}
              </p>
            </div>
            {summary && (
              <span
                className={`text-sm font-mono font-semibold tabular-nums ${
                  summary.kit_delta > 0
                    ? 'text-[#B45309]'
                    : summary.kit_delta < 0
                      ? 'text-[#0F766E]'
                      : 'text-[#475569]'
                }`}
              >
                {summary.kit_delta >= 0 ? '+' : ''}
                {summary.kit_delta.toLocaleString()} kits ({summary.kit_delta >= 0 ? '+' : ''}
                {summary.kit_delta_pct}%)
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-4 pb-2 text-xs text-[#475569]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 border-t-2 border-dashed border-[#475569] inline-block" />
              Baseline forecast
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-0.5 bg-[#1D4ED8] inline-block" />
              Active scenario
            </span>
            {savedScenarios
              .filter((s) => overlayIds.includes(s.scenario_id))
              .map((ov, i) => (
                <span key={ov.scenario_id} className="inline-flex items-center gap-1.5">
                  <span
                    className="w-3.5 h-0.5 inline-block"
                    style={{ backgroundColor: OVERLAY_COLORS[i % OVERLAY_COLORS.length] }}
                  />
                  {ov.changed_assumptions.name}
                </span>
              ))}
          </div>

          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E6EC" vertical={false} />
                <XAxis
                  dataKey="period"
                  tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono' }}
                  axisLine={{ stroke: '#CBD3DF' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                  width={48}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#CBD3DF',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontFamily: 'IBM Plex Mono',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="baseline"
                  name="Baseline"
                  stroke="#475569"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="scenario"
                  name="Active scenario"
                  stroke="#1D4ED8"
                  strokeWidth={2.5}
                  dot={{ r: 2.5, fill: '#1D4ED8' }}
                  isAnimationActive={false}
                />
                {savedScenarios
                  .filter((s) => overlayIds.includes(s.scenario_id))
                  .map((ov, i) => (
                    <Line
                      key={ov.scenario_id}
                      type="monotone"
                      dataKey={ov.scenario_id}
                      name={ov.changed_assumptions.name}
                      stroke={OVERLAY_COLORS[i % OVERLAY_COLORS.length]}
                      strokeWidth={1.75}
                      dot={false}
                      isAnimationActive={false}
                    />
                  ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Side-by-side Delta Table */}
        {summary && (
          <section className="bg-white border border-[#E2E6EC] rounded-lg p-6">
            <h3 className="text-sm font-semibold text-[#111827] pb-3 border-b border-[#E2E6EC]">
              Impact delta summary (12-month horizon)
            </h3>
            <div className="overflow-x-auto mt-2">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#E2E6EC] text-xs font-medium text-[#64748B]">
                    <th className="py-2 pr-3">Metric</th>
                    <th className="py-2 px-3 text-right">Baseline</th>
                    <th className="py-2 px-3 text-right">Scenario</th>
                    <th className="py-2 pl-3 text-right">Delta</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F3F7] font-mono tabular-nums text-xs">
                  <tr>
                    <td className="py-2.5 pr-3 font-sans font-medium text-[#111827]">Total kit demand</td>
                    <td className="py-2.5 px-3 text-right text-[#475569]">
                      {summary.baseline_total_kits.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right text-[#111827] font-semibold">
                      {summary.scenario_total_kits.toLocaleString()}
                    </td>
                    <td
                      className={`py-2.5 pl-3 text-right font-semibold ${
                        summary.kit_delta > 0 ? 'text-[#B45309]' : 'text-[#0F766E]'
                      }`}
                    >
                      {summary.kit_delta >= 0 ? '+' : ''}
                      {summary.kit_delta.toLocaleString()} ({summary.kit_delta_pct >= 0 ? '+' : ''}
                      {summary.kit_delta_pct}%)
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 font-sans font-medium text-[#111827]">Peak monthly demand</td>
                    <td className="py-2.5 px-3 text-right text-[#475569]">
                      {summary.baseline_peak_kits.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right text-[#111827] font-semibold">
                      {summary.scenario_peak_kits.toLocaleString()}
                    </td>
                    <td className="py-2.5 pl-3 text-right text-[#475569]">
                      {summary.scenario_peak_kits - summary.baseline_peak_kits >= 0 ? '+' : ''}
                      {(summary.scenario_peak_kits - summary.baseline_peak_kits).toLocaleString()}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 font-sans font-medium text-[#111827]">Projected stockout months</td>
                    <td className="py-2.5 px-3 text-right text-[#475569]">
                      {summary.baseline_stockout_months}
                    </td>
                    <td className="py-2.5 px-3 text-right text-[#111827] font-semibold">
                      {summary.scenario_stockout_months}
                    </td>
                    <td
                      className={`py-2.5 pl-3 text-right font-semibold ${
                        summary.scenario_stockout_months > summary.baseline_stockout_months
                          ? 'text-[#B91C1C]'
                          : 'text-[#0F766E]'
                      }`}
                    >
                      {summary.scenario_stockout_months - summary.baseline_stockout_months >= 0 ? '+' : ''}
                      {summary.scenario_stockout_months - summary.baseline_stockout_months} mo
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 font-sans font-medium text-[#111827]">Lowest closing stock</td>
                    <td className="py-2.5 px-3 text-right text-[#475569]">
                      {summary.baseline_min_stock.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right text-[#111827] font-semibold">
                      {summary.scenario_min_stock.toLocaleString()}
                    </td>
                    <td className="py-2.5 pl-3 text-right text-[#475569]">
                      {summary.scenario_min_stock - summary.baseline_min_stock >= 0 ? '+' : ''}
                      {(summary.scenario_min_stock - summary.baseline_min_stock).toLocaleString()}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-[#475569]">{summary.advisory_note}</p>
          </section>
        )}

        {/* Saved scenarios overlay manager (P1 multi-scenario overlay) */}
        <section className="bg-white border border-[#E2E6EC] rounded-lg p-6">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E2E6EC]">
            <div>
              <h3 className="text-sm font-semibold text-[#111827]">Saved scenarios (multi-overlay)</h3>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Select saved scenarios to overlay directly onto the comparison chart
              </p>
            </div>
            <span className="text-xs font-mono text-[#64748B] tabular-nums">
              {savedScenarios.length} saved
            </span>
          </div>

          {savedScenarios.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#64748B]">
              No saved scenarios for {studyId} yet. Adjust the sliders and click &ldquo;Save isolated scenario&rdquo; to compare multiple options.
            </p>
          ) : (
            <div className="divide-y divide-[#F0F3F7] mt-1">
              {savedScenarios.map((sc) => {
                const checked = overlayIds.includes(sc.scenario_id);
                return (
                  <div key={sc.scenario_id} className="py-3 flex items-center justify-between gap-4 text-xs">
                    <label className="flex items-center gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setOverlayIds((prev) =>
                            checked
                              ? prev.filter((id) => id !== sc.scenario_id)
                              : [...prev, sc.scenario_id]
                          )
                        }
                        className="rounded border-[#CBD3DF] text-[#1D4ED8]"
                      />
                      <div>
                        <p className="font-medium text-[#111827]">{sc.changed_assumptions.name}</p>
                        <p className="text-[11px] font-mono text-[#64748B]">
                          Pace {sc.changed_assumptions.recruitment_pace_pct >= 0 ? '+' : ''}
                          {sc.changed_assumptions.recruitment_pace_pct}% · Delay +
                          {sc.changed_assumptions.site_activation_delay_weeks}w · Sched{' '}
                          {sc.changed_assumptions.treatment_schedule_pct >= 0 ? '+' : ''}
                          {sc.changed_assumptions.treatment_schedule_pct}%
                        </p>
                      </div>
                    </label>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono tabular-nums text-[#111827]">
                        {sc.summary.kit_delta >= 0 ? '+' : ''}
                        {sc.summary.kit_delta} kits
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDelete(sc.scenario_id)}
                        aria-label={`Delete scenario ${sc.changed_assumptions.name}`}
                        className="p-1.5 text-[#64748B] hover:text-[#B91C1C] transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
