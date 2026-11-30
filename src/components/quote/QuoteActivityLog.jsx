import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { format } from 'date-fns';
import { History, ArrowRight } from 'lucide-react';
import { formatPersonName } from '@/lib/displayName';

const ACTION_CONFIG = {
  quote_created:        { label: 'Quote Created',          color: 'bg-blue-100 text-blue-700' },
  quote_updated:        { label: 'Quote Updated',          color: 'bg-slate-100 text-slate-700' },
  status_changed:       { label: 'Status Changed',         color: 'bg-amber-100 text-amber-700' },
  materials_updated:    { label: 'Materials Updated',      color: 'bg-purple-100 text-purple-700' },
  services_updated:     { label: 'Services Updated',       color: 'bg-indigo-100 text-indigo-700' },
  custom_item_pending:  { label: 'Approval Requested',     color: 'bg-orange-100 text-orange-700' },
  custom_item_approved: { label: 'Item Approved',          color: 'bg-emerald-100 text-emerald-700' },
  custom_item_rejected: { label: 'Item Rejected',          color: 'bg-red-100 text-red-700' },
  materials_complete:   { label: 'Materials Complete',     color: 'bg-teal-100 text-teal-700' },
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
              <div className="w-2 h-2 rounded-full bg-muted-foreground/40" />
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-0.5">
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${config.color}`}>
                  {config.label}
                </span>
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
                {formatPersonName(log.actor_name) || log.actor_email}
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