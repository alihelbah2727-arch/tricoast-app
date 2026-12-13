// New UI: one card per metric. Each card is a button: it shows the headline figure and what
// needs attention, and opens that metric's own section (/metrics/<section>).
// Used on the dashboard and as the front of the Metrics page, so both show the same cards.
import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AreaChart, Area, ResponsiveContainer } from 'recharts';
import { fr } from 'date-fns/locale';
import { ArrowRight, DollarSign, Users, FileText, CalendarClock, Flag, CreditCard, BadgeDollarSign } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { useLanguage } from '@/lib/LanguageContext';
import { monthlyRevenue, leadStatusCounts, shortMoney } from '@/lib/insightsData';

/** The sections a person can go into, in card order. */
export const METRIC_SECTIONS = [
  ['revenue', 'Revenue'], ['leads', 'Leads'], ['quotes', 'Quotes'], ['jobs', 'Jobs'],
  ['finishes', 'Finishes'], ['payments', 'Payments'], ['commission', 'Commission'],
];

// Every card is the same size. It is a link (to) or a button (onClick).
export function Card({ to, onClick, icon: Icon, title, value, sub, alert, tone = 'warn', children }) {
  const alertColour = tone === 'bad' ? 'bg-red-500/15 text-red-700' : tone === 'info' ? 'bg-[#17243a]/10 text-[#17243a]' : 'bg-amber-500/15 text-amber-700';
  const cls = 'group flex h-[188px] w-full flex-col rounded-xl border border-[#e7dfd1] bg-[#fbf9f4] p-6 text-left transition-all hover:-translate-y-0.5 hover:border-[#17243a]/45 hover:shadow-[0_14px_30px_-22px_rgba(23,36,58,0.6)]';
  const body = (
    <>
      <div className="flex items-center gap-2">
        <Icon className="h-5 w-5 shrink-0 text-[#d95c2b]" />
        <p className="truncate text-[14px] font-bold uppercase tracking-wide text-[#17243a]">{title}</p>
        <ArrowRight className="ml-auto h-5 w-5 shrink-0 text-[#8a8f99] transition-transform group-hover:translate-x-0.5 group-hover:text-[#d95c2b]" />
      </div>
      <div className="mt-4 flex items-end gap-4">
        <p className="truncate text-[32px] font-bold leading-none tabular-nums text-[#17243a]">{value}</p>
        {children}
      </div>
      <p className="mt-2 truncate text-[13.5px] text-[#5b6577]">{sub}</p>
      {alert ? <p className={`mt-auto max-w-full self-start truncate rounded px-2.5 py-1 text-[12.5px] font-semibold ${alertColour}`}>{alert}</p> : null}
    </>
  );
  return to ? <Link to={to} className={cls}>{body}</Link> : <button type="button" onClick={onClick} className={cls}>{body}</button>;
}

/**
 * @param ops         useOpsMetrics(user)
 * @param soldQuotes  sold jobs this person may see (null = no revenue card)
 * @param leads       active leads this person may see (null = no pipeline figures)
 * @param first       cards of the page's own, shown before the metric cards: [{ key, icon, title, value, sub, alert, tone, onClick | to }]
 * @param last        the same, shown after them
 * @param onOpen      when given, a metric card calls onOpen(section) instead of going to its page
 */
