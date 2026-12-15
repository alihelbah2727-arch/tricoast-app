import React, { useMemo, useState, Suspense, lazy } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, Link } from 'react-router-dom';
import { format } from 'date-fns';
import {
  ShieldCheck, ListChecks, RotateCcw, FileSignature, UserPlus, UserX, Plane, Loader2, Check, ChevronDown, ChevronRight, Users,
} from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CONTACT_TYPES } from '@/lib/leadContact';
import { useAllUsers } from '@/lib/useAllUsers';
import useQuoteEngagement from '@/lib/useQuoteEngagement';
import { useManagerScope } from '@/lib/managerRegions';
import { teamWork, leadsAtRisk, waitingOnManager, daysSince, TEAM_COLUMNS } from '@/lib/managerWork';
import { formatPersonName } from '@/lib/displayName';
import ManagerRegionSwitch from '@/components/ManagerRegionSwitch';
import ConsultantToday from '@/pages/ConsultantToday';

const LeadDetailDialog = lazy(() => import('@/components/leads/LeadDetailDialog'));

// New UI: the sales manager's home page. Three questions, top to bottom:
//   1. what is waiting on me (approvals of every kind),
//   2. which leads are falling through the cracks,
//   3. how is each consultant doing on their own Do now list.
// Rules: src/lib/managerWork.js, built on the consultant rules in src/lib/consultantWork.js.

const OPEN_LEAD = new Set(['New', 'In Progress', 'On Hold', 'Pending']);
const SHOW_FIRST = 6;
const WAIT_KIND = {
  quote_approval: { icon: ShieldCheck, tone: 'text-primary' },
  custom_line: { icon: ListChecks, tone: 'text-sky-600 dark:text-sky-400' },
  reopen: { icon: RotateCcw, tone: 'text-violet-600 dark:text-violet-400' },
  sold_review: { icon: FileSignature, tone: 'text-amber-600 dark:text-amber-400' },
};

