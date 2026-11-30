import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { format } from 'date-fns';
import { Activity } from 'lucide-react';
import { formatPersonName } from '@/lib/displayName';

const ACTION_CONFIG = {
  quote_created:       { label: 'Quote Created',          color: 'bg-blue-100 text-blue-700' },
  quote_updated:       { label: 'Quote Updated',          color: 'bg-slate-100 text-slate-700' },
  status_changed:      { label: 'Status Changed',         color: 'bg-purple-100 text-purple-700' },
  materials_updated:   { label: 'Materials Updated',      color: 'bg-amber-100 text-amber-700' },
  services_updated:    { label: 'Services Updated',       color: 'bg-cyan-100 text-cyan-700' },
  custom_item_pending: { label: 'Custom Item Pending',    color: 'bg-orange-100 text-orange-700' },
  custom_item_approved:{ label: 'Custom Item Approved',   color: 'bg-emerald-100 text-emerald-700' },
  custom_item_rejected:{ label: 'Custom Item Rejected',   color: 'bg-red-100 text-red-700' },
  materials_complete:  { label: 'Materials Complete',     color: 'bg-green-100 text-green-700' },
};

export default function ActivityFeed() {
  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['activityFeed'],
    queryFn: () => base44.entities.QuoteActivityLog.list('-created_date', 15),
    refetchInterval: 60000,
  });

  return (
    <Card className="p-6">
      <div className="flex items-center gap-3 mb-4">
        <div className="p-2 rounded-lg bg-muted">
          <Activity className="w-4 h-4 text-muted-foreground" />
        </div>
        <h3 className="text-sm font-semibold">Recent Activity</h3>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8">
          <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : logs.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-6">No activity recorded yet.</p>
      ) : (
        <div className="space-y-3">
          {logs.map(log => {
            const config = ACTION_CONFIG[log.action] || { label: log.action, color: 'bg-slate-100 text-slate-700' };
            return (
              <div key={log.id} className="flex items-start gap-3 py-2 border-b last:border-0">
                <span className={`shrink-0 text-xs font-medium px-2 py-0.5 rounded-full ${config.color}`}>
                  {config.label}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-foreground">{log.description}</p>
                  {log.quote_number && (
                    <p className="text-xs text-muted-foreground mt-0.5">Quote #{log.quote_number}</p>
                  )}
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-xs text-muted-foreground">{formatPersonName(log.actor_name) || log.actor_email}</p>
                  <p className="text-xs text-muted-foreground">
                    {log.created_date ? format(new Date(log.created_date), 'MMM d, h:mm a') : ''}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}