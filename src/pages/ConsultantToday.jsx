import React, { useMemo, useState, Suspense, lazy } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, Link } from 'react-router-dom';
import { format, addDays, startOfWeek, endOfWeek } from 'date-fns';
import {
  AlarmClock, UserPlus, PhoneOff, ClipboardCheck, MailQuestion, MessageCircleReply, CalendarPlus, FileClock,
  MapPin, CalendarDays, ArrowRight, Check, Loader2, Users, FileText, Trophy,
} from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { CONTACT_TYPES } from '@/lib/leadContact';
import { doNowItems, describeItem, visitsOn, waitingDays } from '@/lib/consultantWork';
import { useKpiSoldQuotes } from '@/lib/useKpiQuotes';
import { kpiSoldDate, soldJobRevenue } from '@/lib/kpiDefinitions';
import useQuoteEngagement from '@/lib/useQuoteEngagement';
import { formatSiteVisitWindow } from '@/components/quote/SiteVisitTimeWindowDialog';
import DashboardAIBriefing from '@/components/dashboard/DashboardAIBriefing';

const LeadDetailDialog = lazy(() => import('@/components/leads/LeadDetailDialog'));

// New UI: the consultant's home page. One question: what do I do now?
// Rules for the list are in src/lib/consultantWork.js (agreed with the owner 2026-12-13).

const KIND = {
  follow_up: { icon: AlarmClock, tone: 'text-red-600 dark:text-red-400', dot: 'bg-red-500' },
  new_lead: { icon: UserPlus, tone: 'text-amber-600 dark:text-amber-400', dot: 'bg-amber-500' },
  no_contact: { icon: PhoneOff, tone: 'text-amber-600 dark:text-amber-400', dot: 'bg-amber-500' },
  visit_no_quote: { icon: ClipboardCheck, tone: 'text-sky-600 dark:text-sky-400', dot: 'bg-sky-500' },
  quote_not_sent: { icon: FileClock, tone: 'text-sky-600 dark:text-sky-400', dot: 'bg-sky-500' },
  book_visit: { icon: CalendarPlus, tone: 'text-sky-600 dark:text-sky-400', dot: 'bg-sky-500' },
  not_opened: { icon: MailQuestion, tone: 'text-violet-600 dark:text-violet-400', dot: 'bg-violet-500' },
  customer_reply: { icon: MessageCircleReply, tone: 'text-emerald-600 dark:text-emerald-400', dot: 'bg-emerald-500' },
};
const OPEN_LEAD = new Set(['New', 'In Progress', 'On Hold', 'Pending']);
const money = (v) => `$${Math.round(Number(v || 0)).toLocaleString('en-CA')}`;
const SHOW_FIRST = 7;

