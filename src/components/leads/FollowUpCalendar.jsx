import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PhoneCall, CalendarClock, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { format, startOfMonth, endOfMonth, startOfWeek, endOfWeek, addDays, addMonths, subMonths, isSameMonth, isSameDay, isToday, parseISO } from 'date-fns';

const TYPE_CONFIG = {
  follow_up: { icon: CalendarClock, color: 'bg-amber-100 text-amber-700 border-amber-200', dot: 'bg-amber-400' },
  phone_call: { icon: PhoneCall, color: 'bg-blue-100 text-blue-700 border-blue-200', dot: 'bg-blue-400' },
};

export default function FollowUpCalendar({ currentUser, leads, onLeadClick }) {
  const [currentMonth, setCurrentMonth] = useState(new Date());

  // Fetch follow-up activities for leads the user can see
  const leadIds = leads.map(l => l.id);

  const { data: activities = [] } = useQuery({
    queryKey: ['leadActivities-calendar', currentUser?.email],
    queryFn: async () => {
      if (!leadIds.length) return [];
      // Fetch all follow_up activities, filter client-side to relevant leads
      const all = await base44.entities.LeadActivity.filter(
        { type: 'follow_up' },
        'follow_up_date',
        500
      );
      return all.filter(a => leadIds.includes(a.lead_id) && a.follow_up_date);
    },
    enabled: !!currentUser && leads.length > 0,
  });

  // Also include phone_call activities that have a follow_up_date set
  const { data: callActivities = [] } = useQuery({
    queryKey: ['leadCallActivities-calendar', currentUser?.email],
    queryFn: async () => {
      if (!leadIds.length) return [];
      const all = await base44.entities.LeadActivity.filter(
        { type: 'phone_call' },
        'follow_up_date',
        500
      );
      return all.filter(a => leadIds.includes(a.lead_id) && a.follow_up_date);
    },
    enabled: !!currentUser && leads.length > 0,
  });

  const allActivities = [...activities, ...callActivities];

  // Build a map: date string -> activities[]
  const activityMap = {};
  allActivities.forEach(a => {
    const key = a.follow_up_date.split('T')[0];
    if (!activityMap[key]) activityMap[key] = [];
    activityMap[key].push(a);
  });

  // Build calendar grid
  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const calStart = startOfWeek(monthStart, { weekStartsOn: 0 });
  const calEnd = endOfWeek(monthEnd, { weekStartsOn: 0 });

  const days = [];
  let day = calStart;
  while (day <= calEnd) {
    days.push(day);
    day = addDays(day, 1);
  }

  // Upcoming list (next 14 days)
  const today = new Date();
  const in14 = addDays(today, 14);
  const upcoming = allActivities
    .filter(a => {
      const d = parseISO(a.follow_up_date.split('T')[0]);
      return d >= today && d <= in14;
    })
    .sort((a, b) => a.follow_up_date.localeCompare(b.follow_up_date));

  const getLeadForActivity = (a) => leads.find(l => l.id === a.lead_id);

  return (
    <div className="space-y-6">
      {/* Upcoming strip */}
      {upcoming.length > 0 && (
        <Card className="p-4">
          <div className="flex items-center gap-2 mb-3">
            <Clock className="w-4 h-4 text-primary" />
            <h3 className="text-sm font-semibold">Upcoming (Next 14 Days)</h3>
            <span className="ml-auto text-xs text-muted-foreground">{upcoming.length} item{upcoming.length !== 1 ? 's' : ''}</span>
          </div>
          <div className="flex flex-col gap-2">
            {upcoming.map(a => {
              const lead = getLeadForActivity(a);
              const cfg = TYPE_CONFIG[a.type] || TYPE_CONFIG.follow_up;
              const Icon = cfg.icon;
              return (
                <div
                  key={a.id}
                  className={`flex items-center gap-3 px-3 py-2 rounded-lg border cursor-pointer hover:opacity-80 transition-opacity ${cfg.color}`}
                  onClick={() => lead && onLeadClick(lead)}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold truncate">{lead?.customer_name || 'Unknown Lead'}</p>
                    <p className="text-xs truncate opacity-75">{a.title || a.notes || '—'}</p>
                  </div>
                  <span className="text-xs font-medium shrink-0">
                    {format(parseISO(a.follow_up_date.split('T')[0]), 'MMM d')}
                  </span>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Calendar */}
      <Card className="p-4">
        {/* Calendar Header */}
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold">{format(currentMonth, 'MMMM yyyy')}</h3>
          <div className="flex gap-1">
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}>
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <Button variant="ghost" size="sm" className="h-7 text-xs px-2" onClick={() => setCurrentMonth(new Date())}>
              Today
            </Button>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}>
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* Day of week headers */}
        <div className="grid grid-cols-7 mb-1">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
            <div key={d} className="text-center text-xs font-semibold text-muted-foreground py-1">{d}</div>
          ))}
        </div>

        {/* Days grid */}
        <div className="grid grid-cols-7 gap-px bg-border rounded-lg overflow-hidden">
          {days.map((d, i) => {
            const key = format(d, 'yyyy-MM-dd');
            const dayActivities = activityMap[key] || [];
            const isCurrentMonth = isSameMonth(d, currentMonth);
            const todayDay = isToday(d);

            return (
              <div
                key={i}
                className={`min-h-[72px] p-1.5 bg-card flex flex-col ${!isCurrentMonth ? 'opacity-40' : ''}`}
              >
                <span className={`text-xs font-medium w-6 h-6 flex items-center justify-center rounded-full mb-1 ${
                  todayDay ? 'bg-primary text-primary-foreground' : 'text-foreground'
                }`}>
                  {format(d, 'd')}
                </span>
                <div className="flex flex-col gap-0.5 overflow-hidden">
                  {dayActivities.slice(0, 3).map(a => {
                    const lead = getLeadForActivity(a);
                    const cfg = TYPE_CONFIG[a.type] || TYPE_CONFIG.follow_up;
                    return (
                      <div
                        key={a.id}
                        onClick={() => lead && onLeadClick(lead)}
                        className={`text-xs px-1.5 py-0.5 rounded cursor-pointer truncate border ${cfg.color} hover:opacity-80`}
                        title={`${lead?.customer_name}: ${a.title || a.notes || ''}`}
                      >
                        {lead?.customer_name?.split(' ')[0] || '?'}
                      </div>
                    );
                  })}
                  {dayActivities.length > 3 && (
                    <span className="text-xs text-muted-foreground px-1">+{dayActivities.length - 3} more</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Legend */}
        <div className="flex gap-4 mt-3">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="w-2.5 h-2.5 rounded-sm bg-amber-400 inline-block" /> Follow-up
          </div>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="w-2.5 h-2.5 rounded-sm bg-blue-400 inline-block" /> Phone Call
          </div>
        </div>
      </Card>
    </div>
  );
}