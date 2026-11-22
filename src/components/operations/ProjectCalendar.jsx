import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ChevronLeft, ChevronRight, CalendarDays, ExternalLink, User, MapPin, Wrench } from 'lucide-react';
import { format, startOfMonth, endOfMonth, startOfWeek, endOfWeek, addDays, addMonths, subMonths, isSameMonth, isSameDay, isToday, parseISO } from 'date-fns';
import { useNavigate } from 'react-router-dom';

const TRADE_COLORS = {
  Plumbing:   { bg: 'bg-blue-100',   text: 'text-blue-700',   dot: 'bg-blue-500' },
  Electrical: { bg: 'bg-amber-100',  text: 'text-amber-700',  dot: 'bg-amber-500' },
  HVAC:       { bg: 'bg-purple-100', text: 'text-purple-700', dot: 'bg-purple-500' },
  General:    { bg: 'bg-emerald-100',text: 'text-emerald-700',dot: 'bg-emerald-500' },
};

const RENO_COLORS = [
  'bg-sky-100 text-sky-700',
  'bg-rose-100 text-rose-700',
  'bg-violet-100 text-violet-700',
  'bg-teal-100 text-teal-700',
  'bg-orange-100 text-orange-700',
];

function renoColor(type) {
  if (!type) return RENO_COLORS[0];
  const idx = type.charCodeAt(0) % RENO_COLORS.length;
  return RENO_COLORS[idx];
}

function buildEvents(quotes) {
  const events = {}; // date string → array of event objects

  const add = (dateStr, event) => {
    if (!dateStr) return;
    const key = dateStr.slice(0, 10);
    if (!events[key]) events[key] = [];
    events[key].push(event);
  };

  quotes.forEach(q => {
    // Trade start dates (from trade_start_dates object)
    if (q.trade_start_dates && typeof q.trade_start_dates === 'object') {
      Object.entries(q.trade_start_dates).forEach(([trade, dateVal]) => {
        const dateStr = typeof dateVal === 'object' ? dateVal?.date || dateVal?.confirmed : dateVal;
        if (dateStr) {
          const colors = TRADE_COLORS[trade] || TRADE_COLORS.General;
          add(dateStr, {
            id: `${q.id}-${trade}`,
            quoteId: q.id,
            quoteNumber: q.quote_number,
            customer: q.customer_name,
            salesRep: q.sales_rep_name,
            region: q.region,
            renovationType: q.renovation_type,
            label: `${trade}`,
            sublabel: q.customer_name,
            bg: colors.bg,
            text: colors.text,
            dot: colors.dot,
          });
        }
      });
    }
    // Fallback: quote_date if no trade dates
    const hasAnyTrade = q.trade_start_dates && Object.keys(q.trade_start_dates).length > 0;
    if (!hasAnyTrade && q.quote_date) {
      add(q.quote_date, {
        id: q.id,
        quoteId: q.id,
        quoteNumber: q.quote_number,
        customer: q.customer_name,
        salesRep: q.sales_rep_name,
        region: q.region,
        renovationType: q.renovation_type,
        label: q.renovation_type || 'Renovation',
        sublabel: q.customer_name,
        bg: renoColor(q.renovation_type).split(' ')[0],
        text: renoColor(q.renovation_type).split(' ')[1],
        dot: 'bg-slate-400',
      });
    }
  });

  return events;
}

