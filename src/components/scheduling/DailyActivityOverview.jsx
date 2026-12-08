import React, { useState, useMemo } from 'react';
import { format, isToday, parseISO, isThisWeek } from 'date-fns';
import { formatLocalDate } from '@/lib/dateUtils';
import {
  CalendarDays, CheckCircle2, Clock, AlertTriangle, Package,
  ChevronDown, ChevronRight, Zap, CalendarClock, DollarSign, FileText,
  ArrowRight, Loader2, Phone, X
} from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { getAddOnType } from '@/lib/quoteUtils';
import OverviewItemList from '@/components/scheduling/OverviewItemList';

/** Adds quote id, parent id and add-on type to an overview item (derived from its link). */
function tagItem(item, quotes) {
  const quoteId = item.linkTo ? item.linkTo.split('/').pop() : null;
  const q = quotes.find(x => x.id === quoteId);
  return { ...item, quoteId, parentQuoteId: q?.parent_quote_id || null, addOnType: q ? getAddOnType(q) : null };
}

/**
 * The reference shown under a job: the lead's booking ID when it is known,
 * otherwise its lead number, otherwise the quote number. Never a truncated
 * record id, which reads as a wrong booking number.
 */
function jobRef(q, lead) {
  if (lead?.booking_id) return `Booking #${lead.booking_id}`;
  if (lead?.lead_number) return `Lead #${lead.lead_number}`;
  return `Job #${q.quote_number || ''}`;
}

/**
 * Builds a list of notable activity items across all quotes for "today's" overview.
 * Looks at: actioned today, scheduled today, P1 verified today, ETAs entered today, contracts signed today.
 */
function buildDailyActivity({ quotes, quoteReports, materialLineItems, leadByQuoteId }) {
  const activities = [];

  const todayStr = format(new Date(), 'yyyy-MM-dd');

  quotes.forEach(q => {
    const lead = q.lead_id ? leadByQuoteId[q.lead_id] : null;
    // Actioned today (scheduling_notified set and updated today)
    if (q.scheduling_notified && q.updated_date && isToday(new Date(q.updated_date))) {
      activities.push({
        id: `actioned-${q.id}`,
        type: 'actioned',
        icon: CheckCircle2,
        color: 'text-emerald-600',
        bg: 'bg-emerald-50',
        label: `${q.customer_name} marked as actioned`,
        sub: jobRef(q, lead),
        linkTo: `/quote/${q.id}`,
        ts: q.updated_date,
      });
    }

    // Trade dates scheduled today
    if (q.trade_start_dates) {
      Object.entries(q.trade_start_dates).forEach(([trade, date]) => {
        if (date && isToday(new Date(date))) {
          activities.push({
            id: `trade-${q.id}-${trade}`,
            type: 'scheduled',
            icon: CalendarClock,
            color: 'text-blue-600',
            bg: 'bg-blue-50',
            label: `${trade} start date set for ${q.customer_name}`,
            sub: jobRef(q, lead),
            linkTo: `/quote/${q.id}`,
            ts: date,
          });
        }
      });
    }

    // Contract signed today
    if (q.customer_signature_date && isToday(new Date(q.customer_signature_date))) {
      activities.push({
        id: `contract-${q.id}`,
        type: 'contract',
        icon: FileText,
        color: 'text-purple-600',
        bg: 'bg-purple-50',
        label: `Contract signed — ${q.customer_name}`,
        sub: jobRef(q, lead),
        linkTo: `/quote/${q.id}`,
        ts: q.customer_signature_date,
      });
    }
  });

  // P1 verified today
  quoteReports.forEach(r => {
    if (r.payment_1_verified && r.payment_1_email_sent_at && isToday(new Date(r.payment_1_email_sent_at))) {
      const q = quotes.find(q => q.id === r.quote_id);
      if (q) {
        const lead = q.lead_id ? leadByQuoteId[q.lead_id] : null;
        activities.push({
          id: `p1-${r.quote_id}`,
          type: 'p1',
          icon: DollarSign,
          color: 'text-teal-600',
          bg: 'bg-teal-50',
          label: `P1 verified — ${q.customer_name}`,
          sub: jobRef(q, lead),
          linkTo: `/quote/${q.id}`,
          ts: r.payment_1_email_sent_at,
        });
      }
    }
  });

  // Sort by timestamp descending (most recent first)
  activities.sort((a, b) => new Date(b.ts) - new Date(a.ts));
  return activities.map(a => tagItem(a, quotes));
}

