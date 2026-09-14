import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { ClipboardList, AlertTriangle, CheckCircle2, Package, TrendingUp, PencilLine, CalendarClock, Send, PackagePlus } from 'lucide-react';
import { format, isToday, isPast, parseISO } from 'date-fns';
import BriefingItemsSheet from '@/components/dashboard/BriefingItemsSheet';
import { computeEditedSoldQuotes } from '@/lib/editedSoldQuotes';

export default function DailyBriefingSummary({ onGoToRequests }) {
  const [sheet, setSheet] = useState(null);
  
  const { data: quotes = [] } = useQuery({
    queryKey: ['quotes-briefing'],
    queryFn: () => base44.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full'] } }, '-created_date', 2000),
  });

  const { data: materials = [] } = useQuery({
    queryKey: ['materials-briefing'],
    queryFn: () => base44.entities.MaterialLineItem.list('-created_date', 2000),
  });

  const { data: materialOrders = [] } = useQuery({
    queryKey: ['materialOrders-briefing'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 500),
  });

  const { data: materialLogs = [] } = useQuery({
    queryKey: ['purchasing-action-material-logs'],
    queryFn: () => base44.entities.MaterialLineItemLog.list('-created_date', 2000),
    staleTime: 0,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
  });

  const { data: materialRequests = [] } = useQuery({
    queryKey: ['purchasing-action-material-requests'],
    queryFn: () => base44.entities.MaterialRequest.list('-created_date', 500),
    staleTime: 0,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
  });

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const { stats, itemLists } = useMemo(() => {
    const soldQuotes = quotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full');
    
    const materialsByQuote = {};
    materials.forEach(m => {
      if (!materialsByQuote[m.quote_id]) materialsByQuote[m.quote_id] = [];
      materialsByQuote[m.quote_id].push(m);
    });

    const totalAllowance = soldQuotes.reduce((sum, q) =>
      sum + (materialsByQuote[q.id] || []).reduce((s, m) => s + (m.total_allowance || 0), 0), 0
    );

    const overdueOnline = materials.filter(m => {
      if (m.source !== 'Online' || !m.eta) return false;
      const eta = new Date(m.eta);
      return !isNaN(eta) && eta < today;
    });

    const incompletePOs = materialOrders.filter(po => po.status === 'Incomplete');
    const completePOs = materialOrders.filter(po => po.status === 'Complete');
    // "Sent" = PO emailed to the vendor (po_email_sent_date stamped by the Send PO flows).
    // "Delivered" = materials confirmed arrived on site (materials_arrived_date).
    const sentPOs = materialOrders.filter(po => po.po_email_sent_date);
    const deliveredPOs = materialOrders.filter(po => po.materials_arrived_date);
    const arrivedToday = materialOrders.filter(po => {
      if (!po.materials_arrived_date) return false;
      const arrived = new Date(po.materials_arrived_date);
      return isToday(arrived);
    });

    const pendingDelivery = materialOrders.filter(po => {
      if (!po.delivery_date || po.materials_arrived_date) return false;
      const delivery = new Date(po.delivery_date);
      return !isPast(delivery) && !isToday(delivery);
    });

    const storeBreakdown = soldQuotes.reduce((acc, q) => {
      const key = q.store_name || 'Unknown Store';
      if (!acc[key]) acc[key] = { count: 0, total: 0 };
      acc[key].count += 1;
      acc[key].total += (materialsByQuote[q.id] || []).reduce((s, m) => s + (m.total_allowance || 0), 0);
      return acc;
    }, {});

    const topStores = Object.entries(storeBreakdown)
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 3)
      .map(([store, { count, total }]) => ({ store, count, total }));

    const editedSoldQuotes = computeEditedSoldQuotes(soldQuotes, materialLogs);

    // Sold jobs with an upcoming customer delivery date and/or job start date
    // (today or in the future) — surfaced as a weekly purchasing flag.
    const pad = n => String(n).padStart(2, '0');
    const todayStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    const upcomingDelivery = soldQuotes
      .filter(q => (q.customer_delivery_date || '') >= todayStr)
      .sort((a, b) => (a.customer_delivery_date || '').localeCompare(b.customer_delivery_date || ''));
    const upcomingStart = soldQuotes
      .filter(q => (q.job_start_date || '') >= todayStr)
      .sort((a, b) => (a.job_start_date || '').localeCompare(b.job_start_date || ''));

    const pendingRequests = materialRequests.filter(r => r.status === 'pending');

    return {
      stats: {
        pendingRequests: pendingRequests.length,
        totalOrders: soldQuotes.length,
        totalAllowance,
        overdueOnline: overdueOnline.length,
        incompletePOs: incompletePOs.length,
        completePOs: completePOs.length,
        sentPOs: sentPOs.length,
        deliveredPOs: deliveredPOs.length,
        arrivedToday: arrivedToday.length,
        pendingDelivery: pendingDelivery.length,
        editedJobs: editedSoldQuotes.length,
        upcomingDelivery: upcomingDelivery.length,
        upcomingStart: upcomingStart.length,
        topStores,
      },
      itemLists: {
        incompletePOs,
        completePOs,
        sentPOs,
        deliveredPOs,
        arrivedToday,
        pendingDelivery,
        allSoldQuotes: soldQuotes,
        overdueOnline,
        editedSoldQuotes: editedSoldQuotes.map(e => e.quote),
        upcomingDelivery,
        upcomingStart,
        pendingRequests,
      },
    };
  }, [quotes, materials, materialOrders, materialLogs, materialRequests, today]);

  function openSheet(title, key, type) {
    setSheet({ title, items: itemLists[key] || [], type });
  }

  return (
    <>
      <Card className="p-5 mb-6 border-primary/20 bg-gradient-to-r from-primary/5 to-secondary/5">
        <div className="flex items-center gap-2 mb-4">
          <ClipboardList className="w-5 h-5 text-primary" />
          <h3 className="text-base font-bold text-foreground">Daily Purchasing Briefing</h3>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
          <div
            className="p-3 rounded-lg bg-white border shadow-sm cursor-pointer hover:border-blue-300 hover:shadow-md transition-all"
            onClick={() => openSheet('Active Sold Orders', 'allSoldQuotes', 'quote')}
          >
            <div className="flex items-center gap-2 mb-1">
              <Package className="w-4 h-4 text-blue-600" />
              <span className="text-xs font-medium text-muted-foreground">Active Orders</span>
            </div>
            <p className="text-xl font-bold text-foreground">{stats.totalOrders}</p>
          </div>

          <div
            className={`p-3 rounded-lg bg-white border shadow-sm cursor-pointer transition-all ${stats.pendingRequests > 0 ? 'border-orange-200 hover:border-orange-400 hover:shadow-md' : 'hover:border-muted-foreground/30'}`}
            onClick={() => onGoToRequests ? onGoToRequests('pmreq') : openSheet('Pending PM Material Requests', 'pendingRequests', 'materialRequest')}
          >
            <div className="flex items-center gap-2 mb-1">
              <PackagePlus className={`w-4 h-4 ${stats.pendingRequests > 0 ? 'text-orange-600' : 'text-muted-foreground'}`} />
              <span className="text-xs font-medium text-muted-foreground">PM Requests</span>
            </div>
            <p className={`text-xl font-bold ${stats.pendingRequests > 0 ? 'text-orange-700' : 'text-foreground'}`}>
              {stats.pendingRequests} pending
            </p>
          </div>

          <div className="p-3 rounded-lg bg-white border shadow-sm">
            <div className="flex items-center gap-2 mb-1">
              <TrendingUp className="w-4 h-4 text-primary" />
              <span className="text-xs font-medium text-muted-foreground">Total Value</span>
            </div>
            <p className="text-xl font-bold text-primary">${stats.totalAllowance.toLocaleString('en-CA', { maximumFractionDigits: 0 })}</p>
          </div>

          <div
            className={`p-3 rounded-lg bg-white border shadow-sm cursor-pointer hover:shadow-md transition-all ${stats.overdueOnline > 0 ? 'hover:border-red-300' : 'hover:border-emerald-300'}`}
            onClick={() => openSheet('Overdue Online Orders', 'overdueOnline', 'overdueLineItem')}
          >
            <div className="flex items-center gap-2 mb-1">
              <AlertTriangle className="w-4 h-4 text-red-500" />
              <span className="text-xs font-medium text-muted-foreground">Overdue</span>
            </div>
            <p className={`text-xl font-bold ${stats.overdueOnline > 0 ? 'text-red-600' : 'text-emerald-600'}`}>{stats.overdueOnline}</p>
          </div>

          <div
            className="p-3 rounded-lg bg-white border shadow-sm cursor-pointer hover:border-blue-300 hover:shadow-md transition-all"
            onClick={() => openSheet('POs Sent to Vendor', 'sentPOs', 'materialOrder')}
          >
            <div className="flex items-center gap-2 mb-1">
              <Send className="w-4 h-4 text-blue-600" />
              <span className="text-xs font-medium text-muted-foreground">POs Sent</span>
            </div>
            <p className="text-xl font-bold text-blue-600">{stats.sentPOs}</p>
            <p className="text-[11px] mt-0.5">
              <span className="text-emerald-600 font-medium">{stats.deliveredPOs} delivered</span>
              <span className="text-muted-foreground/50"> · </span>
              <span className="text-amber-600 font-medium">{stats.sentPOs - stats.deliveredPOs} pending</span>
            </p>
          </div>

          <div
            className={`p-3 rounded-lg bg-white border shadow-sm cursor-pointer hover:shadow-md transition-all ${stats.editedJobs > 0 ? 'hover:border-purple-400 border-purple-200' : 'hover:border-muted-foreground/30'}`}
            onClick={() => openSheet('Materials Edited Since Sold', 'editedSoldQuotes', 'editedQuotes')}
          >
            <div className="flex items-center gap-2 mb-1">
              <PencilLine className={`w-4 h-4 ${stats.editedJobs > 0 ? 'text-purple-700' : 'text-muted-foreground'}`} />
              <span className="text-xs font-medium text-muted-foreground">Materials Edited</span>
            </div>
            <p className={`text-xl font-bold ${stats.editedJobs > 0 ? 'text-purple-700' : 'text-foreground'}`}>
              {stats.editedJobs} job{stats.editedJobs !== 1 ? 's' : ''}
            </p>
          </div>

          <div
            className={`p-3 rounded-lg bg-white border shadow-sm cursor-pointer hover:shadow-md transition-all ${stats.upcomingDelivery > 0 ? 'border-amber-200 hover:border-amber-300' : 'hover:border-muted-foreground/30'}`}
            onClick={() => openSheet('Upcoming Customer Delivery Dates', 'upcomingDelivery', 'upcomingDates')}
          >
            <div className="flex items-center gap-2 mb-1">
              <CalendarClock className={`w-4 h-4 ${stats.upcomingDelivery > 0 ? 'text-amber-600' : 'text-muted-foreground'}`} />
              <span className="text-xs font-medium text-muted-foreground">Upcoming Delivery</span>
            </div>
            <p className={`text-xl font-bold ${stats.upcomingDelivery > 0 ? 'text-amber-700' : 'text-foreground'}`}>
              {stats.upcomingDelivery} job{stats.upcomingDelivery !== 1 ? 's' : ''}
            </p>
          </div>

          <div
            className={`p-3 rounded-lg bg-white border shadow-sm cursor-pointer hover:shadow-md transition-all ${stats.upcomingStart > 0 ? 'border-teal-200 hover:border-teal-300' : 'hover:border-muted-foreground/30'}`}
            onClick={() => openSheet('Upcoming Job Start Dates', 'upcomingStart', 'upcomingDates')}
          >
            <div className="flex items-center gap-2 mb-1">
              <CalendarClock className={`w-4 h-4 ${stats.upcomingStart > 0 ? 'text-teal-600' : 'text-muted-foreground'}`} />
              <span className="text-xs font-medium text-muted-foreground">Upcoming Start</span>
            </div>
            <p className={`text-xl font-bold ${stats.upcomingStart > 0 ? 'text-teal-700' : 'text-foreground'}`}>
              {stats.upcomingStart} job{stats.upcomingStart !== 1 ? 's' : ''}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-3 rounded-lg bg-muted/30">
            <p className="text-xs font-semibold text-muted-foreground mb-2">Today's Activity</p>
            <div className="space-y-1">
              <div className="flex justify-between text-sm cursor-pointer hover:opacity-70" onClick={() => openSheet('Arrived Today', 'arrivedToday', 'materialOrder')}>
                <span className="text-foreground">Arrived</span>
                <span className="font-semibold text-emerald-600">{stats.arrivedToday} orders</span>
              </div>
              <div className="flex justify-between text-sm cursor-pointer hover:opacity-70" onClick={() => openSheet('Pending Delivery', 'pendingDelivery', 'materialOrder')}>
                <span className="text-foreground">Pending Delivery</span>
                <span className="font-semibold text-amber-600">{stats.pendingDelivery} orders</span>
              </div>
              <div className="flex justify-between text-sm cursor-pointer hover:opacity-70" onClick={() => openSheet('Incomplete POs', 'incompletePOs', 'materialOrder')}>
                <span className="text-foreground">Incomplete</span>
                <span className="font-semibold text-amber-600">{stats.incompletePOs} POs</span>
              </div>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-muted/30">
            <p className="text-xs font-semibold text-muted-foreground mb-2">Top Stores by Value</p>
            <div className="space-y-1">
              {stats.topStores.length > 0 ? (
                stats.topStores.map((s, i) => (
                  <div key={s.store} className="flex justify-between text-sm">
                    <span className="text-foreground truncate max-w-[150px]">{i + 1}. {s.store}</span>
                    <span className="font-semibold text-primary">${s.total.toLocaleString('en-CA', { maximumFractionDigits: 0 })}</span>
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground italic">No orders yet</p>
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