import React, { useState, useMemo } from 'react';
import { format, isToday, parseISO, isThisWeek } from 'date-fns';
import {
  CalendarDays, CheckCircle2, Clock, AlertTriangle, Package,
  ChevronDown, ChevronRight, Zap, CalendarClock, DollarSign, FileText,
  ArrowRight, Loader2
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

/**
 * Builds a list of notable activity items across all quotes for "today's" overview.
 * Looks at: actioned today, scheduled today, P1 verified today, ETAs entered today, contracts signed today.
 */
function buildDailyActivity({ quotes, quoteReports, materialLineItems, leadByQuoteId }) {
  const activities = [];

  const todayStr = format(new Date(), 'yyyy-MM-dd');

  quotes.forEach(q => {
    const lead = q.lead_id ? leadByQuoteId[q.lead_id] : null;
    const leadIdDisplay = lead?.lead_number || q.lead_id?.slice(-6) || q.quote_number;
    // Actioned today (scheduling_notified set and updated today)
    if (q.scheduling_notified && q.updated_date && isToday(new Date(q.updated_date))) {
      activities.push({
        id: `actioned-${q.id}`,
        type: 'actioned',
        icon: CheckCircle2,
        color: 'text-emerald-600',
        bg: 'bg-emerald-50',
        label: `${q.customer_name} marked as actioned`,
        sub: `Lead #${leadIdDisplay}`,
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
            sub: `Lead #${leadIdDisplay}`,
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
        sub: `Lead #${leadIdDisplay}`,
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
        const leadIdDisplay = lead?.lead_number || q.lead_id?.slice(-6) || q.quote_number;
        activities.push({
          id: `p1-${r.quote_id}`,
          type: 'p1',
          icon: DollarSign,
          color: 'text-teal-600',
          bg: 'bg-teal-50',
          label: `P1 verified — ${q.customer_name}`,
          sub: `Lead #${leadIdDisplay}`,
          linkTo: `/quote/${q.id}`,
          ts: r.payment_1_email_sent_at,
        });
      }
    }
  });

  // Sort by timestamp descending (most recent first)
  activities.sort((a, b) => new Date(b.ts) - new Date(a.ts));
  return activities;
}

/**
 * Builds a "pending for today" list — critical items that still need action.
 */
function buildPendingItems({ quotes, payment1VerifiedByQuote, materialEtaByQuote, leadByQuoteId }) {
  const pending = [];

  quotes.forEach(q => {
    const p1 = payment1VerifiedByQuote[q.id];
    const lead = q.lead_id ? leadByQuoteId[q.lead_id] : null;
    const leadIdDisplay = lead?.lead_number || q.lead_id?.slice(-6) || q.quote_number;

    // P1 verified but tentative start not yet called
    if (p1 && !q.called_tentative_start) {
      pending.push({
        id: `schedule-${q.id}`,
        icon: CalendarDays,
        color: 'text-blue-600',
        bg: 'bg-blue-50',
        label: `Tentative start call needed — ${q.customer_name}`,
        sub: `Lead #${leadIdDisplay}`,
        linkTo: `/quote/${q.id}`,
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
        sub: `Lead #${leadIdDisplay}`,
        linkTo: `/quote/${q.id}`,
      });
    }
  });

  return pending.slice(0, 10); // cap at 10 so it doesn't overwhelm
}

function ActivityRow({ item }) {
  const Icon = item.icon;
  return (
    <div className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-muted/40 transition-colors group">
      <div className={`p-1.5 rounded-md ${item.bg} shrink-0`}>
        <Icon className={`w-3.5 h-3.5 ${item.color}`} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium text-foreground truncate">{item.label}</p>
        {item.sub && <p className="text-xs text-muted-foreground font-mono">{item.sub}</p>}
      </div>
      {item.ts && (
        <span className="text-xs text-muted-foreground shrink-0 mr-1">
          {isToday(new Date(item.ts)) ? format(new Date(item.ts), 'h:mm a') : format(new Date(item.ts), 'MMM d')}
        </span>
      )}
      {item.actions?.map((action, i) =>
        action.to ? (
          <Link key={i} to={action.to}>
            <button className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition-colors ${action.className || 'bg-muted hover:bg-muted/80 text-foreground'}`}>
              {action.icon && <action.icon className="w-3 h-3" />}
              {action.label}
            </button>
          </Link>
        ) : (
          <button
            key={i}
            onClick={e => { e.stopPropagation(); action.onClick?.(); }}
            disabled={action.loading}
            className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition-colors disabled:opacity-50 ${action.className || 'bg-muted hover:bg-muted/80 text-foreground'}`}
          >
            {action.loading ? <Loader2 className="w-3 h-3 animate-spin" /> : action.icon && <action.icon className="w-3 h-3" />}
            {action.label}
          </button>
        )
      )}
    </div>
  );
}

export default function DailyActivityOverview({ quotes, quoteReports, materialLineItems, payment1VerifiedByQuote, materialEtaByQuote, onScopeOpen, onScheduleOpen }) {
  const [open, setOpen] = useState(true);
  const [tab, setTab] = useState('pending');
  const [markingActioned, setMarkingActioned] = useState(null);
  const queryClient = useQueryClient();

  const { data: leads = [] } = useQuery({
    queryKey: ['daily-activity-leads'],
    queryFn: () => base44.entities.Lead.list(null, 500),
    staleTime: 60000,
  });

  const leadByQuoteId = useMemo(() => {
    const map = {};
    leads.forEach(l => { if (l.id) map[l.id] = l; });
    return map;
  }, [leads]);

  const markActioned = async (quoteId) => {
    setMarkingActioned(quoteId);
    try {
      await base44.entities.Quote.update(quoteId, { scheduling_notified: true });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      toast.success('Marked as actioned');
    } catch { toast.error('Failed to update'); }
    setMarkingActioned(null);
  };

  const activity = buildDailyActivity({ quotes, quoteReports, materialLineItems, leadByQuoteId });
  const rawPending = buildPendingItems({ quotes, payment1VerifiedByQuote, materialEtaByQuote, leadByQuoteId });

  // Inject actions into pending items
  const pending = rawPending.map(item => {
    if (item.id.startsWith('action-')) {
      const quoteId = item.id.replace('action-', '');
      const q = quotes.find(q => q.id === quoteId);
      return { ...item, actions: [
        { label: 'Mark Actioned', icon: CheckCircle2, loading: markingActioned === quoteId, onClick: () => markActioned(quoteId), className: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' },
        { label: 'Open', icon: ArrowRight, onClick: () => onScopeOpen?.(q), className: 'bg-muted hover:bg-muted/80 text-foreground' },
      ]};
    }
    if (item.id.startsWith('schedule-')) {
      const quoteId = item.id.replace('schedule-', '');
      const q = quotes.find(q => q.id === quoteId);
      return { ...item, actions: [
        { label: 'Mark Called', icon: CheckCircle2, loading: markingActioned === quoteId, onClick: async () => {
          setMarkingActioned(quoteId);
          try {
            await base44.entities.Quote.update(quoteId, { called_tentative_start: true, scheduling_notified: true });
            queryClient.setQueryData(['scheduling-quotes'], (old) =>
              old ? old.map(q => q.id === quoteId ? { ...q, called_tentative_start: true, scheduling_notified: true } : q) : old
            );
            queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
            // Send tentative start email to customer
            if (q?.customer_email) {
              const startDates = Object.values(q.trade_start_dates || {}).filter(Boolean).sort();
              const startDateStr = startDates[0]
                ? (() => { try { return new Intl.DateTimeFormat('en-CA', { month: 'long', day: 'numeric', year: 'numeric' }).format(new Date(startDates[0] + 'T12:00:00')); } catch { return startDates[0]; } })()
                : 'TBD';
              try {
                await base44.integrations.Core.SendEmail({
                  to: q.customer_email,
                  subject: `Tentative Start Date — Your ${q.renovation_type || 'Renovation'} Project (${q.quote_number || ''})`,
                  body: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#222;line-height:1.6;">
<p>Hello ${q.customer_name},</p>
<p>We have you as a tentative start for the week of <strong>${startDateStr}</strong>.</p>
<p>TriCoast Renovations will confirm your start date the week before your tentative start date. We will be contacting you Thursday <strong>${startDateStr}</strong>, to confirm exactly which day the week we will be starting.</p>
<p>Your salesperson will email you the below renovation package with all details and selected materials for your project — please review and share your feedback and/or approval in a timely manner.</p>
<p><strong>Package includes:</strong></p>
<ol style="padding-left:20px;"><li>Final Project Scope</li><li>Material List</li><li>Drawings</li></ol>
<p><em>If you have already reviewed and approved the above listed items with your salesperson, please disregard this portion of the email.</em></p>
<h3 style="color:#333;margin-top:20px;">Customer Home Guideline:</h3>
<ul style="padding-left:20px;">
  <li>If possible, please empty the room being renovated of its contents prior to the start date of your project.</li>
  <li>Please remove any paintings/mirrors/pictures from any opposite walls as well as hallways prior to your start date and for the duration of your project.</li>
  <li>Animals must be kept in a separate room or a blocked off area away from contractors.</li>
</ul>
<h3 style="color:#333;margin-top:20px;">Installation Service:</h3>
<ul style="padding-left:20px;">
  <li>A project manager along with our installer will arrive between <strong>9:00 AM – 10:00 AM</strong>.</li>
  <li>On the first day of your project, a TriCoast project manager will provide you with their contact information and review the scope of work with you.</li>
  <li>Day 1–2 will be the loudest due to demolition. Please notify other parties as necessary.</li>
  <li>Installers will work from around <strong>9:00 AM – 4:00 PM, Monday – Friday</strong>.</li>
  <li>Please note that your project manager will be installing a lockbox on start date. Kindly ensure that you have an extra key available at that time.</li>
</ul>
<p><em>NOTE: If you are in a condominium, not all the above may apply.</em></p>
<h3 style="color:#333;margin-top:20px;">Washroom Access</h3>
<p>During the period of work on your home, we will require a functional bathroom for our contractors to access and use.</p>
<ul style="padding-left:20px;">
  <li><strong>No Fee:</strong> If you live in a condo, you can contact your property management to ensure that our contractors have access to the public washroom on your condo property.</li>
  <li><strong>Fee: $395.00.</strong> If you live in either a condo or a home and do not offer access to a bathroom, we will charge a fee of $395.00 to cover the cost of either a porta potty rental or travel to the closest public washroom.</li>
</ul>
<p>Please contact your sales representative or project manager with any issues or concerns.</p>
<p>Thank you once again for the opportunity to work in your home.</p>
<br/>
<p style="color:#444;"><strong>TRICOAST RENOVATIONS LTD.</strong><br/>10 – 4 Abacus Road<br/>Brampton, ON L6T 5J6<br/>Tel: (905) 669-7298<br/>Email: admin@tricoastrenos.com<br/><a href="http://www.tricoastrenos.com" style="color:#e05c20;">www.tricoastrenos.com</a></p>
</div>`,
                });
                toast.success('Marked called & tentative start email sent');
              } catch {
                toast.warning('Marked called, but email failed to send');
              }
            } else {
              toast.success('Marked tentative start called');
            }
          } catch { toast.error('Failed to update'); }
          setMarkingActioned(null);
        }, className: 'bg-blue-50 text-blue-700 hover:bg-blue-100' },
        { label: 'Open', icon: ArrowRight, onClick: () => onScopeOpen?.(q), className: 'bg-muted hover:bg-muted/80 text-foreground' },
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
            <p className="text-xs text-muted-foreground">{todayLabel}</p>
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

          <div className="px-2 py-2 max-h-64 overflow-y-auto">
            {tab === 'pending' && (
              pending.length === 0
                ? <p className="text-xs text-muted-foreground text-center py-6">🎉 All caught up — no pending actions!</p>
                : pending.map(item => <ActivityRow key={item.id} item={item} />)
            )}
            {tab === 'activity' && (
              activity.length === 0
                ? <p className="text-xs text-muted-foreground text-center py-6">No activity recorded today yet.</p>
                : activity.map(item => <ActivityRow key={item.id} item={item} />)
            )}
          </div>
        </div>
      )}
    </div>
  );
}