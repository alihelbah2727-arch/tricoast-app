import React, { useMemo } from 'react';
import { Card } from '@/components/ui/card';
import { Calendar, MapPin } from 'lucide-react';
import { format, addDays, startOfWeek, endOfWeek, addWeeks, isWithinInterval, parseISO, isSameDay, isToday } from 'date-fns';

const TRADE_COLORS = {
  Labour: 'bg-amber-400',
  Plumbing: 'bg-blue-400',
  Electrical: 'bg-yellow-400',
  HVAC: 'bg-emerald-400',
};

const TRADE_TEXT = {
  Labour: 'text-amber-800',
  Plumbing: 'text-blue-800',
  Electrical: 'text-yellow-800',
  HVAC: 'text-emerald-800',
};

const TRADE_BG = {
  Labour: 'bg-amber-50 border-amber-200',
  Plumbing: 'bg-blue-50 border-blue-200',
  Electrical: 'bg-yellow-50 border-yellow-200',
  HVAC: 'bg-emerald-50 border-emerald-200',
};

export default function JobTimeline({ quotes, contractorLookupName }) {
  const weeks = useMemo(() => {
    const base = startOfWeek(new Date(), { weekStartsOn: 1 });
    return Array.from({ length: 4 }, (_, i) => {
      const start = addWeeks(base, i);
      const end = endOfWeek(start, { weekStartsOn: 1 });
      const days = Array.from({ length: 7 }, (__, d) => addDays(start, d));
      return { start, end, days };
    });
  }, []);

  // Build events: one per trade per quote (using trade_start_dates)
  const events = useMemo(() => {
    const result = [];
    quotes.forEach(q => {
      const assignedTrades = Object.entries(q.trade_contractors || {})
        .filter(([, name]) => name && name.toLowerCase() === contractorLookupName?.toLowerCase())
        .map(([trade]) => trade);

      assignedTrades.forEach(trade => {
        const entry = q.trade_start_dates?.[trade];
        const dateStr = typeof entry === 'object' ? entry?.date : entry;
        if (!dateStr) return;
        result.push({
          quoteId: q.id,
          quoteNumber: q.quote_number,
          customerName: q.customer_name,
          customerAddress: q.customer_address,
          trade,
          date: parseISO(dateStr),
          dateStr,
        });
      });
    });
    return result;
  }, [quotes, contractorLookupName]);

  const getEventsForDay = (day) => events.filter(e => isSameDay(e.date, day));

  const hasAnyEvents = events.length > 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <div className="p-2 rounded-lg bg-primary/10">
          <Calendar className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h3 className="font-semibold text-base">Job Timeline</h3>
          <p className="text-xs text-muted-foreground">Your trade start dates across the next 4 weeks</p>
        </div>
      </div>

      {/* Trade legend */}
      <div className="flex gap-3 flex-wrap text-xs">
        {Object.entries(TRADE_COLORS).map(([trade, color]) => (
          <div key={trade} className="flex items-center gap-1.5">
            <span className={`w-3 h-3 rounded-sm ${color}`} />
            <span className="text-muted-foreground">{trade}</span>
          </div>
        ))}
      </div>

      {!hasAnyEvents ? (
        <Card className="p-10 text-center">
          <Calendar className="w-10 h-10 text-muted-foreground/40 mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">No trade start dates scheduled in the next 4 weeks.</p>
          <p className="text-xs text-muted-foreground mt-1">Scheduling will assign your trade start dates once jobs are confirmed.</p>
        </Card>
      ) : (
        <div className="space-y-4">
          {weeks.map((week, wi) => {
            const weekHasEvents = week.days.some(d => getEventsForDay(d).length > 0);
            return (
              <Card key={wi} className="overflow-hidden">
                {/* Week header */}
                <div className="px-4 py-2 bg-muted/40 border-b flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                    Week of {format(week.start, 'MMM d')} – {format(week.end, 'MMM d, yyyy')}
                  </span>
                  {!weekHasEvents && <span className="text-xs text-muted-foreground italic">No jobs scheduled</span>}
                </div>

                {/* Day columns */}
                <div className="grid grid-cols-7 divide-x">
                  {week.days.map((day, di) => {
                    const dayEvents = getEventsForDay(day);
                    const isWeekend = di >= 5;
                    const today = isToday(day);
                    return (
                      <div
                        key={di}
                        className={`min-h-[80px] p-1.5 flex flex-col gap-1 ${isWeekend ? 'bg-muted/30' : 'bg-white'} ${today ? 'ring-inset ring-2 ring-primary/30' : ''}`}
                      >
                        <div className={`text-center mb-1 ${today ? 'font-bold text-primary' : 'text-muted-foreground'}`}>
                          <p className="text-[10px] uppercase tracking-wide">{format(day, 'EEE')}</p>
                          <p className={`text-sm font-semibold leading-tight ${today ? 'bg-primary text-primary-foreground rounded-full w-6 h-6 flex items-center justify-center mx-auto' : ''}`}>
                            {format(day, 'd')}
                          </p>
                        </div>
                        {dayEvents.map((ev, ei) => (
                          <div
                            key={ei}
                            className={`rounded px-1 py-0.5 border text-[10px] leading-snug cursor-default ${TRADE_BG[ev.trade] || 'bg-muted border-border'}`}
                            title={`${ev.trade} — ${ev.customerName} (${ev.quoteNumber})`}
                          >
                            <div className={`font-semibold truncate ${TRADE_TEXT[ev.trade] || 'text-foreground'}`}>{ev.trade}</div>
                            <div className="truncate text-muted-foreground">{ev.customerName}</div>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Upcoming events list */}
      {hasAnyEvents && (
        <Card className="p-4">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">All Scheduled Start Dates</p>
          <div className="space-y-2">
            {events.sort((a, b) => a.date - b.date).map((ev, i) => (
              <div key={i} className="flex items-center gap-3">
                <span className={`w-2.5 h-2.5 rounded-sm shrink-0 ${TRADE_COLORS[ev.trade] || 'bg-muted'}`} />
                <div className="flex-1 min-w-0">
                  <span className="text-sm font-medium">{format(ev.date, 'EEE, MMM d')}</span>
                  <span className="text-xs text-muted-foreground ml-2">· {ev.trade}</span>
                  <span className="text-xs text-muted-foreground ml-1">· {ev.customerName}</span>
                  {ev.quoteNumber && <span className="text-xs font-mono text-primary ml-1">{ev.quoteNumber}</span>}
                </div>
                {ev.customerAddress && (
                  <span className="text-xs text-muted-foreground flex items-center gap-0.5 shrink-0 hidden sm:flex">
                    <MapPin className="w-3 h-3" />{ev.customerAddress}
                  </span>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}