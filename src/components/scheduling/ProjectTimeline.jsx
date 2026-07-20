import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { format, differenceInDays, parseISO, isValid } from 'date-fns';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { CalendarDays, Search, CheckCircle2, Clock, AlertTriangle, Wrench, Zap, Droplets, Wind, User } from 'lucide-react';

const MILESTONE_CONFIG = [
  { key: 'contract_signed',   label: 'Contract',   color: '#6366f1', getDate: (q) => q.customer_signature_date },
  { key: 'p1_verified',       label: 'P1 Paid',    color: '#0ea5e9', getDate: (q, extra) => extra?.p1Date },
  { key: 'job_start',         label: 'Job Start',  color: '#10b981', getDate: (q) => q.job_start_date },
  { key: 'labour_start',      label: 'Labour',     color: '#f59e0b', getDate: (q) => q.trade_start_dates?.Labour },
  { key: 'plumbing_start',    label: 'Plumbing',   color: '#3b82f6', getDate: (q) => q.trade_start_dates?.Plumbing },
  { key: 'electrical_start',  label: 'Electrical', color: '#eab308', getDate: (q) => q.trade_start_dates?.Electrical },
  { key: 'hvac_start',        label: 'HVAC',       color: '#14b8a6', getDate: (q) => q.trade_start_dates?.HVAC },
];

function parseDateSafe(val) {
  if (!val) return null;
  try {
    const d = new Date(val);
    return isValid(d) ? d : null;
  } catch { return null; }
}

function MilestoneDot({ label, color, date, isToday, isPast, isFuture }) {
  return (
    <div className="flex flex-col items-center gap-1 relative group">
      <div
        className={`w-3 h-3 rounded-full border-2 transition-transform group-hover:scale-125 ${isPast ? 'opacity-100' : isFuture ? 'opacity-40' : 'ring-2 ring-offset-1'}`}
        style={{ backgroundColor: isPast || !isFuture ? color : 'white', borderColor: color, boxShadow: isToday ? `0 0 0 3px ${color}40` : undefined }}
        title={`${label}: ${date ? format(date, 'MMM d, yyyy') : 'Not set'}`}
      />
      <span className="text-[9px] font-medium text-muted-foreground truncate max-w-[48px] text-center leading-tight">{label}</span>
      {date && (
        <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 bg-foreground text-background text-xs px-2 py-1 rounded whitespace-nowrap pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity z-10 shadow-lg">
          {label}: {format(date, 'MMM d, yyyy')}
        </div>
      )}
    </div>
  );
}

