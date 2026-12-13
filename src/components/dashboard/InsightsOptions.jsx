// New UI: three small ways to show what "Visual Insights" showed (revenue of the last
// 6 months, active leads by status), with a switch between them. The full-size charts
// live on the Metrics page.
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AreaChart, Area, BarChart, Bar, XAxis, Tooltip, LabelList, ResponsiveContainer } from 'recharts';
import { fr } from 'date-fns/locale';
import { ArrowRight, TrendingUp, TrendingDown } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { useLanguage } from '@/lib/LanguageContext';
import { monthlyRevenue, leadStatusCounts, LEAD_STATUSES, shortMoney } from '@/lib/insightsData';

const LABEL = 'text-[11px] font-semibold uppercase tracking-wide text-[#5b6577]';
const PANEL = 'rounded-md border border-[#e7dfd1] bg-[#fbf9f4]';

function Change({ change, against }) {
  if (change === null) return <span className="text-[12px] text-[#5b6577]">no {against} to compare</span>;
  const up = change >= 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span className={`inline-flex items-center gap-1 text-[12px] font-semibold ${up ? 'text-emerald-700' : 'text-red-700'}`}>
      <Icon className="h-3.5 w-3.5" />{up ? '+' : ''}{change}% vs {against}
    </span>
  );
}

function StatusBar({ counts, total, className = 'h-2' }) {
  return (
    <div className={`flex w-full overflow-hidden rounded-full bg-[#e7dfd1] ${className}`}>
      {LEAD_STATUSES.map((s) => (counts[s.key] ? <div key={s.key} style={{ width: `${(counts[s.key] / total) * 100}%`, background: s.color }} title={`${s.key}: ${counts[s.key]}`} /> : null))}
    </div>
  );
}

function StatusLegend({ counts }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1">
      {LEAD_STATUSES.map((s) => (
        <span key={s.key} className="inline-flex items-center gap-1.5 text-[12px] text-[#5b6577]">
          <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />{s.key} <b className="text-[#17243a]">{counts[s.key]}</b>
        </span>
      ))}
    </div>
  );
}

