import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { useNavigate } from 'react-router-dom';
import {
  ClipboardList, TrendingUp, DollarSign, AlertCircle, Clock,
  UserCheck, FileText, Package, CheckCircle2, AlertTriangle,
  ChevronDown, ChevronUp, ArrowRight
} from 'lucide-react';
import { isToday, parseISO, isThisWeek, differenceInDays } from 'date-fns';
import BriefingItemsSheet from './BriefingItemsSheet';

function fmt(n) {
  return (n || 0).toLocaleString('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 });
}

function StatCard({ icon: Icon, label, value, color = 'text-foreground', bgColor = 'bg-white', onClick }) {
  return (
    <div
      className={`p-3 rounded-lg ${bgColor} border shadow-sm ${onClick ? 'cursor-pointer hover:shadow-md transition-shadow' : ''}`}
      onClick={onClick}
    >
      <div className="flex items-center gap-2 mb-1">
        <Icon className={`w-4 h-4 ${color}`} />
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
      </div>
      <p className={`text-xl font-bold ${color}`}>{value}</p>
    </div>
  );
}

export default function DashboardDailyBriefing() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(true);
  const [sheet, setSheet] = useState(null); // { title, items, type }
  const isAdmin = user?.role === 'admin';
  const isDataAdmin = user?.role === 'data_admin';
  const isSalesManager = user?.role === 'sales_manager';
  const isFinance = user?.role === 'finance' || user?.role === 'contract_admin';
  const isSalesRep = user?.role === 'user';

  const { data: quotes = [] } = useQuery({
    queryKey: ['briefing-quotes', user?.email],
    queryFn: () => {
      if (isSalesRep) return base44.entities.Quote.filter({ sales_rep_email: user.email }, '-created_date', 2000);
      return base44.entities.Quote.list('-created_date', 2000);
    },
    enabled: !!user,
  });

  const { data: leads = [] } = useQuery({
    queryKey: ['briefing-leads', user?.email],
    queryFn: () => {
      if (isSalesRep) return base44.entities.Lead.filter({ assigned_to_email: user.email }, '-created_date', 300);
      return base44.entities.Lead.list('-created_date', 500);
    },
    enabled: !!user && (isAdmin || isDataAdmin || isSalesManager || isSalesRep),
  });

  const { data: materialOrders = [] } = useQuery({
    queryKey: ['briefing-material-orders'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 300),
    enabled: !!user && (isAdmin || isDataAdmin || isFinance),
  });

  const { data: approvals = [] } = useQuery({
    queryKey: ['briefing-approvals'],
    queryFn: () => base44.entities.Quote.filter({ approval_status: 'pending_approval' }, '-created_date', 50),
    enabled: !!user && (isAdmin || isDataAdmin || isSalesManager),
  });

  const { stats, itemLists } = useMemo(() => {
    const soldThisWeek = quotes.filter(q => {
      if (q.status !== 'Sold' && q.status !== 'Sold Paid in Full') return false;
      const dateStr = q.sold_date || q.customer_signature_date;
      if (!dateStr) return false;
      const d = dateStr.length === 10 ? dateStr + 'T12:00:00' : dateStr;
      return isThisWeek(parseISO(d), { weekStartsOn: 1 });
    });
    const weekRevenue = soldThisWeek.reduce((s, q) => s + (q.subtotal || q.total || 0), 0);
    const pendingQuotes = quotes.filter(q => q.status === 'Pending' || q.status === 'Sent');
    const newQuotes = quotes.filter(q => q.status === 'New');
    const soldTotal = quotes.filter(q => q.is_active !== false && (q.status === 'Sold' || q.status === 'Sold Paid in Full'));
    const siteVisitsToday = leads.filter(l => l.site_visit_date && isToday(parseISO(l.site_visit_date)));
    const newLeadsToday = leads.filter(l => l.created_date && isToday(parseISO(l.created_date)));
    const staleLeads = leads.filter(l => {
      if (!l.updated_date || ['Sold', 'Lost', 'No Opportunity'].includes(l.status)) return false;
      return differenceInDays(new Date(), parseISO(l.updated_date)) > 7;
    });
    const incompletePOs = materialOrders.filter(po => po.status === 'Incomplete');
    const deliveriesToday = materialOrders.filter(po =>
      po.delivery_date && isToday(parseISO(po.delivery_date)) && !po.materials_arrived_date
    );
    const flaggedQuotes = quotes.filter(q => q.documentation_status === 'flagged');

    return {
      stats: {
        soldThisWeek: soldThisWeek.length,
        weekRevenue,
        pendingQuotes: pendingQuotes.length,
        newQuotes: newQuotes.length,
        totalSold: soldTotal.length,
        siteVisitsToday: siteVisitsToday.length,
        newLeadsToday: newLeadsToday.length,
        staleLeads: staleLeads.length,
        pendingApprovals: approvals.length,
        incompletePOs: incompletePOs.length,
        deliveriesToday: deliveriesToday.length,
        flaggedQuotes: flaggedQuotes.length,
      },
      itemLists: {
        soldThisWeek,
        pendingQuotes,
        newQuotes,
        soldTotal,
        siteVisitsToday,
        newLeadsToday,
        staleLeads,
        incompletePOs,
        deliveriesToday,
        approvals,
        flaggedQuotes,
      },
    };
  }, [quotes, leads, materialOrders, approvals]);

  const alerts = useMemo(() => {
    const items = [];
    if (stats.flaggedQuotes > 0) items.push({ level: 'high', msg: `${stats.flaggedQuotes} quote${stats.flaggedQuotes > 1 ? 's' : ''} flagged for documentation issues`, sheetKey: 'flaggedQuotes', title: 'Flagged Quotes', type: 'flaggedQuotes' });
    if (stats.pendingApprovals > 0) items.push({ level: 'high', msg: `${stats.pendingApprovals} quote${stats.pendingApprovals > 1 ? 's' : ''} pending your approval`, sheetKey: 'approvals', title: 'Pending Approvals', type: 'pendingApproval' });
    if (stats.staleLeads > 0) items.push({ level: 'medium', msg: `${stats.staleLeads} lead${stats.staleLeads > 1 ? 's' : ''} stale for 7+ days`, sheetKey: 'staleLeads', title: 'Stale Leads', type: 'staleLeads' });
    if (stats.siteVisitsToday > 0) items.push({ level: 'info', msg: `${stats.siteVisitsToday} site visit${stats.siteVisitsToday > 1 ? 's' : ''} scheduled today`, sheetKey: 'siteVisitsToday', title: 'Site Visits Today', type: 'siteVisitsToday' });
    if (stats.deliveriesToday > 0) items.push({ level: 'info', msg: `${stats.deliveriesToday} material delivery${stats.deliveriesToday > 1 ? 'ies' : ''} expected today`, sheetKey: 'deliveriesToday', title: 'Deliveries Today', type: 'deliveriesToday' });
    if (stats.incompletePOs > 0) items.push({ level: 'medium', msg: `${stats.incompletePOs} incomplete purchase order${stats.incompletePOs > 1 ? 's' : ''}`, sheetKey: 'incompletePOs', title: 'Incomplete POs', type: 'incompletePOs' });
    return items;
  }, [stats]);

  function openSheet(title, key, type) {
    setSheet({ title, items: itemLists[key] || [], type });
  }

  const today = new Date().toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <>
      <Card className="mb-6 border-primary/20 bg-gradient-to-br from-primary/5 via-background to-secondary/5 overflow-hidden">
        {/* Header */}
        <div
          className="flex items-center justify-between px-5 py-4 cursor-pointer"
          onClick={() => setExpanded(e => !e)}
        >
          <div className="flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-primary" />
            <h3 className="text-base font-bold text-foreground">Daily Briefing</h3>
            {alerts.filter(a => a.level === 'high').length > 0 && (
              <span className="flex items-center gap-1 text-xs font-semibold text-red-600 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">
                <AlertCircle className="w-3 h-3" /> {alerts.filter(a => a.level === 'high').length} urgent
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-muted-foreground hidden sm:block">{today}</span>
            {expanded ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
          </div>
        </div>

        {expanded && (
          <div className="px-5 pb-5 space-y-4">
            {/* KPI Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <StatCard icon={TrendingUp} label="Sold This Week" value={stats.soldThisWeek} color="text-emerald-600" onClick={() => openSheet('Sold This Week', 'soldThisWeek', 'quote')} />
              {!isDataAdmin && <StatCard icon={DollarSign} label="Week Revenue" value={fmt(stats.weekRevenue)} color="text-primary" onClick={() => openSheet('Sold This Week', 'soldThisWeek', 'quote')} />}
              <StatCard icon={FileText} label="Quotes Pending" value={stats.pendingQuotes} color="text-amber-600" onClick={() => openSheet('Pending Quotes', 'pendingQuotes', 'quote')} />
              <StatCard icon={FileText} label="New Quotes" value={stats.newQuotes} color="text-blue-600" onClick={() => openSheet('New Quotes', 'newQuotes', 'quote')} />
            </div>

            {/* Second row — conditional on role */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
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