/**
 * Builds a "pending for today" list — critical items that still need action.
 */
function buildPendingItems({ quotes, hubQuotes = [], payment1VerifiedByQuote, materialEtaByQuote, leadByQuoteId, reportByQuoteId = {} }) {
  const pending = [];

  quotes.forEach(q => {
    const p1 = payment1VerifiedByQuote[q.id];
    const lead = q.lead_id ? leadByQuoteId[q.lead_id] : null;

    // P1 verified but tentative start not yet called
    if (p1 && !q.called_tentative_start && !q.called_customer) {
      // The P1 verified date comes from the job's report (an add-on inherits its parent job's).
      const report = reportByQuoteId[q.id] || (q.parent_quote_id ? reportByQuoteId[q.parent_quote_id] : null);
      const p1Date = report?.payment_1_date || report?.payment_1_email_sent_at;
      pending.push({
        id: `schedule-${q.id}`,
        icon: CalendarDays,
        color: 'text-blue-600',
        bg: 'bg-blue-50',
        label: `Tentative Start Call needed — ${q.customer_name}`,
        sub: [jobRef(q, lead), p1Date ? `P1 verified ${formatLocalDate(p1Date)}` : null].filter(Boolean).join(' · '),
        linkTo: `/quote/${q.id}`,
        // A customer waiting on the tentative-start call pulses until they are called.
        pulse: true,
      });
    }

    // Online materials missing ETAs
    const matEta = materialEtaByQuote[q.id];
    if (matEta && matEta.total > 0 && matEta.withEta < matEta.total) {
      pending.push({
        id: `eta-${q.id}`,
        icon: Package,
        color: 'text-red-600',
        bg: 'bg-red-50',
        label: `Missing ETAs (${matEta.withEta}/${matEta.total}) — ${q.customer_name}`,
        sub: jobRef(q, lead),
        linkTo: `/quote/${q.id}`,
      });
    }
  });

  // Scheduling Hub action queue — sold jobs the hub still lists as needing action
  // (not yet marked actioned). Counted across the whole hub, not just the job on
  // screen, so "All caught up" never shows while a scheduling action is open.
  hubQuotes.forEach(q => {
    if (q.parent_quote_id || q.scheduling_notified || q.manually_archived || q.is_deleted) return;
    if (q.status !== 'Sold' && q.status !== 'Sold Paid in Full') return;
    const lead = q.lead_id ? leadByQuoteId[q.lead_id] : null;
    pending.push({
      id: `action-${q.id}`,
      icon: AlertTriangle,
      color: 'text-amber-600',
      bg: 'bg-amber-50',
      label: `Needs action — ${q.customer_name}`,
      sub: jobRef(q, lead),
      linkTo: `/quote/${q.id}`,
    });
  });

  // Hub action rows can be jobs outside the job on screen, so tag against both.
  const tagSource = hubQuotes.length ? [...quotes, ...hubQuotes] : quotes;
  return pending.map(p => tagItem(p, tagSource));
}

