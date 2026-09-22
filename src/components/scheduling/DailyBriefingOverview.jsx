import React, { useMemo, useState } from 'react';
import { Card } from '@/components/ui/card';
import { CalendarClock, CheckCircle2, AlertTriangle, Package, TrendingUp, Clock, Flag } from 'lucide-react';
import { format } from 'date-fns';
import BriefingItemsSheet from '@/components/dashboard/BriefingItemsSheet';

export default function DailyBriefingOverview({ quotes, quoteReports, materialLineItems, materialOrders }) {
  const [sheet, setSheet] = useState(null);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const { stats, itemLists } = useMemo(() => {
    const soldQuotes = quotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full');
    
    const needsAction = soldQuotes.filter(q => !q.scheduling_notified);
    const actioned = soldQuotes.filter(q => q.scheduling_notified);
    const readyToSchedule = soldQuotes.filter(q => q.scheduling_ready);
    const docFlagged = soldQuotes.filter(q => q.documentation_status === 'flagged');
    const scopeChanges = soldQuotes.filter(q => q.scope_change_for_scheduling);

    const materialsByQuote = {};
    materialLineItems.forEach(m => {
      if (!m.quote_id) return;
      if (!materialsByQuote[m.quote_id]) materialsByQuote[m.quote_id] = [];
      materialsByQuote[m.quote_id].push(m);
    });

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
      },
      itemLists: {
        needsAction,
        actioned,
        readyToSchedule,
        incompletePOs,
        docFlagged,
        scopeChanges,
      },
    };
  }, [quotes, materialLineItems, materialOrders, today]);

  function openSheet(title, key, type) {
    setSheet({ title, items: itemLists[key] || [], type });
  }

  return (
    <>
      <Card className="p-5 mb-6 border-primary/20 bg-gradient-to-r from-primary/5 to-secondary/5">
        <div className="flex items-center gap-2 mb-4">
          <CalendarClock className="w-5 h-5 text-primary" />
          <h3 className="text-base font-bold text-foreground">Daily Operations Briefing</h3>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
          <div className="p-3 rounded-lg bg-white border shadow-sm cursor-pointer hover:shadow-md transition-shadow" onClick={() => openSheet('All Sold Jobs', 'needsAction', 'quote')}>
            <div className="flex items-center gap-2 mb-1">
              <CalendarClock className="w-4 h-4 text-blue-600" />
              <span className="text-xs font-medium text-muted-foreground">Total Jobs</span>
            </div>
            <p className="text-xl font-bold text-foreground">{stats.totalSold}</p>
          </div>

          <div className="p-3 rounded-lg bg-white border shadow-sm cursor-pointer hover:shadow-md transition-shadow" onClick={() => openSheet('Needs Action', 'needsAction', 'quote')}>
            <div className="flex items-center gap-2 mb-1">
              <Clock className="w-4 h-4 text-amber-600" />
              <span className="text-xs font-medium text-muted-foreground">Needs Action</span>
            </div>
            <p className={`text-xl font-bold ${stats.needsAction > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>{stats.needsAction}</p>
          </div>

          <div className="p-3 rounded-lg bg-white border shadow-sm cursor-pointer hover:shadow-md transition-shadow" onClick={() => openSheet('Ready to Schedule', 'readyToSchedule', 'quote')}>
            <div className="flex items-center gap-2 mb-1">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span className="text-xs font-medium text-muted-foreground">Ready to Schedule</span>
            </div>
            <p className="text-xl font-bold text-emerald-600">{stats.readyToSchedule}</p>
          </div>

          <div className="p-3 rounded-lg bg-white border shadow-sm">
            <div className="flex items-center gap-2 mb-1">
              <TrendingUp className="w-4 h-4 text-primary" />
              <span className="text-xs font-medium text-muted-foreground">Total Value</span>
            </div>
            <p className="text-xl font-bold text-primary">${stats.totalAllowance.toLocaleString('en-CA', { maximumFractionDigits: 0 })}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-3 rounded-lg bg-muted/30">
            <p className="text-xs font-semibold text-muted-foreground mb-2">Priority Focus</p>
            <div className="space-y-1">
              <div className="flex justify-between text-sm cursor-pointer hover:opacity-70" onClick={() => openSheet('Actioned Jobs', 'actioned', 'quote')}>
                <span className="text-foreground">Actioned Jobs</span>
                <span className="font-semibold text-emerald-600">{stats.actioned}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-foreground">Overdue Materials</span>
                <span className={`font-semibold ${stats.overdueOnline > 0 ? 'text-red-600' : 'text-emerald-600'}`}>{stats.overdueOnline}</span>
              </div>
              <div className="flex justify-between text-sm cursor-pointer hover:opacity-70" onClick={() => openSheet('Incomplete POs', 'incompletePOs', 'materialOrder')}>
                <span className="text-foreground">Incomplete POs</span>
                <span className={`font-semibold ${stats.incompletePOs > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>{stats.incompletePOs}</span>
              </div>
              <div className="flex justify-between text-sm cursor-pointer hover:opacity-70" onClick={() => openSheet('Documentation Flagged', 'docFlagged', 'quote')}>
                <span className="flex items-center gap-1 text-foreground"><Flag className="w-3 h-3 text-red-500" />Doc Flagged</span>
                <span className={`font-semibold ${stats.docFlagged > 0 ? 'text-red-600' : 'text-emerald-600'}`}>{stats.docFlagged}</span>
              </div>
              <div className="flex justify-between text-sm cursor-pointer hover:opacity-70" onClick={() => openSheet('Scope Changes (After Sold Notes)', 'scopeChanges', 'quote')}>
                <span className="flex items-center gap-1 text-foreground"><AlertTriangle className="w-3 h-3 text-orange-500" />Scope Changes</span>
                <span className={`font-semibold ${stats.scopeChanges > 0 ? 'text-red-600' : 'text-emerald-600'}`}>{stats.scopeChanges}</span>
              </div>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-muted/30">
            <p className="text-xs font-semibold text-muted-foreground mb-2">Top Regions by Volume</p>
            <div className="space-y-1">
              {stats.topRegions.length > 0 ? (
                stats.topRegions.map((r, i) => (
                  <div key={r.region} className="flex justify-between text-sm">
                    <span className="text-foreground truncate max-w-[150px]">{i + 1}. {r.region}</span>
                    <span className="font-semibold text-primary">{r.count} jobs</span>
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground italic">No jobs yet</p>
              )}
            </div>
          </div>
        </div>
      </Card>

      {sheet && (
        <BriefingItemsSheet
          open={!!sheet}
          onClose={() => setSheet(null)}
          title={sheet.title}
          items={sheet.items}
          type={sheet.type}
        />
      )}
    </>
  );
}