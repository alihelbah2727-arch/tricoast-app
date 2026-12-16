// New UI: one metric section (revenue, leads, quotes, jobs, finishes, payments, commission):
// its figures, charts and lists. Shown on its own Metrics page and in the dashboard's pop-up.
// It reads the same shared data the dashboard reads (same query keys), so the two agree.
import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, LabelList, ResponsiveContainer } from 'recharts';
import { fr } from 'date-fns/locale';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useLanguage } from '@/lib/LanguageContext';
import { useKpiSoldQuotes } from '@/lib/useKpiQuotes';
import { fetchCompleteRecords } from '@/lib/kpiFetch';
import { formatCurrency } from '@/lib/quoteUtils';
import { formatPersonName } from '@/lib/displayName';
import { monthlyRevenue, monthlyLeads, leadStatusCounts, LEAD_STATUSES, revenueBy, shortMoney, jobDate } from '@/lib/insightsData';
import OpsSections from '@/components/metrics/OpsSections';
import { useOpsMetrics } from '@/lib/useOpsMetrics';
import { useManagerScope } from '@/lib/managerRegions';

const LABEL = 'text-[11px] font-semibold uppercase tracking-wide text-[#5b6577]';
const PANEL = 'rounded-md border border-[#e7dfd1] bg-[#fbf9f4] p-4';
const SPANS = [[6, '6 months'], [12, '12 months'], [24, '24 months']];