function CallCustomerDialog({ quote, onClose, onConfirm, saving }) {
  const [note, setNote] = useState('');
  if (!quote) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="bg-card border rounded-xl shadow-xl w-full max-w-sm mx-4 p-5" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-blue-50"><Phone className="w-4 h-4 text-blue-600" /></div>
            <div>
              <p className="text-sm font-semibold">Call Customer</p>
              <p className="text-xs text-muted-foreground">{quote.customer_name}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="w-4 h-4" /></button>
        </div>

        {quote.customer_phone && (
          <a href={`tel:${quote.customer_phone}`} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-50 text-blue-700 text-sm font-medium mb-4 hover:bg-blue-100 transition-colors w-full">
            <Phone className="w-4 h-4" />
            {quote.customer_phone}
          </a>
        )}

        <label className="text-xs font-medium text-muted-foreground block mb-1">Call Note (optional)</label>
        <textarea
          className="w-full px-3 py-2 rounded-md border border-input bg-background text-sm resize-none focus:outline-none focus:ring-1 focus:ring-ring mb-4"
          rows={3}
          placeholder="e.g. Left voicemail, confirmed tentative start for Aug 5..."
          value={note}
          onChange={e => setNote(e.target.value)}
        />

        <div className="flex gap-2 justify-end">
          <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
          <Button size="sm" onClick={() => onConfirm(note)} disabled={saving} className="gap-1.5">
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
            Mark as Called
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function DailyActivityOverview({ quotes: allQuotes, hubQuotes = [], quoteReports, materialLineItems, payment1VerifiedByQuote, materialEtaByQuote, schedulerLabelByQuoteId = {}, onScopeOpen, onScheduleOpen, onFilterNeedsAction, focusQuoteId = null }) {
  // Expanded by default so the day's pending actions are visible immediately;
  // the header still collapses it when the job detail is needed.
  const [open, setOpen] = useState(true);
  const [tab, setTab] = useState('pending');
  const [markingActioned, setMarkingActioned] = useState(null);
  const [callingCustomer, setCallingCustomer] = useState(null);
  const [callDialogQuote, setCallDialogQuote] = useState(null);
  // Quotes marked called this session — hidden immediately, before the refetch lands.
  const [calledIds, setCalledIds] = useState(() => new Set());
  const queryClient = useQueryClient();

  // Add-on / AFS quotes are included; they nest under their parent job in the list.
  // When a job is selected in the hub, the overview narrows to that job and its
  // own add-ons / AFS changes, so the list only shows items for that job.
  const quotes = useMemo(() => {
    if (!focusQuoteId) return allQuotes;
    return allQuotes.filter(q => q.id === focusQuoteId || q.parent_quote_id === focusQuoteId);
  }, [allQuotes, focusQuoteId]);

  const focusQuote = focusQuoteId ? allQuotes.find(q => q.id === focusQuoteId) : null;

  const { data: leads = [] } = useQuery({
    queryKey: ['leads-for-scheduling-grid'],
    queryFn: () => base44.entities.Lead.list('-created_date', 500),
    staleTime: 60000,
  });

  const leadByQuoteId = useMemo(() => {
    const map = {};
    // A quote's lead_id holds the lead's id, lead_number or booking_id depending
    // on how the job was created, so index all three to resolve the right lead.
    leads.forEach(l => {
      if (l.id) map[l.id] = l;
      if (l.lead_number) map[l.lead_number] = l;
      if (l.booking_id) map[l.booking_id] = l;
    });
    return map;
  }, [leads]);

  const reportByQuoteId = useMemo(() => {
    const map = {};
    (quoteReports || []).forEach(r => { if (r.quote_id) map[r.quote_id] = r; });
    return map;
  }, [quoteReports]);

  const markActioned = async (quoteId) => {
    setMarkingActioned(quoteId);
    try {
      await base44.entities.Quote.update(quoteId, { scheduling_notified: true });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      toast.success('Marked as actioned');
    } catch { toast.error('Failed to update'); }
    setMarkingActioned(null);
  };

  const markCalledTentative = async (note) => {
    const quoteId = callDialogQuote?.id;
    if (!quoteId) return;
    setCallingCustomer(quoteId);
    try {
      const nowIso = new Date().toISOString();
      const updates = { called_customer: true, called_customer_at: nowIso, called_tentative_start: true, called_tentative_start_at: nowIso };
      if (note?.trim()) {
        const q = allQuotes.find(q => q.id === quoteId);
        const existingNotes = q?.scheduling_notes || [];
        updates.scheduling_notes = [...existingNotes, {
          text: note.trim(),
          author: 'Scheduling',
          timestamp: new Date().toISOString(),
        }];
      }
      await base44.entities.Quote.update(quoteId, updates);
      setCalledIds(prev => new Set(prev).add(quoteId));
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      toast.success('Marked as called — customer contacted');
    } catch { toast.error('Failed to update'); }
    setCallingCustomer(null);
    setCallDialogQuote(null);
  };

  const activity = buildDailyActivity({ quotes, quoteReports, materialLineItems, leadByQuoteId });
  const rawPending = buildPendingItems({
    quotes: quotes.filter(q => !calledIds.has(q.id)),
    hubQuotes: hubQuotes.filter(q => !calledIds.has(q.id)),
    payment1VerifiedByQuote, materialEtaByQuote, leadByQuoteId, reportByQuoteId,
  });

  // Cap at 10 parent rows so the list stays compact; nested add-on rows ride along with their parent.
  const cappedPending = (() => {
    let parentCount = 0;
    return rawPending.filter(i => {
      if (i.parentQuoteId && rawPending.some(p => p.quoteId === i.parentQuoteId)) return true;
      parentCount += 1;
      return parentCount <= 10;
    });
  })();

  // Inject actions into pending items
  const pending = cappedPending.map(item => {
    if (item.id.startsWith('action-')) {
      const quoteId = item.id.replace('action-', '');
      const q = quotes.find(x => x.id === quoteId) || hubQuotes.find(x => x.id === quoteId);
      return { ...item, actions: [
        { label: 'Mark Actioned', icon: CheckCircle2, loading: markingActioned === quoteId, onClick: () => markActioned(quoteId), className: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' },
        { label: 'Open', icon: ArrowRight, onClick: () => onScopeOpen?.(q), className: 'bg-muted hover:bg-muted/80 text-foreground' },
      ]};
    }
    if (item.id.startsWith('schedule-')) {
      const quoteId = item.id.replace('schedule-', '');
      const q = quotes.find(q => q.id === quoteId);
      return { ...item, actions: [
        { label: 'Call Customer', icon: Phone, loading: callingCustomer === quoteId, onClick: () => setCallDialogQuote(q), className: 'bg-blue-50 text-blue-700 hover:bg-blue-100' },
      ]};
    }
    if (item.id.startsWith('eta-')) {
      const quoteId = item.id.replace('eta-', '');
      const q = quotes.find(q => q.id === quoteId);
      return { ...item, actions: [
        { label: 'Add ETAs', icon: Package, onClick: () => onScopeOpen?.(q), className: 'bg-red-50 text-red-700 hover:bg-red-100' },
      ]};
    }
    return item;
  });

  const todayLabel = format(new Date(), 'EEEE, MMMM d');

  return (
    <div className="border rounded-xl bg-card shadow-sm mb-6">
      {/* Header */}
      <button
        className="w-full flex items-center justify-between px-4 py-3 text-left"
        onClick={() => setOpen(o => !o)}
      >
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-primary/10">
            <Zap className="w-4 h-4 text-primary" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">Today's Overview</p>
            <p className="text-xs text-muted-foreground">
              {todayLabel}
              {focusQuote && (
                <span className="text-foreground/70">
                  {' · '}
                  <span className="font-medium">{focusQuote.quote_number || 'Selected job'}</span>
                  {focusQuote.customer_name ? ` — ${focusQuote.customer_name}` : ''}
                </span>
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {pending.length > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-semibold">
              {pending.length} pending
            </span>
          )}
          {activity.length > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold">
              {activity.length} done today
            </span>
          )}
          {open ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
        </div>
      </button>

      {open && (
        <div className="border-t">
          {/* Tab switcher */}
          <div className="flex gap-0 border-b px-4">
            <button
              onClick={() => setTab('pending')}
              className={`px-4 py-2 text-xs font-medium border-b-2 transition-all -mb-px ${tab === 'pending' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
            >
              Pending ({pending.length})
            </button>
            <button
              onClick={() => setTab('activity')}
              className={`px-4 py-2 text-xs font-medium border-b-2 transition-all -mb-px ${tab === 'activity' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
            >
              Done Today ({activity.length})
            </button>
          </div>

          <div className="px-2 py-2 max-h-44 overflow-y-auto">
            {tab === 'pending' && (
              pending.length === 0
                ? <p className="text-xs text-muted-foreground text-center py-6">🎉 All caught up — no pending scheduling actions!</p>
                : <OverviewItemList items={pending} schedulerLabelByQuoteId={schedulerLabelByQuoteId} />
            )}
            {tab === 'activity' && (
              activity.length === 0
                ? <p className="text-xs text-muted-foreground text-center py-6">No activity recorded today yet.</p>
                : <OverviewItemList items={activity} schedulerLabelByQuoteId={schedulerLabelByQuoteId} />
            )}
          </div>
        </div>
      )}

      <CallCustomerDialog
        quote={callDialogQuote}
        onClose={() => setCallDialogQuote(null)}
        onConfirm={markCalledTentative}
        saving={!!callingCustomer}
      />
    </div>
  );
}