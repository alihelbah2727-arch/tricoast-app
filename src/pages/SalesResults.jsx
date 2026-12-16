import React, { Suspense, useMemo, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowDownRight, ArrowUpRight, Info } from 'lucide-react';
import { lazyRetry as lazy } from '@/lib/lazyRetry';
import { useAuth } from '@/lib/AuthContext';
import { fetchCompleteRecords } from '@/lib/kpiFetch';
import { useManagerScope } from '@/lib/managerRegions';
import { PERIODS, periodRange, computeSalesResults, change } from '@/lib/salesResults';
import { useAllUsers } from '@/lib/useAllUsers';
import { useKpiSoldQuotes } from '@/lib/useKpiQuotes';
import SalesArea from '@/components/sales/SalesArea';
import { Card } from '@/components/ui/card';

const WinLossChart = lazy(() => import('@/components/sales/WinLossChart'));
const SignedContracts = lazy(() => import('./SignedContracts'));
const QuoteEngagementDashboard = lazy(() => import('./QuoteEngagementDashboard'));

// New UI: the Sales area's Overview, "how are sales going?". The daily work lives on Today,
// Leads and Quotes; this page only counts. Definitions are in src/lib/salesResults.js and
// shown under "How these are counted".

const LEAD_FIELDS = ['id', 'created_date', 'status', 'site_visit_date', 'source', 'booking_id', 'assigned_to_email', 'assigned_to_name', 'region'];
const QUOTE_FIELDS = ['id', 'lead_id', 'status', 'last_sent_at', 'sold_date', 'customer_signature_date', 'total', 'manual_total_override', 'parent_quote_id', 'renovation_type', 'sales_rep_email', 'sales_rep_name', 'region', 'is_deleted', 'created_date'];

const money = (n) => (n === null || n === undefined ? '—' : `$${Math.round(n).toLocaleString('en-CA')}`);
const moneyShort = (n) => (n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e4 ? `$${Math.round(n / 1000)}k` : money(n));
const pct = (x) => (x === null || x === undefined ? '—' : `${Math.round(x * 100)}%`);
const num = (n) => (n ?? 0).toLocaleString('en-CA');
const dayStr = (d) => d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });

// Only admins, sales managers and data admins may read leads (Lead access rule); for anyone else
// the page shows the quote and sales numbers and says why the lead numbers are missing.
const LEAD_READERS = new Set(['admin', 'sales_manager', 'data_admin']);

function useSalesData(user, range, isRep, readLeads) {
  const since = range.prevFrom;
  const sinceIso = since.toISOString();
  const sinceDate = `${since.getFullYear()}-${String(since.getMonth() + 1).padStart(2, '0')}-${String(since.getDate()).padStart(2, '0')}`;
  return useQuery({
    queryKey: ['sales-results', user?.email, isRep, readLeads, sinceIso],
    enabled: !!user,
    staleTime: 120000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const me = isRep ? { assigned_to_email: user.email } : {};
      const myQuotes = isRep ? { sales_rep_email: user.email } : {};
      const [leads, quotes] = await Promise.all([
        readLeads ? fetchCompleteRecords('Lead', { ...me, created_date: { $gte: sinceIso } }, { fields: LEAD_FIELDS, sort: '-created_date' }) : Promise.resolve([]),
        // Quotes that matter to the two periods: written, sent, sold or signed since the start of the earlier one.
        fetchCompleteRecords('Quote', { ...myQuotes, $or: [
          { created_date: { $gte: sinceIso } },
          { last_sent_at: { $gte: sinceIso } },
          { sold_date: { $gte: sinceDate } },
          { customer_signature_date: { $gte: sinceDate } },
        ] }, { fields: QUOTE_FIELDS, sort: '-created_date' }),
      ]);
      return { leads, quotes };
    },
  });
}

function Delta({ now, before, invert = false }) {
  const c = change(now, before);
  if (c === null || !Number.isFinite(c)) return <span className="text-xs text-muted-foreground">no earlier figure</span>;
  const up = c >= 0;
  const good = invert ? !up : up;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-semibold ${good ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
      <Icon className="h-3.5 w-3.5" />{Math.abs(Math.round(c * 100))}% <span className="font-normal text-muted-foreground">vs before</span>
    </span>
  );
}

function Kpi({ label, value, sub, delta, testid }) {
  return (
    <Card className="p-4" data-testid={testid}>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">{value}</p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
      <div className="mt-1">{delta}</div>
    </Card>
  );
}