function DaysBadge({ days, title }) {
  const level = days >= 14 ? 'bg-red-500/15 text-red-700 dark:text-red-300' : days >= 7 ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-muted text-muted-foreground';
  return (
    <span title={title} data-testid="team-days" className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${level}`}>
      {days === 0 ? 'today' : days === 1 ? '1 day' : `${days} days`}
    </span>
  );
}

export default function ManagerToday({ user }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const scope = useManagerScope(user);
  const [showAllWaiting, setShowAllWaiting] = useState(false);
  const [openRisk, setOpenRisk] = useState(null);
  const [openLead, setOpenLead] = useState(null);
  const [viewRep, setViewRep] = useState(null);

  const { data: users = [] } = useAllUsers();
  // Shared query keys with the Leads page, so moving between the two does not reload.
  const leadsQ = useQuery({ queryKey: ['leads', user?.email], queryFn: () => base44.entities.Lead.list('-created_date', 5000), enabled: !!user });
  const quotesQ = useQuery({ queryKey: ['quotes-for-leads', 'team'], queryFn: () => base44.entities.Quote.list('-created_date', 5000), enabled: !!user });
  const contactsQ = useQuery({
    queryKey: ['today', 'contacts'],
    queryFn: () => base44.entities.LeadActivity.filter({ type: { $in: CONTACT_TYPES }, created_date: { $gte: new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString() } }, '-created_date', 5000),
    enabled: !!user,
  });
  const followUpsQ = useQuery({
    queryKey: ['lead-followups-team'],
    queryFn: () => base44.entities.LeadActivity.filter({ type: 'follow_up', follow_up_date: { $gte: new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString().slice(0, 10) } }, '-follow_up_date', 3000),
    enabled: !!user,
  });
  const pendingQuotesQ = useQuery({ queryKey: ['team-today', 'pending-quotes'], queryFn: () => base44.entities.Quote.filter({ approval_status: 'pending_approval' }, '-created_date', 200), enabled: !!user });
  const pendingLinesQ = useQuery({ queryKey: ['team-today', 'pending-lines'], queryFn: () => base44.entities.ServiceLineItem.filter({ approval_status: 'Pending' }, '-created_date', 300), enabled: !!user });
  const reopenQ = useQuery({ queryKey: ['team-today', 'reopen'], queryFn: () => base44.entities.QuoteReactivationRequest.filter({ status: 'Pending' }, '-created_date', 100), enabled: !!user });
  const soldReviewQ = useQuery({ queryKey: ['team-today', 'sold-review'], queryFn: () => base44.entities.Quote.filter({ sold_review_status: 'needs_review' }, '-created_date', 100), enabled: !!user });
  const capacityQ = useQuery({ queryKey: ['rep-capacity-configs'], queryFn: () => base44.entities.RepCapacityConfig.list('-created_date', 300), enabled: !!user });

  const quotes = quotesQ.data || [];
  const quotesById = useMemo(() => new Map(quotes.map((q) => [q.id, q])), [quotes]);
  const leads = useMemo(() => (leadsQ.data || []).filter((l) => scope.inScope(l.region)), [leadsQ.data, scope]);
  const leadIds = useMemo(() => new Set(leads.map((l) => l.id)), [leads]);
  const contacts = useMemo(() => (contactsQ.data || []).filter((a) => leadIds.has(a.lead_id)), [contactsQ.data, leadIds]);
  const followUps = useMemo(() => (followUpsQ.data || []).filter((a) => leadIds.has(a.lead_id)), [followUpsQ.data, leadIds]);
  const sentIds = useMemo(() => quotes.filter((q) => q.status === 'Sent' && leadIds.has(q.lead_id)).map((q) => q.id), [quotes, leadIds]);
  const views = useQuoteEngagement(sentIds);
  // Only the quotes of leads in the manager's regions (a quote with no lead: by its own region).
  const scopedQuotes = useMemo(() => quotes.filter((q) => (q.lead_id ? leadIds.has(q.lead_id) : scope.inScope(q.region))), [quotes, leadIds, scope]);

  const usersByEmail = useMemo(() => new Map(users.filter((u) => u.email).map((u) => [u.email.toLowerCase(), u])), [users]);
  const openByRep = useMemo(() => {
    const m = {};
    for (const l of leads) if (OPEN_LEAD.has(l.status) && l.assigned_to_email) m[l.assigned_to_email.toLowerCase()] = (m[l.assigned_to_email.toLowerCase()] || 0) + 1;
    return m;
  }, [leads]);
  // Consultants who get a row: everyone in the region with at least one open lead.
  const consultants = useMemo(() => users.filter((u) => u.role === 'user' && u.email && scope.inScope(u.region) && openByRep[u.email.toLowerCase()]), [users, scope, openByRep]);

  const team = useMemo(() => teamWork({ leads, contacts, followUps, quotes: scopedQuotes, views, consultants }), [leads, contacts, followUps, scopedQuotes, views, consultants]);
  const risk = useMemo(() => leadsAtRisk({ leads, items: team.items, capacity: capacityQ.data || [], day: format(new Date(), 'yyyy-MM-dd') }), [leads, team.items, capacityQ.data]);
  const waiting = useMemo(() => {
    const inScopeQuote = (q) => !q || scope.inScope(q.region);
    return waitingOnManager({
      pendingQuotes: (pendingQuotesQ.data || []).filter(inScopeQuote),
      pendingLines: (pendingLinesQ.data || []).filter((l) => inScopeQuote(quotesById.get(l.quote_id))),
      reopenRequests: (reopenQ.data || []).filter((r) => scope.inScope(r.region)),
      soldReviews: (soldReviewQ.data || []).filter(inScopeQuote),
      quotesById,
    });
  }, [pendingQuotesQ.data, pendingLinesQ.data, reopenQ.data, soldReviewQ.data, quotesById, scope]);

  const loading = leadsQ.isLoading || quotesQ.isLoading || contactsQ.isLoading || followUpsQ.isLoading;
  const shownWaiting = showAllWaiting ? waiting : waiting.slice(0, SHOW_FIRST);
  const repName = (email, fallback) => formatPersonName(usersByEmail.get(String(email || '').toLowerCase())?.full_name || fallback) || email || '—';

  const riskGroups = [
    {
      id: 'not_called', icon: UserPlus, tone: 'text-amber-600 dark:text-amber-400',
      text: (n) => `${n} new lead${n === 1 ? '' : 's'} nobody has called`,
      rows: risk.notCalled.map((i) => ({ lead: i.lead, at: i.at, note: `came in ${i.lead?.created_date ? format(new Date(i.lead.created_date), 'MMM d') : ''}` })),
    },
    {
      id: 'unassigned', icon: UserX, tone: 'text-red-600 dark:text-red-400',
      text: (n) => `${n} open lead${n === 1 ? '' : 's'} with no consultant`,
      rows: risk.unassigned.map((lead) => ({ lead, at: new Date(lead.created_date || 0).getTime(), note: lead.status })),
    },
    {
      id: 'away', icon: Plane, tone: 'text-sky-600 dark:text-sky-400',
      text: (n) => `${n} open lead${n === 1 ? '' : 's'} of a consultant who is on leave or switched off`,
      rows: risk.away.map(({ lead, reason }) => ({ lead, at: new Date(lead.created_date || 0).getTime(), note: `${repName(lead.assigned_to_email, lead.assigned_to_name)} (${reason})` })),
    },
  ];

  return (
    <div className="w-full space-y-6" data-testid="manager-today">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Team today</h1>
          <p className="text-sm text-muted-foreground">{format(new Date(), 'EEEE, MMMM d')}</p>
        </div>
        <ManagerRegionSwitch scope={scope} />
      </div>

      {/* 1. Waiting on you */}
      <section className="rounded-xl border bg-card" data-testid="waiting-on-you">
        <header className="flex items-center justify-between border-b px-5 py-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-foreground">Waiting on you</h2>
          <div className="flex items-center gap-3">
            <Link to="/approvals" className="text-xs font-semibold text-primary hover:underline">All approvals</Link>
            <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-bold text-primary">{waiting.length}</span>
          </div>
        </header>
        {waiting.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground"><Check className="mx-auto mb-2 h-7 w-7 text-emerald-500" />No approvals waiting.</p>
        ) : (
          <ul className="divide-y">
            {shownWaiting.map((w) => {
              const k = WAIT_KIND[w.kind] || WAIT_KIND.quote_approval;
              const Icon = k.icon;
              const q = w.quote;
              const days = daysSince(w.at);
              return (
                <li key={w.key} className="flex flex-wrap items-center gap-3 px-5 py-3" data-testid="waiting-item" data-kind={w.kind}>
                  <Icon className={`h-5 w-5 shrink-0 ${k.tone}`} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">
                      <span className={`font-semibold ${k.tone}`}>{w.title}</span>
                      <span className="text-muted-foreground"> · </span>
                      <span className="font-semibold text-foreground">{q?.customer_name || 'Customer'}</span>
                      <span className="ml-2 align-middle"><DaysBadge days={days} title={`Waiting ${days} day${days === 1 ? '' : 's'}`} /></span>
                    </p>
                    <p className="break-words text-[13px] text-muted-foreground">
                      {[q?.quote_number, q ? repName(q.sales_rep_email, q.sales_rep_name) : '', w.detail].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <Button size="sm" className="h-8 text-xs" onClick={() => navigate(w.to)}>{w.kind === 'quote_approval' ? 'Review' : 'Open'}</Button>
                </li>
              );
            })}
          </ul>
        )}
        {waiting.length > SHOW_FIRST && (
          <button type="button" onClick={() => setShowAllWaiting((v) => !v)} className="w-full border-t px-5 py-2.5 text-xs font-semibold text-primary hover:bg-muted/40">
            {showAllWaiting ? 'Show fewer' : `Show all ${waiting.length}`}
          </button>
        )}
      </section>

      {/* 2. Leads at risk */}
      <section className="rounded-xl border bg-card" data-testid="leads-at-risk">
        <header className="border-b px-5 py-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-foreground">Leads at risk</h2>
        </header>
        {loading ? (
          <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : (
          <ul className="divide-y">
            {riskGroups.map((g) => {
              const Icon = g.icon;
              const open = openRisk === g.id;
              const oldest = g.rows.reduce((m, r) => (r.at && (!m || r.at < m) ? r.at : m), 0);
              return (
                <li key={g.id} data-testid={`risk-${g.id}`}>
                  <button type="button" disabled={!g.rows.length} onClick={() => setOpenRisk(open ? null : g.id)} className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-muted/40 disabled:cursor-default disabled:hover:bg-transparent">
                    <Icon className={`h-5 w-5 shrink-0 ${g.rows.length ? g.tone : 'text-muted-foreground'}`} />
                    <span className={`flex-1 text-sm ${g.rows.length ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>{g.text(g.rows.length)}</span>
                    {g.rows.length > 0 && <DaysBadge days={daysSince(oldest)} title="The oldest one" />}
                    {g.rows.length > 0 && (open ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />)}
                  </button>
                  {open && (
                    <ul className="border-t bg-muted/20">
                      {g.rows.slice(0, 25).map((r) => (
                        <li key={r.lead?.id} className="flex items-center gap-3 px-5 py-2 pl-14">
                          <span className="min-w-0 flex-1 truncate text-sm text-foreground">{r.lead?.customer_name || 'Customer'}<span className="text-muted-foreground"> · {[r.lead?.renovation_type, r.note].filter(Boolean).join(' · ')}</span></span>
                          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setOpenLead(r.lead)}>Open lead</Button>
                        </li>
                      ))}
                      {g.rows.length > 25 && <li className="px-5 py-2 pl-14 text-xs text-muted-foreground">and {g.rows.length - 25} more on the Leads page</li>}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 3. Consultants */}
      <section className="rounded-xl border bg-card" data-testid="team-consultants">
        <header className="flex items-center justify-between border-b px-5 py-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-foreground">Your consultants</h2>
          <span className="text-xs text-muted-foreground">Click a name to see their Today, as they see it</span>
        </header>
        {loading ? (
          <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : team.rows.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">No consultants with open leads in these regions.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-5 py-2 font-semibold">Consultant</th>
                  <th className="px-3 py-2 text-right font-semibold" title="Leads that are New, In Progress, On Hold or Pending">Open leads</th>
                  {TEAM_COLUMNS.map((c) => <th key={c.id} className="px-3 py-2 text-right font-semibold" title={c.title}>{c.label}</th>)}
                  <th className="px-5 py-2 text-right font-semibold" title="How long the oldest item has waited">Oldest</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {team.rows.map((r) => {
                  const u = usersByEmail.get(r.email);
                  return (
                    <tr key={r.email} className="cursor-pointer hover:bg-muted/40" data-testid="team-row" onClick={() => setViewRep(u || { email: r.email, full_name: r.name, role: 'user' })}>
                      <td className="px-5 py-2.5 font-semibold text-foreground">
                        {formatPersonName(u?.full_name || r.name) || r.email}
                        {u?.region && <span className="ml-2 text-xs font-normal text-muted-foreground">{u.region}</span>}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">{openByRep[r.email] || 0}</td>
                      {TEAM_COLUMNS.map((c) => (
                        <td key={c.id} className={`px-3 py-2.5 text-right tabular-nums ${r.counts[c.id] ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>{r.counts[c.id] || '–'}</td>
                      ))}
                      <td className="px-5 py-2.5 text-right">{r.oldestAt ? <DaysBadge days={daysSince(r.oldestAt)} title="The item that has waited longest" /> : <span className="text-muted-foreground">–</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="flex items-center gap-1.5 border-t px-5 py-2.5 text-xs text-muted-foreground">
          <Users className="h-3.5 w-3.5" /> Same rules as each consultant's own Today page. Leads with no consultant are under "Leads at risk".
        </p>
      </section>

      {viewRep && (
        <Dialog open={!!viewRep} onOpenChange={(o) => { if (!o) setViewRep(null); }}>
          <DialogContent className="max-h-[90vh] max-w-6xl overflow-y-auto" data-testid="rep-today-dialog">
            <DialogHeader><DialogTitle className="sr-only">Consultant's Today</DialogTitle></DialogHeader>
            <ConsultantToday user={viewRep} readOnly />
          </DialogContent>
        </Dialog>
      )}

      {openLead && (
        <Suspense fallback={null}>
          <LeadDetailDialog
            lead={openLead}
            open={!!openLead}
            onClose={() => { setOpenLead(null); queryClient.invalidateQueries({ queryKey: ['leads'] }); }}
            currentUser={user}
            onLeadUpdate={async () => {
              try { const u = await base44.entities.Lead.get(openLead.id); if (u) setOpenLead(u); } catch { /* keep what is shown */ }
            }}
            allLeads={leadsQ.data || []}
          />
        </Suspense>
      )}
    </div>
  );
}
