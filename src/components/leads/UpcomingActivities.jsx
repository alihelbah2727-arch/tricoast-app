import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { CalendarClock, Phone, Mail, StickyNote, CheckCircle2 } from 'lucide-react';
import { format, isToday, isTomorrow, isPast } from 'date-fns';

const TYPE_CONFIG = {
  follow_up: { icon: CalendarClock, label: 'Follow-up', color: 'bg-blue-50 text-blue-700' },
  phone_call: { icon: Phone, label: 'Call', color: 'bg-amber-50 text-amber-700' },
  email: { icon: Mail, label: 'Email', color: 'bg-purple-50 text-purple-700' },
  note: { icon: StickyNote, label: 'Note', color: 'bg-slate-100 text-slate-600' },
};

function getDateLabel(dateStr) {
  const d = new Date(dateStr);
  if (isToday(d)) return { label: 'Today', cls: 'text-red-600 font-semibold' };
  if (isTomorrow(d)) return { label: 'Tomorrow', cls: 'text-amber-600 font-medium' };
  if (isPast(d)) return { label: format(d, 'MMM d'), cls: 'text-red-500 font-medium' };
  return { label: format(d, 'MMM d'), cls: 'text-slate-500' };
}

export default function UpcomingActivities({ currentUser, leads, isAdmin }) {
  const today = new Date().toISOString().split('T')[0];

  const { data: activities = [], isLoading } = useQuery({
    queryKey: ['upcomingActivities', currentUser?.email],
    queryFn: () =>
      isAdmin
        ? base44.entities.LeadActivity.filter({ type: 'follow_up' }, 'follow_up_date', 100)
        : base44.entities.LeadActivity.filter({ type: 'follow_up', actor_email: currentUser.email }, 'follow_up_date', 100),
    enabled: !!currentUser,
  });

  // Only upcoming (today or future) and overdue
  const relevant = activities
    .filter(a => a.follow_up_date && a.follow_up_date >= today)
    .sort((a, b) => a.follow_up_date.localeCompare(b.follow_up_date))
    .slice(0, 10);

  const overdue = activities.filter(a => a.follow_up_date && a.follow_up_date < today);

  // Build a lead map for quick name lookup
  const leadMap = Object.fromEntries(leads.map(l => [l.id, l]));

  if (isLoading) return null;
  if (relevant.length === 0 && overdue.length === 0) return null;

  return (
    <Card className="p-5 mb-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <CalendarClock className="w-4 h-4 text-primary" />
          <h3 className="text-sm font-semibold">Upcoming Activities</h3>
        </div>
        <div className="flex gap-2">
          {overdue.length > 0 && (
            <Badge className="bg-red-50 text-red-700 text-xs">{overdue.length} overdue</Badge>
          )}
          <Badge className="bg-blue-50 text-blue-700 text-xs">{relevant.length} upcoming</Badge>
        </div>
      </div>

      {relevant.length === 0 ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          No upcoming follow-ups scheduled.
        </div>
      ) : (
        <div className="divide-y divide-border">
          {relevant.map(a => {
            const lead = leadMap[a.lead_id];
            const cfg = TYPE_CONFIG[a.type] || TYPE_CONFIG.follow_up;
            const Icon = cfg.icon;
            const dateInfo = getDateLabel(a.follow_up_date);
            return (
              <div key={a.id} className="flex items-start gap-3 py-3">
                <div className={`p-1.5 rounded-md ${cfg.color} shrink-0 mt-0.5`}>
                  <Icon className="w-3.5 h-3.5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{a.title || cfg.label}</p>
                  {lead && (
                    <p className="text-xs text-muted-foreground truncate">{lead.customer_name}</p>
                  )}
                  {a.notes && (
                    <p className="text-xs text-muted-foreground truncate mt-0.5">{a.notes}</p>
                  )}
                </div>
                <span className={`text-xs shrink-0 ${dateInfo.cls}`}>{dateInfo.label}</span>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}