function Overview() {
  const { user } = useAuth();
  const isRep = user?.role === 'user' || user?.role === 'consultant';
  const canPickRep = !isRep;
  const [period, setPeriod] = useState('month');
  const [rep, setRep] = useState('');
  const range = useMemo(() => periodRange(period), [period]);
  const scope = useManagerScope(user);
  const readLeads = isRep || LEAD_READERS.has(user?.role);
  const { data, isLoading, isError, refetch } = useSalesData(user, range, isRep, readLeads);
  // Sold jobs exactly as the dashboard and Metrics read them (same request, shared cache).
  const { soldQuotes } = useKpiSoldQuotes({ enabled: !!user });
  const { data: users = [] } = useAllUsers(undefined, { enabled: canPickRep });
  const repOptions = useMemo(() => users.filter((u) => u.role === 'user' || u.role === 'consultant' || u.role === 'sales_manager')
    .map((u) => ({ email: String(u.email || '').toLowerCase(), name: u.full_name || u.email }))
    .sort((a, b) => a.name.localeCompare(b.name)), [users]);

  const r = useMemo(() => (data && soldQuotes
    ? computeSalesResults({ leads: data.leads, quotes: data.quotes, soldJobs: isRep ? soldQuotes.filter((q) => String(q.sales_rep_email || '').toLowerCase() === String(user?.email || '').toLowerCase()) : soldQuotes, range, inScope: scope.inScope, rep })
    : null), [data, soldQuotes, range, scope.inScope, rep, isRep, user?.email]);
  const lastDay = new Date(range.to.getTime() - 86400000);
  const maxStage = r ? Math.max(1, r.pipeline[0].n) : 1;

  return (
    <div className="space-y-5" data-testid="sales-overview">
      {/* What is being counted */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex flex-wrap gap-1 rounded-full border bg-card p-0.5" role="radiogroup" aria-label="Period" data-testid="sales-period">
          {PERIODS.map((p) => (
            <button key={p.key} type="button" role="radio" aria-checked={period === p.key} onClick={() => setPeriod(p.key)} data-testid={`period-${p.key}`}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${period === p.key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>
              {p.label}
            </button>
          ))}
        </div>
        {canPickRep && (
          <select value={rep} onChange={(e) => setRep(e.target.value)} className="h-8 rounded-full border bg-card px-3 text-xs font-semibold" data-testid="sales-rep-filter" aria-label="Consultant">
            <option value="">All consultants</option>
            {repOptions.map((o) => <option key={o.email} value={o.email}>{o.name}</option>)}
          </select>
        )}
        <span className="text-xs text-muted-foreground">{dayStr(range.from)} – {dayStr(lastDay)}, compared with the same number of days before</span>
      </div>

      {isLoading && <Card className="p-10 text-center text-sm text-muted-foreground">Counting…</Card>}
      {isError && (
        <Card className="p-6 text-center text-sm">
          The numbers could not be read just now. <button type="button" className="font-semibold text-primary hover:underline" onClick={() => refetch()}>Try again</button>
        </Card>
      )}

      {r && (
        <>
          {/* Headline numbers */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {readLeads
              ? <Kpi testid="kpi-leads" label="Leads in" value={num(r.now.leadsIn)} delta={<Delta now={r.now.leadsIn} before={r.before.leadsIn} />} />
              : <Kpi testid="kpi-leads" label="Leads in" value="—" sub="Leads are open to sales managers and admins only" />}
            <Kpi testid="kpi-sent" label="Quotes sent" value={num(r.now.quotesSent)} delta={<Delta now={r.now.quotesSent} before={r.before.quotesSent} />} />
            <Kpi testid="kpi-sold" label="Sold" value={moneyShort(r.now.soldValue)} sub={`${num(r.now.sold)} job${r.now.sold === 1 ? '' : 's'}`} delta={<Delta now={r.now.soldValue} before={r.before.soldValue} />} />
            <Kpi testid="kpi-close" label="Close rate" value={pct(r.now.closeRate)} sub="of the quotes sent in the period, sold so far" delta={<span className="text-xs text-muted-foreground" title="Not compared with before: older quotes have had more time to be signed">not compared</span>} />
            <Kpi testid="kpi-avg" label="Average job" value={money(r.now.avgJob)} delta={<Delta now={r.now.avgJob || 0} before={r.before.avgJob || 0} />} />
          </div>

          {/* Pipeline */}
          {readLeads && <Card className="p-4" data-testid="sales-pipeline">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-sm font-bold text-foreground">Pipeline: what happened to this period's leads</h2>
              <p className="text-xs text-muted-foreground">Recent leads have had less time to move along.</p>
            </div>
            <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {r.pipeline.map((s, i) => {
                const prev = i ? r.pipeline[i - 1].n : null;
                const kept = prev ? s.n / prev : null;
                return (
                  <div key={s.key} className="rounded-lg border bg-muted/30 p-3" data-testid={`stage-${s.key}`}>
                    <p className="text-xs font-semibold text-muted-foreground">{s.label}</p>
                    <p className="text-xl font-bold tabular-nums text-foreground">{num(s.n)}</p>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round((s.n / maxStage) * 100)}%` }} />
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground">{i === 0 ? '100%' : `${pct(s.n / maxStage)} of leads${kept !== null ? ` · ${pct(kept)} of the step before` : ''}`}</p>
                  </div>
                );
              })}
            </div>
          </Card>}

          <div className={`grid gap-4 ${canPickRep && !rep && readLeads ? 'xl:grid-cols-[3fr_2fr]' : ''}`}>
            {canPickRep && !rep && (
              <Card className="overflow-hidden" data-testid="sales-by-consultant">
                <h2 className="border-b px-4 py-3 text-sm font-bold text-foreground">By consultant</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50 text-xs text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2 text-left font-semibold">Consultant</th>
                        {readLeads && <th className="px-3 py-2 text-right font-semibold">Leads in</th>}
                        <th className="px-3 py-2 text-right font-semibold">Quotes sent</th>
                        <th className="px-3 py-2 text-right font-semibold">Sold</th>
                        <th className="px-3 py-2 text-right font-semibold">Sold $</th>
                        <th className="px-3 py-2 text-right font-semibold">Close rate</th>
                        <th className="px-4 py-2 text-right font-semibold" title="Middle value, from the lead coming in to the sale">Days to sell</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.byConsultant.map((c) => (
                        <tr key={c.email} className="border-t hover:bg-muted/30">
                          <td className="px-4 py-2">
                            <button type="button" className="text-left font-medium text-foreground hover:text-primary hover:underline disabled:no-underline" disabled={c.email === '(none)'} onClick={() => setRep(c.email)}>{c.name}</button>
                          </td>
                          {readLeads && <td className="px-3 py-2 text-right tabular-nums">{num(c.leadsIn)}</td>}
                          <td className="px-3 py-2 text-right tabular-nums">{num(c.quotesSent)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{num(c.sold)}</td>
                          <td className="px-3 py-2 text-right tabular-nums font-semibold">{c.soldValue ? money(c.soldValue) : '—'}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{pct(c.closeRate)}</td>
                          <td className="px-4 py-2 text-right tabular-nums">{c.daysToClose ?? '—'}</td>
                        </tr>
                      ))}
                      {!r.byConsultant.length && <tr><td colSpan={7} className="px-4 py-6 text-center text-muted-foreground">Nothing in this period.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
            {readLeads && <Card className="overflow-hidden" data-testid="sales-by-source">
              <h2 className="border-b px-4 py-3 text-sm font-bold text-foreground">By lead source <span className="font-normal text-muted-foreground">(this period's leads)</span></h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2 text-left font-semibold">Source</th>
                      <th className="px-3 py-2 text-right font-semibold">Leads</th>
                      <th className="px-3 py-2 text-right font-semibold">Visits</th>
                      <th className="px-3 py-2 text-right font-semibold">Quote sent</th>
                      <th className="px-3 py-2 text-right font-semibold">Sold</th>
                      <th className="px-4 py-2 text-right font-semibold">Sold rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.bySource.map((g) => (
                      <tr key={g.key} className="border-t">
                        <td className="px-4 py-2 font-medium text-foreground">{g.label}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{num(g.leadsIn)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{num(g.visit)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{num(g.sent)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{num(g.sold)}</td>
                        <td className="px-4 py-2 text-right tabular-nums font-semibold">{pct(g.soldRate)}</td>
                      </tr>
                    ))}
                    {!r.bySource.length && <tr><td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">No leads in this period.</td></tr>}
                  </tbody>
                </table>
              </div>
            </Card>}
          </div>

          <details className="rounded-lg border bg-card px-4 py-3 text-xs text-muted-foreground" data-testid="sales-definitions">
            <summary className="flex cursor-pointer items-center gap-1.5 font-semibold text-foreground"><Info className="h-3.5 w-3.5" /> How these are counted</summary>
            <ul className="ml-5 mt-2 list-disc space-y-1">
              <li><b>Leads in:</b> leads created in the period.</li>
              <li><b>Quotes sent:</b> quotes last sent to the customer in the period.</li>
              <li><b>Sold:</b> jobs sold in the period, by sale date (the customer's signature date when there is none). Add-ons count inside their job, not as jobs of their own. Amounts are before tax. The same jobs and amounts as Metrics and the dashboard.</li>
              <li><b>Close rate:</b> of the quotes sent in the period, how many are sold now. It is not compared with before: older quotes have had more time to be signed.</li>
              <li><b>Pipeline and lead sources:</b> the leads that came in during the period, and how far each has got since.</li>
              <li><b>Compared with before:</b> the same number of days just before the period.</li>
              <li>The region switch at the top applies to Overview and Metrics; the consultant filter to everything on this page.</li>
            </ul>
          </details>
        </>
      )}
    </div>
  );
}

export default function SalesResults() {
  const [params] = useSearchParams();
  const tab = params.get('tab');
  // Old links: the lead and quote lists moved to their own pages.
  if (tab === 'leads') return <Navigate to="/leads" replace />;
  if (tab === 'quotes') return <Navigate to="/quotes" replace />;
  return (
    <SalesArea>
      <Suspense fallback={<div className="py-16 text-center text-sm text-muted-foreground">Loading…</div>}>
        {tab === 'winloss' ? <WinLossChart />
          : tab === 'contracts' ? <SignedContracts />
          : tab === 'engagement' ? <QuoteEngagementDashboard />
          : <Overview />}
      </Suspense>
    </SalesArea>
  );
}
