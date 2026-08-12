import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { addMonths, subMonths, startOfMonth, endOfMonth, eachDayOfInterval, getDay, format, isSameDay, isSameMonth, isToday, parseISO } from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

const TRADE_COLORS = {
  Labour:     { dot: 'bg-red-500',     pill: 'bg-red-50 text-red-700 border-red-200' },
  Plumbing:   { dot: 'bg-blue-500',    pill: 'bg-blue-50 text-blue-700 border-blue-200' },
  Electrical: { dot: 'bg-amber-500',   pill: 'bg-amber-50 text-amber-700 border-amber-200' },
  HVAC:       { dot: 'bg-emerald-500', pill: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

// Parse entry which can be string (legacy) or { date, type }
function parseEntry(entry) {
  if (!entry) return null;
  if (typeof entry === 'object' && entry.date) return entry;
  return { date: entry, type: 'tentative' };
}

export default function TradeCalendarView({ quotes, selectedTrade, onClearTradeFilter }) {
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const navigate = useNavigate();

  // Build a map: dateString -> array of { quote, trade, type }
  const eventsByDate = useMemo(() => {
    const map = {};
    quotes.forEach(q => {
      const dates = q.trade_start_dates || {};
      TRADES.forEach(trade => {
        if (selectedTrade && trade !== selectedTrade) return;
        const entry = parseEntry(dates[trade]);
        if (!entry?.date) return;
        if (!map[entry.date]) map[entry.date] = [];
        map[entry.date].push({ quote: q, trade, type: entry.type || 'tentative' });
      });
    });
    return map;
  }, [quotes]);

  const days = useMemo(() => {
    const start = startOfMonth(currentMonth);
    const end = endOfMonth(currentMonth);
    return eachDayOfInterval({ start, end });
  }, [currentMonth]);

  // Leading blank days so the grid starts on the right weekday
  const leadingBlanks = getDay(startOfMonth(currentMonth));

  const [selected, setSelected] = useState(null);

  const selectedEvents = selected ? (eventsByDate[format(selected, 'yyyy-MM-dd')] || []) : [];

  return (
    <div className="bg-white border rounded-xl shadow-sm overflow-hidden">
      {/* Calendar header */}
      <div className="flex items-center justify-between px-5 py-3 border-b bg-muted/20">
        <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
          {format(currentMonth, 'MMMM yyyy')}
          {selectedTrade && (
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium border flex items-center gap-1.5 ${TRADE_COLORS[selectedTrade]?.pill || 'bg-muted text-muted-foreground border-border'}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${TRADE_COLORS[selectedTrade]?.dot || 'bg-muted-foreground'}`} />
              {selectedTrade}
              {onClearTradeFilter && (
                <button onClick={onClearTradeFilter} className="ml-0.5 opacity-70 hover:opacity-100" title="Clear trade filter">✕</button>
              )}
            </span>
          )}
        </h3>
        <div className="flex items-center gap-1">
          {/* Legend */}
          <div className="flex items-center gap-3 mr-4">
            {TRADES.map(t => (
              <span key={t} className="flex items-center gap-1 text-xs text-muted-foreground">
                <span className={`w-2 h-2 rounded-full ${TRADE_COLORS[t].dot}`} />
                {t}
              </span>
            ))}
          </div>
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setCurrentMonth(m => subMonths(m, 1))}>
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <Button size="sm" variant="ghost" className="h-7 text-xs px-2" onClick={() => setCurrentMonth(new Date())}>
            Today
          </Button>
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setCurrentMonth(m => addMonths(m, 1))}>
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Day-of-week headers */}
      <div className="grid grid-cols-7 border-b">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
          <div key={d} className="py-2 text-center text-xs font-semibold text-muted-foreground">{d}</div>
        ))}
      </div>

      {/* Calendar grid */}
      <div className="grid grid-cols-7">
        {Array.from({ length: leadingBlanks }).map((_, i) => (
          <div key={`blank-${i}`} className="min-h-[80px] border-b border-r bg-muted/10" />
        ))}
        {days.map((day, idx) => {
          const dateStr = format(day, 'yyyy-MM-dd');
          const events = eventsByDate[dateStr] || [];
          const isSelected = selected && isSameDay(day, selected);
          const today = isToday(day);
          const col = (leadingBlanks + idx) % 7;
          return (
            <div
              key={dateStr}
              onClick={() => setSelected(isSelected ? null : day)}
              className={`min-h-[80px] border-b ${col < 6 ? 'border-r' : ''} p-1.5 cursor-pointer transition-colors
                ${isSelected ? 'bg-primary/5 ring-1 ring-inset ring-primary/30' : 'hover:bg-muted/30'}
                ${!isSameMonth(day, currentMonth) ? 'opacity-40' : ''}
              `}
            >
              <div className={`text-xs font-semibold mb-1 w-6 h-6 flex items-center justify-center rounded-full
                ${today ? 'bg-primary text-primary-foreground' : 'text-foreground'}
              `}>
                {format(day, 'd')}
              </div>
              <div className="space-y-0.5">
                {events.slice(0, 3).map((ev, i) => (
                  <div
                    key={i}
                    className={`text-[10px] px-1.5 py-0.5 rounded border font-medium truncate leading-tight
                      ${ev.type === 'tentative' ? 'bg-orange-50 text-orange-700 border-orange-200 border-dashed' : 'bg-emerald-50 text-emerald-700 border-emerald-200 border-solid'}
                    `}
                    title={`${ev.trade} — ${ev.quote.customer_name} · ${ev.quote.lead_id || ev.quote.quote_number} (${ev.type})`}
                  >
                    {ev.type === 'tentative' ? '◌ ' : '● '}{ev.trade} · {ev.quote.customer_name?.split(' ').slice(-1)[0]}
                  </div>
                ))}
                {events.length > 3 && (
                  <div className="text-[10px] text-muted-foreground pl-1">+{events.length - 3} more</div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected day detail panel */}
      {selected && selectedEvents.length > 0 && (
        <div className="border-t p-4 bg-muted/10">
          <p className="text-xs font-semibold text-foreground mb-3">
            {format(selected, 'EEEE, MMMM d, yyyy')} — {selectedEvents.length} trade start{selectedEvents.length !== 1 ? 's' : ''}
          </p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {selectedEvents.map((ev, i) => (
              <div
                key={i}
                className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer hover:opacity-80 transition-opacity ${ev.type === 'tentative' ? 'bg-orange-50 text-orange-700 border-orange-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}
                onClick={() => navigate(`/quote-preview/${ev.quote.id}`)}
              >
                <span className={`mt-1 w-2.5 h-2.5 rounded-full shrink-0 ${ev.type === 'tentative' ? 'bg-orange-400' : 'bg-emerald-500'}`} />
                <div className="min-w-0">
                  <div className="text-xs font-bold flex items-center gap-1">
                    {ev.trade}
                    {ev.type === 'tentative' && (
                      <span className="text-[10px] font-normal opacity-70 italic">(tentative)</span>
                    )}
                  </div>
                  <div className="text-sm font-semibold truncate">{ev.quote.customer_name}</div>
                  <div className="text-[10px] opacity-70 truncate font-mono">Lead: {ev.quote.lead_id || ev.quote.quote_number}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {selected && selectedEvents.length === 0 && (
        <div className="border-t p-3 text-center text-xs text-muted-foreground bg-muted/10">
          No trade starts scheduled for {format(selected, 'MMMM d, yyyy')}
        </div>
      )}
    </div>
  );
}