import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { format } from 'date-fns';
import { History, ArrowRight, RotateCcw } from 'lucide-react';

const ACTION_CONFIG = {
  quote_created:              { label: 'Quote Created',           color: 'bg-blue-100 text-blue-700' },
  quote_updated:              { label: 'Quote Updated',           color: 'bg-slate-100 text-slate-700' },
  status_changed:             { label: 'Status Changed',          color: 'bg-amber-100 text-amber-700' },
  materials_updated:          { label: 'Materials Updated',       color: 'bg-purple-100 text-purple-700' },
  services_updated:           { label: 'Services Updated',         color: 'bg-indigo-100 text-indigo-700' },
  custom_item_pending:        { label: 'Approval Requested',      color: 'bg-orange-100 text-orange-700' },
  custom_item_approved:       { label: 'Item Approved',           color: 'bg-emerald-100 text-emerald-700' },
  custom_item_rejected:       { label: 'Item Rejected',           color: 'bg-red-100 text-red-700' },
  materials_complete:         { label: 'Materials Complete',      color: 'bg-teal-100 text-teal-700' },
  sms_sent:                   { label: 'SMS Sent',                color: 'bg-sky-100 text-sky-700' },
  sms_failed:                 { label: 'SMS Failed',               color: 'bg-red-100 text-red-700' },
  approval_requested:         { label: 'Approval Requested',      color: 'bg-orange-100 text-orange-700' },
  approval_approved:          { label: 'Quote Approved',           color: 'bg-emerald-100 text-emerald-700' },
  approval_rejected:          { label: 'Quote Rejected',           color: 'bg-red-100 text-red-700' },
  contract_sent:              { label: 'Contract Sent',           color: 'bg-cyan-100 text-cyan-700' },
  contract_signed:            { label: 'Customer Signed',         color: 'bg-green-100 text-green-700' },
  contract_uploaded:          { label: 'Contract Uploaded',       color: 'bg-violet-100 text-violet-700' },
  rep_signed:                 { label: 'Rep Signed',              color: 'bg-lime-100 text-lime-700' },
  job_scheduled:              { label: 'Job Scheduled',           color: 'bg-blue-100 text-blue-700' },
  delivery_date_set:          { label: 'Delivery Date Set',       color: 'bg-indigo-100 text-indigo-700' },
  site_visit_set:             { label: 'Site Visit Set',          color: 'bg-teal-100 text-teal-700' },
  trade_assigned:             { label: 'Trades Assigned',         color: 'bg-orange-100 text-orange-700' },
  pm_assigned:                { label: 'PM Assigned',             color: 'bg-purple-100 text-purple-700' },
  scheduling_ready_set:       { label: 'Scheduling Ready',        color: 'bg-emerald-100 text-emerald-700' },
  acceptance_verified:        { label: 'Acceptance Verified',     color: 'bg-green-100 text-green-700' },
  quote_archived:             { label: 'Job Archived',            color: 'bg-stone-100 text-stone-700' },
  quote_deleted:              { label: 'Quote Archived',          color: 'bg-stone-100 text-stone-700' },
  quote_restored:             { label: 'Quote Restored',          color: 'bg-blue-100 text-blue-700' },
  quote_pinned:               { label: 'Quote Pinned',            color: 'bg-yellow-100 text-yellow-700' },
  quote_unpinned:             { label: 'Quote Unpinned',          color: 'bg-slate-100 text-slate-600' },
  contract_template_changed:  { label: 'Contract Template',      color: 'bg-slate-100 text-slate-600' },
  documentation_status_changed: { label: 'Documentation',         color: 'bg-amber-100 text-amber-700' },
  commission_updated:         { label: 'Commission Updated',     color: 'bg-emerald-100 text-emerald-700' },
  manual_total_set:           { label: 'Manual Total',            color: 'bg-amber-100 text-amber-700' },
  consultant_paid:            { label: 'Consultant Paid',         color: 'bg-green-100 text-green-700' },
  commission_overridden:      { label: 'Commission Overridden',   color: 'bg-amber-100 text-amber-700' },
  scope_change_flagged:       { label: 'Scope Change Flagged',    color: 'bg-red-100 text-red-700' },
  field_updated:              { label: 'Field Updated',           color: 'bg-slate-100 text-slate-600' },
  note_updated:               { label: 'Notes Updated',          color: 'bg-slate-100 text-slate-600' },
};

export default function QuoteActivityLog({ quoteId }) {
  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['quoteActivityLog', quoteId],
    queryFn: () => base44.entities.QuoteActivityLog.filter({ quote_id: quoteId }, '-created_date', 100),
    enabled: !!quoteId,
  });

  if (isLoading) {
    return (
      <div className="flex justify-center py-6">
        <div className="w-6 h-6 border-2 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  if (logs.length === 0) {
    return (
      <div className="text-center py-8 text-muted-foreground text-sm">
        <History className="w-8 h-8 mx-auto mb-2 opacity-30" />
        No activity recorded yet
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {logs.map((log) => {
        const config = ACTION_CONFIG[log.action] || { label: log.action, color: 'bg-slate-100 text-slate-600' };
        return (
          <div key={log.id} className="flex items-start gap-3">
            {/* Timeline dot */}
            <div className="flex flex-col items-center shrink-0 mt-1">
              <div className={`w-2 h-2 rounded-full ${log.is_backfilled ? 'bg-muted-foreground/30' : 'bg-muted-foreground/40'}`} />
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-0.5">
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${config.color}`}>
                  {config.label}
                </span>
                {log.is_backfilled && (
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground/70 italic">
                    <RotateCcw className="w-3 h-3" />
                    reconstructed
                  </span>
                )}
                {log.old_value && log.new_value && (
                  <span className="text-xs text-muted-foreground flex items-center gap-1">
                    <span className="line-through opacity-60">{log.old_value}</span>
                    <ArrowRight className="w-3 h-3" />
                    <span className="font-medium text-foreground">{log.new_value}</span>
                  </span>
                )}
              </div>
              <p className="text-sm text-foreground">{log.description}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {log.actor_name || log.actor_email}
                {log.created_date && (
                  <> · {format(new Date(log.created_date), 'MMM d, yyyy h:mm a')}</>
                )}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}