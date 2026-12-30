import React, { useEffect, useState } from 'react';
import { AlertOctagon, AlertTriangle, CheckCircle2, ClipboardList, Info } from 'lucide-react';
import type { AuditLogEntry, SupplyAlert } from '../../shared/types';
import { acknowledgeAlert, fetchAlerts, fetchAuditLog } from '../api';

interface Props {
  studyFilter: string;
  onAlertsChanged: () => void;
}

const TYPE_LABELS: Record<string, string> = {
  stockout: 'Projected Stockout',
  near_expiry: 'Near-Expiry Exposure',
  lead_time_breach: 'Lead-Time Breach',
};

export const RiskAlertsTab: React.FC<Props> = ({ studyFilter, onAlertsChanged }) => {
  const [alerts, setAlerts] = useState<SupplyAlert[]>([]);
  const [summary, setSummary] = useState({ total: 0, open: 0, critical: 0, warning: 0, advisory: 0 });
  const [scope, setScope] = useState<'ALL' | 'STUDY'>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [activeAlertId, setActiveAlertId] = useState<string | null>(null);
  const [reviewerName, setReviewerName] = useState('M. Lindqvist (Supply Lead)');
  const [reviewNote, setReviewNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [auditEntries, setAuditEntries] = useState<AuditLogEntry[]>([]);
  const [showAudit, setShowAudit] = useState(true);

  const loadData = async () => {
    const effectiveStudy = scope === 'STUDY' ? studyFilter : 'ALL';
    const [aRes, logRes] = await Promise.all([
      fetchAlerts({ study_id: effectiveStudy, alert_type: typeFilter, status: statusFilter }),
      fetchAuditLog(scope === 'STUDY' ? studyFilter : undefined),
    ]);
    setAlerts(aRes.alerts);
    setSummary(aRes.summary);
    setAuditEntries(logRes.entries);
  };

  useEffect(() => {
    loadData();
  }, [scope, studyFilter, typeFilter, statusFilter]);

  const handleConfirmReview = async (alert: SupplyAlert) => {
    setSubmitting(true);
    try {
      await acknowledgeAlert(alert.alert_id, {
        study_id: alert.study_id,
        reviewed_by: reviewerName,
        review_note: reviewNote,
      });
      setActiveAlertId(null);
      setReviewNote('');
      await loadData();
      onAlertsChanged();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#E2E6EC] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#E2E6EC]">
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Open advisory alerts</p>
          <p className="mt-1.5 text-[28px] leading-tight font-semibold text-[#111827] font-mono tabular-nums">
            {summary.open}
          </p>
          <p className="mt-1.5 text-xs text-[#475569]">{summary.total} total matching filter</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Critical (stockout / severe cover)</p>
          <p className="mt-1.5 text-[28px] leading-tight font-semibold text-[#B91C1C] font-mono tabular-nums">
            {summary.critical}
          </p>
          <p className="mt-1.5 text-xs text-[#475569]">Immediate planner triage</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Warning (expiry / lead time)</p>
          <p className="mt-1.5 text-[28px] leading-tight font-semibold text-[#B45309] font-mono tabular-nums">
            {summary.warning}
          </p>
          <p className="mt-1.5 text-xs text-[#475569]">FEFO or replenishment review</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Advisory notices</p>
          <p className="mt-1.5 text-[28px] leading-tight font-semibold text-[#1D4ED8] font-mono tabular-nums">
            {summary.advisory}
          </p>
          <p className="mt-1.5 text-xs text-[#475569]">No auto-ordering enabled</p>
        </div>
      </div>

      {/* Filter toolbar + Alerts Table */}
      <section className="bg-white border border-[#E2E6EC] rounded-lg p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-4 border-b border-[#E2E6EC]">
          <div>
            <h2 className="text-base font-semibold text-[#111827]">Advisory supply risk alerts</h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Human review required for every alert · acknowledgements are logged without triggering orders
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center p-0.5 bg-[#F0F3F7] rounded-md border border-[#E2E6EC]">
              <button
                type="button"
                onClick={() => setScope('ALL')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  scope === 'ALL' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#475569]'
                }`}
              >
                All studies
              </button>
              <button
                type="button"
                onClick={() => setScope('STUDY')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  scope === 'STUDY' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#475569]'
                }`}
              >
                {studyFilter} only
              </button>
            </div>

            <select
              aria-label="Filter by alert type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs text-[#111827] bg-[#F6F8FA] border border-[#CBD3DF] rounded-md"
            >
              <option value="ALL">All alert types</option>
              <option value="stockout">Projected Stockout</option>
              <option value="near_expiry">Near-Expiry Exposure</option>
              <option value="lead_time_breach">Lead-Time Breach</option>
            </select>

            <select
              aria-label="Filter by review status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs text-[#111827] bg-[#F6F8FA] border border-[#CBD3DF] rounded-md"
            >
              <option value="ALL">All statuses</option>
              <option value="open">Open / Unreviewed</option>
              <option value="acknowledged">Reviewed</option>
            </select>
          </div>
        </div>

        {alerts.length === 0 ? (
          <div className="py-10 text-center text-sm text-[#64748B]">
            No alerts match the current filter selection.
          </div>
        ) : (
          <div className="divide-y divide-[#F0F3F7] mt-1">
            {alerts.map((alert) => {
              const isOpen = alert.status === 'open';
              const isExpanding = activeAlertId === alert.alert_id;
              return (
                <div key={alert.alert_id} className="py-4 space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
                    <div className="space-y-1 max-w-3xl">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                        {alert.severity === 'critical' ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-[#B91C1C]">
                            <AlertOctagon className="w-3.5 h-3.5" />
                            Critical
                          </span>
                        ) : alert.severity === 'warning' ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-[#B45309]">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Warning
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-semibold text-[#1D4ED8]">
                            <Info className="w-3.5 h-3.5" />
                            Advisory
                          </span>
                        )}
                        <span className="text-[#CBD3DF]">·</span>
                        <span className="font-semibold text-[#111827]">
                          {TYPE_LABELS[alert.alert_type] ?? alert.alert_type}
                        </span>
                        <span className="text-[#CBD3DF]">·</span>
                        <span className="font-mono text-[#475569]">
                          {alert.study_id} / {alert.country_site_group}
                        </span>
                        <span className="text-[#CBD3DF]">·</span>
                        <span className="font-mono text-[#475569]">{alert.period}</span>
                        <span className="text-[#CBD3DF]">·</span>
                        <span className="font-mono text-[#64748B]">{alert.exposure_qty} kits</span>
                      </div>

                      <p className="text-sm text-[#1E293B] leading-relaxed">{alert.reason}</p>
                      <p className="text-[11px] font-mono text-[#64748B]">
                        Rule: {alert.threshold_label} · Flagged {alert.created_at.slice(0, 16).replace('T', ' ')}Z · Advisory Only
                      </p>

                      {!isOpen && (
                        <p className="text-xs text-[#0F766E] font-medium pt-0.5">
                          <CheckCircle2 className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />
                          Reviewed by {alert.reviewed_by}
                          {alert.reviewed_at ? ` on ${alert.reviewed_at.slice(0, 10)}` : ''}
                          {alert.review_note ? ` — "${alert.review_note}"` : ''}
                        </p>
                      )}
                    </div>

                    <div className="shrink-0">
                      {isOpen ? (
                        <button
                          type="button"
                          onClick={() => setActiveAlertId(isExpanding ? null : alert.alert_id)}
                          className="px-3 py-1.5 text-xs font-medium text-[#1D4ED8] bg-[#EFF4FF] hover:bg-[#DBEAFE] rounded-md transition-colors whitespace-nowrap shrink-0"
                        >
                          {isExpanding ? 'Cancel' : 'Acknowledge / Mark Reviewed'}
                        </button>
                      ) : (
                        <span className="text-xs font-medium text-[#0F766E] whitespace-nowrap">
                          Reviewed
                        </span>
                      )}
                    </div>
                  </div>

                  {isExpanding && (
                    <div className="bg-[#F6F8FA] border border-[#E2E6EC] rounded-md p-4 flex flex-col md:flex-row md:items-end gap-3">
                      <div className="md:w-56">
                        <label className="block text-[11px] font-medium text-[#475569] mb-1">
                          Reviewer
                        </label>
                        <input
                          type="text"
                          value={reviewerName}
                          onChange={(e) => setReviewerName(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#CBD3DF] rounded"
                        />
                      </div>
                      <div className="flex-1">
                        <label className="block text-[11px] font-medium text-[#475569] mb-1">
                          Review note (recorded in audit log)
                        </label>
                        <input
                          type="text"
                          placeholder="e.g., Scheduled replenishment check with regional depot planner"
                          value={reviewNote}
                          onChange={(e) => setReviewNote(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#CBD3DF] rounded"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleConfirmReview(alert)}
                        disabled={submitting}
                        className="px-4 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                      >
                        {submitting ? 'Logging...' : 'Confirm review'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Human Review Audit Log */}
      <section className="bg-white border border-[#E2E6EC] rounded-lg p-6">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E2E6EC]">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-[#475569]" />
            <h3 className="text-sm font-semibold text-[#111827]">Human review audit log</h3>
          </div>
          <button
            type="button"
            onClick={() => setShowAudit((v) => !v)}
            className="text-xs font-medium text-[#1D4ED8] hover:underline"
          >
            {showAudit ? 'Hide' : 'Show'} ({auditEntries.length})
          </button>
        </div>

        {showAudit && (
          <div className="divide-y divide-[#F0F3F7] mt-1 text-xs">
            {auditEntries.slice(0, 10).map((entry) => (
              <div key={entry.entry_id} className="py-2.5 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
                <div>
                  <span className="font-medium text-[#111827]">{entry.summary}</span>
                  {entry.note && <span className="text-[#64748B]"> — &ldquo;{entry.note}&rdquo;</span>}
                </div>
                <div className="font-mono text-[11px] text-[#64748B] whitespace-nowrap shrink-0">
                  {entry.actor} · {entry.timestamp.slice(0, 16).replace('T', ' ')}Z
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
