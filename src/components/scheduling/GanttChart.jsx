import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { addDays, format, parseISO, startOfDay, differenceInDays, addWeeks, subWeeks, isToday } from 'date-fns';
import { ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import GanttJobPopover from './GanttJobPopover';
import GanttDependencies from './GanttDependencies';
import AddOnTypeBadge from '@/components/quote/AddOnTypeBadge';

const TRADE_COLORS = {
  Labour:     { bar: 'bg-red-400',    label: 'text-red-700',    light: 'bg-red-50'    },
  Plumbing:   { bar: 'bg-violet-400', label: 'text-violet-700', light: 'bg-violet-50' },
  Electrical: { bar: 'bg-orange-400', label: 'text-orange-700', light: 'bg-orange-50' },
  HVAC:       { bar: 'bg-emerald-400',label: 'text-emerald-700',light: 'bg-emerald-50'},
  General:    { bar: 'bg-emerald-400',label: 'text-emerald-700',light: 'bg-emerald-50'},
  Tile:       { bar: 'bg-rose-400',   label: 'text-rose-700',   light: 'bg-rose-50'   },
  Carpentry:  { bar: 'bg-amber-400',  label: 'text-amber-700',  light: 'bg-amber-50'  },
};

const DEFAULT_DURATION_DAYS = 3; // assumed job length when no end date
const DAYS_VISIBLE = 28; // 4 weeks visible at once

function parseDate(val) {
  if (!val) return null;
  const s = typeof val === 'object' ? (val.date || val.confirmed) : val;
  if (!s) return null;
  try { return startOfDay(parseISO(s.slice(0, 10))); } catch { return null; }
}

function buildRows(quotes, tasksByQuote = {}) {
  const rows = [];
  quotes.forEach(q => {
    const taskList = tasksByQuote[q.id] || [];
    let projectRows;
    if (taskList.length > 0) {
      projectRows = taskList.map(t => {
        const start = parseDate(t.start_date);
        if (!start) return null;
        const end = parseDate(t.end_date) || addDays(start, (t.duration_days || 1) - 1);
        return {
          id: `${q.id}-task-${t.id}`,
          quoteId: q.id,
          quoteNumber: q.quote_number,
          customer: q.customer_name,
          address: q.customer_address,
          trade: t.trade || 'General',
          name: t.name,
          taskId: t.task_id,
          dependsOn: t.depends_on || [],
          start,
          end,
        };
      }).filter(Boolean);
    } else {
      const trades = q.trade_start_dates && typeof q.trade_start_dates === 'object'
        ? Object.entries(q.trade_start_dates)
        : [];
      projectRows = trades.map(([trade, dateVal]) => {
        const start = parseDate(dateVal);
        if (!start) return null;
        return {
          id: `${q.id}-${trade}`,
          quoteId: q.id,
          quoteNumber: q.quote_number,
          customer: q.customer_name,
          address: q.customer_address,
          trade,
          start,
          end: addDays(start, DEFAULT_DURATION_DAYS - 1),
        };
      }).filter(Boolean);
    }

    if (projectRows.length > 0) {
      rows.push({ quote: q, trades: projectRows });
    }
  });

  // Sort by earliest trade start date
  rows.sort((a, b) => {
    const aMin = Math.min(...a.trades.map(t => t.start.getTime()));
    const bMin = Math.min(...b.trades.map(t => t.start.getTime()));
    return aMin - bMin;
  });

  return rows;
}

export default function GanttChart({ quotes, payment1ByQuote = {}, payment2ByQuote = {}, poOrderedByQuote = {}, contractSignedByQuote = {} }) {
  const navigate = useNavigate();
  const [windowStart, setWindowStart] = useState(() => {
    // Anchor to the earliest trade start date among all quotes, or 1 week ago
    let earliest = null;
    quotes.forEach(q => {
      if (!q.trade_start_dates) return;
      Object.values(q.trade_start_dates).forEach(val => {
        const d = parseDate(val);
        if (d && (!earliest || d < earliest)) earliest = d;
      });
    });
    return earliest ? startOfDay(earliest) : startOfDay(subWeeks(new Date(), 1));
  });

  const windowEnd = addDays(windowStart, DAYS_VISIBLE - 1);
  const days = Array.from({ length: DAYS_VISIBLE }, (_, i) => addDays(windowStart, i));

  const quoteIds = useMemo(() => quotes.map(q => q.id), [quotes]);
  const { data: scheduleTasks = [] } = useQuery({
    queryKey: ['gantt-schedule-tasks', quoteIds],
    queryFn: () => base44.entities.ScheduleTask.filter({ quote_id: { $in: quoteIds } }, 'sequence', 2000),
    enabled: quoteIds.length > 0,
    staleTime: 60000,
  });
  const tasksByQuote = useMemo(() => {
    const map = {};
    scheduleTasks.forEach(t => { (map[t.quote_id] = map[t.quote_id] || []).push(t); });
    return map;
  }, [scheduleTasks]);
  const rows = useMemo(() => buildRows(quotes, tasksByQuote), [quotes, tasksByQuote]);

  // Re-anchor the visible window to the earliest bar (incl. generated tasks) once on load
  const anchoredRef = useRef(false);
  useEffect(() => {
    if (anchoredRef.current) return;
    const allStarts = rows.flatMap(r => r.trades.map(t => t.start.getTime()));
    if (allStarts.length === 0) return;
    const earliest = new Date(Math.min(...allStarts));
    if (earliest < windowStart || earliest > addDays(windowStart, DAYS_VISIBLE - 1)) {
      setWindowStart(startOfDay(earliest));
    }
    anchoredRef.current = true;
  }, [rows]);

  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
        <p className="text-sm font-medium">No projects with scheduled trade dates found.</p>
        <p className="text-xs mt-1">Set trade start dates on Sold quotes to see them here.</p>
      </div>
    );
  }

  const getBarStyle = (start, end) => {
    const startOffset = differenceInDays(start, windowStart);
    const endOffset = differenceInDays(end, windowStart);

    // Clamp to visible window
    const clampedStart = Math.max(0, startOffset);
    const clampedEnd = Math.min(DAYS_VISIBLE - 1, endOffset);

    if (clampedEnd < 0 || clampedStart >= DAYS_VISIBLE) return null; // fully outside window

    const left = (clampedStart / DAYS_VISIBLE) * 100;
    const width = ((clampedEnd - clampedStart + 1) / DAYS_VISIBLE) * 100;

    return { left: `${left}%`, width: `${width}%` };
  };

  const todayOffset = differenceInDays(startOfDay(new Date()), windowStart);
  const todayVisible = todayOffset >= 0 && todayOffset < DAYS_VISIBLE;
  const todayLeft = (todayOffset / DAYS_VISIBLE) * 100;

  // Group days by week for header
  const weeks = [];
  for (let i = 0; i < DAYS_VISIBLE; i += 7) {
    weeks.push({ label: format(days[i], 'MMM d'), span: Math.min(7, DAYS_VISIBLE - i) });
  }

  return (
    <div className="overflow-x-auto">
      <div style={{ minWidth: 700 }}>
        {/* Navigation */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setWindowStart(d => subWeeks(d, 1))}>
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-sm font-medium px-2">
              {format(windowStart, 'MMM d')} – {format(windowEnd, 'MMM d, yyyy')}
            </span>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setWindowStart(d => addWeeks(d, 1))}>
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
          <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setWindowStart(startOfDay(subWeeks(new Date(), 1)))}>
            Today
          </Button>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap gap-3 mb-3 text-xs">
          {Object.entries(TRADE_COLORS).map(([trade, c]) => (
            <span key={trade} className="flex items-center gap-1.5">
              <span className={`w-3 h-3 rounded ${c.bar}`} />
              <span className="text-muted-foreground">{trade}</span>
            </span>
          ))}
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-green-500" />
            <span className="text-muted-foreground">Payment 1 Collected</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-emerald-700" />
            <span className="text-muted-foreground">Payment 2 Collected</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-slate-500" />
            <span className="text-muted-foreground">PO Ordered</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-violet-500" />
            <span className="text-muted-foreground">Contract Signed</span>
          </span>
        </div>

        {/* Table */}
        <div className="border rounded-lg overflow-hidden">
          {/* Header — row labels + day grid */}
          <div className="flex bg-muted/60 border-b">
            {/* Project label column */}
            <div className="w-56 shrink-0 border-r px-3 py-2 text-xs font-semibold text-muted-foreground">Project</div>
            {/* Week headers */}
            <div className="flex-1 relative">
              <div className="flex">
                {weeks.map((wk, i) => (
                  <div
                    key={i}
                    className="border-r last:border-r-0 py-1 px-2 text-xs font-semibold text-muted-foreground"
                    style={{ width: `${(wk.span / DAYS_VISIBLE) * 100}%` }}
                  >
                    {wk.label}
                  </div>
                ))}
              </div>
              {/* Day sub-header */}
              <div className="flex border-t">
                {days.map((d, i) => (
                  <div
                    key={i}
                    className={`flex-1 text-center text-[9px] py-0.5 border-r last:border-r-0 font-medium
                      ${isToday(d) ? 'bg-primary/10 text-primary' : 'text-muted-foreground/60'}
                    `}
                  >
                    {format(d, 'd')}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Rows */}
          <div className="divide-y">
            {rows.map(({ quote, trades }) => (
              <div key={quote.id} className="flex hover:bg-muted/20 transition-colors group">
                {/* Project label */}
                <div className="w-56 shrink-0 border-r px-3 py-2 flex flex-col justify-center gap-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold truncate">{quote.customer_name}</span>
                    <AddOnTypeBadge quote={quote} />
                    <button
                      onClick={() => navigate(`/quote/${quote.id}`)}
                      className="shrink-0 opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-primary"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                  {quote.quote_number && (
                    <span className="text-[10px] text-muted-foreground font-mono">#{quote.quote_number}</span>
                  )}
                  {quote.renovation_type && (
                    <span className="text-[10px] text-muted-foreground truncate">{quote.renovation_type}</span>
                  )}
                </div>

                {/* Gantt bars area */}
                <div className="flex-1 relative py-2" style={{ minHeight: 52 }}>
                  {/* Vertical day gridlines */}
                  <div className="absolute inset-0 flex pointer-events-none">
                    {days.map((d, i) => (
                      <div
                        key={i}
                        className={`flex-1 border-r last:border-r-0 ${isToday(d) ? 'bg-primary/5' : ''}`}
                      />
                    ))}
                  </div>

                  {/* Today marker */}
                  {todayVisible && (
                    <div
                      className="absolute top-0 bottom-0 w-px bg-primary/50 z-10 pointer-events-none"
                      style={{ left: `${todayLeft}%` }}
                    />
                  )}

                  {/* Trade bars */}
                  <div className="relative space-y-1 px-0.5">
                    <GanttDependencies trades={trades} windowStart={windowStart} daysVisible={DAYS_VISIBLE} />
                    {trades.map(tr => {
                      const style = getBarStyle(tr.start, tr.end);
                      if (!style) return null;
                      const colors = TRADE_COLORS[tr.trade] || TRADE_COLORS.General;
                      return (
                        <div key={tr.id} className="relative h-5">
                          <GanttJobPopover
                            quote={quote}
                            trade={tr.trade}
                            tradeStart={tr.start}
                            tradeEnd={tr.end}
                            barStyle={style}
                            barClass={colors.bar}
                          >
                            {tr.name || tr.trade}
                          </GanttJobPopover>
                        </div>
                      );
                    })}
                    {/* Payment 1 marker */}
                    {(() => {
                      const p1Date = parseDate(payment1ByQuote[quote.id]);
                      if (!p1Date) return null;
                      const p1Style = getBarStyle(p1Date, p1Date);
                      if (!p1Style) return null;
                      return (
                        <div className="relative h-5">
                          <div
                            className="absolute top-0 h-full rounded flex items-center px-1.5 text-white text-[10px] font-semibold truncate shadow-sm bg-green-500"
                            style={{ ...p1Style, minWidth: 80 }}
                            title={`Payment 1 Collected: ${format(p1Date, 'MMM d, yyyy')}`}
                          >
                            💰 Pmt 1 · {format(p1Date, 'MMM d')}
                          </div>
                        </div>
                      );
                    })()}
                    {/* Payment 2 marker */}
                    {(() => {
                      const p2Date = parseDate(payment2ByQuote[quote.id]);
                      if (!p2Date) return null;
                      const p2Style = getBarStyle(p2Date, p2Date);
                      if (!p2Style) return null;
                      return (
                        <div className="relative h-5">
                          <div
                            className="absolute top-0 h-full rounded flex items-center px-1.5 text-white text-[10px] font-semibold truncate shadow-sm bg-emerald-700"
                            style={{ ...p2Style, minWidth: 80 }}
                            title={`Payment 2 Collected: ${format(p2Date, 'MMM d, yyyy')}`}
                          >
                            💰 Pmt 2 · {format(p2Date, 'MMM d')}
                          </div>
                        </div>
                      );
                    })()}
                    {/* PO Ordered marker */}
                    {(() => {
                      const poDate = parseDate(poOrderedByQuote[quote.id]);
                      if (!poDate) return null;
                      const poStyle = getBarStyle(poDate, poDate);
                      if (!poStyle) return null;
                      return (
                        <div className="relative h-5">
                          <div
                            className="absolute top-0 h-full rounded flex items-center px-1.5 text-white text-[10px] font-semibold truncate shadow-sm bg-slate-500"
                            style={{ ...poStyle, minWidth: 80 }}
                            title={`Materials PO Ordered: ${format(poDate, 'MMM d, yyyy')}`}
                          >
                            📦 PO · {format(poDate, 'MMM d')}
                          </div>
                        </div>
                      );
                    })()}
                    {/* Contract Signed marker */}
                    {(() => {
                      const csDate = parseDate(contractSignedByQuote[quote.id]);
                      if (!csDate) return null;
                      const csStyle = getBarStyle(csDate, csDate);
                      if (!csStyle) return null;
                      return (
                        <div className="relative h-5">
                          <div
                            className="absolute top-0 h-full rounded flex items-center px-1.5 text-white text-[10px] font-semibold truncate shadow-sm bg-violet-500"
                            style={{ ...csStyle, minWidth: 100 }}
                            title={`Contract Signed: ${format(csDate, 'MMM d, yyyy')}`}
                          >
                            ✍️ Signed · {format(csDate, 'MMM d')}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}