function ProjectRow({ quote, p1Date }) {
  const today = new Date();
  const milestones = MILESTONE_CONFIG.map(m => ({
    ...m,
    date: parseDateSafe(m.getDate(quote, { p1Date })),
  })).filter(m => m.date);

  const allDates = milestones.map(m => m.date).filter(Boolean);
  const minDate = allDates.length > 0 ? new Date(Math.min(...allDates.map(d => d.getTime()))) : null;
  const maxDate = allDates.length > 0 ? new Date(Math.max(...allDates.map(d => d.getTime()))) : null;

  // Extend range a bit for visual padding
  const rangeStart = minDate ? new Date(minDate.getTime() - 7 * 86400000) : new Date(today.getTime() - 14 * 86400000);
  const rangeEnd = maxDate ? new Date(maxDate.getTime() + 7 * 86400000) : new Date(today.getTime() + 30 * 86400000);
  const totalDays = Math.max(differenceInDays(rangeEnd, rangeStart), 1);

  const getPercent = (date) => {
    const days = differenceInDays(date, rangeStart);
    return Math.min(100, Math.max(0, (days / totalDays) * 100));
  };

  const todayPct = getPercent(today);
  const hasMilestones = milestones.length > 0;
  const nextMilestone = milestones.filter(m => m.date > today).sort((a, b) => a.date - b.date)[0];
  const daysToNext = nextMilestone ? differenceInDays(nextMilestone.date, today) : null;

  const pmName = quote.project_manager_name || quote.project_manager_email;
  const tradeDates = quote.trade_start_dates || {};
  const tradeCount = Object.values(tradeDates).filter(Boolean).length;

  return (
    <div className="border rounded-lg bg-card p-4 hover:shadow-sm transition-shadow">
      <div className="flex items-start justify-between gap-4 mb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Link to={`/quote/${quote.id}`} className="font-semibold text-sm hover:text-primary transition-colors truncate">{quote.customer_name}</Link>
            <span className="text-xs font-mono text-muted-foreground shrink-0">{quote.quote_number}</span>
            {quote.renovation_type && <span className="text-xs bg-muted px-2 py-0.5 rounded shrink-0">{quote.renovation_type}</span>}
          </div>
          <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground flex-wrap">
            {quote.customer_address && <span className="truncate max-w-[200px]">{quote.customer_address}</span>}
            {pmName && <span className="flex items-center gap-1"><User className="w-3 h-3" />{pmName}</span>}
            {tradeCount > 0 && <span className="flex items-center gap-1 text-emerald-600"><CheckCircle2 className="w-3 h-3" />{tradeCount} trade{tradeCount !== 1 ? 's' : ''} scheduled</span>}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {daysToNext !== null && daysToNext <= 3 && daysToNext >= 0 && (
            <span className="flex items-center gap-1 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2 py-1 rounded-full">
              <AlertTriangle className="w-3 h-3" />{daysToNext === 0 ? 'Today' : `${daysToNext}d`}: {nextMilestone.label}
            </span>
          )}
          {daysToNext !== null && daysToNext > 3 && daysToNext <= 14 && (
            <span className="flex items-center gap-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 px-2 py-1 rounded-full">
              <Clock className="w-3 h-3" />{daysToNext}d: {nextMilestone.label}
            </span>
          )}
        </div>
      </div>

      {hasMilestones ? (
        <div className="relative">
          {/* Timeline bar */}
          <div className="relative h-2 bg-muted rounded-full mx-6 mb-6">
            {/* Progress fill up to today */}
            <div
              className="absolute left-0 top-0 h-full bg-primary/30 rounded-full"
              style={{ width: `${Math.min(todayPct, 100)}%` }}
            />
            {/* Today marker */}
            <div
              className="absolute top-1/2 -translate-y-1/2 w-0.5 h-4 bg-primary rounded-full z-10"
              style={{ left: `${todayPct}%` }}
              title="Today"
            />
            {/* Milestone markers */}
            {milestones.map(m => {
              const pct = getPercent(m.date);
              const isPast = m.date <= today;
              return (
                <div
                  key={m.key}
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 group cursor-default"
                  style={{ left: `${pct}%` }}
                >
                  <div
                    className={`w-3.5 h-3.5 rounded-full border-2 transition-transform group-hover:scale-125 ${isPast ? 'opacity-100' : 'opacity-50'}`}
                    style={{ backgroundColor: isPast ? m.color : 'white', borderColor: m.color }}
                  />
                  {/* Tooltip */}
                  <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 bg-foreground text-background text-xs px-2 py-1 rounded whitespace-nowrap pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity z-20 shadow-lg">
                    {m.label}: {format(m.date, 'MMM d, yyyy')}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Date labels below */}
          <div className="flex items-start justify-between px-0 mt-1">
            {milestones.slice(0, 6).map((m, i) => {
              const pct = getPercent(m.date);
              const isPast = m.date <= today;
              return (
                <div key={m.key} className="flex flex-col items-center" style={{ width: `${100 / Math.min(milestones.length, 6)}%` }}>
                  <span className="text-[10px] font-semibold" style={{ color: m.color, opacity: isPast ? 1 : 0.5 }}>{m.label}</span>
                  <span className="text-[9px] text-muted-foreground">{format(m.date, 'MMM d')}</span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="h-8 flex items-center">
          <div className="flex-1 h-1.5 bg-muted rounded-full relative">
            <div className="absolute top-1/2 -translate-y-1/2 w-0.5 h-3 bg-muted-foreground/30 rounded-full" style={{ left: `${todayPct}%` }} />
          </div>
          <span className="text-xs text-muted-foreground ml-3">No milestones set</span>
        </div>
      )}
    </div>
  );
}

export default function ProjectTimeline({ quotes = [], payment1ByQuote = {} }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('upcoming'); // upcoming | all | overdue

  const today = new Date();

  const enrichedQuotes = useMemo(() => {
    return quotes.map(q => {
      const p1Date = payment1ByQuote[q.id] ? parseDateSafe(payment1ByQuote[q.id]) : null;
      const milestones = MILESTONE_CONFIG.map(m => ({
        ...m,
        date: parseDateSafe(m.getDate(q, { p1Date })),
      })).filter(m => m.date);

      const futureDates = milestones.filter(m => m.date >= today).map(m => m.date);
      const nextDate = futureDates.length > 0 ? new Date(Math.min(...futureDates.map(d => d.getTime()))) : null;
      const daysToNext = nextDate ? differenceInDays(nextDate, today) : null;

      return { ...q, _p1Date: p1Date, _milestones: milestones, _nextDate: nextDate, _daysToNext: daysToNext };
    });
  }, [quotes, payment1ByQuote]);

  const filtered = useMemo(() => {
    return enrichedQuotes.filter(q => {
      const matchSearch = !search ||
        q.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
        q.quote_number?.toLowerCase().includes(search.toLowerCase());

      if (filter === 'upcoming') {
        return matchSearch && q._daysToNext !== null && q._daysToNext <= 30;
      }
      if (filter === 'overdue') {
        // Has job start in the past with no completion
        const jobStart = parseDateSafe(q.job_start_date);
        return matchSearch && jobStart && jobStart < today && q.status !== 'Sold Paid in Full';
      }
      return matchSearch;
    }).sort((a, b) => {
      if (a._daysToNext === null && b._daysToNext === null) return 0;
      if (a._daysToNext === null) return 1;
      if (b._daysToNext === null) return -1;
      return a._daysToNext - b._daysToNext;
    });
  }, [enrichedQuotes, search, filter]);

  const upcomingCount = enrichedQuotes.filter(q => q._daysToNext !== null && q._daysToNext <= 30).length;
  const overdueCount = enrichedQuotes.filter(q => {
    const jobStart = parseDateSafe(q.job_start_date);
    return jobStart && jobStart < today && q.status !== 'Sold Paid in Full';
  }).length;

  return (
    <div>
      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 mb-5 p-3 bg-muted/30 rounded-lg border">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mr-1">Milestones:</span>
        {MILESTONE_CONFIG.map(m => (
          <div key={m.key} className="flex items-center gap-1.5">
            <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: m.color }} />
            <span className="text-xs text-muted-foreground">{m.label}</span>
          </div>
        ))}
        <div className="flex items-center gap-1.5 ml-2 pl-2 border-l">
          <div className="w-0.5 h-3 bg-primary rounded-full" />
          <span className="text-xs text-muted-foreground">Today</span>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 mb-5">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search projects..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9 h-9"
          />
        </div>
        <div className="flex gap-1.5">
          {[
            { id: 'upcoming', label: 'Next 30 Days', count: upcomingCount },
            { id: 'all', label: 'All', count: enrichedQuotes.length },
            { id: 'overdue', label: 'Overdue', count: overdueCount },
          ].map(f => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-all ${
                filter === f.id
                  ? f.id === 'overdue' ? 'bg-red-50 border-red-300 text-red-800' : 'bg-primary/10 border-primary/30 text-primary'
                  : 'bg-card border-border text-muted-foreground hover:border-primary/30'
              }`}
            >
              {f.label}
              <span className="ml-1.5 text-xs opacity-70">({f.count})</span>
            </button>
          ))}
        </div>
      </div>

      {/* Timeline rows */}
      {filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <CalendarDays className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-muted-foreground">No projects found for this filter.</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map(q => (
            <ProjectRow key={q.id} quote={q} p1Date={q._p1Date} />
          ))}
        </div>
      )}
    </div>
  );
}