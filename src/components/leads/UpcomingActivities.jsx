import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { CalendarClock, Phone, Mail, StickyNote, CheckCircle2, AlertTriangle, Clock, UserX, TrendingDown } from 'lucide-react';
import { format, isToday, isTomorrow, isPast, differenceInDays } from 'date-fns';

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

// Generate rule-based action items from leads
function buildActionItems(leads) {
  const items = [];
  const now = new Date();

  leads.forEach(lead => {
    if (lead.status === 'Lost' || lead.status === 'Sold' || lead.status === 'No Opportunity') return;

    const updatedDaysAgo = lead.updated_date ? differenceInDays(now, new Date(lead.updated_date)) : null;
    const createdDaysAgo = lead.created_date ? differenceInDays(now, new Date(lead.created_date)) : null;

    // New lead with no activity for 2+ days
    if (lead.status === 'New' && createdDaysAgo >= 2) {
      items.push({
        id: `new-stale-${lead.id}`,
        type: 'action',
        icon: AlertTriangle,
        color: 'bg-red-50 text-red-600',
        title: 'New lead needs contact',
        customer: lead.customer_name,
        detail: `Created ${createdDaysAgo}d ago — no activity yet`,
        urgency: 'high',
        lead,
      });
    }

    // In Progress lead not touched in 5+ days
    if (lead.status === 'In Progress' && updatedDaysAgo >= 5) {
      items.push({
        id: `stale-inprogress-${lead.id}`,
        type: 'action',
        icon: Clock,
        color: 'bg-amber-50 text-amber-600',
        title: 'Follow up with customer',
        customer: lead.customer_name,
        detail: `In Progress — last activity ${updatedDaysAgo}d ago`,
        urgency: 'medium',
        lead,
      });
    }

    // Pending lead not touched in 7+ days
    if (lead.status === 'Pending' && updatedDaysAgo >= 7) {
      items.push({
        id: `stale-pending-${lead.id}`,
        type: 'action',
        icon: TrendingDown,
        color: 'bg-orange-50 text-orange-600',
        title: 'Pending lead going cold',
        customer: lead.customer_name,
        detail: `Pending for ${updatedDaysAgo}d — consider reaching out`,
        urgency: 'medium',
        lead,
      });
    }

    // Lead with no assigned rep
    if (!lead.assigned_to_email) {
      items.push({
        id: `unassigned-${lead.id}`,
        type: 'action',
        icon: UserX,
        color: 'bg-slate-100 text-slate-600',
        title: 'Lead unassigned',
        customer: lead.customer_name,
        detail: 'No sales rep assigned',
        urgency: 'low',
        lead,
      });
    }
  });

  // Sort: high → medium → low
  const order = { high: 0, medium: 1, low: 2 };
  return items.sort((a, b) => order[a.urgency] - order[b.urgency]).slice(0, 8);
}

export default function UpcomingActivities({ currentUser, leads, isAdmin, onLeadClick }) {
  const today = new Date().toISOString().split('T')[0];

  const { data: activities = [], isLoading } = useQuery({
    queryKey: ['upcomingActivities', currentUser?.email],
    queryFn: () =>
      isAdmin
        ? base44.entities.LeadActivity.filter({ type: 'follow_up' }, 'follow_up_date', 100)
        : base44.entities.LeadActivity.filter({ type: 'follow_up', actor_email: currentUser.email }, 'follow_up_date', 100),
    enabled: !!currentUser,
  });

  const scheduledUpcoming = activities
    .filter(a => a.follow_up_date && a.follow_up_date >= today)
    .sort((a, b) => a.follow_up_date.localeCompare(b.follow_up_date))
    .slice(0, 8);

  const overdueActivities = activities.filter(a => a.follow_up_date && a.follow_up_date < today);

  const actionItems = useMemo(() => buildActionItems(leads), [leads]);

  const leadMap = Object.fromEntries(leads.map(l => [l.id, l]));

  if (isLoading) return null;
  if (scheduledUpcoming.length === 0 && overdueActivities.length === 0 && actionItems.length === 0) return null;

  return (
    <Card className="p-5 mb-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <CalendarClock className="w-4 h-4 text-primary" />
          <h3 className="text-sm font-semibold">Action Items & Upcoming Activities</h3>
        </div>
        <div className="flex gap-2 flex-wrap">
          {actionItems.filter(i => i.urgency === 'high').length > 0 && (
            <Badge className="bg-red-50 text-red-700 text-xs">
              {actionItems.filter(i => i.urgency === 'high').length} urgent
            </Badge>
          )}
          {overdueActivities.length > 0 && (
            <Badge className="bg-orange-50 text-orange-700 text-xs">{overdueActivities.length} overdue</Badge>
          )}
          {scheduledUpcoming.length > 0 && (
            <Badge className="bg-blue-50 text-blue-700 text-xs">{scheduledUpcoming.length} upcoming</Badge>
          )}
        </div>
      </div>

      <div className="divide-y divide-border">

        {/* Rule-based action items */}
        {actionItems.map(item => {
          const Icon = item.icon;
          return (
            <div
              key={item.id}
              className="flex items-start gap-3 py-3 cursor-pointer hover:bg-muted/20 -mx-5 px-5 transition-colors"
              onClick={() => onLeadClick?.(item.lead)}
            >
              <div className={`p-1.5 rounded-md ${item.color} shrink-0 mt-0.5`}>
                <Icon className="w-3.5 h-3.5" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium">{item.title}</p>
                <p className="text-xs text-muted-foreground truncate">{item.customer}</p>
                <p className="text-xs text-muted-foreground/70 mt-0.5">{item.detail}</p>
              </div>
              <span className={`text-xs shrink-0 font-medium px-2 py-0.5 rounded-full ${
                item.urgency === 'high' ? 'bg-red-50 text-red-600' :
                item.urgency === 'medium' ? 'bg-amber-50 text-amber-600' :
                'bg-slate-100 text-slate-500'
              }`}>
                {item.urgency}
              </span>
            </div>
          );
        })}

        {/* Overdue follow-ups */}
        {overdueActivities.map(a => {
          const lead = leadMap[a.lead_id];
          const cfg = TYPE_CONFIG[a.type] || TYPE_CONFIG.follow_up;
          const Icon = cfg.icon;
          return (
            <div key={`overdue-${a.id}`} className="flex items-start gap-3 py-3">
              <div className="p-1.5 rounded-md bg-red-50 text-red-600 shrink-0 mt-0.5">
                <Icon className="w-3.5 h-3.5" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{a.title || cfg.label}</p>
                {lead && <p className="text-xs text-muted-foreground truncate">{lead.customer_name}</p>}
                {a.notes && <p className="text-xs text-muted-foreground/70 truncate mt-0.5">{a.notes}</p>}
              </div>
              <span className="text-xs shrink-0 text-red-500 font-medium">{format(new Date(a.follow_up_date), 'MMM d')}</span>
            </div>
          );
        })}

        {/* Upcoming scheduled follow-ups */}
        {scheduledUpcoming.length === 0 && actionItems.length === 0 && overdueActivities.length === 0 ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            No upcoming follow-ups scheduled.
          </div>
        ) : scheduledUpcoming.map(a => {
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
                {lead && <p className="text-xs text-muted-foreground truncate">{lead.customer_name}</p>}
                {a.notes && <p className="text-xs text-muted-foreground/70 truncate mt-0.5">{a.notes}</p>}
              </div>
              <span className={`text-xs shrink-0 ${dateInfo.cls}`}>{dateInfo.label}</span>
            </div>
          );
        })}

      </div>
    </Card>
  );
}