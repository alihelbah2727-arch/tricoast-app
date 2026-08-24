import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { format, differenceInCalendarDays } from 'date-fns';
import { CalendarClock, AlertTriangle, Truck, CheckCircle2, ArrowRight } from 'lucide-react';
import StatusPill from '@/components/StatusPill';
import AddOnTypeBadge from '@/components/quote/AddOnTypeBadge';
import { base44 } from '@/api/base44Client';

const ACTIVE_STATUSES = ['Sold', 'Sold Paid in Full', 'Ready for Scheduling'];

function parseDate(s) {
  if (!s) return null;
  const d = new Date(s + 'T12:00:00');
  return isNaN(d.getTime()) ? null : d;
}

const TONE_STYLES = {
  danger: 'bg-red-100 text-red-700 border-red-200',
  warn:   'bg-amber-100 text-amber-700 border-amber-200',
  ok:     'bg-emerald-100 text-emerald-700 border-emerald-200',
};

export default function JobsWithStartDates() {
  const { data: quotes = [], isLoading } = useQuery({
    queryKey: ['purchasing-start-dates'],
    queryFn: () => base44.entities.Quote.filter(
      { is_active: true, status: { $in: ACTIVE_STATUSES } },
      '-job_start_date',
      500
    ),
    staleTime: 60000,
  });

  const jobs = useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return quotes
      .map(q => {
        const tradeEntries = Object.entries(q.trade_start_dates || {})
          .filter(([, v]) => v)
          .map(([t, v]) => ({
            trade: t,
            dateStr: typeof v === 'object' ? v.date : v,
            type: typeof v === 'object' ? v.type : 'tentative',
          }))
          .filter(x => x.dateStr);
        const jobStartStr = q.job_start_date || null;
        const earliestTradeStr = tradeEntries.length
          ? tradeEntries.reduce((a, b) => (a.dateStr < b.dateStr ? a : b)).dateStr
          : null;
        const effectiveStr = jobStartStr || earliestTradeStr;
        return { ...q, tradeEntries, jobStartStr, earliestTradeStr, effectiveStr };
      })
      .filter(q => q.effectiveStr)
      .map(q => {
        const start = parseDate(q.effectiveStr);
        const orderBy = start ? new Date(start) : null;
        if (orderBy) orderBy.setDate(orderBy.getDate() - 2);
        const daysUntilOrder = orderBy ? differenceInCalendarDays(orderBy, today) : null;
        let flag = { label: 'On track', tone: 'ok', icon: CheckCircle2 };
        if (daysUntilOrder !== null) {
          if (daysUntilOrder < 0)      flag = { label: 'Order overdue', tone: 'danger', icon: AlertTriangle };
          else if (daysUntilOrder === 0) flag = { label: 'Order today', tone: 'warn', icon: Truck };
          else if (daysUntilOrder <= 2) flag = { label: `Order in ${daysUntilOrder}d`, tone: 'warn', icon: Truck };
        }
        return { ...q, start, orderBy, daysUntilOrder, flag };
      })
      .sort((a, b) => (a.effectiveStr || '').localeCompare(b.effectiveStr || ''));
  }, [quotes]);

  const summary = useMemo(() => ({
    total: jobs.length,
    overdue: jobs.filter(j => j.flag.tone === 'danger').length,
    soon: jobs.filter(j => j.flag.tone === 'warn').length,
  }), [jobs]);

  return (
    <div className="space-y-4">
      {/* Summary flags */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2 text-slate-500">
            <CalendarClock className="w-4 h-4" />
            <span className="text-xs font-semibold uppercase tracking-wide">Jobs w/ Start Dates</span>
          </div>
          <p className="text-2xl font-bold mt-2">{summary.total}</p>
        </div>
        <div className="rounded-xl border border-red-200 bg-red-50 p-4">
          <div className="flex items-center gap-2 text-red-700">
            <AlertTriangle className="w-4 h-4" />
            <span className="text-xs font-semibold uppercase tracking-wide">Order Overdue</span>
          </div>
          <p className="text-2xl font-bold mt-2 text-red-700">{summary.overdue}</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <div className="flex items-center gap-2 text-amber-700">
            <Truck className="w-4 h-4" />
            <span className="text-xs font-semibold uppercase tracking-wide">Order Soon (≤2d)</span>
          </div>
          <p className="text-2xl font-bold mt-2 text-amber-700">{summary.soon}</p>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-muted-foreground">Loading jobs…</div>
        ) : jobs.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            No active jobs have a start date scheduled yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wide">
                <tr>
                  <th className="text-left px-4 py-2.5 font-semibold">Customer</th>
                  <th className="text-left px-4 py-2.5 font-semibold">Quote #</th>
                  <th className="text-left px-4 py-2.5 font-semibold">Start Date</th>
                  <th className="text-left px-4 py-2.5 font-semibold">Order Materials By</th>
                  <th className="text-left px-4 py-2.5 font-semibold">Trades</th>
                  <th className="text-left px-4 py-2.5 font-semibold">Status</th>
                  <th className="text-left px-4 py-2.5 font-semibold">Flag</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {jobs.map(j => {
                  const FlagIcon = j.flag.icon;
                  return (
                    <tr key={j.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-2.5">
                        <Link to={`/quote/${j.id}`} className="font-medium text-slate-800 hover:text-primary">
                          {j.customer_name || '—'}
                        </Link>
                        {j.customer_address && (
                          <p className="text-xs text-muted-foreground truncate max-w-[200px]">{j.customer_address}</p>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs text-muted-foreground">{j.quote_number || j.id}</span>
                          <AddOnTypeBadge quote={j} />
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-medium">{j.start ? format(j.start, 'MMM d, yyyy') : '—'}</td>
                      <td className="px-4 py-2.5 font-medium text-amber-700">
                        {j.orderBy ? format(j.orderBy, 'MMM d, yyyy') : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-xs">
                        {j.tradeEntries.length === 0 ? (
                          <span className="text-muted-foreground italic">—</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {j.tradeEntries.map(t => (
                              <span key={t.trade} className="px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600">
                                {t.trade}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5"><StatusPill status={j.status} /></td>
                      <td className="px-4 py-2.5">
                        <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium border ${TONE_STYLES[j.flag.tone]}`}>
                          <FlagIcon className="w-3 h-3" />
                          {j.flag.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}