// ── Summary: one slim strip ────────────────────────────────────────────────
function OptionStrip({ rev, leads }) {
  return (
    <div className={`${PANEL} grid grid-cols-1 divide-y divide-[#e7dfd1] lg:grid-cols-2 lg:divide-x lg:divide-y-0`}>
      <div className="flex items-center gap-4 px-4 py-3">
        <div className="min-w-0">
          <p className={LABEL}>Revenue · last 6 months</p>
          <p className="text-[20px] font-bold leading-tight tabular-nums text-[#17243a]">{formatCurrency(rev.totalRevenue)}</p>
        </div>
        <div className="h-10 min-w-[90px] flex-1">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={rev.months} margin={{ top: 4, right: 2, left: 2, bottom: 2 }}>
              <Tooltip formatter={(v) => [formatCurrency(v), 'Revenue']} labelFormatter={(_, p) => p?.[0]?.payload?.label || ''} contentStyle={{ fontSize: 12, borderRadius: 6, background: 'var(--x-panel)', border: '1px solid var(--x-line)', color: 'var(--x-ink)' }} />
              <Area type="monotone" dataKey="revenue" stroke="#d95c2b" fill="#d95c2b" fillOpacity={0.15} strokeWidth={2} dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[12px] text-[#5b6577]">{rev.current.label}: <b className="text-[#17243a]">{shortMoney(rev.current.revenue)}</b></p>
          <Change change={rev.change} against={rev.previous?.label || 'last month'} />
        </div>
      </div>
      <div className="flex items-center gap-4 px-4 py-3">
        <div className="shrink-0">
          <p className={LABEL}>Active leads</p>
          <p className="text-[20px] font-bold leading-tight tabular-nums text-[#17243a]">{leads.total}</p>
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <StatusBar counts={leads.counts} total={leads.total || 1} />
          <StatusLegend counts={leads.counts} />
        </div>
      </div>
    </div>
  );
}

// ── Charts: two small charts ──────────────────────────────────────────────
function OptionSmallCharts({ rev, leads }) {
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
      <div className={`${PANEL} px-4 py-3 lg:col-span-2`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className={LABEL}>Revenue by month · last 6 months</p>
          <p className="text-[13px] text-[#5b6577]"><b className="text-[15px] text-[#17243a]">{formatCurrency(rev.totalRevenue)}</b> · {rev.totalJobs} sold · <Change change={rev.change} against={rev.previous?.label || 'last month'} /></p>
        </div>
        <div className="mt-1 h-[110px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rev.months} margin={{ top: 16, right: 4, left: 4, bottom: 0 }}>
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: 'var(--x-mut)' }} />
              <Tooltip formatter={(v) => [formatCurrency(v), 'Revenue']} cursor={{ fill: 'var(--x-line)', fillOpacity: 0.4 }} contentStyle={{ fontSize: 12, borderRadius: 6, background: 'var(--x-panel)', border: '1px solid var(--x-line)', color: 'var(--x-ink)' }} />
              <Bar dataKey="revenue" fill="#d95c2b" radius={[3, 3, 0, 0]} maxBarSize={56}>
                <LabelList dataKey="revenue" position="top" formatter={(v) => (v ? shortMoney(v) : '')} style={{ fontSize: 11, fill: 'var(--x-ink)', fontWeight: 600 }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className={`${PANEL} px-4 py-3`}>
        <div className="flex items-baseline justify-between">
          <p className={LABEL}>Active leads by status</p>
          <p className="text-[15px] font-bold text-[#17243a]">{leads.total}</p>
        </div>
        <div className="mt-3 space-y-2">
          {LEAD_STATUSES.map((s) => (
            <div key={s.key} className="grid grid-cols-[88px_1fr_32px] items-center gap-2 text-[12px]">
              <span className="truncate text-[#5b6577]">{s.key}</span>
              <span className="h-2 overflow-hidden rounded-full bg-[#e7dfd1]"><span className="block h-full rounded-full" style={{ width: `${leads.total ? (leads.counts[s.key] / leads.total) * 100 : 0}%`, background: s.color }} /></span>
              <b className="text-right tabular-nums text-[#17243a]">{leads.counts[s.key]}</b>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Numbers: figures only, no chart ────────────────────────────────────────
function OptionNumbers({ rev, leads }) {
  const max = Math.max(...rev.months.map((m) => m.revenue), 1);
  return (
    <div className={`${PANEL} grid grid-cols-1 divide-y divide-[#e7dfd1] lg:grid-cols-[2fr_1fr] lg:divide-x lg:divide-y-0`}>
      <div className="px-4 py-3">
        <p className={LABEL}>Revenue by month</p>
        <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {rev.months.map((m, i) => {
            const prev = rev.months[i - 1];
            const dir = !prev || prev.revenue === m.revenue ? '' : m.revenue > prev.revenue ? '▲' : '▼';
            return (
              <div key={m.key} className={`rounded px-2 py-1.5 ${m.revenue === max && m.revenue > 0 ? 'bg-[#d95c2b]/10' : ''}`}>
                <p className="text-[11px] text-[#5b6577]">{m.label}</p>
                <p className="text-[15px] font-bold tabular-nums text-[#17243a]">{shortMoney(m.revenue)} <span className={`text-[10px] ${dir === '▲' ? 'text-emerald-700' : 'text-red-700'}`}>{dir}</span></p>
                <p className="text-[11px] text-[#5b6577]">{m.jobs} sold</p>
              </div>
            );
          })}
        </div>
      </div>
      <div className="px-4 py-3">
        <p className={LABEL}>Active leads · {leads.total}</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {LEAD_STATUSES.map((s) => (
            <div key={s.key} className="flex items-center justify-between rounded border border-[#e7dfd1] bg-white px-2.5 py-1.5 text-[12px]">
              <span className="inline-flex items-center gap-1.5 text-[#5b6577]"><span className="h-2 w-2 rounded-full" style={{ background: s.color }} />{s.key}</span>
              <b className="tabular-nums text-[#17243a]">{leads.counts[s.key]}</b>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// The three views of the same figures. The viewer switches between them; the choice is
// remembered in this browser.
const VIEWS = [
  ['strip', 'Summary', 'Total, a small trend line, this month against last month', OptionStrip],
  ['charts', 'Charts', 'A bar per month with its amount, a bar per lead status', OptionSmallCharts],
  ['numbers', 'Numbers', 'Each month and each status as a figure, no chart', OptionNumbers],
];
const VIEW_KEY = 'dashboard-insights-view';
const savedView = () => {
  try { const v = localStorage.getItem(VIEW_KEY); return VIEWS.some(([id]) => id === v) ? v : 'strip'; } catch { return 'strip'; }
};

export default function InsightsOptions({ soldQuotes = [], leads = [], title }) {
  const { isFrench } = useLanguage();
  const [view, setViewState] = useState(savedView);
  const setView = (v) => { setViewState(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* private mode: not remembered */ } };
  const rev = useMemo(() => monthlyRevenue(soldQuotes, 6, isFrench ? fr : undefined), [soldQuotes, isFrench]);
  const leadStats = useMemo(() => leadStatusCounts(leads), [leads]);
  const View = (VIEWS.find(([id]) => id === view) || VIEWS[0])[3];
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-wide text-[#17243a]"><span className="block h-3 w-1 rounded bg-[#d95c2b]" />{title}</h2>
        <div className="flex gap-0.5 rounded-md border border-[#e7dfd1] bg-white p-0.5" role="group" aria-label="How to show the insights">
          {VIEWS.map(([id, label, what]) => (
            <button key={id} type="button" title={what} aria-pressed={view === id} onClick={() => setView(id)} className={`nu-tab rounded px-2.5 py-1 text-[12px] font-semibold transition-colors ${view === id ? 'nu-tab-on' : ''}`}>{label}</button>
          ))}
        </div>
        <MetricsLink className="ml-auto" />
      </div>
      <View rev={rev} leads={leadStats} />
    </div>
  );
}

export function MetricsLink({ className = '' }) {
  return (
    <Link to="/metrics" className={`inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#b8481d] hover:underline ${className}`}>
      More in Metrics <ArrowRight className="h-3.5 w-3.5" />
    </Link>
  );
}