// readOnly: a sales manager looking at a consultant's Today from Team today. Same list,
// no "Done" buttons, no AI summary, and the consultant's private replies are not read.
export default function ConsultantToday({ user, readOnly = false }) {
  const me = user?.email;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showAll, setShowAll] = useState(false);
  const [openLead, setOpenLead] = useState(null);
  const [doneIds, setDoneIds] = useState(() => new Set());

  const leadsQ = useQuery({
    queryKey: ['today', 'leads', me],
    queryFn: () => base44.entities.Lead.filter({ assigned_to_email: me }, '-created_date', 5000),
    enabled: !!me,
  });
  const contactsQ = useQuery({
    queryKey: ['today', 'contacts'],
    queryFn: () => base44.entities.LeadActivity.filter({ type: { $in: CONTACT_TYPES }, created_date: { $gte: new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString() } }, '-created_date', 5000),
    enabled: !!me,
  });
  const followUpsQ = useQuery({
    queryKey: ['today', 'followups', me],
    queryFn: () => base44.entities.LeadActivity.filter({ type: 'follow_up', actor_email: me }, 'follow_up_date', 500),
    enabled: !!me,
  });
  const quotesQ = useQuery({
    queryKey: ['today', 'quotes', me],
    queryFn: () => base44.entities.Quote.filter({ sales_rep_email: me }, '-updated_date', 500),
    enabled: !!me,
  });
  const repliesQ = useQuery({
    queryKey: ['today', 'replies', me],
    queryFn: () => base44.entities.Notification.filter({ user_email: me, type: 'customer_reply', read: false }, '-created_date', 50),
    enabled: !!me && !readOnly,
  });
  const { soldQuotes: allSold } = useKpiSoldQuotes({ enabled: !!me });

  const leads = leadsQ.data || [];
  const quotes = quotesQ.data || [];
  const leadIds = useMemo(() => new Set(leads.map((l) => l.id)), [leads]);
  const contacts = useMemo(() => (contactsQ.data || []).filter((a) => leadIds.has(a.lead_id)), [contactsQ.data, leadIds]);
  const sentIds = useMemo(() => quotes.filter((q) => q.status === 'Sent').map((q) => q.id), [quotes]);
  const views = useQuoteEngagement(sentIds);

  const items = useMemo(() => doNowItems({
    leads, contacts, quotes, views,
    followUps: (followUpsQ.data || []).filter((a) => !doneIds.has(a.id)),
    replies: (repliesQ.data || []).filter((n) => !doneIds.has(n.id)),
  }), [leads, contacts, quotes, views, followUpsQ.data, repliesQ.data, doneIds]);

  const today = format(new Date(), 'yyyy-MM-dd');
  const todayVisits = useMemo(() => visitsOn(leads, today), [leads, today]);
  const tomorrowVisits = useMemo(() => visitsOn(leads, format(addDays(new Date(), 1), 'yyyy-MM-dd')).length, [leads]);
  const weekVisits = useMemo(() => {
    const a = format(startOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-MM-dd');
    const b = format(endOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-MM-dd');
    return leads.filter((l) => l.site_visit_date && String(l.site_visit_date).slice(0, 10) >= a && String(l.site_visit_date).slice(0, 10) <= b && !['Lost', 'No Opportunity'].includes(l.status)).length;
  }, [leads]);

  // My week: one definition each. Sold = the app's sold-job rule, dated by the day it was marked sold.
  const week = useMemo(() => {
    const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
    const mySold = allSold.filter((q) => q.sales_rep_email === me);
    const soldMonth = mySold.filter((q) => { const d = kpiSoldDate(q); return d && d >= monthStart; });
    const waiting = quotes.filter((q) => q.status === 'Sent' && q.is_deleted !== true && q.is_active !== false);
    return {
      openLeads: leads.filter((l) => OPEN_LEAD.has(l.status)).length,
      waiting: waiting.length,
      waitingValue: waiting.reduce((s, q) => s + soldJobRevenue(q), 0),
      soldCount: soldMonth.length,
      soldValue: soldMonth.reduce((s, q) => s + soldJobRevenue(q), 0),
    };
  }, [allSold, me, quotes, leads]);

  const loading = leadsQ.isLoading || quotesQ.isLoading || followUpsQ.isLoading || contactsQ.isLoading;

  const briefingContext = useMemo(() => {
    if (loading) return '';
    const by = items.reduce((m, i) => ({ ...m, [i.kind]: (m[i.kind] || 0) + 1 }), {});
    return [
      `Consultant: ${user?.full_name || 'the consultant'}. Today is ${format(new Date(), 'EEEE MMMM d')}.`,
      `To do now: ${items.length} items — overdue follow-ups ${by.follow_up || 0}, new leads not contacted ${by.new_lead || 0}, leads with no contact for 48 hours ${by.no_contact || 0}, visits done with no quote ${by.visit_no_quote || 0}, quotes written but not sent ${by.quote_not_sent || 0}, site visits to book ${by.book_visit || 0}, quotes sent but not opened ${by.not_opened || 0}, customer replies ${by.customer_reply || 0}.`,
      `Site visits today ${todayVisits.length}, tomorrow ${tomorrowVisits}, this week ${weekVisits}.`,
      `Open leads ${week.openLeads}. Quotes waiting on the customer ${week.waiting} worth ${money(week.waitingValue)}. Sold this month ${week.soldCount} worth ${money(week.soldValue)}.`,
      'Write two or three short sentences: what to do first today and why. Plain words, no greeting, no list. Do not use customer names.',
    ].join('\n');
  }, [loading, items, todayVisits.length, tomorrowVisits, weekVisits, week, user?.full_name]);

  const markFollowUpDone = async (a) => {
    setDoneIds((s) => new Set(s).add(a.id));
    try {
      await base44.entities.LeadActivity.update(a.id, { completed_at: new Date().toISOString(), completed_by: me || '' });
      queryClient.invalidateQueries({ queryKey: ['today', 'followups', me] });
    } catch (err) {
      console.warn('Could not mark the follow-up done:', err?.message || err);
      setDoneIds((s) => { const n = new Set(s); n.delete(a.id); return n; });
    }
  };

  const openQuote = async (item) => {
    if (item.kind === 'customer_reply' && item.notification) {
      base44.entities.Notification.update(item.notification.id, { read: true }).catch(() => {});
    }
    const id = item.quote?.id || item.notification?.quote_id;
    if (id) navigate(`/quote/${id}`);
  };

  const shown = showAll ? items : items.slice(0, SHOW_FIRST);

  return (
    <div className="w-full space-y-6" data-testid="consultant-today">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            {readOnly ? `${user?.full_name || user?.email || 'Consultant'}: Today` : `${greeting()}${user?.full_name ? `, ${String(user.full_name).split(' ')[0]}` : ''}`}
          </h1>
          <p className="text-sm text-muted-foreground">{format(new Date(), 'EEEE, MMMM d')}</p>
        </div>
      </div>

      {!readOnly && <DashboardAIBriefing role={user?.role} contextString={briefingContext} />}

      {/* My week: one line of three numbers, each opening its page */}
      <section className="flex flex-wrap items-stretch divide-x divide-border overflow-hidden rounded-xl border bg-card" data-testid="my-week">
        <Stat icon={Users} label="Leads to work" value={week.openLeads} sub="open" to={readOnly ? null : '/leads'} />
        <Stat icon={FileText} label="Quotes waiting" value={week.waiting} sub={`${money(week.waitingValue)} sent`} to={readOnly ? null : '/quotes'} />
        <Stat icon={Trophy} label="Sold this month" value={week.soldCount} sub={money(week.soldValue)} to={readOnly ? null : '/my-money'} />
      </section>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        {/* Do now */}
        <section className="rounded-xl border bg-card lg:col-span-2" data-testid="do-now">
          <header className="flex items-center justify-between border-b px-5 py-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-foreground">Do now</h2>
            {!loading && <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-bold text-primary">{items.length}</span>}
          </header>
          {loading ? (
            <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : items.length === 0 ? (
            <div className="px-5 py-12 text-center text-sm text-muted-foreground">
              <Check className="mx-auto mb-2 h-8 w-8 text-emerald-500" />
              {readOnly ? 'Nothing waiting.' : 'Nothing waiting on you. Nice.'}
            </div>
          ) : (
            <ul className="divide-y">
              {shown.map((item) => {
                const k = KIND[item.kind] || KIND.no_contact;
                const Icon = k.icon;
                const { title, detail } = describeItem(item);
                const wait = waitingDays(item);
                const who = item.lead?.customer_name || item.quote?.customer_name || 'Customer';
                const isQuote = item.kind === 'not_opened' || item.kind === 'customer_reply' || item.kind === 'quote_not_sent';
                return (
                  <li key={item.key} className="flex flex-wrap items-center gap-3 px-5 py-3" data-testid="do-now-item" data-kind={item.kind}>
                    <Icon className={`h-5 w-5 shrink-0 ${k.tone}`} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm">
                        <span className={`font-semibold ${k.tone}`}>{title}</span>
                        <span className="text-muted-foreground"> · </span>
                        <span className="font-semibold text-foreground">{who}</span>
                        <span
                          title={wait.title}
                          data-testid="do-now-days"
                          className={`ml-2 inline-block rounded-full px-2 py-0.5 align-middle text-[11px] font-bold tabular-nums ${wait.level === 'old' ? 'bg-red-500/15 text-red-700 dark:text-red-300' : wait.level === 'week' ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-muted text-muted-foreground'}`}
                        >
                          {wait.label}
                        </span>
                      </p>
                      <p className="break-words text-[13px] text-muted-foreground">
                        {detail}
                        {item.quote?.quote_number && item.kind !== 'quote_not_sent' ? ` · ${item.quote.quote_number}` : ''}
                        {item.lead?.renovation_type ? ` · ${item.lead.renovation_type}` : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {item.kind === 'follow_up' && !readOnly && (
                        <Button size="sm" variant="outline" className="h-8 gap-1 text-xs" onClick={() => markFollowUpDone(item.activity)} title="Mark this follow-up done">
                          <Check className="h-3.5 w-3.5" /> Done
                        </Button>
                      )}
                      {isQuote ? (
                        <Button size="sm" className="h-8 text-xs" onClick={() => openQuote(item)}>{item.kind === 'quote_not_sent' ? 'Open draft' : 'Open quote'}</Button>
                      ) : (
                        <Button size="sm" className="h-8 text-xs" onClick={() => setOpenLead(item.lead)}>
                          {item.kind === 'visit_no_quote' ? 'Write quote' : item.kind === 'book_visit' ? 'Book visit' : 'Open lead'}
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {items.length > SHOW_FIRST && (
            <button type="button" onClick={() => setShowAll((v) => !v)} className="w-full border-t px-5 py-2.5 text-xs font-semibold text-primary hover:bg-muted/40">
              {showAll ? 'Show fewer' : `Show all ${items.length}`}
            </button>
          )}
        </section>

        {/* Today's visits */}
        <section className="rounded-xl border bg-card" data-testid="today-visits">
          <header className="flex items-center justify-between border-b px-5 py-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-foreground">Today</h2>
            <Link to="/master-calendar" className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
              <CalendarDays className="h-3.5 w-3.5" /> Calendar
            </Link>
          </header>
          {todayVisits.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-muted-foreground">No site visits today.</p>
          ) : (
            <ul className="divide-y">
              {todayVisits.map((l) => (
                <li key={l.id}>
                  <button type="button" onClick={() => setOpenLead(l)} className="w-full px-5 py-3 text-left hover:bg-muted/40">
                    <p className="text-xs font-semibold text-primary">
                      {formatSiteVisitWindow(l.site_visit_time_window, l.site_visit_start_time, l.site_visit_end_time) || 'Time not set'}
                    </p>
                    <p className="text-sm font-semibold text-foreground">{l.customer_name || 'Customer'}</p>
                    {l.address && (
                      <p className="flex items-start gap-1 text-xs text-muted-foreground"><MapPin className="mt-0.5 h-3 w-3 shrink-0" />{[l.address, l.city].filter(Boolean).join(', ')}</p>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex justify-between border-t px-5 py-2.5 text-xs text-muted-foreground">
            <span>Tomorrow: <b className="text-foreground">{tomorrowVisits}</b></span>
            <span>This week: <b className="text-foreground">{weekVisits}</b></span>
          </div>
        </section>
      </div>


      {openLead && (
        <Suspense fallback={null}>
          <LeadDetailDialog
            lead={openLead}
            open={!!openLead}
            onClose={() => { setOpenLead(null); queryClient.invalidateQueries({ queryKey: ['today'] }); }}
            currentUser={user}
            onLeadUpdate={async () => {
              try { const u = await base44.entities.Lead.get(openLead.id); if (u) setOpenLead(u); } catch { /* keep what is shown */ }
            }}
            allLeads={leads}
          />
        </Suspense>
      )}
    </div>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

function Stat({ icon: Icon, label, value, sub, to }) {
  // Without a page to open (read-only view of another consultant) it is plain text.
  const Box = to ? Link : 'div';
  return (
    <Box {...(to ? { to } : {})} className={`group flex min-w-[220px] flex-1 items-center gap-3 px-5 py-3 transition-colors ${to ? 'hover:bg-muted/40' : ''}`}>
      <Icon className="h-4 w-4 shrink-0 text-primary" />
      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
      <span className="text-xl font-bold tabular-nums text-foreground">{value}</span>
      <span className="truncate text-xs text-muted-foreground">{sub}</span>
      {to && <ArrowRight className="ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />}
    </Box>
  );
}