export default function MetricCards({ ops, soldQuotes = null, leads = null, first = [], last = [], onOpen = null }) {
  // where a metric card goes: its page, or (dashboard) a pop-up through onOpen
  const go = (id) => (onOpen ? { onClick: () => onOpen(id) } : { to: `/metrics/${id}` });
  const { isFrench } = useLanguage();
  const rev = useMemo(() => (soldQuotes ? monthlyRevenue(soldQuotes, 6, isFrench ? fr : undefined) : null), [soldQuotes, isFrench]);
  const pipeline = useMemo(() => (leads ? leadStatusCounts(leads) : null), [leads]);
  const m = ops || {};
  const cards = [];

  if (rev && (soldQuotes.length > 0 || m.groups?.money)) {
    cards.push(
      <Card key="revenue" {...go('revenue')} icon={DollarSign} title="Revenue" value={formatCurrency(rev.current.revenue)}
        sub={`${rev.current.label}: ${rev.current.jobs} sold · ${shortMoney(rev.totalRevenue)} in 6 months`}
        alert={rev.change === null ? null : `${rev.change >= 0 ? '+' : ''}${rev.change}% vs ${rev.previous.label} so far`} tone={rev.change !== null && rev.change < 0 ? 'bad' : 'warn'}>
        <div className="h-10 min-w-[70px] flex-1">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={rev.months} margin={{ top: 3, right: 0, left: 0, bottom: 0 }}>
              <Area type="monotone" dataKey="revenue" stroke="#d95c2b" fill="#d95c2b" fillOpacity={0.15} strokeWidth={2} dot={false} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Card>
    );
  }
  if (m.leads || pipeline) {
    const active = pipeline ? pipeline.total : m.leads.newLeads;
    cards.push(<Card key="leads" {...go('leads')} icon={Users} title="Leads" value={active} tone="bad"
      sub={pipeline ? `active · ${pipeline.counts.New} new · ${pipeline.counts['In Progress']} in progress` : 'leads in New'}
      alert={m.leads?.count ? `${m.leads.count} late · longest ${m.leads.oldest} days` : null} />);
  }
  if (m.quotes) {
    cards.push(<Card key="quotes" {...go('quotes')} icon={FileText} title="Quotes" value={m.quotes.open}
      sub={`open · ${formatCurrency(m.quotes.openValue)}`}
      alert={m.quotes.waiting.length ? `${m.quotes.waiting.length} sent with no answer` : m.quotes.needApproval ? `${m.quotes.needApproval} waiting for approval` : null} />);
  }
  if (m.jobs) {
    const trouble = m.jobs.pastStart.length + m.jobs.delayed.length;
    cards.push(<Card key="jobs" {...go('jobs')} icon={CalendarClock} title="Jobs" value={m.jobs.scheduledJobs} tone="bad"
      sub={`with a start date · ${m.jobs.openIssues} open issues`}
      alert={trouble ? `${m.jobs.pastStart.length} past start · ${m.jobs.delayed.length} delayed` : null} />);
    cards.push(<Card key="finishes" {...go('finishes')} icon={Flag} title="Finishes" value={m.jobs.finishes.length}
      sub={`finished · ${m.jobs.early} early · ${m.jobs.onTime} on time`}
      alert={m.jobs.late ? `${m.jobs.late} finished late` : null} />);
  }
  if (m.money) {
    cards.push(<Card key="payments" {...go('payments')} icon={CreditCard} title="Payments" value={formatCurrency(m.money.pay.verified)}
      sub={`verified · ${formatCurrency(m.money.pay.notReceived)} not received yet`}
      alert={m.money.pay.toVerifyCount ? `${m.money.pay.toVerifyCount} to verify · ${formatCurrency(m.money.pay.toVerify)}` : m.money.pay.declined ? `${m.money.pay.declined} declined` : null} />);
    cards.push(<Card key="commission" {...go('commission')} icon={BadgeDollarSign} title="Commission" value={formatCurrency(m.money.com.paid)}
      sub={`paid of ${formatCurrency(m.money.com.total)}`}
      alert={m.money.com.jobsUnpaid ? `${m.money.com.jobsUnpaid} jobs owing · ${formatCurrency(m.money.com.unpaid)}` : null} />);
  }

  // an entry with `node` brings its own card (same size); the rest are ordinary cards
  const own = (list) => list.map(({ key, node, ...c }) => (node ? <React.Fragment key={key}>{node}</React.Fragment> : <Card key={key} {...c} />));
  cards.unshift(...own(first)); cards.push(...own(last));
  if (!cards.length) return m.loading ? <p className="text-[12px] text-[#5b6577]">Loading the metrics…</p> : null;
  return <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{cards}</div>;
}
