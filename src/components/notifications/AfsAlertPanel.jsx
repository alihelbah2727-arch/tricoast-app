import React, { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { FilePlus2, FilePen, FileX, ArrowRight, Check, X, BellRing } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

/**
 * Persistent AFS alerts for the project management, scheduling and subcontractor
 * dashboards — the same alerts the notification bell carries.
 *
 * They stay until the person acknowledges or dismisses them, so an AFS change
 * added while they were off-site is still waiting when they open their dashboard.
 */
const ACTIONS = {
  created: { label: 'New AFS', icon: FilePlus2, chip: 'bg-emerald-50 text-emerald-700 border-emerald-200', bar: 'bg-emerald-500' },
  updated: { label: 'AFS Updated', icon: FilePen, chip: 'bg-amber-50 text-amber-700 border-amber-200', bar: 'bg-amber-500' },
  cancelled: { label: 'AFS Cancelled', icon: FileX, chip: 'bg-red-50 text-red-700 border-red-200', bar: 'bg-red-500' },
};

export default function AfsAlertPanel() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const queryKey = ['afs-alerts', user?.email];

  const { data: alerts = [] } = useQuery({
    queryKey,
    queryFn: () => base44.entities.Notification.filter(
      { user_email: user.email, type: 'afs_change' },
      '-created_date',
      25
    ),
    enabled: !!user?.email,
    staleTime: 60000,
  });

  // New AFS alerts land live, without waiting for a page reload.
  useEffect(() => {
    if (!user?.email) return;
    const unsubscribe = base44.entities.Notification.subscribe((event) => {
      if (
        event?.type === 'create' &&
        event.data?.user_email === user.email &&
        event.data?.type === 'afs_change'
      ) {
        queryClient.invalidateQueries({ queryKey: ['afs-alerts', user.email] });
      }
    });
    return () => { if (typeof unsubscribe === 'function') unsubscribe(); };
  }, [user?.email, queryClient]);

  const unread = alerts.filter(a => !a.read);
  if (alerts.length === 0) return null;

  const acknowledge = async (id) => {
    await base44.entities.Notification.update(id, { read: true });
    queryClient.invalidateQueries({ queryKey });
  };

  const dismiss = async (id) => {
    await base44.entities.Notification.delete(id);
    queryClient.invalidateQueries({ queryKey });
  };

  const acknowledgeAll = async () => {
    if (!unread.length) return;
    await base44.entities.Notification.bulkUpdate(unread.map(n => ({ id: n.id, read: true })));
    queryClient.invalidateQueries({ queryKey });
  };

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b bg-purple-50/40">
        <div className="flex items-center gap-2 min-w-0">
          <BellRing className="w-4 h-4 text-purple-600 shrink-0" />
          <span className="text-sm font-semibold">AFS Alerts</span>
          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-purple-100 text-purple-700 border border-purple-200">
            {unread.length > 0 ? `${unread.length} new` : alerts.length}
          </span>
        </div>
        {unread.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-xs gap-1 text-muted-foreground hover:text-foreground"
            onClick={acknowledgeAll}
          >
            <Check className="w-3 h-3" /> Acknowledge all
          </Button>
        )}
      </div>

      <ul className="divide-y">
        {alerts.map((n) => {
          const action = ACTIONS[n.afs_action] || ACTIONS.updated;
          const Icon = action.icon;
          return (
            <li
              key={n.id}
              className={`flex items-start gap-3 px-4 py-2.5 border-l-4 ${action.bar} ${n.read ? 'opacity-60 bg-card' : 'bg-purple-50/20'}`}
            >
              <Icon className="w-3.5 h-3.5 mt-1 shrink-0 text-muted-foreground" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${action.chip}`}>
                    {action.label}
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    {n.created_date ? format(new Date(n.created_date), 'MMM d, h:mm a') : ''}
                  </span>
                  {!n.read && <span className="w-1.5 h-1.5 rounded-full bg-purple-500" />}
                </div>
                <p className="text-xs text-foreground leading-snug mt-1">{n.message}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {n.quote_id && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-1.5 text-[11px] gap-1 text-primary hover:bg-primary/5"
                    onClick={() => navigate(`/quote/${n.quote_id}`)}
                    title="Open the job and its AFS scope"
                  >
                    <ArrowRight className="w-3 h-3" /> Job
                  </Button>
                )}
                {!n.read && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 w-7 p-0 text-muted-foreground hover:text-emerald-600"
                    onClick={() => acknowledge(n.id)}
                    title="Acknowledge"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 w-7 p-0 text-muted-foreground hover:text-red-600"
                  onClick={() => dismiss(n.id)}
                  title="Dismiss"
                >
                  <X className="w-3.5 h-3.5" />
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}