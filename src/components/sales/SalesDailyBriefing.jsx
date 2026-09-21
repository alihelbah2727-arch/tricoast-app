import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { ClipboardList, TrendingUp, UserCheck, FileText, DollarSign, AlertCircle, Clock } from 'lucide-react';
import { isToday, parseISO, isThisWeek } from 'date-fns';
import BriefingItemsSheet from '@/components/dashboard/BriefingItemsSheet';

function fmt(n) {
  return n?.toLocaleString('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }) ?? '$0';
}

export default function SalesDailyBriefing() {
  const { user } = useAuth();
  const [sheet, setSheet] = useState(null);
  const isAdmin = user?.role === 'admin';
  const isSalesManager = user?.role === 'sales_manager';
  const isRep = user?.role === 'user' || user?.role === 'consultant';

  const { data: leads = [] } = useQuery({
    queryKey: ['sales-briefing-leads', user?.email],
    queryFn: () => {
      if (isRep) return base44.entities.Lead.filter({ assigned_to_email: user.email }, '-created_date', 300);
      return base44.entities.Lead.list('-created_date', 500);
    },
    enabled: !!user,
  });

  const { data: quotes = [] } = useQuery({
    queryKey: ['sales-briefing-quotes', user?.email],
    queryFn: () => {
      if (isRep) return base44.entities.Quote.filter({ sales_rep_email: user.email }, '-created_date', 300);
      return base44.entities.Quote.list('-created_date', 500);
    },
    enabled: !!user,
  });

  const { stats, itemLists } = useMemo(() => {
    const newLeadsToday = leads.filter(l => l.created_date && isToday(parseISO(l.created_date)));
    const siteVisitsToday = leads.filter(l => l.site_visit_date && isToday(parseISO(l.site_visit_date)));
    const pendingQuotes = quotes.filter(q => q.status === 'Pending' || q.status === 'Sent');
    const pendingApproval = quotes.filter(q => q.approval_status === 'pending_approval');
    const soldThisWeek = quotes.filter(q => {
      if (q.status !== 'Sold' && q.status !== 'Sold Paid in Full') return false;
      const signedDate = q.customer_signature_date || q.sold_date;
      if (!signedDate) return false;
      const d = signedDate.length === 10 ? signedDate + 'T12:00:00' : signedDate;
      return isThisWeek(parseISO(d), { weekStartsOn: 1 });
    });
    const soldWeekRevenue = soldThisWeek.reduce((sum, q) => sum + (q.subtotal || q.total || 0), 0);
    const inProgressLeads = leads.filter(l => l.status === 'In Progress' || l.status === 'Pending');
    const staleLeads = leads.filter(l => {
      if (!l.updated_date || l.status === 'Sold' || l.status === 'Lost' || l.status === 'No Opportunity') return false;
      const daysDiff = (Date.now() - parseISO(l.updated_date).getTime()) / (1000 * 60 * 60 * 24);
      return daysDiff > 7;
    });

    return {
      stats: {
        newLeadsToday: newLeadsToday.length,
        siteVisitsToday: siteVisitsToday.length,
        pendingQuotes: pendingQuotes.length,
        pendingApproval: pendingApproval.length,
        soldThisWeek: soldThisWeek.length,
        soldWeekRevenue,
        inProgressLeads: inProgressLeads.length,
        staleLeads: staleLeads.length,
      },
      itemLists: {
        newLeadsToday,
        siteVisitsToday,
        pendingQuotes,
        pendingApproval,
        soldThisWeek,
        inProgressLeads,
        staleLeads,
      },
    };
  }, [leads, quotes]);

  function openSheet(title, key, type) {
    setSheet({ title, items: itemLists[key] || [], type });
  }

  const today = new Date().toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <>
      <Card className="p-5 mb-6 border-primary/20 bg-gradient-to-r from-primary/5 to-secondary/5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-primary" />
            <h3 className="text-base font-bold text-foreground">Daily Sales Briefing</h3>
          </div>
          <span className="text-xs text-muted-foreground">{today}</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
          <div className="p-3 rounded-lg bg-white border shadow-sm cursor-pointer hover:shadow-md transition-shadow" onClick={() => openSheet('New Leads Today', 'newLeadsToday', 'lead')}>
            <div className="flex items-center gap-2 mb-1">
              <UserCheck className="w-4 h-4 text-blue-600" />
              <span className="text-xs font-medium text-muted-foreground">New Leads Today</span>
            </div>
            <p className="text-xl font-bold text-foreground">{stats.newLeadsToday}</p>
          </div>

          <div className="p-3 rounded-lg bg-white border shadow-sm cursor-pointer hover:shadow-md transition-shadow" onClick={() => openSheet('Site Visits Today', 'siteVisitsToday', 'siteVisitsToday')}>
            <div className="flex items-center gap-2 mb-1">
              <Clock className="w-4 h-4 text-amber-500" />
              <span className="text-xs font-medium text-muted-foreground">Site Visits Today</span>
            </div>
            <p className={`text-xl font-bold ${stats.siteVisitsToday > 0 ? 'text-amber-600' : 'text-foreground'}`}>{stats.siteVisitsToday}</p>
          </div>

          <div className="p-3 rounded-lg bg-white border shadow-sm cursor-pointer hover:shadow-md transition-shadow" onClick={() => openSheet('Sold This Week', 'soldThisWeek', 'quote')}>
            <div className="flex items-center gap-2 mb-1">
              <TrendingUp className="w-4 h-4 text-emerald-600" />
              <span className="text-xs font-medium text-muted-foreground">Sold This Week</span>
            </div>
            <p className="text-xl font-bold text-emerald-600">{stats.soldThisWeek}</p>
          </div>

          <div className="p-3 rounded-lg bg-white border shadow-sm cursor-pointer hover:shadow-md transition-shadow" onClick={() => openSheet('Sold This Week', 'soldThisWeek', 'quote')}>
            <div className="flex items-center gap-2 mb-1">
              <DollarSign className="w-4 h-4 text-primary" />
              <span className="text-xs font-medium text-muted-foreground">Week Revenue</span>
            </div>
            <p className="text-xl font-bold text-primary">{fmt(stats.soldWeekRevenue)}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-3 rounded-lg bg-muted/30">
            <p className="text-xs font-semibold text-muted-foreground mb-2">Pipeline Status</p>
            <div className="space-y-1.5">
              <div className="flex justify-between text-sm cursor-pointer hover:opacity-70" onClick={() => openSheet('In Progress / Pending Leads', 'inProgressLeads', 'lead')}>
                <span className="text-foreground">In Progress / Pending</span>
                <span className="font-semibold text-blue-600">{stats.inProgressLeads} leads</span>
              </div>
              <div className="flex justify-between text-sm cursor-pointer hover:opacity-70" onClick={() => openSheet('Quotes Awaiting Response', 'pendingQuotes', 'quote')}>
                <span className="text-foreground">Quotes Awaiting Response</span>
                <span className="font-semibold text-amber-600">{stats.pendingQuotes} quotes</span>
              </div>
              {(isAdmin || isSalesManager) && stats.pendingApproval > 0 && (
                <div className="flex justify-between text-sm cursor-pointer hover:opacity-70" onClick={() => openSheet('Pending Approval', 'pendingApproval', 'pendingApproval')}>
                  <span className="text-foreground">Pending Approval</span>
                  <span className="font-semibold text-purple-600">{stats.pendingApproval} quotes</span>
                </div>
              )}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-muted/30">
            <p className="text-xs font-semibold text-muted-foreground mb-2">Attention Required</p>
            <div className="space-y-1.5">
              {stats.staleLeads > 0 ? (
                <div className="flex items-center justify-between text-sm cursor-pointer hover:opacity-70" onClick={() => openSheet('Stale Leads (7+ days)', 'staleLeads', 'lead')}>
                  <span className="flex items-center gap-1.5 text-foreground">
                    <AlertCircle className="w-3.5 h-3.5 text-red-500" /> Stale Leads (&gt;7 days)
                  </span>
                  <span className="font-semibold text-red-600">{stats.staleLeads}</span>
                </div>
              ) : (
                <p className="text-sm text-emerald-600 font-medium">✓ No stale leads</p>
              )}
              {stats.siteVisitsToday > 0 && (
                <div className="flex items-center justify-between text-sm cursor-pointer hover:opacity-70" onClick={() => openSheet('Site Visits Today', 'siteVisitsToday', 'siteVisitsToday')}>
                  <span className="flex items-center gap-1.5 text-foreground">
                    <Clock className="w-3.5 h-3.5 text-amber-500" /> Site visits scheduled
                  </span>
                  <span className="font-semibold text-amber-600">{stats.siteVisitsToday} today</span>
                </div>
              )}
              {stats.siteVisitsToday === 0 && stats.staleLeads === 0 && (
                <p className="text-sm text-muted-foreground italic">All clear for today</p>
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