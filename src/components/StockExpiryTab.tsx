import React, { useMemo } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import type { ForecastResponse } from '../../shared/types';

interface Props {
  data: ForecastResponse;
}

function monthsUntil(expiryDate: string): number {
  const [y, m] = expiryDate.slice(0, 7).split('-').map(Number);
  return (y - 2026) * 12 + (m - 12);
}

export const StockExpiryTab: React.FC<Props> = ({ data }) => {
  const forwardRows = useMemo(() => {
    return data.results.filter((r) => !r.is_actual);
  }, [data.results]);

  const chartData = useMemo(() => {
    return forwardRows.map((r) => ({
      period: r.period.slice(2),
      fullPeriod: r.period,
      demand: r.projected_kit_demand,
      replenishment: r.replenishment_qty,
      expiryReplacement: r.expiry_replacement_qty,
      usableStock: r.projected_stock,
      buffer: r.safety_buffer_qty,
      daysOfCover: r.days_of_cover,
    }));
  }, [forwardRows]);

  const totalExpiryRepl = forwardRows.reduce((acc, r) => acc + r.expiry_replacement_qty, 0);
  const stockoutMonths = forwardRows.filter((r) => r.projected_stock < 0).length;
  const belowBufferMonths = forwardRows.filter((r) => r.stock_status === 'below_buffer').length;
  const maxLeadDays =
    data.lead_times.length > 0 ? Math.max(...data.lead_times.map((l) => l.lead_time_days)) : 0;

  return (
    <div className="space-y-6">
      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#E2E6EC] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#E2E6EC]">
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Opening usable stock</p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-[28px] leading-tight font-semibold text-[#111827] font-mono tabular-nums">
              {data.kpis.total_usable_stock.toLocaleString()}
            </span>
            <span className="text-xs font-mono text-[#64748B]">kits</span>
          </div>
          <p className="mt-1.5 text-xs text-[#475569]">Snapshot 2026-12-28 (synthetic lots)</p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Near-expiry exposure (&le; 90d)</p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className={`text-[28px] leading-tight font-semibold font-mono tabular-nums ${
                data.kpis.expiring_kits_90d > 0 ? 'text-[#B45309]' : 'text-[#111827]'
              }`}
            >
              {data.kpis.expiring_kits_90d.toLocaleString()}
            </span>
            <span className="text-xs font-mono text-[#64748B]">kits</span>
          </div>
          <p className="mt-1.5 text-xs text-[#475569] tabular-nums">
            {totalExpiryRepl.toLocaleString()} projected replacement kits
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Stockout / buffer breach months</p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className={`text-[28px] leading-tight font-semibold font-mono tabular-nums ${
                stockoutMonths > 0
                  ? 'text-[#B91C1C]'
                  : belowBufferMonths > 0
                    ? 'text-[#B45309]'
                    : 'text-[#0F766E]'
              }`}
            >
              {stockoutMonths} / {belowBufferMonths}
            </span>
            <span className="text-xs font-mono text-[#64748B]">mo</span>
          </div>
          <p className="mt-1.5 text-xs text-[#475569]">
            {stockoutMonths > 0 ? 'Projected deficit requires review' : 'No zero-stock months projected'}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Max replenishment lead time</p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-[28px] leading-tight font-semibold text-[#111827] font-mono tabular-nums">
              {maxLeadDays}
            </span>
            <span className="text-xs font-mono text-[#64748B]">days</span>
          </div>
          <p className="mt-1.5 text-xs text-[#475569]">
            {data.lead_times[0]?.buffer_rule.type === 'days'
              ? `Buffer rule: ${data.lead_times[0].buffer_rule.value} days cover`
              : `Buffer rule: ${data.lead_times[0]?.buffer_rule.value ?? 25}% of demand`}
          </p>
        </div>
      </div>

      {/* Main chart: Usable Stock vs Demand vs Buffer & Expiry Replacements */}
      <section className="bg-white border border-[#E2E6EC] rounded-lg p-6">
        <div className="pb-4 border-b border-[#E2E6EC]">
          <h2 className="text-base font-semibold text-[#111827]">
            Projected kit demand vs. usable stock &amp; expiry replacements
          </h2>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Monthly inventory roll-forward: Opening + Planned Replenishment &minus; Demand &minus; Expiry Write-off
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-4 pb-2 text-xs text-[#475569]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-2.5 bg-[#CBD5E1] inline-block rounded-[2px]" />
            Projected demand
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-2.5 bg-[#D97706] inline-block rounded-[2px]" />
            Expiry replacement event
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-0.5 bg-[#1D4ED8] inline-block" />
            Closing usable stock
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 border-t-2 border-dashed border-[#B91C1C] inline-block" />
            Safety / buffer threshold
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-2.5 bg-[#0F766E]/70 inline-block rounded-[2px]" />
            Planned replenishment
          </span>
        </div>

        <div className="h-[340px] w-full mt-1">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 14, right: 16, left: 0, bottom: 4 }}>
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
                width={50}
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
                labelFormatter={(_, payload) => payload?.[0]?.payload?.fullPeriod ?? ''}
                formatter={(val, name) => {
                  const labels: Record<string, string> = {
                    demand: 'Projected demand',
                    expiryReplacement: 'Expiry replacement',
                    replenishment: 'Planned replenishment',
                    usableStock: 'Closing usable stock',
                    buffer: 'Safety buffer threshold',
                  };
                  return [`${Number(val).toLocaleString()} kits`, labels[String(name)] ?? String(name)];
                }}
              />
              <ReferenceLine y={0} stroke="#64748B" strokeWidth={1} />
              <Bar dataKey="demand" stackId="outflow" fill="#CBD5E1" radius={[2, 2, 0, 0]} maxBarSize={24} isAnimationActive={false} />
              <Bar
                dataKey="expiryReplacement"
                stackId="outflow"
                fill="#D97706"
                radius={[2, 2, 0, 0]}
                maxBarSize={24}
                isAnimationActive={false}
              />
              <Bar dataKey="replenishment" fill="#0F766E" fillOpacity={0.65} radius={[2, 2, 0, 0]} maxBarSize={14} isAnimationActive={false} />
              <Line
                type="monotone"
                dataKey="buffer"
                stroke="#B91C1C"
                strokeWidth={1.6}
                strokeDasharray="5 4"
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="usableStock"
                stroke="#1D4ED8"
                strokeWidth={2.5}
                dot={{ r: 3, fill: '#1D4ED8', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Two-column table row: Inventory Lots & Lead-Time Rules */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-8 bg-white border border-[#E2E6EC] rounded-lg p-6">
          <div className="pb-4 border-b border-[#E2E6EC]">
            <h3 className="text-sm font-semibold text-[#111827]">Synthetic inventory lots &amp; expiry dates</h3>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Aggregated depot snapshots (non-identifiable lot codes only)
            </p>
          </div>
          <div className="overflow-x-auto mt-3">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E2E6EC] font-medium text-[#64748B]">
                  <th className="py-2.5 pr-3">Lot / Group</th>
                  <th className="py-2.5 px-3">Kit type</th>
                  <th className="py-2.5 px-3 text-right">Available</th>
                  <th className="py-2.5 px-3">Expiry date</th>
                  <th className="py-2.5 px-3">Replenishment</th>
                  <th className="py-2.5 pl-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F3F7]">
                {data.inventory_lots.map((lot) => {
                  const mLeft = monthsUntil(lot.expiry_date);
                  const nearExpiry = mLeft <= 3;
                  return (
                    <tr key={lot.snapshot_id} className="hover:bg-[#F6F8FA]">
                      <td className="py-2.5 pr-3">
                        <span className="font-mono font-medium text-[#111827]">{lot.lot_code}</span>
                        <span className="ml-1.5 text-[#64748B]">· {lot.location_group}</span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[#475569]">{lot.kit_type}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#111827]">
                        {lot.available_qty.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-[#475569]">{lot.expiry_date}</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-[#475569]">
                        {lot.planned_replenishment_qty
                          ? `+${lot.planned_replenishment_qty} (${lot.replenishment_period})`
                          : '—'}
                      </td>
                      <td className="py-2.5 pl-3">
                        {nearExpiry ? (
                          <span className="inline-flex items-center gap-1 font-medium text-[#B45309]">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Near expiry ({mLeft * 30}d)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-medium text-[#0F766E]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Usable
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="xl:col-span-4 bg-white border border-[#E2E6EC] rounded-lg p-6">
          <div className="pb-4 border-b border-[#E2E6EC]">
            <h3 className="text-sm font-semibold text-[#111827]">Supply lead times &amp; buffers</h3>
            <p className="mt-0.5 text-xs text-[#64748B]">Configured per regional supply group</p>
          </div>
          <div className="divide-y divide-[#F0F3F7] mt-2">
            {data.lead_times.map((lt) => (
              <div key={lt.study_or_supply_group} className="py-3 flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-medium text-[#111827]">{lt.country_site_group}</p>
                  <p className="font-mono text-[11px] text-[#64748B]">{lt.kit_type}</p>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <p className="inline-flex items-center gap-1 font-medium text-[#111827]">
                    <Clock className="w-3 h-3 text-[#64748B]" />
                    {lt.lead_time_days}d lead
                  </p>
                  <p className="text-[11px] text-[#64748B]">
                    {lt.buffer_rule.type === 'days'
                      ? `${lt.buffer_rule.value}d cover`
                      : `${lt.buffer_rule.value}% buffer`}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
