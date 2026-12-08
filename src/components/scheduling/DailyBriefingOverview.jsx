import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Card } from '@/components/ui/card';
import { CalendarClock, CheckCircle2, AlertTriangle, Clock, Users, CalendarDays, RefreshCw } from 'lucide-react';
import { format } from 'date-fns';
import BriefingItemsSheet from '@/components/dashboard/BriefingItemsSheet';
import AiBriefingSummary from '@/components/scheduling/AiBriefingSummary';
import { isAfsQuote } from '@/lib/jobAfsRollup';
import {
  matchesStartWeek, hasSchedulingConflict, hasUnassignedTrades, getJobStartDate,
} from '@/lib/schedulingCascade';

function DailyBriefingOverview({ quotes, quoteReports, materialLineItems, materialOrders, onOpenScope, onScopeChanged, scopeFilterActive, onNeedsAction, needsActionFilterActive }) {
  const [sheet, setSheet] = useState(null);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const { stats, itemLists } = useMemo(() => {
    // AFS change orders belong to their parent job — they are not separate jobs
    // in the scheduling pipeline.
    const soldQuotes = quotes.filter(q => (q.status === 'Sold' || q.status === 'Sold Paid in Full') && !isAfsQuote(q));
    
    const needsAction = soldQuotes.filter(q => !q.scheduling_notified);
    const actioned = soldQuotes.filter(q => q.scheduling_notified);
    const docFlagged = soldQuotes.filter(q => q.documentation_status === 'flagged');

    // Scope Changed covers both an after-sold notes update on the job and every
    // AFS change order raised against a job in this pipeline — scheduling has to
    // see both kinds of post-sale change in one place.
    const parentIds = new Set(soldQuotes.map(q => q.id));
    const afsChanges = quotes.filter(q => isAfsQuote(q) && parentIds.has(q.parent_quote_id));
    const scopeChanges = [
      ...soldQuotes.filter(q => q.scope_change_for_scheduling),
      ...afsChanges,
    ];

    const materialsByQuote = {};
    materialLineItems.forEach(m => {
      if (!m.quote_id) return;
      if (!materialsByQuote[m.quote_id]) materialsByQuote[m.quote_id] = [];
      materialsByQuote[m.quote_id].push(m);
    });

    // Ready to Schedule also requires purchasing to have entered an ETA on every online material.
    const readyToSchedule = soldQuotes.filter(q =>
      q.scheduling_ready && !(materialsByQuote[q.id] || []).some(m => m.source === 'Online' && !m.eta)
    );

    const totalAllowance = soldQuotes.reduce((sum, q) =>
      sum + (materialsByQuote[q.id] || []).reduce((s, m) => s + (m.total_allowance || 0), 0), 0
    );

    const overdueOnline = materialLineItems.filter(m => {
      if (m.source !== 'Online' || !m.eta) return false;
      const eta = new Date(m.eta);
      return !isNaN(eta) && eta < today;
    });

    const incompletePOs = materialOrders.filter(po => po.status === 'Incomplete');

    const regionBreakdown = soldQuotes.reduce((acc, q) => {
      const r = q.region || 'Unknown';
      acc[r] = (acc[r] || 0) + 1;
      return acc;
    }, {});

    const topRegions = Object.entries(regionBreakdown)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([region, count]) => ({ region, count }));

    // New scheduling-cascade filter dimensions.
    const startingNext6Weeks = soldQuotes.filter(q => matchesStartWeek(q, 'next_6_weeks'));
    const startingThisWeek = soldQuotes.filter(q => matchesStartWeek(q, 'this_week'));
    const overdueStart = soldQuotes.filter(q => matchesStartWeek(q, 'overdue'));
    const conflicts = soldQuotes.filter(q => hasSchedulingConflict(q));
    const unassignedTrades = soldQuotes.filter(q => hasUnassignedTrades(q));
    const noStartDate = soldQuotes.filter(q => !getJobStartDate(q));

    // Jobs starting within 2 weeks whose contractor acceptance hasn't been verified.
    const acceptanceUnverified = soldQuotes.filter(q => {
      const ds = getJobStartDate(q);
      if (!ds) return false;
      const d = new Date(ds + 'T12:00:00');
      if (Number.isNaN(d.getTime())) return false;
      const days = (d.getTime() - today.getTime()) / (1000 * 60 * 60 * 24);
      return days <= 14 && !q.contractor_acceptance_verified;
    });

    return {
      stats: {
        totalSold: soldQuotes.length,
        needsAction: needsAction.length,
        actioned: actioned.length,
        readyToSchedule: readyToSchedule.length,
        totalAllowance,
        overdueOnline: overdueOnline.length,
        incompletePOs: incompletePOs.length,
        docFlagged: docFlagged.length,
        scopeChanges: scopeChanges.length,
        topRegions,
        startingNext6Weeks: startingNext6Weeks.length,
        startingThisWeek: startingThisWeek.length,
        overdueStart: overdueStart.length,
        conflicts: conflicts.length,
        unassignedTrades: unassignedTrades.length,
        noStartDate: noStartDate.length,
        acceptanceUnverified: acceptanceUnverified.length,
      },
      itemLists: {
        needsAction,
        actioned,
        readyToSchedule,
        incompletePOs,
        docFlagged,
        scopeChanges,
        startingNext6Weeks,
        startingThisWeek,
        overdueStart,
        conflicts,
        unassignedTrades,
        noStartDate,
        acceptanceUnverified,
      },
    };
  }, [quotes, materialLineItems, materialOrders, today]);

  function openSheet(title, key, type) {
    setSheet({ title, items: itemLists[key] || [], type });
  }

  // Flash the Scope Changed KPI whenever its count rises (a new scope change arrived).
  const prevScopeCount = useRef(stats.scopeChanges);
  const mounted = useRef(false);
  const flashTimer = useRef(null);
  const [flashScope, setFlashScope] = useState(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      prevScopeCount.current = stats.scopeChanges;
      return;
    }
    if (stats.scopeChanges > prevScopeCount.current) {
      setFlashScope(true);
      if (flashTimer.current) clearTimeout(flashTimer.current);
      flashTimer.current = setTimeout(() => setFlashScope(false), 3600);
    }
    prevScopeCount.current = stats.scopeChanges;
  }, [stats.scopeChanges]);
  useEffect(() => () => flashTimer.current && clearTimeout(flashTimer.current), []);

  return (
    <>
      <Card className="p-3 border-primary/20 bg-gradient-to-r from-primary/5 to-secondary/5">
        <div className="flex items-center gap-1.5 mb-2">
          <CalendarClock className="w-4 h-4 text-primary" />
          <h3 className="text-sm font-bold text-foreground">Daily Operations Briefing</h3>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-2">
          <div className="px-2.5 py-2 rounded-lg bg-white border shadow-sm cursor-pointer hover:shadow-md transition-shadow" onClick={() => openSheet('All Sold Jobs', 'needsAction', 'quote')}>
            <div className="flex items-center gap-1.5 mb-0.5">
              <CalendarClock className="w-4 h-4 text-blue-600" />
              <span className="text-xs font-medium text-muted-foreground">Total Jobs</span>
            </div>
            <p className="text-lg font-bold text-foreground">{stats.totalSold}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">Total sold jobs</p>
          </div>

          <div
            className={`px-2.5 py-2 rounded-lg bg-white border shadow-sm cursor-pointer hover:shadow-md transition-shadow ${needsActionFilterActive ? 'ring-2 ring-amber-500 ring-offset-1' : ''}`}
            onClick={() => (onNeedsAction ? onNeedsAction() : openSheet('Needs Action', 'needsAction', 'quote'))}
            title="Filter the job tree to jobs that need action"
          >
            <div className="flex items-center gap-1.5 mb-0.5">
              <Clock className="w-4 h-4 text-amber-600" />
              <span className="text-xs font-medium text-muted-foreground">Needs Action</span>
            </div>
            <p className={`text-lg font-bold ${stats.needsAction > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>{stats.needsAction}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">{needsActionFilterActive ? 'Filtering the job tree — click to clear' : 'Sold, not yet ready to schedule'}</p>
          </div>

          <div className="px-2.5 py-2 rounded-lg bg-white border shadow-sm cursor-pointer hover:shadow-md transition-shadow" onClick={() => openSheet('Ready to Schedule', 'readyToSchedule', 'quote')}>
            <div className="flex items-center gap-1.5 mb-0.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span className="text-xs font-medium text-muted-foreground">Ready to Schedule</span>
            </div>
            <p className="text-lg font-bold text-emerald-600">{stats.readyToSchedule}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">Docs complete and online ETAs entered</p>
          </div>

        </div>

        {/* Scheduling Focus — new filter dimensions */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          <div className="px-2.5 py-2 rounded-lg bg-white border shadow-sm cursor-pointer hover:shadow-md transition-shadow" onClick={() => openSheet('Starting Within 6 Weeks', 'startingNext6Weeks', 'quote')}>
            <div className="flex items-center gap-1.5 mb-0.5">
              <CalendarDays className="w-4 h-4 text-blue-600" />
              <span className="text-xs font-medium text-muted-foreground">Starting ≤6w</span>
            </div>
            <p className="text-lg font-bold text-foreground">{stats.startingNext6Weeks}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">Jobs starting within the next 6 weeks</p>
          </div>
          <div className="px-2.5 py-2 rounded-lg bg-white border shadow-sm cursor-pointer hover:shadow-md transition-shadow" onClick={() => openSheet('Overdue / Already Started', 'overdueStart', 'quote')}>
            <div className="flex items-center gap-1.5 mb-0.5">
              <AlertTriangle className="w-4 h-4 text-red-600" />
              <span className="text-xs font-medium text-muted-foreground">Overdue Start</span>
            </div>
            <p className={`text-lg font-bold ${stats.overdueStart > 0 ? 'text-red-600' : 'text-emerald-600'}`}>{stats.overdueStart}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">Start date already passed</p>
          </div>
          <div className="px-2.5 py-2 rounded-lg bg-white border shadow-sm cursor-pointer hover:shadow-md transition-shadow" onClick={() => openSheet('Scheduling Conflicts', 'conflicts', 'quote')}>
            <div className="flex items-center gap-1.5 mb-0.5">
              <AlertTriangle className="w-4 h-4 text-orange-600" />
              <span className="text-xs font-medium text-muted-foreground">Conflicts</span>
            </div>
            <p className={`text-lg font-bold ${stats.conflicts > 0 ? 'text-orange-600' : 'text-emerald-600'}`}>{stats.conflicts}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">Scope change or unverified acceptance</p>
          </div>
          <div className="px-2.5 py-2 rounded-lg bg-white border shadow-sm cursor-pointer hover:shadow-md transition-shadow" onClick={() => openSheet('Unassigned Trades', 'unassignedTrades', 'quote')}>
            <div className="flex items-center gap-1.5 mb-0.5">
              <Users className="w-4 h-4 text-amber-600" />
              <span className="text-xs font-medium text-muted-foreground">Unassigned Trades</span>
            </div>
            <p className={`text-lg font-bold ${stats.unassignedTrades > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>{stats.unassignedTrades}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">No contractor on any trade yet</p>
          </div>

          <div
            className={`px-2.5 py-2 rounded-lg bg-gradient-to-br from-amber-50 to-orange-50 border-2 border-amber-300 shadow-sm cursor-pointer hover:shadow-md transition-shadow ${flashScope ? 'animate-kpi-flash' : ''} ${scopeFilterActive ? 'ring-2 ring-amber-500 ring-offset-1' : ''}`}
            onClick={() => onScopeChanged ? onScopeChanged() : openSheet('Scope Changed', 'scopeChanges', 'scopeChanges')}
            title="Filter the job tree to jobs with a scope change"
          >
            <div className="flex items-center gap-1.5 mb-0.5">
              <RefreshCw className="w-4 h-4 text-amber-600" />
              <span className="text-xs font-semibold text-amber-800">Scope Changed</span>
            </div>
            <p className={`text-lg font-bold ${stats.scopeChanges > 0 ? 'text-amber-700' : 'text-emerald-600'}`}>{stats.scopeChanges}</p>
            <p className="text-[10px] text-amber-700/80 mt-0.5">{scopeFilterActive ? 'Filtering the job tree — click to clear' : 'After Sold Notes, new photo or AFS change'}</p>
          </div>
        </div>

        <div className="mt-2">
          <AiBriefingSummary stats={stats} itemLists={itemLists} />
        </div>
      </Card>

      {sheet && (
        <BriefingItemsSheet
          open={!!sheet}
          onClose={() => setSheet(null)}
          title={sheet.title}
          items={sheet.items}
          type={sheet.type}
          onItemOpen={onOpenScope}
        />
      )}
    </>
  );
}

export default React.memo(DailyBriefingOverview);