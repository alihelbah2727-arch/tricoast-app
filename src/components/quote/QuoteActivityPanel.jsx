import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { format } from 'date-fns';
import { CheckCircle2, AlertCircle, FileText, Zap } from 'lucide-react';
import { formatPersonName } from '@/lib/displayName';

const ACTION_CONFIG = {
  custom_item_pending: { icon: AlertCircle, color: 'text-amber-600', label: 'Custom Item Submitted' },
  custom_item_approved: { icon: CheckCircle2, color: 'text-green-600', label: 'Custom Item Approved' },
  custom_item_rejected: { icon: AlertCircle, color: 'text-red-600', label: 'Custom Item Rejected' },
  quote_created: { icon: FileText, color: 'text-blue-600', label: 'Quote Created' },
  quote_updated: { icon: Zap, color: 'text-slate-600', label: 'Quote Updated' },
  status_changed: { icon: Zap, color: 'text-slate-600', label: 'Status Changed' },
  materials_updated: { icon: Zap, color: 'text-slate-600', label: 'Materials Updated' },
  services_updated: { icon: Zap, color: 'text-slate-600', label: 'Services Updated' },
  materials_complete: { icon: CheckCircle2, color: 'text-green-600', label: 'Materials Complete' },
};

export default function QuoteActivityPanel({ quoteId }) {
  const { data: activities = [] } = useQuery({
    queryKey: ['quote-activity', quoteId],
    queryFn: () => base44.entities.QuoteActivityLog.filter({ quote_id: quoteId }, '-created_date', 100),
  });

  // Filter for custom item actions only
  const customItemActivities = useMemo(() =>
    activities.filter(a => a.action?.includes('custom_item')),
    [activities]
  );

  if (customItemActivities.length === 0) return null;

  return (
    <Card className="p-4 mb-6">
      <h3 className="text-sm font-semibold mb-4">Custom Line Item Status History</h3>
      <div className="space-y-3">
        {customItemActivities.map((activity) => {
          const config = ACTION_CONFIG[activity.action] || {};
          const Icon = config.icon || FileText;
          return (
            <div key={activity.id} className="flex gap-3">
              <div className="shrink-0 mt-0.5">
                <Icon className={`w-4 h-4 ${config.color}`} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-2">
                  <p className="text-sm font-medium">{config.label}</p>
                  <span className="text-xs text-muted-foreground">
                    {activity.created_date ? format(new Date(activity.created_date), 'MMM d, yyyy • h:mm a') : '—'}
                  </span>
                </div>
                {activity.description && <p className="text-xs text-muted-foreground mt-1">{activity.description}</p>}
                {activity.actor_name && <p className="text-xs text-muted-foreground mt-0.5">by {formatPersonName(activity.actor_name)}</p>}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}