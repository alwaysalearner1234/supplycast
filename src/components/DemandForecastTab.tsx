import React, { useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Check, Info, RotateCcw, Save, SlidersHorizontal } from 'lucide-react';
import type { ForecastMethod, ForecastResponse, KitRequirementRule } from '../../shared/types';

interface Props {
  data: ForecastResponse;
  selectedMethod: ForecastMethod;
  onSelectMethod: (method: ForecastMethod) => void;
  onUpdateRules: (updates: { rule_id: string; quantity: number; allocation_ratio: number }[]) => Promise<void>;
  onSaveSnapshot: () => Promise<void>;
  savingSnapshot: boolean;
}

const SHORT_METHOD: Record<ForecastMethod, string> = {
  baseline: 'Baseline',
  sklearn_ridge: 'Ridge (L2)',
  sklearn_gbr: 'Gradient Boosted',
};

export const DemandForecastTab: React.FC<Props> = ({
  data,
  selectedMethod,
  onSelectMethod,
  onUpdateRules,
  onSaveSnapshot,
  savingSnapshot,
}) => {
  const [chartView, setChartView] = useState<'kits' | 'enrolment'>('kits');
  const [showRulesEditor, setShowRulesEditor] = useState(false);
  const [draftRules, setDraftRules] = useState<KitRequirementRule[]>(data.rules);
  const [savingRules, setSavingRules] = useState(false);
  const [ruleSavedMsg, setRuleSavedMsg] = useState<string | null>(null);

  // Sync draft when study or updated rules change
  React.useEffect(() => {
    setDraftRules(data.rules);
  }, [data.rules]);

  const effectiveKitsPerSubject = useMemo(() => {
    return draftRules.reduce((acc, r) => acc + r.allocation_ratio * r.quantity, 0);
  }, [draftRules]);

  const chartData = useMemo(() => {
    return data.results.map((r) => {
      if (chartView === 'enrolment') {
        return {
          period: r.period.slice(2), // YY-MM
          fullPeriod: r.period,
          isActual: r.is_actual,
          planned: r.planned_enrolment,
          actual: r.actual_enrolment,
          baseline: r.baseline_enrolment,
          projected: r.projected_enrolment,
          bandBase: r.lower_80,
          bandSpan: Math.max(0, r.upper_80 - r.lower_80),
          lower80: r.lower_80,
          upper80: r.upper_80,
        };
      }
      return {
        period: r.period.slice(2),
        fullPeriod: r.period,
        isActual: r.is_actual,
        planned: null,
        actual: r.is_actual ? r.projected_kit_demand : null,
        baseline: r.baseline_kit_demand,
        projected: r.projected_kit_demand,
        bandBase: r.kit_demand_lower_80,
        bandSpan: Math.max(0, r.kit_demand_upper_80 - r.kit_demand_lower_80),
        lower80: r.kit_demand_lower_80,
        upper80: r.kit_demand_upper_80,
      };
    });
  }, [data.results, chartView]);

  const deltaVsBaseline = data.kpis.total_projected_kits - data.kpis.baseline_total_kits;
  const deltaPct =
    data.kpis.baseline_total_kits > 0
      ? ((deltaVsBaseline / data.kpis.baseline_total_kits) * 100).toFixed(1)
      : '0.0';

  const handleSaveRules = async () => {
    setSavingRules(true);
    setRuleSavedMsg(null);
    try {
      await onUpdateRules(
        draftRules.map((r) => ({
          rule_id: r.rule_id,
          quantity: r.quantity,
          allocation_ratio: r.allocation_ratio,
        }))
      );
      setRuleSavedMsg('Rules updated & demand recalculated.');
      setTimeout(() => setRuleSavedMsg(null), 3500);
    } finally {
      setSavingRules(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 4-column flat hairline KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#E2E6EC] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#E2E6EC]">
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Total projected kits (12 mo)</p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-[28px] leading-tight font-semibold tracking-tight text-[#111827] font-mono tabular-nums">
              {data.kpis.total_projected_kits.toLocaleString()}
            </span>
            <span className="text-xs font-mono text-[#64748B]">kits</span>
          </div>
          <p className="mt-1.5 text-xs text-[#475569] tabular-nums">
            {deltaVsBaseline >= 0 ? '+' : ''}
            {deltaVsBaseline.toLocaleString()} vs. baseline ({deltaVsBaseline >= 0 ? '+' : ''}
            {deltaPct}%)
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Peak monthly demand</p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-[28px] leading-tight font-semibold tracking-tight text-[#111827] font-mono tabular-nums">
              {data.kpis.peak_monthly_demand.toLocaleString()}
            </span>
            <span className="text-xs font-mono text-[#64748B]">kits/mo</span>
          </div>
          <p className="mt-1.5 text-xs text-[#475569] font-mono tabular-nums">
            Peak bucket: {data.kpis.peak_period}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Active study / site groups</p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-[28px] leading-tight font-semibold tracking-tight text-[#111827] font-mono tabular-nums">
              {data.kpis.active_site_groups}
            </span>
            <span className="text-xs font-mono text-[#64748B]">
              {data.kpis.active_site_groups === 1 ? 'group' : 'groups'}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-[#475569] tabular-nums">
            {data.kpis.open_alerts_count} open advisory{' '}
            {data.kpis.open_alerts_count === 1 ? 'alert' : 'alerts'} · {data.run.assumptions_version}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Model selected</p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-[22px] leading-tight font-semibold tracking-tight text-[#1D4ED8] truncate">
              {SHORT_METHOD[selectedMethod]}
            </span>
          </div>
          <p className="mt-2 text-xs text-[#475569] font-mono tabular-nums">
            Holdout MAE {data.backtest.mae.toFixed(2)} · RMSE {data.backtest.rmse.toFixed(2)}
          </p>
        </div>
      </div>

      {/* Primary chart panel */}
      <section className="bg-white border border-[#E2E6EC] rounded-lg p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-5 border-b border-[#E2E6EC]">
          <div>
            <h2 className="text-base font-semibold text-[#111827]">
              {chartView === 'kits'
                ? 'Time-phased clinical kit demand forecast'
                : 'Recruitment pace: planned vs. actual vs. forecast'}
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              18-month historical window (to 2026-12) and 12-month forward projection with 80% uncertainty band ·{' '}
              <span className="font-mono tabular-nums">
                {effectiveKitsPerSubject.toFixed(2)} weighted kits / enrolled subject
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center p-0.5 bg-[#F0F3F7] rounded-md border border-[#E2E6EC]">
              <button
                type="button"
                onClick={() => setChartView('kits')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  chartView === 'kits'
                    ? 'bg-white text-[#111827] shadow-xs'
                    : 'text-[#475569] hover:text-[#111827]'
                }`}
              >
                Kit demand
              </button>
              <button
                type="button"
                onClick={() => setChartView('enrolment')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  chartView === 'enrolment'
                    ? 'bg-white text-[#111827] shadow-xs'
                    : 'text-[#475569] hover:text-[#111827]'
                }`}
              >
                Enrolment
              </button>
            </div>

            <button
              type="button"
              onClick={onSaveSnapshot}
              disabled={savingSnapshot}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#111827] bg-white border border-[#CBD3DF] rounded-md hover:bg-[#F6F8FA] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5 text-[#475569]" />
              {savingSnapshot ? 'Saving...' : 'Save run snapshot'}
            </button>
          </div>
        </div>

        {/* Inline legend */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-4 pb-2 text-xs text-[#475569]">
          {chartView === 'enrolment' && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-0.5 bg-[#94A3B8] inline-block" style={{ borderTop: '2px dotted #94A3B8' }} />
              Planned curve
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-0.5 bg-[#0F172A] inline-block" />
            {chartView === 'kits' ? 'Derived actual demand' : 'Actual enrolment'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 border-t-2 border-dashed border-[#0F766E] inline-block" />
            Planning baseline
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-0.5 bg-[#1D4ED8] inline-block" />
            {SHORT_METHOD[selectedMethod]} forecast
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-2.5 bg-[#1D4ED8]/15 border border-[#1D4ED8]/30 inline-block rounded-[2px]" />
            80% prediction interval
          </span>
        </div>

        <div className="h-[340px] w-full mt-1">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 12, right: 16, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E6EC" vertical={false} />
              <XAxis
                dataKey="period"
                tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono' }}
                axisLine={{ stroke: '#CBD3DF' }}
                tickLine={false}
                interval={2}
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
                  boxShadow: '0 4px 12px rgba(15,23,42,0.08)',
                }}
                labelFormatter={(_, payload) => {
                  const row = payload?.[0]?.payload;
                  if (!row) return '';
                  return `${row.fullPeriod} · ${row.isActual ? 'Historical actual' : 'Forecast horizon'}`;
                }}
                formatter={(value, name) => {
                  if (name === 'bandBase' || name === 'bandSpan') return [null, null];
                  const labels: Record<string, string> = {
                    planned: 'Planned',
                    actual: 'Actual',
                    baseline: 'Baseline',
                    projected: SHORT_METHOD[selectedMethod],
                  };
                  return [
                    typeof value === 'number' ? value.toLocaleString() : '—',
                    labels[String(name)] ?? String(name),
                  ];
                }}
              />
              <ReferenceLine
                x="26-12"
                stroke="#64748B"
                strokeDasharray="4 4"
                label={{
                  value: 'Forecast origin',
                  position: 'insideTopRight',
                  fontSize: 10,
                  fill: '#475569',
                  fontFamily: 'IBM Plex Sans',
                }}
              />
              {/* 80% uncertainty ribbon via stacked transparent base + shaded span */}
              <Area
                type="monotone"
                dataKey="bandBase"
                stackId="band"
                stroke="none"
                fill="transparent"
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="bandSpan"
                stackId="band"
                stroke="none"
                fill="#1D4ED8"
                fillOpacity={0.14}
                isAnimationActive={false}
              />
              {chartView === 'enrolment' && (
                <Line
                  type="monotone"
                  dataKey="planned"
                  stroke="#94A3B8"
                  strokeWidth={1.5}
                  strokeDasharray="2 3"
                  dot={false}
                  isAnimationActive={false}
                />
              )}
              <Line
                type="monotone"
                dataKey="baseline"
                stroke="#0F766E"
                strokeWidth={1.75}
                strokeDasharray="5 4"
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="projected"
                stroke="#1D4ED8"
                strokeWidth={2.25}
                dot={false}
                activeDot={{ r: 4, fill: '#1D4ED8', stroke: '#FFFFFF', strokeWidth: 2 }}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="actual"
                stroke="#0F172A"
                strokeWidth={2.25}
                dot={{ r: 2.2, fill: '#0F172A' }}
                connectNulls={false}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Two-column lower grid: Holdout backtest comparison & Configurable Kit Rules */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-7 bg-white border border-[#E2E6EC] rounded-lg p-6">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#E2E6EC]">
            <div>
              <h3 className="text-sm font-semibold text-[#111827]">
                Holdout model comparison
              </h3>
              <p className="mt-0.5 text-xs text-[#64748B] font-mono tabular-nums">
                Evaluated on {data.backtest.holdout_periods.join(', ')} (out-of-sample)
              </p>
            </div>
            <span className="text-xs text-[#64748B]">Click row to switch model</span>
          </div>

          <div className="overflow-x-auto mt-3">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E6EC] text-xs font-medium text-[#64748B]">
                  <th className="py-2.5 pr-4">Model</th>
                  <th className="py-2.5 px-3 text-right">MAE</th>
                  <th className="py-2.5 px-3 text-right">RMSE</th>
                  <th className="py-2.5 pl-3 text-right">MAPE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F3F7] text-sm">
                {data.comparison.map((row) => {
                  const isActive = row.method === selectedMethod;
                  return (
                    <tr
                      key={row.method}
                      onClick={() => onSelectMethod(row.method)}
                      className={`cursor-pointer transition-colors ${
                        isActive ? 'bg-[#EFF4FF]' : 'hover:bg-[#F6F8FA]'
                      }`}
                    >
                      <td className="py-3 pr-4">
                        <span className="font-medium text-[#111827]">{row.label}</span>
                        {isActive && (
                          <span className="ml-2 text-xs font-medium text-[#1D4ED8]">Selected</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#111827]">
                        {row.mae.toFixed(2)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#111827]">
                        {row.rmse.toFixed(2)}
                      </td>
                      <td className="py-3 pl-3 text-right font-mono tabular-nums text-[#475569]">
                        {row.mape !== null ? `${row.mape.toFixed(1)}%` : 'N/A'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {data.backtest.mape_excluded_zero_count > 0 && (
            <p className="mt-3 text-xs text-[#64748B]">
              Note: {data.backtest.mape_excluded_zero_count} zero-actual holdout period(s) were
              excluded from MAPE to avoid division by zero.
            </p>
          )}
        </section>

        {/* Configurable KitRequirementRule engine card */}
        <section className="xl:col-span-5 bg-white border border-[#E2E6EC] rounded-lg p-6">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#E2E6EC]">
            <div>
              <h3 className="text-sm font-semibold text-[#111827]">
                Active kit-requirement rules
              </h3>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Deterministic formula · no hard-coded ratios
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowRulesEditor((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#1D4ED8] bg-[#EFF4FF] hover:bg-[#DBEAFE] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {showRulesEditor ? 'Close editor' : 'Edit rules'}
            </button>
          </div>

          <div className="overflow-x-auto mt-3">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E2E6EC] font-medium text-[#64748B]">
                  <th className="py-2 pr-2">Visit / Kit</th>
                  <th className="py-2 px-2 text-right">Alloc.</th>
                  <th className="py-2 pl-2 text-right">Kits / visit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F3F7]">
                {draftRules.map((rule) => (
                  <tr key={rule.rule_id}>
                    <td className="py-2.5 pr-2">
                      <p className="font-medium text-[#111827]">
                        {rule.visit_code} · {rule.kit_type}
                      </p>
                      <p className="text-[11px] text-[#64748B] truncate max-w-[190px]">
                        {rule.treatment_group}
                      </p>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#475569]">
                      {showRulesEditor ? (
                        <input
                          type="number"
                          min={0}
                          max={1}
                          step={0.05}
                          value={rule.allocation_ratio}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setDraftRules((prev) =>
                              prev.map((r) =>
                                r.rule_id === rule.rule_id ? { ...r, allocation_ratio: val } : r
                              )
                            );
                          }}
                          className="w-16 px-1.5 py-1 text-right bg-[#F6F8FA] border border-[#CBD3DF] rounded text-[#111827]"
                        />
                      ) : (
                        `${Math.round(rule.allocation_ratio * 100)}%`
                      )}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-[#111827]">
                      {showRulesEditor ? (
                        <input
                          type="number"
                          min={0}
                          max={12}
                          step={0.5}
                          value={rule.quantity}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setDraftRules((prev) =>
                              prev.map((r) =>
                                r.rule_id === rule.rule_id ? { ...r, quantity: val } : r
                              )
                            );
                          }}
                          className="w-14 px-1.5 py-1 text-right bg-[#F6F8FA] border border-[#CBD3DF] rounded text-[#111827]"
                        />
                      ) : (
                        rule.quantity.toFixed(1)
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {showRulesEditor && (
            <div className="mt-4 pt-3 border-t border-[#E2E6EC] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setDraftRules(data.rules)}
                className="inline-flex items-center gap-1 text-xs text-[#475569] hover:text-[#111827]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
              <button
                type="button"
                onClick={handleSaveRules}
                disabled={savingRules}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors disabled:opacity-60"
              >
                <Check className="w-3.5 h-3.5" />
                {savingRules ? 'Recalculating...' : 'Apply & recalculate'}
              </button>
            </div>
          )}

          {ruleSavedMsg && (
            <p className="mt-2.5 text-xs font-medium text-[#0F766E]">{ruleSavedMsg}</p>
          )}
        </section>
      </div>

      {/* Required CFG Methodology Note (clean hairline container, no thick left bar) */}
      <aside className="bg-[#F0F3F7]/70 border border-[#E2E6EC] rounded-lg px-5 py-4 flex items-start gap-3">
        <Info className="w-4 h-4 text-[#475569] mt-0.5 shrink-0" />
        <div className="text-xs leading-relaxed text-[#475569] space-y-1">
          <p>
            <strong className="font-semibold text-[#111827]">Methodology note (CFG):</strong>{' '}
            {data.methodology_note}
          </p>
          <p className="text-[#64748B]">
            Assumptions version <span className="font-mono">{data.run.assumptions_version}</span> ·{' '}
            Timestamp <span className="font-mono">{data.run.created_at.slice(0, 19).replace('T', ' ')}Z</span> ·{' '}
            Advisory only — requires human planner review.
          </p>
        </div>
      </aside>
    </div>
  );
};