function Section({ title, note, children }) {
  return (
    <section>
      <div className="mb-2 flex flex-wrap items-baseline gap-x-3">
        <h2 className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-wide text-[#17243a]"><span className="block h-3 w-1 rounded bg-[#d95c2b]" />{title}</h2>
        {note && <p className="text-[12px] text-[#5b6577]">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function Figure({ label, value, sub }) {
  return (
    <div className="rounded-md border border-[#e7dfd1] bg-[#fbf9f4] px-4 py-3">
      <p className={LABEL}>{label}</p>
      <p className="text-[22px] font-bold leading-tight tabular-nums text-[#17243a]">{value}</p>
      {sub && <p className="text-[12px] text-[#5b6577]">{sub}</p>}
    </div>
  );
}

/** A ranked list with a bar per row: name, bar, amount, jobs and share. Large, so it reads at a glance. */
function RankList({ rows, total }) {
  if (!rows.length) return <p className="py-6 text-center text-[15px] text-[#5b6577]">No sold jobs in this period.</p>;
  const max = Math.max(...rows.map((r) => r.revenue), 1);
  return (
    <div className="divide-y divide-[#e7dfd1]">
      {rows.map((r) => (
        <div key={r.name} className="grid grid-cols-1 items-center gap-x-5 gap-y-1.5 py-3.5 sm:grid-cols-[minmax(140px,220px)_1fr_250px]">
          <span className="truncate text-[16px] font-semibold text-[#17243a]" title={r.name}>{r.name}</span>
          <span className="h-4 overflow-hidden rounded-full bg-[#e7dfd1]"><span className="block h-full rounded-full bg-[#d95c2b]" style={{ width: `${Math.max(0.5, (r.revenue / max) * 100)}%` }} /></span>
          <span className="text-left tabular-nums sm:text-right">
            <b className="block text-[17px] leading-tight text-[#17243a]">{formatCurrency(r.revenue)}</b>
            <span className="text-[13px] text-[#5b6577]">{r.jobs} sold · {total > 0 ? Math.round((r.revenue / total) * 100) : 0}% of revenue</span>
          </span>
        </div>
      ))}
    </div>
  );
}

/** Leads at a glance, in one slim row: how many came in each month, and where the active ones stand. */
function LeadsStrip({ leads, locale }) {
  const intake = useMemo(() => monthlyLeads(leads, 6, locale), [leads, locale]);
  const { counts, total } = useMemo(() => leadStatusCounts(leads), [leads]);
  const max = Math.max(...intake.months.map((m) => m.leads), 1);
  return (
    <div className="grid grid-cols-1 divide-y divide-[#e7dfd1] rounded-md border border-[#e7dfd1] bg-[#fbf9f4] lg:grid-cols-2 lg:divide-x lg:divide-y-0">
      <div className="flex items-center gap-5 px-4 py-3">
        <div className="shrink-0">
          <p className={LABEL}>Came in · 6 months</p>
          <p className="text-[20px] font-bold leading-tight tabular-nums text-[#17243a]">{intake.total}</p>
        </div>
        <div className="flex flex-1 items-end justify-between gap-2">
          {intake.months.map((m) => (
            <div key={m.key} className="flex min-w-0 flex-1 flex-col items-center gap-0.5" title={`${m.label}: ${m.leads} leads`}>
              <span className="text-[11.5px] font-semibold tabular-nums text-[#17243a]">{m.leads}</span>
              <span className="w-full max-w-[36px] rounded-sm bg-[#d95c2b]" style={{ height: `${Math.max(2, Math.round((m.leads / max) * 22))}px`, opacity: m.leads ? 1 : 0.25 }} />
              <span className="text-[11px] text-[#5b6577]">{m.label}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-5 px-4 py-3">
        <div className="shrink-0">
          <p className={LABEL}>Active leads</p>
          <p className="text-[20px] font-bold leading-tight tabular-nums text-[#17243a]">{total}</p>
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#e7dfd1]">
            {LEAD_STATUSES.map((st) => (counts[st.key] ? <div key={st.key} style={{ width: `${(counts[st.key] / (total || 1)) * 100}%`, background: st.color }} title={`${st.key}: ${counts[st.key]}`} /> : null))}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {LEAD_STATUSES.map((st) => (
              <span key={st.key} className="inline-flex items-center gap-1.5 text-[12px] text-[#5b6577]"><span className="h-2 w-2 rounded-full" style={{ background: st.color }} />{st.key} <b className="text-[#17243a]">{counts[st.key]}</b></span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const REVENUE_PARTS = [['overview', 'Overview'], ['month', 'By month'], ['type', 'By renovation type'], ['region', 'By region'], ['consultant', 'By consultant']];

/** Who this person's figures cover, in words. */
export function metricScopeWords(user, regionScope) {
  if (user?.role === 'user') return 'Your own sold jobs and leads.';
  // New UI: follows the shared region switch when it is given.
  if (regionScope?.isManager) return regionScope.filtering ? `Sold jobs and leads in your regions: ${regionScope.label}.` : 'Sold jobs and leads in all regions.';
  const regions = user?.role === 'sales_manager' ? (user?.managed_regions || []) : [];
  return regions.length ? `Sold jobs and leads in your regions: ${regions.join(', ')}.` : 'Sold jobs and leads you are allowed to see.';
}

export default function MetricSection({ section }) {
  const { user } = useAuth();
  const { isFrench } = useLanguage();
  const [span, setSpan] = useState(6);
  const [part, setPart] = useState('overview'); // which part of the Revenue section is showing
  const role = user?.role;
  const isSalesRep = role === 'user';
  const isSalesManager = role === 'sales_manager';
  const seesAllLeads = role === 'admin' || isSalesManager || role === 'data_admin';
  const scope = useManagerScope(user);

  const { soldQuotes, isLoading } = useKpiSoldQuotes({ enabled: !!user });
  // Same reads the dashboard makes, under the same keys.
  const { data: activeLeads = [] } = useQuery({
    queryKey: ['kpi-active-leads'],
    queryFn: () => base44.entities.Lead.filter({ status: { $nin: ['Lost', 'No Opportunity', 'Sold'] } }, '-created_date', 200),
    enabled: !!user && seesAllLeads,
    staleTime: 120000,
  });
  const { data: repLeads = [] } = useQuery({
    queryKey: ['kpi-rep-leads', user?.email],
    queryFn: () => fetchCompleteRecords('Lead', { assigned_to_email: user.email }),
    enabled: !!user && isSalesRep,
    staleTime: 120000,
  });

  // Same scope as the dashboard: a consultant sees their own jobs, a sales manager their regions.
  // New UI: the shared region switch (Sales header), matched by province.
  const inRegion = (items) => items.filter((i) => scope.inScope(i.region));
  const sold = useMemo(
    () => (isSalesRep ? (soldQuotes || []).filter((q) => q.sales_rep_email === user?.email) : inRegion(soldQuotes || [])),
    [soldQuotes, isSalesRep, user?.email, scope]
  );
  const leads = isSalesRep ? repLeads : inRegion(activeLeads);

  const rev = useMemo(() => monthlyRevenue(sold, span, isFrench ? fr : undefined), [sold, span, isFrench]);
  // sold jobs that fall inside the chosen number of months
  const inSpan = useMemo(() => {
    const first = rev.months[0]?.key;
    return sold.filter((q) => { const d = jobDate(q); return d && first && d.toISOString().slice(0, 7) >= first; });
  }, [sold, rev.months]);
  const byType = useMemo(() => revenueBy(inSpan, 'renovation_type'), [inSpan]);
  const byRegion = useMemo(() => revenueBy(inSpan, 'region'), [inSpan]);
  const byRep = useMemo(() => revenueBy(inSpan, 'sales_rep_name', { top: 10 }).map((r) => ({ ...r, name: r.name === 'Other' || r.name === 'Not set' ? r.name : formatPersonName(r.name) })), [inSpan]);
  const best = rev.months.reduce((a, m) => (m.revenue > a.revenue ? m : a), rev.months[0] || { revenue: 0, label: '' });
  const spanWords = `last ${span} months`;
  const opsMetrics = useOpsMetrics(user);
  const g = opsMetrics.groups || {};
  const sectionAllowed = { quotes: g.quotes, jobs: g.jobs, finishes: g.jobs, payments: g.money, commission: g.money }[section];


  const spanSwitch = (
    <div className="flex gap-1 rounded-lg border border-[#e7dfd1] bg-white p-1">
      {SPANS.map(([n, label]) => (
        <button key={n} type="button" aria-pressed={span === n} onClick={() => setSpan(n)} className={`nu-tab rounded-md px-3 py-1.5 text-[13px] font-semibold transition-colors ${span === n ? 'nu-tab-on' : ''}`}>{label}</button>
      ))}
    </div>
  );

  if (isLoading) return <p className="text-[13px] text-[#5b6577]">Loading…</p>;
  return (
      <div className="space-y-10">
        {section === 'revenue' && (<>
          {/* one part at a time, picked with the buttons, so the section is never a long page */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1 rounded-lg border border-[#e7dfd1] bg-white p-1" role="tablist">
              {REVENUE_PARTS.filter(([id]) => id !== 'consultant' || !isSalesRep).map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={part === id} onClick={() => setPart(id)} className={`nu-tab rounded-md px-3 py-1.5 text-[13px] font-semibold transition-colors ${part === id ? 'nu-tab-on' : ''}`}>{label}</button>
              ))}
            </div>
            {spanSwitch}
          </div>

          {part === 'overview' && (<>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Figure label={`Revenue · ${spanWords}`} value={formatCurrency(rev.totalRevenue)} sub={`${rev.totalJobs} sold jobs`} />
          <Figure label="Average job" value={formatCurrency(rev.totalJobs ? rev.totalRevenue / rev.totalJobs : 0)} sub="revenue ÷ sold jobs" />
          <Figure label={`This month · ${rev.current?.label || ''}`} value={formatCurrency(rev.current?.revenue || 0)} sub={rev.change === null ? `${rev.current?.jobs || 0} sold` : `${rev.current?.jobs || 0} sold · ${rev.change >= 0 ? '+' : ''}${rev.change}% vs ${rev.previous?.label}`} />
          <Figure label="Best month" value={best?.revenue ? `${best.label} · ${shortMoney(best.revenue)}` : '—'} sub={best?.revenue ? `${best.jobs} sold` : 'no sold jobs yet'} />
        </div>
          {/* the trend follows the 6 / 12 / 24 months switch, like the figures above it */}
          <div className={PANEL}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className={LABEL}>Revenue trend · {spanWords}</p>
              <p className="text-[13px] text-[#5b6577]"><b className="text-[15px] text-[#17243a]">{formatCurrency(rev.totalRevenue)}</b> · {rev.totalJobs} sold</p>
            </div>
            <div className="mt-2 h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={rev.months} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="metricTrend" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#d95c2b" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#d95c2b" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--x-line)" vertical={false} />
                  <XAxis dataKey="key" tickFormatter={(k) => { const m = rev.months.find((x) => x.key === k); return m ? (span > 6 ? `${m.label} ${k.slice(2, 4)}` : m.label) : ''; }} interval={span > 12 ? 1 : 0} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: 'var(--x-mut)' }} />
                  <YAxis tickFormatter={shortMoney} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: 'var(--x-mut)' }} width={52} />
                  <Tooltip formatter={(v) => [formatCurrency(v), 'Revenue']} labelFormatter={(k) => { const m = rev.months.find((x) => x.key === k); return m ? `${m.label} ${String(k).slice(0, 4)} · ${m.jobs} sold` : k; }} contentStyle={{ fontSize: 12, borderRadius: 6, background: 'var(--x-panel)', border: '1px solid var(--x-line)', color: 'var(--x-ink)' }} />
                  <Area type="monotone" dataKey="revenue" stroke="#d95c2b" fill="url(#metricTrend)" strokeWidth={2.5} dot={span <= 12 ? { r: 2.5, strokeWidth: 0, fill: '#d95c2b' } : false} activeDot={{ r: 4, strokeWidth: 0 }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
          </>)}

          {part === 'month' && (
        <Section title="Revenue by month" note={`Sold jobs dated in each month, ${spanWords}.`}>
          <div className={PANEL}>
            <div className="h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rev.months} margin={{ top: 20, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--x-line)" vertical={false} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: 'var(--x-mut)' }} />
                  <YAxis tickFormatter={shortMoney} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: 'var(--x-mut)' }} width={52} />
                  <Tooltip formatter={(v) => [formatCurrency(v), 'Revenue']} cursor={{ fill: 'var(--x-line)', fillOpacity: 0.4 }} contentStyle={{ fontSize: 12, borderRadius: 6, background: 'var(--x-panel)', border: '1px solid var(--x-line)', color: 'var(--x-ink)' }} />
                  <Bar dataKey="revenue" fill="#d95c2b" radius={[3, 3, 0, 0]} maxBarSize={64}>
                    {span <= 12 && <LabelList dataKey="revenue" position="top" formatter={(v) => (v ? shortMoney(v) : '')} style={{ fontSize: 11, fill: 'var(--x-ink)', fontWeight: 600 }} />}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead><tr className="text-left text-[#5b6577]"><th className="py-1 pr-3 font-semibold">Month</th><th className="py-1 pr-3 text-right font-semibold">Sold jobs</th><th className="py-1 pr-3 text-right font-semibold">Revenue</th><th className="py-1 text-right font-semibold">Average job</th></tr></thead>
                <tbody>
                  {[...rev.months].reverse().map((m) => (
                    <tr key={m.key} className="border-t border-[#e7dfd1] tabular-nums text-[#17243a]"><td className="py-1 pr-3">{m.label} {m.key.slice(0, 4)}</td><td className="py-1 pr-3 text-right">{m.jobs}</td><td className="py-1 pr-3 text-right">{formatCurrency(m.revenue)}</td><td className="py-1 text-right">{m.jobs ? formatCurrency(m.average) : '—'}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Section>
          )}

          {part === 'type' && (
          <Section title="Revenue by renovation type" note={spanWords}><div className="rounded-md border border-[#e7dfd1] bg-[#fbf9f4] px-6 py-2"><RankList rows={byType} total={rev.totalRevenue} /></div></Section>
          )}
          {part === 'region' && (
          <Section title="Revenue by region" note={spanWords}><div className="rounded-md border border-[#e7dfd1] bg-[#fbf9f4] px-6 py-2"><RankList rows={byRegion} total={rev.totalRevenue} /></div></Section>
          )}
          {part === 'consultant' && !isSalesRep && (
          <Section title="Revenue by consultant" note={`Top 10, ${spanWords}.`}><div className="rounded-md border border-[#e7dfd1] bg-[#fbf9f4] px-6 py-2"><RankList rows={byRep} total={rev.totalRevenue} /></div></Section>
          )}
        </>)}

        {section === 'leads' && (<>
          <Section title="Lead intake and pipeline" note={isSalesRep ? 'Leads assigned to you.' : 'Active leads (not sold, lost or no opportunity): the newest 200.'}>
          <LeadsStrip leads={leads} locale={isFrench ? fr : undefined} />
          </Section>
          <OpsSections metrics={opsMetrics} only="late-leads" />
        </>)}

        {['quotes', 'jobs', 'finishes', 'payments', 'commission'].includes(section) && (
          opsMetrics.loading ? <p className="text-[13px] text-[#5b6577]">Loading…</p> : <OpsSections metrics={opsMetrics} only={section} />
        )}
        {section !== 'revenue' && section !== 'leads' && !opsMetrics.loading && !sectionAllowed && (
          <p className="text-[13px] text-[#5b6577]">This section is not available for your role.</p>
        )}
      </div>
  );
}
