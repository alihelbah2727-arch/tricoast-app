import React, { useState, useMemo, useEffect } from 'react';
import { useQueryClient, useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import {
  ChevronDown, ChevronRight, CheckCircle2, Clock, AlertTriangle,
  Wrench, User, UserCog, MessageSquare, Eye, HardHat, ArrowUpDown, CalendarCheck, ExternalLink,
  Package, CalendarClock, CalendarDays, Truck, FileText, ClipboardList, BadgeCheck, Loader2, ShieldAlert, Lock
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Link } from 'react-router-dom';
import StatusPill from '@/components/StatusPill';
import AddOnTypeBadge from '@/components/quote/AddOnTypeBadge';
import SchedulingReadinessBadge from '@/components/scheduling/SchedulingReadinessBadge';
import UnifiedScopeMaterialsView from '@/components/scheduling/UnifiedScopeMaterialsView';
import ActionItemsPanel from '@/components/scheduling/ActionItemsPanel';
import LeadProgressBar from '@/components/leads/LeadProgressBar';
import SchedulingEmailActions from '@/components/scheduling/SchedulingEmailActions';
import PurchasingActionMenu from '@/components/purchasing/PurchasingActionMenu';
import DeliveryTimePromptDialog from '@/components/scheduling/DeliveryTimePromptDialog';
import { getCriticalGates } from '@/lib/schedulingGates';

// Returns true if any start date on the quote is within 14 days
function isWithin2Weeks(quote) {
  const dates = [];
  if (quote.job_start_date) dates.push(quote.job_start_date);
  const tradeDates = Object.values(quote.trade_start_dates || {})
    .map(v => (typeof v === 'object' ? v?.date : v))
    .filter(Boolean);
  dates.push(...tradeDates);
  if (dates.length === 0) return false;
  const earliest = dates.sort()[0];
  const diffDays = (new Date(earliest + 'T00:00:00') - new Date()) / (1000 * 60 * 60 * 24);
  return diffDays <= 14;
}

const URGENCY_ROW_CLASS = {
  CRITICAL: 'bg-red-50/40 border-l-4 border-l-red-400',
  Urgent:   'bg-orange-50/30 border-l-4 border-l-orange-400',
  Overdue:  'bg-amber-50/20 border-l-4 border-l-amber-400',
};

export default function SchedulingDataGrid({
  rows,
  allQuotes = [],
  paymentUrgencyByQuote,
  payment1VerifiedByQuote,
  materialEtaByQuote,
  materialLineItems,
  staleQuoteIds,
  canEditScopes,
  servicesByQuote,
  onCommentOpen,
  onDetailOpen,
  onSendGeneralLabour,
  onScopeOpen,
  onScheduleOpen,
  contractors,
  quoteReports = [],
  materialOrders = [],
  sortMode,
}) {
  // Fetch pending scope reviews
  const { data: scopeReviews = [] } = useQuery({
    queryKey: ['scope-reviews-pending'],
    queryFn: () => base44.entities.ScopeReview.filter({ status: 'Pending' }),
    staleTime: 60000,
  });

  const pendingReviewsByQuote = React.useMemo(() => {
    const map = {};
    scopeReviews.forEach(r => {
      if (!map[r.quote_id]) map[r.quote_id] = [];
      map[r.quote_id].push(r);
    });
    return map;
  }, [scopeReviews]);

  const [expandedId, setExpandedId] = useState(null);
  const [togglingId, setTogglingId] = useState(null); // kept for compat but unused
  const [sortCol, setSortCol] = useState(null);
  const [completingId, setCompletingId] = useState(null);
  const [confirmCompleteId, setConfirmCompleteId] = useState(null);
  const [sortDir, setSortDir] = useState('asc');

  // The filter-bar Sort dropdown (sortMode) is the authoritative row order.
  // Clear any sticky column-header sort whenever it changes so the dropdown
  // is always reflected — otherwise a previously-clicked column silently
  // overrides the dropdown and the table looks like it isn't sorting.
  useEffect(() => {
    setSortCol(null);
    setSortDir('asc');
  }, [sortMode]);
  const [acknowledgingScopeId, setAcknowledgingScopeId] = useState(null);
  const queryClient = useQueryClient();
  const now = new Date();

  const handleMarkComplete = async (q) => {
    setCompletingId(q.id);
    try {
      // 1 & 2. Set quote status + verify P3 via the role-guarded setter.
      const reports = await base44.entities.QuoteReport.filter({ quote_id: q.id });
      const today = new Date().toISOString().split('T')[0];
      await base44.functions.invoke('updateFinancialFields', {
        quote_id: q.id,
        quote_fields: { status: 'Sold Paid in Full' },
        report_id: reports[0]?.id,
        report_fields: {
          payment_3_verified: true,
          payment_3_date: reports[0]?.payment_3_date || today,
        },
      });

      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quote-reports'] });
      toast.success(`${q.customer_name} marked as complete`);
      setConfirmCompleteId(null);
    } catch (e) {
      toast.error('Failed to mark as complete');
    }
    setCompletingId(null);
  };

  const [savingDate, setSavingDate] = useState(null);
  const [deliveryTimePrompt, setDeliveryTimePrompt] = useState(null); // { quoteId, startDate, deliveryDate }

  const saveDeliveryDate = async (quoteId, value) => {
    setSavingDate(`deliver:${quoteId}`);
    try {
      await base44.functions.invoke('updateSchedulingStep', { quote_id: quoteId, fields: { customer_delivery_date: value || null } });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      if (value) {
        try { await base44.functions.invoke('notifyCustomerDeliveryDate', { quoteId, deliveryDate: value }); }
        catch (e) { /* notification is best-effort */ }
      }
      toast.success(value ? 'Delivery date saved' : 'Delivery date cleared');
      // Re-open the delivery time prompt for the date just saved (new or edited)
      // so the customer's time window is always set against the current date.
      if (value) {
        const q = rows.find(r => r.id === quoteId);
        setDeliveryTimePrompt({ quoteId, startDate: q?.job_start_date || '', deliveryDate: value });
      }
    } catch (e) {
      toast.error('Failed to save delivery date');
    }
    setSavingDate(null);
  };

  const saveStartDate = async (quoteId, value) => {
    setSavingDate(`start:${quoteId}`);
    try {
      const updates = { job_start_date: value || null };
      // Auto-populate delivery date = start date − 3 days when no delivery date is set
      if (value) {
        const q = rows.find(r => r.id === quoteId);
        if (q && !q.customer_delivery_date) {
          const start = new Date(value + 'T12:00:00');
          start.setDate(start.getDate() - 3);
          updates.customer_delivery_date = start.toISOString().split('T')[0];
        }
      }
      await base44.functions.invoke('updateSchedulingStep', { quote_id: quoteId, fields: updates });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      toast.success(value ? 'Job start date saved' : 'Job start date cleared');
      // Fire start-date notification in the background so it doesn't block the UI
      if (value) {
        base44.functions.invoke('notifyJobStartDate', { quoteId, startDate: value }).catch(() => {});
        const q = rows.find(r => r.id === quoteId);
        const deliveryDate = updates.customer_delivery_date || q?.customer_delivery_date || '';
        // Only prompt if no delivery time has been set yet for this job.
        if (!q?.customer_delivery_time) {
          setDeliveryTimePrompt({ quoteId, startDate: value, deliveryDate });
        }
      }
    } catch (e) {
      toast.error('Failed to save job start date');
    }
    setSavingDate(null);
  };

  const saveDeliveryTime = async (quoteId, deliveryTime, instructions, deliveryTimeEnd) => {
    try {
      await base44.functions.invoke('updateSchedulingStep', { quote_id: quoteId, fields: { customer_delivery_time: deliveryTime || null, customer_delivery_time_end: deliveryTimeEnd || null, customer_delivery_instructions: instructions || null } });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      toast.success(deliveryTime ? 'Delivery time saved' : 'Delivery time cleared');
    } catch (e) {
      toast.error('Failed to save delivery time');
    }
  };

  const handleAcknowledgeScopeChange = async (q) => {
    if (!window.confirm('Acknowledge the scope change and clear the flag for this job?')) return;
    setAcknowledgingScopeId(q.id);
    try {
      await base44.entities.Quote.update(q.id, { scope_change_for_scheduling: false });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      toast.success('Scope change acknowledged');
    } catch (e) {
      toast.error('Failed to acknowledge scope change');
    } finally {
      setAcknowledgingScopeId(null);
    }
  };

  const toggleSort = (col) => {
    if (sortCol === col) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortCol(col); setSortDir('asc'); }
  };

  // When no column-header sort is active, use the parent's order verbatim
  // (the filter-bar Sort dropdown is authoritative). Only re-sort when a
  // column header has been clicked.
  const sorted = sortCol ? [...rows].sort((a, b) => {
    let av = a[sortCol] ?? '';
    let bv = b[sortCol] ?? '';
    if (sortCol === 'urgency') {
      const order = { CRITICAL: 0, Urgent: 1, Overdue: 2, '': 3 };
      av = order[paymentUrgencyByQuote[a.id]?.label ?? ''] ?? 3;
      bv = order[paymentUrgencyByQuote[b.id]?.label ?? ''] ?? 3;
      return sortDir === 'asc' ? av - bv : bv - av;
    }
    if (sortCol === 'updated_date') {
      av = new Date(av).getTime();
      bv = new Date(bv).getTime();
      return sortDir === 'asc' ? av - bv : bv - av;
    }
    return sortDir === 'asc'
      ? String(av).localeCompare(String(bv))
      : String(bv).localeCompare(String(av));
  }) : rows;

  const SortTh = ({ col, label, className = '' }) => (
    <th
      className={`px-2 py-2.5 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer select-none hover:text-foreground whitespace-nowrap ${className}`}
      onClick={() => toggleSort(col)}
    >
      <span className="flex items-center gap-1">
        {label}
        <ArrowUpDown className={`w-3 h-3 ${sortCol === col ? 'text-primary' : 'opacity-30'}`} />
      </span>
    </th>
  );

  return (
    <div className="border rounded-xl overflow-hidden bg-card shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead className="bg-muted/50 border-b sticky top-0 z-10">
            <tr>
              <th className="w-6 px-2 py-2.5" />
              <SortTh col="quote_number" label="Quote / Job" />
              <SortTh col="customer_name" label="Customer" />
              <SortTh col="urgency" label="Priority" />
              <th className="px-2 py-2.5 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
              <th className="px-2 py-2.5 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap">Materials</th>
              <th className="px-1 py-2.5 text-center text-[10px] font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap">
                <span className="flex flex-col items-center leading-none gap-0.5"><CalendarCheck className="w-3 h-3" />Start</span>
              </th>
              <th className="px-1 py-2.5 text-center text-[10px] font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap">
                <span className="flex flex-col items-center leading-none gap-0.5"><CalendarClock className="w-3 h-3" />Deliv.</span>
              </th>
              <th className="px-2 py-2.5 text-right text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {sorted.map((q) => {
              const isExpanded = expandedId === q.id;
              const urgency = paymentUrgencyByQuote[q.id];
              const p1Verified = payment1VerifiedByQuote[q.id];
              const p1Known = q.id in payment1VerifiedByQuote;
              const isStale = staleQuoteIds.has(q.id);
              const matEta = materialEtaByQuote[q.id];
              const hasOnlineMaterials = matEta && matEta.total > 0;
              const allEtaEntered = hasOnlineMaterials && matEta.withEta === matEta.total;
              const latestEta = allEtaEntered
                ? materialLineItems.filter(m => m.quote_id === q.id && m.source === 'Online' && m.eta).map(m => m.eta).sort().pop()
                : null;
              const hasScheduled = q.trade_start_dates && Object.values(q.trade_start_dates).some(v => v);
              const gate = getCriticalGates({ quote: q, p1Verified: payment1VerifiedByQuote[q.id] });
              const rowClass = urgency ? URGENCY_ROW_CLASS[urgency.label] || '' : isStale ? 'border-l-4 border-l-amber-300' : '';

              return (
                <React.Fragment key={q.id}>
                  {/* ── Main Row ── */}
                  <tr
                    className={`group cursor-pointer transition-colors hover:bg-muted/40 ${rowClass} ${isExpanded ? 'bg-muted/30' : ''}`}
                    onClick={() => setExpandedId(isExpanded ? null : q.id)}
                  >
                    {/* Expand chevron */}
                    <td className="px-3 py-3 text-muted-foreground">
                      {isExpanded
                        ? <ChevronDown className="w-4 h-4 text-primary" />
                        : <ChevronRight className="w-4 h-4 group-hover:text-foreground" />}
                    </td>

                    {/* Quote / Job # */}
                    <td className="px-2 py-2">
                      <div className="flex flex-col gap-0.5 min-w-[100px]">
                        <span className="font-mono text-xs font-semibold text-primary flex items-center gap-1.5">
                          {q.status === 'Sold' || q.status === 'Sold Paid in Full' ? 'Job' : 'Quote'} {q.quote_number || '—'}
                          <AddOnTypeBadge quote={q} />
                        </span>
                      </div>
                    </td>

                    {/* Customer */}
                    <td className="px-2 py-2">
                      <div className="flex flex-col gap-0.5">
                        <span className="font-medium text-foreground flex items-center gap-1.5">
                          {q.customer_name}
                          <AddOnTypeBadge quote={q} />
                        </span>
                        <span className="text-xs text-muted-foreground flex items-center gap-1">
                          <Wrench className="w-3 h-3 shrink-0" />{q.renovation_type || '—'}
                        </span>
                        {q.sales_rep_name && (
                          <span className="text-xs text-muted-foreground flex items-center gap-1">
                            <User className="w-3 h-3 shrink-0" />{q.sales_rep_name}
                          </span>
                        )}
                        {q.project_manager_name && (
                          <span className="text-xs text-teal-700 font-medium flex items-center gap-1">
                            <UserCog className="w-3 h-3 shrink-0" />PM: {q.project_manager_name}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Priority / Urgency */}
                    <td className="px-2 py-2" title={urgency ? (
                      urgency.label === 'CRITICAL' || urgency.label === 'Urgent'
                        ? `${urgency.label}: ${urgency.days} days since P1 verified — no trade start dates set`
                        : `Overdue: ${urgency.days} days since P1 verification email — scheduling not yet notified`
                    ) : isStale ? 'Stale: no updates in over 48 hours' : ''}>
                      {urgency ? (
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-medium ${urgency.color}`}>
                          {urgency.emoji} {urgency.label}
                        </span>
                      ) : isStale ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-medium">
                          <AlertTriangle className="w-3 h-3" />Stale
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground/50">—</span>
                      )}
                    </td>

                    {/* Status */}
                    <td className="px-2 py-2">
                      <div className="flex flex-col gap-1">
                        <StatusPill status={q.status} />
                        {p1Known && (
                          p1Verified
                            ? <span className="inline-flex items-center gap-1 text-xs text-emerald-700"><CheckCircle2 className="w-3 h-3" />P1 ✓</span>
                            : <span className="inline-flex items-center gap-1 text-xs text-slate-400"><Clock className="w-3 h-3" />Awaiting P1</span>
                        )}
                        {(() => {
                          const r = quoteReports.find(r => r.quote_id === q.id);
                          if (r?.payment_2_verified) return <span className="inline-flex items-center gap-1 text-xs text-blue-700"><CheckCircle2 className="w-3 h-3" />P2 ✓</span>;
                          if (r?.payment_3_verified) return <span className="inline-flex items-center gap-1 text-xs text-purple-700"><CheckCircle2 className="w-3 h-3" />P3 ✓</span>;
                          return null;
                        })()}
                        {hasScheduled && (
                          <span className="inline-flex items-center gap-1 text-xs text-teal-700"><CheckCircle2 className="w-3 h-3" />Scheduled</span>
                        )}
                        {pendingReviewsByQuote[q.id]?.length > 0 && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-orange-100 text-orange-700 text-xs font-medium">
                            <ClipboardList className="w-3 h-3" />{pendingReviewsByQuote[q.id].length} Scope Review{pendingReviewsByQuote[q.id].length > 1 ? 's' : ''} Pending
                          </span>
                        )}
                        {q.scope_change_for_scheduling && (
                          <button
                            type="button"
                            title={`After Sold notes updated${q.scope_change_for_scheduling_at ? ` · ${new Date(q.scope_change_for_scheduling_at).toLocaleString('en-CA')}` : ''}${q.scope_change_for_scheduling_note ? `\n\n"${q.scope_change_for_scheduling_note}"` : ''}\n\nClick to acknowledge & clear flag`}
                            onClick={(e) => { e.stopPropagation(); handleAcknowledgeScopeChange(q); }}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700 text-xs font-medium hover:bg-rose-200 transition-colors"
                          >
                            {acknowledgingScopeId === q.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <ShieldAlert className="w-3 h-3" />}
                            Scope Changed
                          </button>
                        )}
                      </div>
                    </td>

                    {/* Materials ETA */}
                    <td className="px-2 py-2">
                      {!hasOnlineMaterials ? (
                        <span className="text-xs text-muted-foreground/40">—</span>
                      ) : allEtaEntered ? (
                        <div className="flex flex-col gap-0.5">
                          <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3 h-3" />All ETAs set
                          </span>
                          {latestEta && (
                            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                              <CalendarClock className="w-3 h-3" />
                              {new Date(latestEta + 'T12:00:00').toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' })}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="flex flex-col gap-0.5">
                          <span className="inline-flex items-center gap-1 text-xs text-amber-700 font-medium">
                            <AlertTriangle className="w-3 h-3" />{matEta.withEta}/{matEta.total} ETAs
                          </span>
                          <span className="text-xs text-amber-600/70">Missing {matEta.total - matEta.withEta}</span>
                        </div>
                      )}
                    </td>

                    {/* Job Start Date */}
                    <td className="px-1 py-2" onClick={e => e.stopPropagation()}>
                      <div className="relative flex items-center justify-center w-[104px]">
                        <input
                          type="date"
                          key={`${q.id}-s-${q.job_start_date || ''}`}
                          defaultValue={q.job_start_date || ''}
                          disabled={!canEditScopes || !gate.gatesMet}
                          title={!gate.gatesMet ? gate.reason : 'Job start date'}
                          className="text-[11px] border border-input rounded px-1 py-0.5 w-full bg-background focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50 disabled:cursor-not-allowed"
                          onChange={(e) => {
                            if (e.target.value && e.target.value !== (q.job_start_date || '')) saveStartDate(q.id, e.target.value);
                          }}
                          onBlur={(e) => {
                            if (e.target.value === (q.job_start_date || '')) return;
                            saveStartDate(q.id, e.target.value);
                          }}
                        />
                        {savingDate === `start:${q.id}` && (
                          <Loader2 className="absolute right-1 w-3.5 h-3.5 animate-spin text-muted-foreground pointer-events-none" />
                        )}
                      </div>
                    </td>

                    {/* Delivery Date */}
                    <td className="px-1 py-2" onClick={e => e.stopPropagation()}>
                      <div className="relative flex items-center justify-center w-[104px]">
                        <input
                          type="date"
                          key={`${q.id}-d-${q.customer_delivery_date || ''}`}
                          defaultValue={q.customer_delivery_date || ''}
                          disabled={!canEditScopes || !q.job_start_date || !gate.gatesMet}
                          title={!gate.gatesMet ? gate.reason : !q.job_start_date ? 'Enter a start date first' : 'Customer requested delivery date'}
                          className="text-[11px] border border-input rounded px-1 py-0.5 w-full bg-background focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50 disabled:cursor-not-allowed"
                          onChange={(e) => {
                            const existing = q.customer_delivery_date || '';
                            if (e.target.value && e.target.value !== existing) saveDeliveryDate(q.id, e.target.value);
                          }}
                          onBlur={(e) => {
                            const existing = q.customer_delivery_date || '';
                            if (e.target.value === existing) return;
                            saveDeliveryDate(q.id, e.target.value);
                          }}
                        />
                        {savingDate === `deliver:${q.id}` && (
                          <Loader2 className="absolute right-1 w-3.5 h-3.5 animate-spin text-muted-foreground pointer-events-none" />
                        )}
                      </div>
                      {canEditScopes && q.job_start_date && gate.gatesMet ? (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setDeliveryTimePrompt({ quoteId: q.id, startDate: q.job_start_date, deliveryDate: q.customer_delivery_date || '' }); }}
                          className="mt-0.5 text-[10px] flex items-center justify-center gap-0.5 text-muted-foreground hover:text-primary transition-colors"
                          title="Adjust delivery time & instructions"
                        >
                          <Clock className="w-2.5 h-2.5" /> {q.customer_delivery_time || 'Set time'}
                        </button>
                      ) : q.customer_delivery_time ? (
                        <div className="mt-0.5 text-[10px] text-muted-foreground flex items-center justify-center gap-0.5" title="Customer delivery time">
                          <Clock className="w-2.5 h-2.5" /> {q.customer_delivery_time}
                        </div>
                      ) : null}
                    </td>

                    {/* Actions */}
                     <td className="px-2 py-2 text-right" onClick={e => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1">
                        {(() => {
                          if (!gate.gatesMet) {
                            return (
                              <span
                                title={gate.reason}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 border border-amber-300 text-amber-700 cursor-not-allowed"
                              >
                                <Lock className="w-3.5 h-3.5" />
                                Locked
                              </span>
                            );
                          }
                          const within2Wks = isWithin2Weeks(q);
                          const hasContractors = Object.values(q.trade_contractors || {}).some(n => n && n.trim());
                          const needsAcceptanceCheck = within2Wks && hasContractors && !q.contractor_acceptance_verified;
                          if (needsAcceptanceCheck) {
                            return (
                              <span
                                title="Contractor acceptance must be verified before scheduling (within 2 weeks of start date)"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-orange-50 border border-orange-300 text-orange-700 cursor-not-allowed"
                              >
                                <ShieldAlert className="w-3.5 h-3.5" />
                                Acceptance Required
                              </span>
                            );
                          }
                          if (q.scheduling_ready === true) {
                            return (
                              <Button
                                size="sm"
                                variant="default"
                                className="h-7 px-2.5 text-xs gap-1.5 bg-teal-600 hover:bg-teal-700 text-white"
                                title="Schedule Job"
                                onClick={(e) => { e.stopPropagation(); onScheduleOpen ? onScheduleOpen(q) : onScopeOpen(q); }}
                              >
                                <CalendarCheck className="w-3.5 h-3.5" />
                                Schedule
                              </Button>
                            );
                          }
                          return <SchedulingReadinessBadge quote={q} onRefreshed={() => queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] })} />;
                        })()}
                        {canEditScopes && (
                          <Button size="sm" variant="ghost" className="h-7 w-7 p-0" title={!gate.gatesMet ? gate.reason : 'Scope Documents'} disabled={!gate.gatesMet} onClick={(e) => { e.stopPropagation(); onScopeOpen(q); }}>
                            <HardHat className="w-3.5 h-3.5" />
                          </Button>
                        )}
                        <SchedulingEmailActions quote={q} allQuotes={allQuotes} compact onScheduleOpen={onScheduleOpen} />
                        <Button size="sm" variant="ghost" className="h-7 w-7 p-0" title="Comments" onClick={() => onCommentOpen(q.id, q.quote_number)}>
                          <MessageSquare className="w-3.5 h-3.5" />
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 w-7 p-0" title="View Details" onClick={() => onDetailOpen(q)}>
                          <Eye className="w-3.5 h-3.5" />
                        </Button>
                        <Link to={`/quote/${q.id}`} onClick={e => e.stopPropagation()} title="Open Quote Builder">
                          <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-primary hover:text-primary hover:bg-primary/10">
                            <ExternalLink className="w-3.5 h-3.5" />
                          </Button>
                        </Link>
                      </div>
                    </td>
                  </tr>

                  {/* ── Expanded Row ── */}
                  {isExpanded && (
                    <tr>
                      <td colSpan={9} className="bg-muted/20 border-t border-b border-muted px-0 py-0">
                        <div className="px-6 py-4">
                          {/* Action Items */}
                          <div className="mb-4">
                            <ActionItemsPanel
                              quote={q}
                              p1Verified={payment1VerifiedByQuote[q.id]}
                              matEta={materialEtaByQuote[q.id]}
                              materialLineItems={materialLineItems}
                              onToggleActioned={() => {}}
                              toggling={false}
                              onScheduleOpen={() => onScheduleOpen?.(q)}
                              onScopeOpen={() => onScopeOpen?.(q)}
                            />
                          </div>

                          {/* Override: Mark Job Complete */}
                          <div className="mb-4">
                            {confirmCompleteId === q.id ? (
                              <div className="flex items-center gap-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200">
                                <BadgeCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                                <span className="text-xs text-emerald-800 font-medium flex-1">Mark as complete? This sets status to "Sold Paid in Full" and verifies P3.</span>
                                <Button
                                  size="sm"
                                  className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                                  disabled={completingId === q.id}
                                  onClick={() => handleMarkComplete(q)}
                                >
                                  {completingId === q.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <BadgeCheck className="w-3 h-3" />}
                                  Confirm
                                </Button>
                                <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setConfirmCompleteId(null)}>Cancel</Button>
                              </div>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                                onClick={() => setConfirmCompleteId(q.id)}
                              >
                                <BadgeCheck className="w-3.5 h-3.5" />
                                Override — Mark Job Complete
                              </Button>
                            )}
                          </div>

                          {/* Scope Change Flag (After Sold Notes) */}
                          {q.scope_change_for_scheduling && (
                            <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200">
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-rose-700 flex items-center gap-1.5 mb-1">
                                    <ShieldAlert className="w-3.5 h-3.5" />Scope Changed — After Sold Notes Updated
                                  </p>
                                  {q.scope_change_for_scheduling_at && (
                                    <p className="text-xs text-rose-600 mb-1">{new Date(q.scope_change_for_scheduling_at).toLocaleString('en-CA')}</p>
                                  )}
                                  {q.scope_change_for_scheduling_note && (
                                    <p className="text-sm text-foreground whitespace-pre-wrap bg-white/60 rounded px-2 py-1.5 border border-rose-100">{q.scope_change_for_scheduling_note}</p>
                                  )}
                                </div>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs gap-1 border-rose-300 text-rose-700 hover:bg-rose-100 shrink-0"
                                  disabled={acknowledgingScopeId === q.id}
                                  onClick={(e) => { e.stopPropagation(); handleAcknowledgeScopeChange(q); }}
                                >
                                  {acknowledgingScopeId === q.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                                  Acknowledge
                                </Button>
                              </div>
                            </div>
                          )}

                          {/* Pending Scope Reviews */}
                          {pendingReviewsByQuote[q.id]?.length > 0 && (
                            <div className="mb-4 p-3 rounded-lg bg-orange-50 border border-orange-200">
                              <p className="text-xs font-semibold text-orange-700 flex items-center gap-1.5 mb-2">
                                <ClipboardList className="w-3.5 h-3.5" />Pending Scope Reviews ({pendingReviewsByQuote[q.id].length})
                              </p>
                              <div className="space-y-1.5">
                                {pendingReviewsByQuote[q.id].map(review => (
                                  <div key={review.id} className="flex items-center justify-between text-xs bg-white/60 rounded px-2 py-1.5 border border-orange-100">
                                    <div>
                                      <span className="font-medium text-orange-800">{review.trade} Scope</span>
                                      {review.requested_by_name && <span className="text-orange-600 ml-1.5">· Requested by {review.requested_by_name}</span>}
                                    </div>
                                    <span className="px-1.5 py-0.5 rounded-full bg-orange-100 text-orange-700 font-medium">Pending Review</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Material Order Notes */}
                          {(() => {
                            const mo = materialOrders.find(o => o.quote_id === q.id);
                            const hasOrderInfo = mo && (mo.finished_vendor_order_number || mo.rough_vendor_order_number || mo.delivery_date || mo.materials_arrived_date);
                            const latestComment = mo?.comments?.length > 0 ? mo.comments[mo.comments.length - 1] : null;
                            // Always show the card so the action menu is visible
                            return (
                              <div className="mb-4 p-3 rounded-lg bg-blue-50/50 border border-blue-100">
                                <div className="flex items-center justify-between mb-2">
                                  <p className="text-xs font-semibold text-blue-700 flex items-center gap-1.5">
                                    <Truck className="w-3.5 h-3.5" />Material Order Status
                                  </p>
                                  <PurchasingActionMenu quote={q} materialOrder={mo} compact />
                                </div>
                                <div className="flex flex-wrap gap-x-6 gap-y-1.5 text-xs">
                                  {mo?.finished_vendor_order_number && (
                                    <span className="text-muted-foreground flex items-center gap-1"><FileText className="w-3 h-3" />Finished PO: <span className="font-medium text-foreground ml-0.5">{mo.finished_vendor_order_number}</span></span>
                                  )}
                                  {mo?.rough_vendor_order_number && (
                                    <span className="text-muted-foreground flex items-center gap-1"><FileText className="w-3 h-3" />Rough PO: <span className="font-medium text-foreground ml-0.5">{mo.rough_vendor_order_number}</span></span>
                                  )}
                                  {mo?.delivery_date && (
                                    <span className="text-muted-foreground flex items-center gap-1"><CalendarClock className="w-3 h-3" />Expected: <span className="font-medium text-foreground ml-0.5">{new Date(mo.delivery_date + 'T12:00:00').toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' })}</span></span>
                                  )}
                                  {mo?.materials_arrived_date && (
                                    <span className="text-emerald-700 flex items-center gap-1 font-medium"><CheckCircle2 className="w-3 h-3" />Arrived: {new Date(mo.materials_arrived_date + 'T12:00:00').toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                                  )}
                                </div>
                                {!hasOrderInfo && !latestComment && (
                                  <p className="text-xs text-muted-foreground/60 italic">No order details yet.</p>
                                )}
                                {latestComment && (
                                  <p className="mt-2 text-xs text-muted-foreground italic border-t border-blue-100 pt-2">
                                    <span className="font-medium not-italic text-foreground">{latestComment.author}: </span>
                                    {latestComment.text}
                                  </p>
                                )}
                              </div>
                            );
                          })()}

                          {/* Inline scope summary + send */}
                          <div className="mb-3 flex items-start gap-4">
                            <div className="flex-1">
                              <UnifiedScopeMaterialsView quote={q} />
                            </div>
                            <div className="shrink-0 w-56 space-y-2">
                              {canEditScopes && (
                                <Button
                                  size="sm"
                                  variant="default"
                                  className="gap-1.5 h-8 text-xs w-full bg-teal-600 hover:bg-teal-700 text-white"
                                  onClick={() => onScheduleOpen(q)}
                                >
                                  <CalendarCheck className="w-3.5 h-3.5" />
                                  Schedule Job
                                </Button>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>

        {rows.length === 0 && (
          <div className="py-16 text-center">
            <p className="text-muted-foreground font-medium">No projects found</p>
            <p className="text-sm text-muted-foreground mt-1">Try adjusting your filters.</p>
          </div>
        )}
      </div>

      {rows.length > 0 && (
        <div className="px-4 py-2.5 border-t bg-muted/30 text-xs text-muted-foreground">
          {rows.length} project{rows.length !== 1 ? 's' : ''} · Click a row to expand scope & materials
        </div>
      )}

      <DeliveryTimePromptDialog
        open={!!deliveryTimePrompt}
        onOpenChange={(v) => !v && setDeliveryTimePrompt(null)}
        quote={deliveryTimePrompt ? rows.find((r) => r.id === deliveryTimePrompt.quoteId) : null}
        startDate={deliveryTimePrompt?.startDate || ''}
        deliveryDate={deliveryTimePrompt?.deliveryDate || ''}
        onSaved={(t, instr, tEnd) => deliveryTimePrompt && saveDeliveryTime(deliveryTimePrompt.quoteId, t, instr, tEnd)}
      />
    </div>
  );
}