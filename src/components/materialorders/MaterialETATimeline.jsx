import { useMemo, useState } from 'react';
import { format, isToday, isPast, isFuture, parseISO, startOfDay, differenceInCalendarDays } from 'date-fns';
import { Package, ChevronDown, ChevronUp, AlertTriangle, Clock, CheckCircle } from 'lucide-react';

export default function MaterialETATimeline({ materials, quotes }) {
  const [collapsed, setCollapsed] = useState(true);

  // Build a quote lookup by id
  const quoteById = useMemo(() => {
    const map = {};
    quotes.forEach(q => { map[q.id] = q; });
    return map;
  }, [quotes]);

  // Group online items with ETAs by date
  const grouped = useMemo(() => {
    const map = {};
    materials.forEach(m => {
      if (m.source !== 'Online' || !m.eta) return;
      const key = m.eta.split('T')[0]; // normalize to date string
      if (!map[key]) map[key] = [];
      map[key].push(m);
    });
    // Sort dates ascending
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
  }, [materials]);

  const overdueCount = useMemo(() =>
    grouped.filter(([d]) => isPast(parseISO(d)) && !isToday(parseISO(d))).length,
    [grouped]
  );

  const todayCount = useMemo(() =>
    grouped.filter(([d]) => isToday(parseISO(d))).reduce((s, [, items]) => s + items.length, 0),
    [grouped]
  );

  if (grouped.length === 0) return null;

  return (
    <div className="mb-6 border rounded-lg bg-card overflow-hidden">
      <button
        className="flex items-center justify-between w-full px-4 py-3 text-left hover:bg-muted/20 transition-colors"
        onClick={() => setCollapsed(c => !c)}
      >
        <div className="flex items-center gap-2.5">
          <Clock className="w-4 h-4 text-primary" />
          <span className="text-sm font-semibold">Online Materials ETA Timeline</span>
          <span className="text-xs text-muted-foreground">{grouped.length} date{grouped.length !== 1 ? 's' : ''}</span>
          {overdueCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              <AlertTriangle className="w-3 h-3" /> {overdueCount} overdue
            </span>
          )}
          {todayCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-xs font-medium text-amber-700">
              {todayCount} arriving today
            </span>
          )}
        </div>
        {collapsed ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronUp className="w-4 h-4 text-muted-foreground" />}
      </button>

      {!collapsed && (
        <div className="border-t overflow-x-auto">
          <div className="flex gap-0 min-w-max">
            {grouped.map(([dateStr, items]) => {
              const date = parseISO(dateStr);
              const today = startOfDay(new Date());
              const overdue = isPast(date) && !isToday(date);
              const arriving = isToday(date);
              const daysOut = differenceInCalendarDays(date, today);

              let headerBg = 'bg-muted/30';
              let headerText = 'text-foreground';
              let dotColor = 'bg-slate-400';
              if (overdue) { headerBg = 'bg-red-50'; headerText = 'text-red-700'; dotColor = 'bg-red-500'; }
              else if (arriving) { headerBg = 'bg-amber-50'; headerText = 'text-amber-700'; dotColor = 'bg-amber-500'; }
              else if (daysOut <= 3) { headerBg = 'bg-blue-50'; headerText = 'text-blue-700'; dotColor = 'bg-blue-500'; }
              else { headerBg = 'bg-emerald-50/50'; headerText = 'text-emerald-700'; dotColor = 'bg-emerald-500'; }

              return (
                <div key={dateStr} className="border-r last:border-r-0 min-w-[180px] max-w-[220px]">
                  {/* Date header */}
                  <div className={`px-3 py-2 ${headerBg} border-b`}>
                    <div className={`flex items-center gap-1.5 ${headerText}`}>
                      <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
                      <span className="text-xs font-semibold">{format(date, 'EEE, MMM d')}</span>
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5 pl-3.5">
                      {overdue ? `${Math.abs(daysOut)}d overdue` : arriving ? 'Today' : `In ${daysOut} day${daysOut !== 1 ? 's' : ''}`}
                    </div>
                  </div>
                  {/* Items */}
                  <div className="px-3 py-2 space-y-2 max-h-52 overflow-y-auto">
                    {items.map((m, i) => {
                      const quote = quoteById[m.quote_id];
                      return (
                        <div key={i} className="text-xs">
                          <div className="font-medium text-foreground leading-snug">{m.material}</div>
                          {m.sku && <div className="text-muted-foreground font-mono">{m.sku}</div>}
                          <div className="flex items-center gap-1 mt-0.5">
                            <span className="text-muted-foreground">×{m.quantity || 1}</span>
                            {m.online_order_status && m.online_order_status !== 'N/A' && (
                              <span className={`px-1.5 py-px rounded text-[10px] font-medium ${
                                m.online_order_status === 'Delivered' ? 'bg-emerald-100 text-emerald-700' :
                                m.online_order_status === 'Shipped' ? 'bg-blue-100 text-blue-700' :
                                'bg-amber-100 text-amber-700'
                              }`}>{m.online_order_status}</span>
                            )}
                          </div>
                          {quote && (
                            <div className="text-muted-foreground truncate">{quote.customer_name} · {quote.quote_number}</div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {/* Footer count */}
                  <div className="px-3 py-1.5 border-t bg-muted/10 flex items-center gap-1">
                    <Package className="w-3 h-3 text-muted-foreground" />
                    <span className="text-xs text-muted-foreground">{items.length} item{items.length !== 1 ? 's' : ''}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}