import React, { useMemo, useState } from 'react';
import { Card } from '@/components/ui/card';
import { addWeeks, startOfWeek, format, isWithinInterval, endOfWeek, addDays, parseISO } from 'date-fns';
import { Droplets, Zap, Wind, Wrench, ChevronLeft, ChevronRight, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

const TRADE_CONFIG = {
  Labour:     { icon: Wrench,   color: 'bg-slate-100 text-slate-700',   bar: 'bg-slate-400',   dot: 'bg-slate-500' },
  Plumbing:   { icon: Droplets, color: 'bg-blue-50 text-blue-700',      bar: 'bg-blue-400',    dot: 'bg-blue-500' },
  Electrical: { icon: Zap,      color: 'bg-amber-50 text-amber-700',    bar: 'bg-amber-400',   dot: 'bg-amber-500' },
  HVAC:       { icon: Wind,     color: 'bg-emerald-50 text-emerald-700', bar: 'bg-emerald-400', dot: 'bg-emerald-500' },
};

// High-load threshold (jobs per trade per week)
const BUSY_THRESHOLD = 3;
const MAX_DISPLAY = 6; // weeks to show

function parseEntry(entry) {
  if (!entry) return null;
  if (typeof entry === 'object' && entry.date) return entry;
  return { date: entry, type: 'tentative' };
}

export default function CapacityPlanningDashboard({ quotes }) {
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedCell, setSelectedCell] = useState(null); // { weekIdx, trade }

  const soldQuotes = useMemo(() =>
    quotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full'),
    [quotes]
  );

  // Build week buckets starting from current week + offset
  const weeks = useMemo(() => {
    const base = startOfWeek(addWeeks(new Date(), weekOffset), { weekStartsOn: 1 });
    return Array.from({ length: MAX_DISPLAY }, (_, i) => {
      const start = addWeeks(base, i);
      const end   = endOfWeek(start, { weekStartsOn: 1 });
      return { start, end, label: format(start, 'MMM d') };
    });
  }, [weekOffset]);

  // For each week × trade, collect matching quotes
  const grid = useMemo(() => {
    return weeks.map(week => {
      const byTrade = {};
      TRADES.forEach(trade => {
        byTrade[trade] = soldQuotes.filter(q => {
          const entry = parseEntry(q.trade_start_dates?.[trade]);
          if (!entry?.date) return false;
          const d = parseISO(entry.date);
          return isWithinInterval(d, { start: week.start, end: week.end });
        });
      });
      return byTrade;
    });
  }, [weeks, soldQuotes]);

  // Summary stats per trade across all shown weeks
  const tradeTotals = useMemo(() => {
    return TRADES.map(trade => ({
      trade,
      total: grid.reduce((sum, w) => sum + w[trade].length, 0),
      peakWeek: Math.max(...grid.map(w => w[trade].length)),
    }));
  }, [grid]);

  const maxJobs = useMemo(() =>
    Math.max(1, ...grid.flatMap(w => TRADES.map(t => w[t].length))),
    [grid]
  );

  const selectedJobs = selectedCell
    ? grid[selectedCell.weekIdx]?.[selectedCell.trade] || []
    : [];

  return (
    <div className="space-y-4">
      {/* Trade summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {tradeTotals.map(({ trade, total, peakWeek }) => {
          const cfg = TRADE_CONFIG[trade];
          const Icon = cfg.icon;
          return (
            <Card key={trade} className={`p-4 flex items-center gap-3 ${cfg.color} border-0`}>
              <Icon className="w-5 h-5 shrink-0" />
              <div>
                <p className="text-xs font-medium opacity-70">{trade}</p>
                <p className="text-xl font-bold leading-none">{total}</p>
                <p className="text-xs opacity-60 mt-0.5">peak {peakWeek}/wk</p>
              </div>
              {peakWeek >= BUSY_THRESHOLD && (
                <AlertTriangle className="w-4 h-4 ml-auto opacity-60 text-amber-600 shrink-0" title="High load week" />
              )}
            </Card>
          );
        })}
      </div>

      {/* Heat-map grid */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b bg-muted/20">
          <h3 className="text-sm font-semibold">Trade Utilization by Week</h3>
          <div className="flex items-center gap-1">
            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setWeekOffset(o => o - 1)}>
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <Button size="sm" variant="ghost" className="h-7 text-xs px-2" onClick={() => setWeekOffset(0)}>
              This Week
            </Button>
            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setWeekOffset(o => o + 1)}>
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b">
                <th className="text-left px-4 py-2 text-muted-foreground font-medium w-28">Trade</th>
                {weeks.map((w, i) => (
                  <th key={i} className="text-center px-2 py-2 text-muted-foreground font-medium min-w-[90px]">
                    <div>{w.label}</div>
                    <div className="text-[10px] font-normal opacity-60">{format(w.end, 'MMM d')}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {TRADES.map(trade => {
                const cfg = TRADE_CONFIG[trade];
                const Icon = cfg.icon;
                return (
                  <tr key={trade} className="border-b last:border-0 hover:bg-muted/10">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full ${cfg.dot}`} />
                        <span className="font-medium">{trade}</span>
                      </div>
                    </td>
                    {weeks.map((_, wIdx) => {
                      const jobs = grid[wIdx]?.[trade] || [];
                      const count = jobs.length;
                      const isHigh = count >= BUSY_THRESHOLD;
                      const isSel = selectedCell?.weekIdx === wIdx && selectedCell?.trade === trade;
                      const pct = Math.round((count / maxJobs) * 100);

                      return (
                        <td
                          key={wIdx}
                          className={`px-2 py-2 text-center cursor-pointer transition-colors ${isSel ? 'bg-primary/10' : 'hover:bg-muted/30'}`}
                          onClick={() => setSelectedCell(isSel ? null : { weekIdx: wIdx, trade })}
                        >
                          {count === 0 ? (
                            <span className="text-muted-foreground/30">—</span>
                          ) : (
                            <div className="flex flex-col items-center gap-1">
                              <span className={`font-bold text-sm ${isHigh ? 'text-amber-600' : 'text-foreground'}`}>
                                {count}
                              </span>
                              <div className="w-full bg-muted rounded-full h-1.5">
                                <div
                                  className={`h-1.5 rounded-full transition-all ${isHigh ? 'bg-amber-400' : cfg.bar}`}
                                  style={{ width: `${Math.max(pct, 15)}%` }}
                                />
                              </div>
                              {isHigh && <AlertTriangle className="w-3 h-3 text-amber-500" />}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Legend */}
        <div className="px-4 py-2 border-t bg-muted/10 flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-amber-400" /> High load (≥{BUSY_THRESHOLD} jobs)</span>
          <span>Click a cell to see jobs</span>
        </div>
      </Card>

      {/* Selected cell drill-down */}
      {selectedCell && selectedJobs.length > 0 && (
        <Card className="p-4">
          <p className="text-xs font-semibold text-foreground mb-3">
            {selectedCell.trade} · Week of {weeks[selectedCell.weekIdx]?.label} — {selectedJobs.length} job{selectedJobs.length !== 1 ? 's' : ''}
          </p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {selectedJobs.map(q => {
              const entry = parseEntry(q.trade_start_dates?.[selectedCell.trade]);
              const isTentative = entry?.type === 'tentative';
              return (
                <div key={q.id} className="flex items-start gap-2.5 p-3 rounded-lg border bg-muted/20">
                  <span className={`mt-1 w-2 h-2 rounded-full shrink-0 ${TRADE_CONFIG[selectedCell.trade].dot}`} />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">{q.customer_name}</p>
                    <p className="text-[10px] text-muted-foreground">{q.quote_number} · {q.renovation_type}</p>
                    <p className="text-[10px] text-muted-foreground">{q.region}{q.district ? ` · ${q.district}` : ''}</p>
                    {entry?.date && (
                      <p className={`text-[10px] mt-0.5 font-medium ${isTentative ? 'text-amber-600 italic' : 'text-emerald-700'}`}>
                        {isTentative ? '~' : ''}{entry.date}
                        {isTentative ? ' (tentative)' : ' (confirmed)'}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}