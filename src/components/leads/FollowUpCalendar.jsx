import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PhoneCall, CalendarClock, ChevronLeft, ChevronRight, Clock, Calendar } from 'lucide-react';
import {
  format, startOfMonth, endOfMonth, startOfWeek, endOfWeek,
  addDays, addMonths, subMonths, addWeeks, subWeeks,
  isSameMonth, isToday, parseISO, isSameDay
} from 'date-fns';

const TYPE_CONFIG = {
  follow_up: { icon: CalendarClock, color: 'bg-amber-100 text-amber-700 border-amber-200', dot: 'bg-amber-400' },
  phone_call: { icon: PhoneCall, color: 'bg-blue-100 text-blue-700 border-blue-200', dot: 'bg-blue-400' },
  outlook_event: { icon: Calendar, color: 'bg-purple-100 text-purple-700 border-purple-200', dot: 'bg-purple-400' },
};

const VIEWS = ['Day', 'Week', 'Month'];

const HOURS = Array.from({ length: 24 }, (_, i) => i);

export default function FollowUpCalendar({ currentUser, leads, onLeadClick }) {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [view, setView] = useState('Month');

  const leadIds = leads.map(l => l.id);

  const { data: activities = [] } = useQuery({
    queryKey: ['leadActivities-calendar', currentUser?.email],
    queryFn: async () => {
      if (!leadIds.length) return [];
      const all = await base44.entities.LeadActivity.filter({ type: 'follow_up' }, 'follow_up_date', 500);
      return all.filter(a => leadIds.includes(a.lead_id) && a.follow_up_date);
    },
    enabled: !!currentUser && leads.length > 0,
  });

  const { data: callActivities = [] } = useQuery({
    queryKey: ['leadCallActivities-calendar', currentUser?.email],
    queryFn: async () => {
      if (!leadIds.length) return [];
      const all = await base44.entities.LeadActivity.filter({ type: 'phone_call' }, 'follow_up_date', 500);
      return all.filter(a => leadIds.includes(a.lead_id) && a.follow_up_date);
    },
    enabled: !!currentUser && leads.length > 0,
  });

  const { data: outlookEvents = [] } = useQuery({
    queryKey: ['outlookCalendarEvents', currentUser?.email],
    queryFn: async () => {
      const res = await base44.functions.invoke('getOutlookCalendarEvents', {});
      return res.data.events || [];
    },
    enabled: !!currentUser,
  });

  const allActivities = [...activities, ...callActivities, ...outlookEvents];

  const activityMap = {};
  allActivities.forEach(a => {
    const dateKey = a.follow_up_date ? a.follow_up_date.split('T')[0] : a.start.split('T')[0];
    if (!activityMap[dateKey]) activityMap[dateKey] = [];
    activityMap[dateKey].push(a);
  });

  const getLeadForActivity = (a) => leads.find(l => l.id === a.lead_id);

  // Navigation
  const goBack = () => {
    if (view === 'Month') setCurrentDate(d => subMonths(d, 1));
    else if (view === 'Week') setCurrentDate(d => subWeeks(d, 1));
    else setCurrentDate(d => addDays(d, -1));
  };
  const goForward = () => {
    if (view === 'Month') setCurrentDate(d => addMonths(d, 1));
    else if (view === 'Week') setCurrentDate(d => addWeeks(d, 1));
    else setCurrentDate(d => addDays(d, 1));
  };

  const headerLabel = () => {
    if (view === 'Month') return format(currentDate, 'MMMM yyyy');
    if (view === 'Week') {
      const wStart = startOfWeek(currentDate, { weekStartsOn: 0 });
      const wEnd = endOfWeek(currentDate, { weekStartsOn: 0 });
      return `${format(wStart, 'MMM d')} – ${format(wEnd, 'MMM d, yyyy')}`;
    }
    return format(currentDate, 'EEEE, MMMM d, yyyy');
  };

  // Activity pill shared component
  const ActivityPill = ({ a, compact = false }) => {
    const lead = a.type === 'outlook_event' ? null : getLeadForActivity(a);
    const cfg = TYPE_CONFIG[a.type] || TYPE_CONFIG.follow_up;
    const Icon = cfg.icon;
    const displayName = a.type === 'outlook_event' ? a.title : (lead?.customer_name || 'Unknown');
    const displayNotes = a.type === 'outlook_event' ? '' : (a.title || a.notes || '');
    return (
      <div
        onClick={() => lead && onLeadClick(lead)}
        className={`flex items-center gap-1.5 px-1.5 py-0.5 rounded border ${a.type === 'outlook_event' ? '' : 'cursor-pointer hover:opacity-80'} transition-opacity ${cfg.color} ${compact ? 'text-xs truncate' : 'text-xs'}`}
        title={`${displayName}: ${displayNotes}`}
      >
        <Icon className="w-3 h-3 shrink-0" />
        <span className="truncate">{compact ? (displayName?.split(' ')[0] || '?') : displayName}</span>
        {!compact && displayNotes && (
          <span className="truncate opacity-75 ml-1">· {displayNotes}</span>
        )}
      </div>
    );
  };

  // --- MONTH VIEW ---
  const MonthView = () => {
    const monthStart = startOfMonth(currentDate);
    const monthEnd = endOfMonth(currentDate);
    const calStart = startOfWeek(monthStart, { weekStartsOn: 0 });
    const calEnd = endOfWeek(monthEnd, { weekStartsOn: 0 });
    const days = [];
    let d = calStart;
    while (d <= calEnd) { days.push(d); d = addDays(d, 1); }

    return (
      <>
        <div className="grid grid-cols-7 mb-1">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
            <div key={day} className="text-center text-xs font-semibold text-muted-foreground py-1">{day}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-px bg-border rounded-lg overflow-hidden">
          {days.map((day, i) => {
            const key = format(day, 'yyyy-MM-dd');
            const dayActs = activityMap[key] || [];
            const inMonth = isSameMonth(day, currentDate);
            return (
              <div key={i} className={`min-h-[80px] p-1.5 bg-card flex flex-col ${!inMonth ? 'opacity-40' : ''}`}>
                <span className={`text-xs font-medium w-6 h-6 flex items-center justify-center rounded-full mb-1 ${
                  isToday(day) ? 'bg-primary text-primary-foreground' : 'text-foreground'
                }`}>
                  {format(day, 'd')}
                </span>
                <div className="flex flex-col gap-0.5 overflow-hidden">
                  {dayActs.slice(0, 3).map(a => <ActivityPill key={a.id} a={a} compact />)}
                  {dayActs.length > 3 && (
                    <span className="text-xs text-muted-foreground px-1">+{dayActs.length - 3} more</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </>
    );
  };

  // --- WEEK VIEW ---
  const WeekView = () => {
    const wStart = startOfWeek(currentDate, { weekStartsOn: 0 });
    const weekDays = Array.from({ length: 7 }, (_, i) => addDays(wStart, i));

    return (
      <div className="grid grid-cols-7 gap-px bg-border rounded-lg overflow-hidden">
        {weekDays.map((day, i) => {
          const key = format(day, 'yyyy-MM-dd');
          const dayActs = activityMap[key] || [];
          return (
            <div key={i} className="bg-card flex flex-col min-h-[200px]">
              {/* Day header */}
              <div className={`text-center py-2 border-b ${isToday(day) ? 'bg-primary/10' : ''}`}>
                <p className="text-xs text-muted-foreground">{format(day, 'EEE')}</p>
                <p className={`text-sm font-semibold mt-0.5 w-7 h-7 flex items-center justify-center rounded-full mx-auto ${
                  isToday(day) ? 'bg-primary text-primary-foreground' : ''
                }`}>
                  {format(day, 'd')}
                </p>
              </div>
              {/* Activities */}
              <div className="flex flex-col gap-1 p-1.5 overflow-hidden">
                {dayActs.length === 0 && (
                  <p className="text-xs text-muted-foreground text-center mt-2 opacity-50">—</p>
                )}
                {dayActs.map(a => <ActivityPill key={a.id} a={a} compact />)}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  // --- DAY VIEW ---
  const DayView = () => {
    const key = format(currentDate, 'yyyy-MM-dd');
    const dayActs = activityMap[key] || [];

    return (
      <div className="rounded-lg border overflow-hidden">
        <div className={`px-4 py-3 border-b ${isToday(currentDate) ? 'bg-primary/10' : 'bg-muted/30'}`}>
          <p className="text-sm font-semibold">{format(currentDate, 'EEEE, MMMM d, yyyy')}</p>
          <p className="text-xs text-muted-foreground">{dayActs.length} activity{dayActs.length !== 1 ? 's' : ''} scheduled</p>
        </div>
        {dayActs.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground text-sm">No activities scheduled for this day.</div>
        ) : (
          <div className="divide-y">
            {dayActs.map(a => {
              const lead = a.type === 'outlook_event' ? null : getLeadForActivity(a);
              const cfg = TYPE_CONFIG[a.type] || TYPE_CONFIG.follow_up;
              const Icon = cfg.icon;
              const displayName = a.type === 'outlook_event' ? a.title : (lead?.customer_name || 'Unknown Lead');
              const displayNotes = a.type === 'outlook_event' ? '' : (a.title || a.notes || '—');
              const typeLabel = a.type === 'follow_up' ? 'Follow-up' : a.type === 'phone_call' ? 'Phone Call' : 'Calendar Event';
              return (
                <div
                  key={a.id}
                  className={`flex items-center gap-3 px-4 py-3 ${a.type !== 'outlook_event' ? 'cursor-pointer hover:bg-muted/30' : ''} transition-colors`}
                  onClick={() => lead && onLeadClick(lead)}
                >
                  <div className={`p-2 rounded-lg ${cfg.color}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">{displayName}</p>
                    <p className="text-xs text-muted-foreground truncate">{displayNotes}</p>
                  </div>
                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${cfg.color}`}>
                    {typeLabel}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  // Upcoming strip
  const today = new Date();
  const in14 = addDays(today, 14);
  const upcoming = allActivities
    .filter(a => {
      const d = parseISO(a.follow_up_date.split('T')[0]);
      return d >= today && d <= in14;
    })
    .sort((a, b) => a.follow_up_date.localeCompare(b.follow_up_date));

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
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={goBack}>
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <h3 className="text-sm font-semibold px-1 min-w-[180px] text-center">{headerLabel()}</h3>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={goForward}>
              <ChevronRight className="w-4 h-4" />
            </Button>
            <Button variant="ghost" size="sm" className="h-7 text-xs px-2 ml-1" onClick={() => setCurrentDate(new Date())}>
              Today
            </Button>
          </div>
          {/* View switcher */}
          <div className="flex rounded-lg border overflow-hidden self-start sm:self-auto">
            {VIEWS.map(v => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                  view === v
                    ? 'bg-secondary text-secondary-foreground'
                    : 'bg-card text-muted-foreground hover:bg-muted'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        </div>

        {/* View content */}
        {view === 'Month' && <MonthView />}
        {view === 'Week' && <WeekView />}
        {view === 'Day' && <DayView />}

        {/* Legend */}
         <div className="flex gap-4 mt-3 flex-wrap">
           <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
             <span className="w-2.5 h-2.5 rounded-sm bg-amber-400 inline-block" /> Follow-up
           </div>
           <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
             <span className="w-2.5 h-2.5 rounded-sm bg-blue-400 inline-block" /> Phone Call
           </div>
           <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
             <span className="w-2.5 h-2.5 rounded-sm bg-purple-400 inline-block" /> Outlook Event
           </div>
         </div>
      </Card>
    </div>
  );
}