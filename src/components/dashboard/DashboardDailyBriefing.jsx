import React, { useMemo, useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { useNavigate } from 'react-router-dom';
import {
  ClipboardList, TrendingUp, DollarSign, AlertCircle, Clock,
  UserCheck, FileText, Package, CheckCircle2, AlertTriangle,
  ChevronDown, ChevronUp, ArrowRight
} from 'lucide-react';
import BriefingItemsSheet from './BriefingItemsSheet';
import { useLanguage } from '@/lib/LanguageContext';
import { labelCount } from '@/lib/i18n/labelTable';
import {
  EMPTY_BRIEFING_LISTS, EMPTY_BRIEFING_STATS,
  loadBriefingLists, loadBriefingTotals,
} from '@/lib/briefingData';

function fmt(n) {
  return (n || 0).toLocaleString('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 });
}

function StatCard({ icon: Icon, label, value, color = 'text-foreground', bgColor = 'bg-white', onClick }) {
  return (
    <div
      className={`min-w-0 p-3 rounded-lg ${bgColor} border shadow-sm ${onClick ? 'cursor-pointer hover:shadow-md transition-shadow' : ''}`}
      onClick={onClick}
    >
      <div className="flex items-start gap-2 mb-1 min-w-0">
        <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${color}`} />
        <span className="min-w-0 text-xs font-medium text-muted-foreground leading-tight break-words">{label}</span>
      </div>
      <p className={`text-xl font-bold leading-tight ${color}`}>{value}</p>
    </div>
  );
}

export default function DashboardDailyBriefing() {
  const { user } = useAuth();
  const { label, locale } = useLanguage();
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(true);
  const [sheet, setSheet] = useState(null); // { title, items, type }
  const isAdmin = user?.role === 'admin';
  const isDataAdmin = user?.role === 'data_admin';
  const isSalesManager = user?.role === 'sales_manager';
  const isFinance = user?.role === 'finance' || user?.role === 'contract_admin';
  const isSalesRep = user?.role === 'user';

  // What the signed-in role is allowed to see, and which scopes the server
  // queries must carry. Both reads below are gated on this.
  const roles = useMemo(() => ({
    isSalesRep,
    canSeeLeads: isAdmin || isDataAdmin || isSalesManager || isSalesRep,
    canSeeOrders: isAdmin || isDataAdmin || isFinance,
    canSeeApprovals: isAdmin || isDataAdmin || isSalesManager,
  }), [isAdmin, isDataAdmin, isSalesManager, isFinance, isSalesRep]);

  // Totals are counted and summed by the server rather than derived from a
  // 2,000-record download.
  const { data: stats = EMPTY_BRIEFING_STATS } = useQuery({
    queryKey: ['briefing-totals', user?.email],
    queryFn: () => loadBriefingTotals({ user, roles }),
    enabled: !!user,
  });

  // Drill-down lists, each fetching only the fields its sheet renders.
  const { data: itemLists = EMPTY_BRIEFING_LISTS } = useQuery({
    queryKey: ['briefing-lists', user?.email],
    queryFn: () => loadBriefingLists({ user, roles }),
    enabled: !!user,
  });

  // Real-time: the briefing recounts as soon as a lead, quote or material order
  // changes elsewhere in the app, so the numbers never sit stale on screen.
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!user) return undefined;
    const refetchBriefing = () => {
      queryClient.invalidateQueries({ queryKey: ['briefing-totals'] });
      queryClient.invalidateQueries({ queryKey: ['briefing-lists'] });
    };
    let timer = null;
    const scheduleRefetch = () => {
      clearTimeout(timer);
      timer = setTimeout(refetchBriefing, 700);
    };
    // Coming back to the Sales tab or to this browser tab must show current
    // numbers, not the 3-minute cached ones. A first-ever load already fetches,
    // so only re-read when there is cached data to replace.
    if (queryClient.getQueryData(['briefing-totals', user.email])) refetchBriefing();
    const onVisible = () => { if (document.visibilityState === 'visible') refetchBriefing(); };
    window.addEventListener('focus', refetchBriefing);
    document.addEventListener('visibilitychange', onVisible);
    const unsubscribers = [
      base44.entities.Quote.subscribe(scheduleRefetch),
      base44.entities.Lead.subscribe(scheduleRefetch),
      roles.canSeeOrders ? base44.entities.MaterialOrder.subscribe(scheduleRefetch) : null,
    ].filter(Boolean);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', refetchBriefing);
      document.removeEventListener('visibilitychange', onVisible);
      unsubscribers.forEach((unsub) => unsub());
    };
  }, [user, roles.canSeeOrders, queryClient]);

  const alerts = useMemo(() => {
    const items = [];
    if (stats.flaggedQuotes > 0) items.push({ level: 'high', msg: labelCount(label, stats.flaggedQuotes, '{n} quote flagged for documentation issues', '{n} quotes flagged for documentation issues'), sheetKey: 'flaggedQuotes', title: label('Flagged Quotes'), type: 'flaggedQuotes' });
    if (stats.pendingApprovals > 0) items.push({ level: 'high', msg: labelCount(label, stats.pendingApprovals, '{n} quote pending your approval', '{n} quotes pending your approval'), sheetKey: 'approvals', title: label('Pending Approvals'), type: 'pendingApproval' });
    if (stats.staleLeads > 0) items.push({ level: 'medium', msg: labelCount(label, stats.staleLeads, '{n} lead stale for 7+ days', '{n} leads stale for 7+ days'), sheetKey: 'staleLeads', title: label('Stale Leads'), type: 'staleLeads' });
    if (stats.siteVisitsToday > 0) items.push({ level: 'info', msg: labelCount(label, stats.siteVisitsToday, '{n} site visit scheduled today', '{n} site visits scheduled today'), sheetKey: 'siteVisitsToday', title: label('Site Visits Today'), type: 'siteVisitsToday' });
    if (stats.deliveriesToday > 0) items.push({ level: 'info', msg: labelCount(label, stats.deliveriesToday, '{n} material delivery expected today', '{n} material deliveries expected today'), sheetKey: 'deliveriesToday', title: label('Deliveries Today'), type: 'deliveriesToday' });
    if (stats.incompletePOs > 0) items.push({ level: 'medium', msg: labelCount(label, stats.incompletePOs, '{n} incomplete purchase order', '{n} incomplete purchase orders'), sheetKey: 'incompletePOs', title: label('Incomplete POs'), type: 'incompletePOs' });
    return items;
  }, [stats, label]);

  function openSheet(title, key, type) {
    setSheet({ title, items: itemLists[key] || [], type });
  }

  const today = new Date().toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <>
      <Card className="mb-6 border-primary/20 bg-gradient-to-br from-primary/5 via-background to-secondary/5 overflow-hidden">
        {/* Header */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-4 py-4 cursor-pointer sm:px-5"
          onClick={() => setExpanded(e => !e)}
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <ClipboardList className="w-5 h-5 text-primary" />
            <h3 className="text-base font-bold text-foreground">{label('Daily Briefing')}</h3>
            <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-600" title="Updates in real time">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> {label('Live')}
            </span>
            {alerts.filter(a => a.level === 'high').length > 0 && (
              <span className="flex items-center gap-1 text-xs font-semibold text-red-600 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">
                <AlertCircle className="w-3 h-3" /> {labelCount(label, alerts.filter(a => a.level === 'high').length, '{n} urgent', '{n} urgents')}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-muted-foreground hidden sm:block">{today}</span>
            {expanded ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
          </div>
        </div>

        {expanded && (
          <div className="space-y-4 px-4 pb-5 sm:px-5">
            {/* KPI Grid */}
            <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(120px,1fr))]">
              <StatCard icon={TrendingUp} label="Sold This Week" value={stats.soldThisWeek} color="text-emerald-600" onClick={() => openSheet('Sold This Week', 'soldThisWeek', 'quote')} />
              {!isDataAdmin && <StatCard icon={DollarSign} label="Week Revenue" value={fmt(stats.weekRevenue)} color="text-primary" onClick={() => openSheet('Sold This Week', 'soldThisWeek', 'quote')} />}
              <StatCard icon={FileText} label="Quotes Pending" value={stats.pendingQuotes} color="text-amber-600" onClick={() => openSheet('Pending Quotes', 'pendingQuotes', 'quote')} />
              <StatCard icon={FileText} label="New Quotes" value={stats.newQuotes} color="text-blue-600" onClick={() => openSheet('New Quotes', 'newQuotes', 'quote')} />
            </div>

            {/* Second row — conditional on role */}
            <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(120px,1fr))]">
              {(isAdmin || isDataAdmin || isSalesManager || isSalesRep) && (
                <>
                  <StatCard icon={UserCheck} label="New Leads Today" value={stats.newLeadsToday} color="text-blue-600" onClick={() => openSheet('New Leads Today', 'newLeadsToday', 'lead')} />
                  <StatCard icon={Clock} label="Site Visits Today" value={stats.siteVisitsToday} color={stats.siteVisitsToday > 0 ? 'text-amber-600' : 'text-foreground'} onClick={() => openSheet('Site Visits Today', 'siteVisitsToday', 'siteVisitsToday')} />
                  {isSalesRep && (
                    <StatCard icon={CheckCircle2} label="Total Sold" value={stats.totalSold} color="text-emerald-600" onClick={() => openSheet('All Sold Quotes', 'soldTotal', 'quote')} />
                  )}
                </>
              )}
              {(isAdmin || isDataAdmin || isFinance) && (
                <>
                  <StatCard icon={Package} label="Incomplete POs" value={stats.incompletePOs} color={stats.incompletePOs > 0 ? 'text-red-600' : 'text-emerald-600'} onClick={() => openSheet('Incomplete POs', 'incompletePOs', 'materialOrder')} />
                  {!isDataAdmin && <StatCard icon={CheckCircle2} label="Total Sold" value={stats.totalSold} color="text-emerald-600" onClick={() => openSheet('All Sold Quotes', 'soldTotal', 'quote')} />}
                </>
              )}
              {(isAdmin || isDataAdmin || isSalesManager) && (
                <StatCard icon={AlertCircle} label="Pending Approvals" value={stats.pendingApprovals} color={stats.pendingApprovals > 0 ? 'text-purple-600' : 'text-emerald-600'} onClick={() => openSheet('Pending Approvals', 'approvals', 'pendingApproval')} />
              )}
              {(isAdmin || isDataAdmin || isFinance) && (
                <StatCard icon={AlertTriangle} label="Flagged Docs" value={stats.flaggedQuotes} color={stats.flaggedQuotes > 0 ? 'text-red-600' : 'text-emerald-600'} onClick={() => openSheet('Flagged Quotes', 'flaggedQuotes', 'flaggedQuotes')} />
              )}
            </div>

            {/* Alerts */}
            {alerts.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Attention Required</p>
                <div className="space-y-1.5">
                  {alerts.map((alert, i) => (
                    <div
                      key={i}
                      className={`flex items-center justify-between px-3 py-2 rounded-lg text-sm cursor-pointer hover:opacity-80 transition-opacity ${
                        alert.level === 'high' ? 'bg-red-50 border border-red-200' :
                        alert.level === 'medium' ? 'bg-amber-50 border border-amber-200' :
                        'bg-blue-50 border border-blue-200'
                      }`}
                      onClick={() => openSheet(alert.title, alert.sheetKey, alert.type)}
                    >
                      <div className="flex items-center gap-2">
                        <AlertTriangle className={`w-3.5 h-3.5 shrink-0 ${
                          alert.level === 'high' ? 'text-red-500' :
                          alert.level === 'medium' ? 'text-amber-500' :
                          'text-blue-500'
                        }`} />
                        <span className={`font-medium ${
                          alert.level === 'high' ? 'text-red-700' :
                          alert.level === 'medium' ? 'text-amber-700' :
                          'text-blue-700'
                        }`}>{alert.msg}</span>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {alerts.length === 0 && (
              <div className="flex items-center gap-2 text-sm text-emerald-600 font-medium py-1">
                <CheckCircle2 className="w-4 h-4" />
                All clear — no urgent items today
              </div>
            )}
          </div>
        )}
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