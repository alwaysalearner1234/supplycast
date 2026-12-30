import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ForecastRun, ReconciliationReport } from '../../shared/types';
import { fetchForecastRuns, fetchReconciliation } from '../api';

interface Props {
  studyId: string;
}

export const ReconciliationTab: React.FC<Props> = ({ studyId }) => {
  const [runs, setRuns] = useState<ForecastRun[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string>('');
  const [report, setReport] = useState<ReconciliationReport | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    fetchForecastRuns().then((res) => {
      if (!active) return;
      setRuns(res.runs);
      const preferred =
        res.runs.find((r) => r.study_id === studyId && r.is_historical_snapshot) ??
        res.runs.find((r) => r.study_id === studyId) ??
        res.runs[0];
      if (preferred) setSelectedRunId(preferred.run_id);
    });
    return () => {
      active = false;
    };
  }, [studyId]);

  useEffect(() => {
    if (!selectedRunId) return;
    let active = true;
    setLoading(true);
    fetchReconciliation(selectedRunId)
      .then((rep) => {
        if (active) setReport(rep);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedRunId]);

  const errorBars = (report?.rows ?? [])
    .filter((r) => r.enrolment_error !== null)
    .map((r) => ({
      period: r.period.slice(2),
      fullPeriod: r.period,
      error: r.enrolment_error ?? 0,
      kitError: r.kit_error ?? 0,
    }));

  return (
    <div className="space-y-6">
      {/* Run selector bar */}
      <section className="bg-white border border-[#E2E6EC] rounded-lg p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-[#111827]">
            Forecast vs. actual reconciliation
          </h2>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Compare historical forecast snapshots against observed enrolment and derived kit consumption
          </p>
        </div>

        <div className="flex items-center gap-2 min-w-[260px]">
          <label htmlFor="recon-run" className="text-xs font-medium text-[#475569] whitespace-nowrap shrink-0">
            Saved run
          </label>
          <select
            id="recon-run"
            value={selectedRunId}
            onChange={(e) => setSelectedRunId(e.target.value)}
            className="w-full px-3 py-2 text-xs font-medium text-[#111827] bg-[#F6F8FA] border border-[#CBD3DF] rounded-md"
          >
            {runs.map((r) => (
              <option key={r.run_id} value={r.run_id}>
                {r.label ?? `${r.study_id} · ${r.period} (${r.method})`}
              </option>
            ))}
          </select>
        </div>
      </section>

      {loading || !report ? (
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-12 text-center text-sm text-[#64748B]">
          Loading reconciliation metrics...
        </div>
      ) : (
        <>
          {/* Metrics strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#E2E6EC] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#E2E6EC]">
            <div className="p-5">
              <p className="text-xs font-medium text-[#64748B]">Enrolment MAE</p>
              <p className="mt-1.5 text-[28px] leading-tight font-semibold text-[#111827] font-mono tabular-nums">
                {report.metrics.enrolment_mae !== null ? report.metrics.enrolment_mae.toFixed(2) : 'N/A'}
              </p>
              <p className="mt-1.5 text-xs text-[#475569]">
                {report.metrics.evaluated_periods} evaluated periods
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-[#64748B]">Enrolment RMSE</p>
              <p className="mt-1.5 text-[28px] leading-tight font-semibold text-[#111827] font-mono tabular-nums">
                {report.metrics.enrolment_rmse !== null ? report.metrics.enrolment_rmse.toFixed(2) : 'N/A'}
              </p>
              <p className="mt-1.5 text-xs text-[#475569]">Origin {report.run.period}</p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-[#64748B]">Enrolment MAPE (actual &gt; 0)</p>
              <p className="mt-1.5 text-[28px] leading-tight font-semibold text-[#1D4ED8] font-mono tabular-nums">
                {report.metrics.enrolment_mape !== null ? `${report.metrics.enrolment_mape.toFixed(1)}%` : 'N/A'}
              </p>
              <p className="mt-1.5 text-xs text-[#475569]">
                {report.metrics.zero_actual_periods > 0
                  ? `${report.metrics.zero_actual_periods} zero-actual month excluded`
                  : 'All actuals > 0'}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-[#64748B]">Kit demand MAE</p>
              <p className="mt-1.5 text-[28px] leading-tight font-semibold text-[#111827] font-mono tabular-nums">
                {report.metrics.kit_mae !== null ? report.metrics.kit_mae.toFixed(1) : 'N/A'}
              </p>
              <p className="mt-1.5 text-xs text-[#475569]">
                {report.metrics.missing_actual_periods} future period(s) pending
              </p>
            </div>
          </div>

          {/* Residual Error Chart */}
          <section className="bg-white border border-[#E2E6EC] rounded-lg p-6">
            <h3 className="text-sm font-semibold text-[#111827]">
              Prediction bias by period (Predicted &minus; Actual enrolment)
            </h3>
            <p className="mt-0.5 text-xs text-[#64748B] pb-4">
              Positive bars indicate over-forecasting; negative bars indicate under-forecasting
            </p>
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={errorBars} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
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
                    width={42}
                  />
                  <ReferenceLine y={0} stroke="#475569" strokeWidth={1.2} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#CBD3DF',
                      borderRadius: '6px',
                      fontSize: '12px',
                      fontFamily: 'IBM Plex Mono',
                    }}
                    formatter={(v) => [`${Number(v) > 0 ? '+' : ''}${v} subjects`, 'Error (Pred - Act)']}
                  />
                  <Bar dataKey="error" radius={[3, 3, 3, 3]} maxBarSize={36} isAnimationActive={false}>
                    {errorBars.map((entry, idx) => (
                      <Cell key={idx} fill={entry.error >= 0 ? '#1D4ED8' : '#D97706'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Reconciliation Table */}
          <section className="bg-white border border-[#E2E6EC] rounded-lg p-6">
            <h3 className="text-sm font-semibold text-[#111827] pb-3 border-b border-[#E2E6EC]">
              Period-by-period accuracy audit
            </h3>
            <div className="overflow-x-auto mt-2">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2E6EC] font-medium text-[#64748B]">
                    <th className="py-2.5 pr-3">Period</th>
                    <th className="py-2.5 px-3 text-right">Pred. enrol</th>
                    <th className="py-2.5 px-3 text-right">Actual enrol</th>
                    <th className="py-2.5 px-3 text-right">Abs. err</th>
                    <th className="py-2.5 px-3 text-right">% err</th>
                    <th className="py-2.5 px-3 text-right">Pred. kits</th>
                    <th className="py-2.5 px-3 text-right">Actual kits</th>
                    <th className="py-2.5 pl-3">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F3F7] font-mono tabular-nums">
                  {report.rows.map((row) => (
                    <tr key={row.period} className="hover:bg-[#F6F8FA]">
                      <td className="py-2.5 pr-3 font-medium text-[#111827]">{row.period}</td>
                      <td className="py-2.5 px-3 text-right text-[#475569]">{row.predicted_enrolment}</td>
                      <td className="py-2.5 px-3 text-right text-[#111827] font-medium">
                        {row.actual_enrolment !== null ? row.actual_enrolment : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[#475569]">
                        {row.enrolment_abs_error !== null ? row.enrolment_abs_error : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[#475569]">
                        {row.enrolment_pct_error !== null
                          ? `${row.enrolment_pct_error.toFixed(1)}%`
                          : row.actual_enrolment === 0
                            ? 'N/A (0)'
                            : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[#475569]">{row.predicted_kits}</td>
                      <td className="py-2.5 px-3 text-right text-[#111827]">
                        {row.actual_kits !== null ? row.actual_kits : '—'}
                      </td>
                      <td className="py-2.5 pl-3 font-sans text-[#64748B]">{row.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
