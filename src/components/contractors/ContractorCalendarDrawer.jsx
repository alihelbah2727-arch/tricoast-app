import React, { useState, useMemo } from 'react';
import { format, startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval, isSameMonth, isSameDay, addMonths, parseISO, isValid } from 'date-fns';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { ChevronLeft, ChevronRight, CalendarDays, MapPin, Wrench } from 'lucide-react';

const SCOPE_COLORS = {
  Labour: 'bg-amber-500',
  Plumbing: 'bg-blue-500',
  Electrical: 'bg-yellow-500',
  HVAC: 'bg-emerald-500',
};

function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return isValid(value) ? value : null;
  if (typeof value === 'object' && value?.date) return toDate(value.date);
  const d = typeof value === 'string' ? parseISO(value) : new Date(value);
  return isValid(d) ? d : null;
}

/**
 * Builds a map of yyyy-MM-dd -> [{ quote, trade, time }] for all dates
 * this contractor is expected on site across the given quotes.
 */
function buildOnSiteSchedule(quotes, contractorLookupName) {
  const map = new Map();
  const push = (date, entry) => {
    if (!date) return;
    const key = format(date, 'yyyy-MM-dd');
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(entry);
  };

  for (const q of quotes) {
    const assignedTrades = Object.entries(q.trade_contractors || {})
      .filter(([, name]) => name && name.toLowerCase() === (contractorLookupName || '').toLowerCase())
      .map(([trade]) => trade);

    const hasTradeDate = assignedTrades.some(t => toDate(q.trade_start_dates?.[t]));

    if (hasTradeDate) {
      for (const trade of assignedTrades) {
        const d = toDate(q.trade_start_dates?.[trade]);
        if (d) push(d, { quote: q, trade, date: d });
      }
    } else {
      const d = toDate(q.job_start_date);
      if (d) push(d, { quote: q, trade: null, date: d });
    }
  }

  return map;
}

export default function ContractorCalendarDrawer({ open, onOpenChange, quotes, contractorLookupName }) {
  const [cursor, setCursor] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState(null);

  const schedule = useMemo(
    () => buildOnSiteSchedule(quotes, contractorLookupName),
    [quotes, contractorLookupName]
  );

  const monthStart = startOfMonth(cursor);
  const monthEnd = endOfMonth(cursor);
  const gridStart = startOfWeek(monthStart, { weekStartsOn: 0 });
  const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 0 });
  const days = eachDayOfInterval({ start: gridStart, end: gridEnd });

  const totalEvents = Array.from(schedule.values()).reduce((n, arr) => n + arr.length, 0);

  const selectedEntries = selectedDay ? (schedule.get(format(selectedDay, 'yyyy-MM-dd')) || []) : [];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-md p-0 flex flex-col">
        <SheetHeader className="px-5 py-3 border-b">
          <SheetTitle className="text-sm flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-primary" />
            On-Site Schedule
          </SheetTitle>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Month navigation */}
          <div className="flex items-center justify-between">
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setCursor(c => addMonths(c, -1))}>
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <div className="text-center">
              <p className="font-semibold text-sm">{format(cursor, 'MMMM yyyy')}</p>
              <p className="text-xs text-muted-foreground">{totalEvents} scheduled date{totalEvents !== 1 ? 's' : ''}</p>
            </div>
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setCursor(c => addMonths(c, 1))}>
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>

          {/* Calendar grid */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {['S','M','T','W','T','F','S'].map((d, i) => (
              <div key={i} className="text-xs font-medium text-muted-foreground py-1">{d}</div>
            ))}
            {days.map(day => {
              const key = format(day, 'yyyy-MM-dd');
              const entries = schedule.get(key) || [];
              const inMonth = isSameMonth(day, cursor);
              const isToday = isSameDay(day, new Date());
              const isSelected = selectedDay && isSameDay(day, selectedDay);
              return (
                <button
                  key={key}
                  onClick={() => setSelectedDay(day)}
                  className={[
                    'relative aspect-square rounded-lg flex flex-col items-center justify-center text-xs transition-colors',
                    inMonth ? 'text-foreground' : 'text-muted-foreground/40',
                    isSelected ? 'bg-primary text-primary-foreground' : entries.length > 0 ? 'bg-primary/10 hover:bg-primary/20' : 'hover:bg-muted',
                  ].join(' ')}
                >
                  <span className={isToday && !isSelected ? 'font-bold text-primary' : ''}>{format(day, 'd')}</span>
                  {entries.length > 0 && (
                    <div className="absolute bottom-1 flex gap-0.5">
                      {entries.slice(0, 3).map((e, i) => (
                        <span key={i} className={`w-1 h-1 rounded-full ${isSelected ? 'bg-primary-foreground' : SCOPE_COLORS[e.trade] || 'bg-primary'}`} />
                      ))}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Selected day details */}
          {selectedDay && (
            <div className="border rounded-lg p-3 space-y-2 bg-muted/30">
              <p className="text-xs font-semibold text-muted-foreground">
                {format(selectedDay, 'EEEE, MMM d, yyyy')}
              </p>
              {selectedEntries.length === 0 ? (
                <p className="text-sm text-muted-foreground py-2 text-center">No jobs scheduled this day.</p>
              ) : (
                <div className="space-y-2">
                  {selectedEntries.map((e, i) => (
                    <div key={i} className="flex items-start gap-2 p-2 rounded-md bg-card border">
                      <span className={`mt-1 w-2 h-2 rounded-full shrink-0 ${SCOPE_COLORS[e.trade] || 'bg-primary'}`} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold truncate">
                          <span className="font-mono text-primary">{e.quote.quote_number}</span>
                          {' · '}
                          {e.quote.customer_name}
                        </p>
                        {e.trade && (
                          <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                            <Wrench className="w-3 h-3" /> {e.trade}
                          </p>
                        )}
                        {e.quote.customer_address && (
                          <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                            <MapPin className="w-3 h-3" /> {e.quote.customer_address}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Legend */}
          <div className="flex flex-wrap gap-3 text-xs text-muted-foreground pt-1">
            {Object.entries(SCOPE_COLORS).map(([trade, color]) => (
              <span key={trade} className="flex items-center gap-1">
                <span className={`w-2 h-2 rounded-full ${color}`} /> {trade}
              </span>
            ))}
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-primary" /> Job start
            </span>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}