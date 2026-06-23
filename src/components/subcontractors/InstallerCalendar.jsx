import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { ChevronLeft, ChevronRight, Calendar } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameMonth, isSameDay, addMonths, subMonths } from 'date-fns';

const TRADE_COLORS = {
  Plumbing: 'bg-blue-100 text-blue-800 border-blue-300',
  Electrical: 'bg-amber-100 text-amber-800 border-amber-300',
  HVAC: 'bg-purple-100 text-purple-800 border-purple-300',
  General: 'bg-slate-100 text-slate-800 border-slate-300',
  Tile: 'bg-teal-100 text-teal-800 border-teal-300',
  Carpentry: 'bg-orange-100 text-orange-800 border-orange-300',
  Multiple: 'bg-gray-100 text-gray-800 border-gray-300',
};

export default function InstallerCalendar({ subcontractor }) {
  const [currentMonth, setCurrentMonth] = React.useState(new Date());

  // Fetch quotes with site_visit_date for this subcontractor's installers
  const { data: quotes = [] } = useQuery({
    queryKey: ['installer-calendar', subcontractor.id],
    queryFn: async () => {
      const allQuotes = await base44.entities.Quote.filter({ is_active: true }, '-site_visit_date', 1000);
      const installerNames = new Set([
        subcontractor.installer_name,
        ...(subcontractor.installers || []).map(i => i.name),
      ].filter(Boolean));

      // Fetch service line items to match with assigned contractors
      const serviceItems = await base44.entities.ServiceLineItem.list('-quote_id', 1000);
      
      return allQuotes.filter(q => {
        if (!q.site_visit_date) return false;
        // Match by assigned contractor name
        const assignedToThisContractor = serviceItems.some(
          sl => sl.quote_id === q.id && installerNames.has(sl.assigned_contractor_name)
        );
        return assignedToThisContractor;
      });
    },
    enabled: !!subcontractor.id,
  });

  // Group quotes by date
  const eventsByDate = useMemo(() => {
    const map = {};
    quotes.forEach(q => {
      if (q.site_visit_date) {
        const key = q.site_visit_date;
        if (!map[key]) map[key] = [];
        map[key].push(q);
      }
    });
    return map;
  }, [quotes]);

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });

  // Pad days before month start
  const firstDayOfWeek = monthStart.getDay();
  const paddedDays = [
    ...Array(firstDayOfWeek).fill(null),
    ...daysInMonth,
  ];

  const weeks = [];
  for (let i = 0; i < paddedDays.length; i += 7) {
    weeks.push(paddedDays.slice(i, i + 7));
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold flex items-center gap-1.5">
          <Calendar className="w-4 h-4" /> Installation Schedule
        </h4>
        <div className="flex gap-1">
          <Button variant="outline" size="sm" className="h-7 w-7 p-0" onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}>
            <ChevronLeft className="w-3.5 h-3.5" />
          </Button>
          <span className="text-xs font-medium px-2 py-1.5 text-center min-w-32">{format(currentMonth, 'MMMM yyyy')}</span>
          <Button variant="outline" size="sm" className="h-7 w-7 p-0" onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}>
            <ChevronRight className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      <div className="rounded-lg border bg-card p-3">
        {/* Weekday headers */}
        <div className="grid grid-cols-7 gap-1 mb-1">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
            <div key={day} className="text-center text-xs font-semibold text-muted-foreground py-1.5">
              {day}
            </div>
          ))}
        </div>

        {/* Calendar grid */}
        <div className="grid grid-cols-7 gap-1">
          {paddedDays.map((day, idx) => {
            const dateStr = day ? format(day, 'yyyy-MM-dd') : null;
            const dayQuotes = dateStr ? eventsByDate[dateStr] || [] : [];
            const isCurrentMonth = day && isSameMonth(day, currentMonth);
            const isToday = day && isSameDay(day, new Date());

            return (
              <div
                key={idx}
                className={`min-h-20 p-1 rounded border text-xs ${
                  !isCurrentMonth ? 'bg-muted/30 text-muted-foreground' :
                  isToday ? 'bg-primary/5 border-primary' : 'bg-background'
                }`}
              >
                {day && (
                  <>
                    <div className={`font-semibold text-center mb-0.5 ${isToday ? 'text-primary' : ''}`}>
                      {day.getDate()}
                    </div>
                    <div className="space-y-0.5">
                      {dayQuotes.slice(0, 2).map(q => (
                        <div
                          key={q.id}
                          className={`px-1 py-0.5 rounded text-xs truncate border font-medium ${
                            TRADE_COLORS[q.renovation_type?.split(' ')[0]] || TRADE_COLORS.General
                          }`}
                          title={`${q.customer_name || 'N/A'}`}
                        >
                          {q.customer_name?.split(' ')[0] || 'Job'}
                        </div>
                      ))}
                      {dayQuotes.length > 2 && (
                        <div className="text-muted-foreground text-center text-xs">
                          +{dayQuotes.length - 2} more
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Legend */}
      {quotes.length === 0 ? (
        <p className="text-xs text-muted-foreground italic text-center py-2">No scheduled site visits</p>
      ) : (
        <div className="text-xs text-muted-foreground">
          <strong>{quotes.length}</strong> site visit{quotes.length !== 1 ? 's' : ''} scheduled
        </div>
      )}
    </div>
  );
}