export default function ProjectCalendar() {
  const navigate = useNavigate();
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(null);

  const { data: quotes = [], isLoading } = useQuery({
    queryKey: ['ops-calendar-quotes'],
    queryFn: () => base44.entities.Quote.filter({ status: 'Sold', is_active: true }, '-quote_date', 300),
  });

  const events = useMemo(() => buildEvents(quotes), [quotes]);

  // Build calendar grid
  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const gridStart = startOfWeek(monthStart, { weekStartsOn: 0 });
  const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 0 });

  const days = [];
  let day = gridStart;
  while (day <= gridEnd) {
    days.push(day);
    day = addDays(day, 1);
  }

  const selectedEvents = selectedDate ? (events[format(selectedDate, 'yyyy-MM-dd')] || []) : [];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold">{format(currentMonth, 'MMMM yyyy')}</h2>
          <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setCurrentMonth(new Date())}>Today</Button>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setCurrentMonth(m => subMonths(m, 1))}>
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setCurrentMonth(m => addMonths(m, 1))}>
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-3 text-xs">
        {Object.entries(TRADE_COLORS).map(([trade, c]) => (
          <span key={trade} className="flex items-center gap-1.5">
            <span className={`w-2.5 h-2.5 rounded-full ${c.dot}`} />
            <span className="text-muted-foreground">{trade}</span>
          </span>
        ))}
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
          <span className="text-muted-foreground">Quote Date</span>
        </span>
      </div>

      {/* Calendar Grid */}
      <Card className="overflow-hidden">
        {/* Day headers */}
        <div className="grid grid-cols-7 border-b bg-muted/40">
          {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d => (
            <div key={d} className="py-2 text-center text-xs font-semibold text-muted-foreground">{d}</div>
          ))}
        </div>

        {isLoading ? (
          <div className="flex justify-center items-center py-20 text-sm text-muted-foreground">Loading projects...</div>
        ) : (
          <div className="grid grid-cols-7">
            {days.map((d, i) => {
              const key = format(d, 'yyyy-MM-dd');
              const dayEvents = events[key] || [];
              const isCurrentMonth = isSameMonth(d, currentMonth);
              const isSelected = selectedDate && isSameDay(d, selectedDate);
              const todayDay = isToday(d);

              return (
                <div
                  key={i}
                  onClick={() => setSelectedDate(isSameDay(d, selectedDate) ? null : d)}
                  className={`min-h-[80px] p-1.5 border-b border-r cursor-pointer transition-colors
                    ${!isCurrentMonth ? 'bg-muted/20' : 'bg-background hover:bg-muted/30'}
                    ${isSelected ? 'bg-primary/5 ring-1 ring-inset ring-primary/30' : ''}
                    ${i % 7 === 6 ? 'border-r-0' : ''}
                  `}
                >
                  <div className={`text-xs font-medium w-6 h-6 flex items-center justify-center rounded-full mb-1
                    ${todayDay ? 'bg-primary text-primary-foreground' : isCurrentMonth ? 'text-foreground' : 'text-muted-foreground/50'}
                  `}>
                    {format(d, 'd')}
                  </div>
                  <div className="space-y-0.5">
                    {dayEvents.slice(0, 3).map(ev => (
                      <div key={ev.id} className={`text-[10px] leading-tight px-1 py-0.5 rounded truncate font-medium ${ev.bg} ${ev.text}`}>
                        {ev.label} · {ev.customer?.split(' ')[0]}
                      </div>
                    ))}
                    {dayEvents.length > 3 && (
                      <div className="text-[10px] text-muted-foreground px-1">+{dayEvents.length - 3} more</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Selected Day Detail */}
      {selectedDate && (
        <Card className="p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-sm flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-primary" />
              {format(selectedDate, 'EEEE, MMMM d, yyyy')}
            </h3>
            <span className="text-xs text-muted-foreground">{selectedEvents.length} event{selectedEvents.length !== 1 ? 's' : ''}</span>
          </div>
          {selectedEvents.length === 0 ? (
            <p className="text-sm text-muted-foreground">No projects scheduled on this day.</p>
          ) : (
            <div className="space-y-2">
              {selectedEvents.map(ev => (
                <div key={ev.id} className="flex items-start justify-between p-3 rounded-lg border bg-muted/20 hover:bg-muted/40 transition-colors gap-3">
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 mt-1.5 ${ev.dot}`} />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{ev.customer}</p>
                      <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
                        <span className="text-xs text-muted-foreground flex items-center gap-1">
                          <Wrench className="w-3 h-3" /> {ev.label}{ev.renovationType && ev.label !== ev.renovationType ? ` · ${ev.renovationType}` : ''}
                        </span>
                        {ev.salesRep && (
                          <span className="text-xs text-muted-foreground flex items-center gap-1">
                            <User className="w-3 h-3" /> {ev.salesRep}
                          </span>
                        )}
                        {ev.region && (
                          <span className="text-xs text-muted-foreground flex items-center gap-1">
                            <MapPin className="w-3 h-3" /> {ev.region}
                          </span>
                        )}
                        {ev.quoteNumber && (
                          <span className="text-xs text-muted-foreground">#{ev.quoteNumber}</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" className="h-7 text-xs gap-1 shrink-0" onClick={() => navigate(`/quote/${ev.quoteId}`)}>
                    <ExternalLink className="w-3 h-3" /> Open
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}