import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Activity, Package, AlertCircle, CheckCircle, Clock } from 'lucide-react';
import { format } from 'date-fns';

const EVENT_ICONS = {
  'material_created': { icon: Package, color: 'text-blue-600', bg: 'bg-blue-50' },
  'material_updated': { icon: Activity, color: 'text-amber-600', bg: 'bg-amber-50' },
  'po_sent': { icon: Clock, color: 'text-purple-600', bg: 'bg-purple-50' },
  'material_arrived': { icon: CheckCircle, color: 'text-emerald-600', bg: 'bg-emerald-50' },
  'eta_overdue': { icon: AlertCircle, color: 'text-red-600', bg: 'bg-red-50' },
};

export default function PurchasingActivityFeed() {
  const { data: activities = [] } = useQuery({
    queryKey: ['purchasing-activity-feed'],
    queryFn: async () => {
      const [materialLogs, quoteLogs] = await Promise.all([
        base44.entities.MaterialLineItemLog.list('-created_date', 50),
        base44.entities.QuoteActivityLog.list('-created_date', 50),
      ]);

      const materialEvents = materialLogs.map(log => ({
        id: log.id,
        type: `material_${log.event_type || 'updated'}`,
        timestamp: log.created_date,
        quote_number: log.quote_number,
        customer_name: log.customer_name,
        description: `${log.material_name || 'Material'} ${log.event_type || 'updated'}`,
        user: log.created_by_email,
      }));

      const quoteEvents = quoteLogs
        .filter(log => ['po_sent', 'material_arrived', 'eta_overdue'].includes(log.event_type))
        .map(log => ({
          id: log.id,
          type: log.event_type,
          timestamp: log.created_date,
          quote_number: log.quote_number,
          customer_name: log.customer_name,
          description: log.description || log.event_type,
          user: log.created_by_email,
        }));

      return [...materialEvents, ...quoteEvents]
        .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
        .slice(0, 20);
    },
  });

  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 mb-3">
        <Activity className="w-4 h-4 text-primary" />
        <h3 className="text-sm font-semibold">Recent Activity</h3>
      </div>
      <ScrollArea className="h-[300px] pr-3">
        <div className="space-y-2">
          {activities.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-4">No recent activity</p>
          ) : (
            activities.map(item => {
              const config = EVENT_ICONS[item.type] || EVENT_ICONS['material_updated'];
              const Icon = config.icon;
              return (
                <div key={item.id} className={`flex items-start gap-2 p-2 rounded-lg ${config.bg}`}>
                  <div className={`p-1.5 rounded ${config.bg} mt-0.5`}>
                    <Icon className={`w-3.5 h-3.5 ${config.color}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium truncate">{item.description}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.quote_number} · {item.customer_name}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {format(new Date(item.timestamp), 'MMM d, h:mm a')} · {item.user?.split('@')[0]}
                    </p>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </ScrollArea>
    </Card>
  );
}