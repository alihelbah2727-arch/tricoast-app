import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { addDays, format, parseISO, startOfDay, differenceInDays, addWeeks, subWeeks, isToday } from 'date-fns';
import { ChevronLeft, ChevronRight, ExternalLink, Search, X, Plus, Folder, ListChecks } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import GanttFilterSelect from './GanttFilterSelect';
import GanttDateFilter from './GanttDateFilter';
import GanttTradeBars, { TRADE_COLORS } from './GanttTradeBars';
import GanttAddTaskDialog from './GanttAddTaskDialog';
import AddOnTypeBadge from '@/components/quote/AddOnTypeBadge';
import { isBlockedDate } from '@/lib/canadianHolidays';
import { useAuth } from '@/lib/AuthContext';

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
        // A task with no trade is labelled with its own name (not a generic
        // "General" trade), so the bar reads as the work being done.
        const taskTrade = t.trade && t.trade !== 'General' ? t.trade : '';
        return {
          id: `${q.id}-task-${t.id}`,
          quoteId: q.id,
          quoteNumber: q.quote_number,
          customer: q.customer_name,
          address: q.customer_address,
          trade: taskTrade || t.name || 'General',
          hasTrade: !!taskTrade,
          name: t.name,
          taskId: t.task_id,
          dependsOn: t.depends_on || [],
          start,
          end,
          status: t.status,
          startDateStr: t.start_date,
          endDateStr: t.end_date,
          baselineStart: parseDate(t.baseline_start_date),
          baselineEnd: parseDate(t.baseline_end_date),
          isMilestone: !!t.is_milestone,
          // Subcontractor assigned to this task, else the trade's contractor
          // assigned on the job (scheduling hub / scope panel).
          contractor: t.assigned_contractor_name || (q.trade_contractors?.[t.trade] || ''),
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
          contractor: (q.trade_contractors?.[trade] || ''),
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

export default function GanttChart({ quotes, payment1ByQuote = {}, payment2ByQuote = {}, poOrderedByQuote = {}, contractSignedByQuote = {}, dragContractorName = '' }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canEdit = user?.role === 'admin' || user?.role === 'scheduling' || user?.role === 'project_manager';
  const [addTaskQuote, setAddTaskQuote] = useState(null);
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

  // Installers the subcontractor assigned per trade from the Scope Documents panel,
  // so a task's hover card can name the installer working it.
  const { data: scopeLinks = [] } = useQuery({
    queryKey: ['gantt-installer-scope-links', quoteIds],
    queryFn: () => base44.entities.InstallerScopeLink
      .filter({ quote_id: { $in: quoteIds } }, '-created_date', 300)
      .catch(() => []),
    enabled: quoteIds.length > 0,
    staleTime: 60000,
  });
  const installerByQuote = useMemo(() => {
    const map = {};
    scopeLinks.forEach(link => {
      if (!link.installer_name) return;
      const byTrade = (map[link.quote_id] = map[link.quote_id] || {});
      if (!byTrade[link.trade]) byTrade[link.trade] = link.installer_name; // newest link wins
    });
    return map;
  }, [scopeLinks]);

  // Gantt-local search + filters (independent of the dashboard's list filters)
  const [query, setQuery] = useState('');
  const [activeTrades, setActiveTrades] = useState(() => new Set());
  const [regionFilter, setRegionFilter] = useState('All');
  const [projectIds, setProjectIds] = useState(() => new Set());
  const [taskNames, setTaskNames] = useState(() => new Set());
  const [filterDate, setFilterDate] = useState(null);

  const availableProjects = useMemo(() => rows.map(r => ({
    value: r.quote.id,
    label: r.quote.customer_name || 'Untitled',
    sublabel: r.quote.quote_number ? `#${r.quote.quote_number}` : '',
  })), [rows]);

  const availableTasks = useMemo(() => {
    const set = new Set();
    rows.forEach(r => r.trades.forEach(t => { if (t.name) set.add(t.name); }));
    return Array.from(set).sort((a, b) => a.localeCompare(b)).map(n => ({ value: n, label: n }));
  }, [rows]);

  const availableTrades = useMemo(() => {
    const set = new Set();
    rows.forEach(r => r.trades.forEach(t => { if (t.hasTrade !== false) set.add(t.trade); }));
    return Array.from(set).sort();
  }, [rows]);

  const availableRegions = useMemo(() => {
    const set = new Set();
    quotes.forEach(q => { if (q.region) set.add(q.region); });
    return ['All', ...Array.from(set).sort()];
  }, [quotes]);

  const toggleTrade = (trade) => {
    setActiveTrades(prev => {
      const next = new Set(prev);
      if (next.has(trade)) next.delete(trade); else next.add(trade);
      return next;
    });
  };

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows
      .filter(r => {
        const matchSearch = !q ||
          r.quote.customer_name?.toLowerCase().includes(q) ||
          r.quote.quote_number?.toLowerCase().includes(q) ||
          r.quote.renovation_type?.toLowerCase().includes(q) ||
          r.quote.customer_address?.toLowerCase().includes(q);
        const matchTrade = activeTrades.size === 0 || r.trades.some(t => activeTrades.has(t.trade));
        const matchRegion = regionFilter === 'All' || r.quote.region === regionFilter;
        const matchProject = projectIds.size === 0 || projectIds.has(r.quote.id);
        return matchSearch && matchTrade && matchRegion && matchProject;
      })
      .map(r => {
        let trades = r.trades;
        if (taskNames.size > 0) trades = trades.filter(t => t.name && taskNames.has(t.name));
        if (filterDate) trades = trades.filter(t => t.start <= filterDate && t.end >= filterDate);
        return { ...r, trades };
      })
      .filter(r => r.trades.length > 0);
  }, [rows, query, activeTrades, regionFilter, projectIds, taskNames, filterDate]);

  // Jump the visible window to the filtered date so its bars are on screen.
  useEffect(() => {
    if (filterDate) setWindowStart(startOfDay(addDays(filterDate, -7)));
  }, [filterDate]);

  // Flag counts across visible (filtered) rows
  const today = startOfDay(new Date());
  const flagCounts = useMemo(() => {
    let overdue = 0, slipped = 0;
    filteredRows.forEach(r => {
      r.trades.forEach(tr => {
        if (tr.status && tr.end < today && tr.status !== 'Completed') overdue++;
        if (tr.startDateStr && (isBlockedDate(tr.startDateStr) || isBlockedDate(tr.endDateStr))) slipped++;
      });
    });
    return { overdue, slipped };
  }, [filteredRows, today]);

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

  const hasFilters = query.trim() || activeTrades.size > 0 || regionFilter !== 'All' ||
    projectIds.size > 0 || taskNames.size > 0 || !!filterDate;
  const clearFilters = () => {
    setQuery(''); setActiveTrades(new Set()); setRegionFilter('All');
    setProjectIds(new Set()); setTaskNames(new Set()); setFilterDate(null);
  };
  const visibleBarCount = filteredRows.reduce((n, r) => n + r.trades.length, 0);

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
          <div className="flex items-center gap-2">
            {flagCounts.overdue > 0 && (
              <span className="flex items-center gap-1 text-xs font-medium text-red-700 bg-red-100 px-2 py-0.5 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                {flagCounts.overdue} overdue
              </span>
            )}
            {flagCounts.slipped > 0 && (
              <span className="flex items-center gap-1 text-xs font-medium text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                {flagCounts.slipped} on weekend/holiday
              </span>
            )}
            <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setWindowStart(startOfDay(subWeeks(new Date(), 1)))}>
              Today
            </Button>
          </div>
        </div>

        {/* Search + filters */}
        <div className="flex flex-col lg:flex-row lg:items-center gap-2 mb-3">
          <div className="relative w-full lg:w-64">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search customer, quote #, reno type, address…"
              className="h-8 pl-8 pr-8 text-xs"
            />
            {query && (
              <button onClick={() => setQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <GanttFilterSelect
            label="Projects"
            icon={Folder}
            options={availableProjects}
            selected={projectIds}
            onChange={setProjectIds}
            searchPlaceholder="Search customer, quote #…"
          />
          <GanttFilterSelect
            label="Tasks"
            icon={ListChecks}
            options={availableTasks}
            selected={taskNames}
            onChange={setTaskNames}
            searchPlaceholder="Search task name…"
          />
          <GanttDateFilter value={filterDate} onChange={setFilterDate} />
          <select
            className="h-8 rounded-md border border-input bg-transparent px-2 text-xs"
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
          >
            {availableRegions.map(r => <option key={r} value={r}>{r === 'All' ? 'All Regions' : r}</option>)}
          </select>
          <div className="flex flex-wrap gap-1.5 items-center">
            <span className="text-xs text-muted-foreground">Trade:</span>
            {availableTrades.map(trade => {
              const on = activeTrades.has(trade);
              const tc = TRADE_COLORS[trade];
              return (
                <button
                  key={trade}
                  onClick={() => toggleTrade(trade)}
                  className={`px-2 py-0.5 rounded-full text-[11px] border transition-colors flex items-center gap-1.5 ${
                    on
                      ? `${tc?.bar || 'bg-primary'} text-white border-transparent`
                      : 'bg-background text-muted-foreground border-border hover:bg-muted'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${tc?.bar || 'bg-primary'}`} />
                  {trade} <span className="font-mono text-[9px] opacity-70">{tc?.tag}</span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2 lg:ml-auto">
            <span className="text-xs text-muted-foreground whitespace-nowrap">
              {filteredRows.length} / {rows.length} jobs · {visibleBarCount} tasks
            </span>
            {hasFilters && (
              <Button variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={clearFilters}>
                <X className="w-3 h-3" /> Clear
              </Button>
            )}
          </div>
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
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded border border-dashed border-slate-400 bg-slate-300/30" />
            <span className="text-muted-foreground">Baseline (Original Plan)</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rotate-45 rounded-[2px] bg-slate-600" />
            <span className="text-muted-foreground">Milestone</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-red-600 ring-2 ring-red-800" />
            <span className="text-muted-foreground">Overlap Conflict</span>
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
            {filteredRows.length === 0 ? (
              <div className="p-10 text-center text-sm text-muted-foreground">
                No tasks match your filters.
                <button onClick={clearFilters} className="ml-2 text-primary hover:underline">Clear filters</button>
              </div>
            ) : filteredRows.map(({ quote, trades }) => (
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
                  {canEdit && (
                    <Button variant="outline" size="sm" className="h-6 mt-1 text-[11px] gap-1 w-fit" onClick={() => setAddTaskQuote(quote)}>
                      <Plus className="w-3 h-3" /> Add task
                    </Button>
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

                  <GanttTradeBars
                    quote={quote}
                    trades={trades}
                    windowStart={windowStart}
                    daysVisible={DAYS_VISIBLE}
                    getBarStyle={getBarStyle}
                    rawTasks={tasksByQuote[quote.id] || []}
                    canEdit={canEdit}
                    dragContractorName={dragContractorName}
                    payment1={payment1ByQuote[quote.id]}
                    payment2={payment2ByQuote[quote.id]}
                    poOrdered={poOrderedByQuote[quote.id]}
                    contractSigned={contractSignedByQuote[quote.id]}
                    installerByTrade={installerByQuote[quote.id] || {}}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {addTaskQuote && (
          <GanttAddTaskDialog
            quote={addTaskQuote}
            nextSequence={(() => { const ts = tasksByQuote[addTaskQuote.id] || []; return ts.length ? Math.max(...ts.map(t => t.sequence || 0)) + 1 : 0; })()}
            onClose={() => setAddTaskQuote(null)}
          />
        )}
      </div>
    </div>
  );
}