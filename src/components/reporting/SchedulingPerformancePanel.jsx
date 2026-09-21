import React, { useMemo, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { PhoneCall, CalendarClock, CalendarCheck, ShieldCheck, MessageSquare, Users, Download } from 'lucide-react';
import ExcelExportButton from '@/components/reporting/ExcelExportButton';
import { exportToExcel } from '@/lib/exportExcel';
import { formatDateISO } from '@/lib/dateUtils';

const fmtDate = (v) => (v ? formatDateISO(v) : '');
const fmtDateTime = (v) => (v ? new Date(v).toLocaleString('en-CA', { dateStyle: 'short', timeStyle: 'short' }) : '');

/**
 * Scheduling Performance Report
 *
 * Tracks per-scheduler activity on sold jobs so management can see who is
 * completing each scheduling step (customer calls, tentative / confirmed
 * start dates, contractor-acceptance verification) and flag slackers.
 *
 * Attribution uses the explicit `*_by` fields stamped on each Quote when a
 * scheduling user performs the action:
 *   called_customer_by, called_tentative_start_by,
 *   called_confirmed_start_by, contractor_acceptance_verified_by
 *
 * Scheduling notes are attributed by their `author` field.
 */
export default function SchedulingPerformancePanel({ soldQuotes, allUsers, filterDateFrom, filterDateTo }) {
  const [schedulerFilter, setSchedulerFilter] = useState('all');

  // email -> display name
  const nameByEmail = useMemo(() => {
    const map = {};
    allUsers.forEach(u => {
      if (u.email) map[u.email.toLowerCase()] = u.full_name || u.email;
    });
    return map;
  }, [allUsers]);

  const resolveName = (email) => {
    if (!email) return '';
    return nameByEmail[email.toLowerCase()] || email;
  };

  // Build per-job scheduling rows with each step's who/when
  const jobRows = useMemo(() => {
    return soldQuotes.map(q => {
      const notes = Array.isArray(q.scheduling_notes) ? q.scheduling_notes : [];
      const scopeSentTrades = Array.isArray(q.scope_sent_trades) ? q.scope_sent_trades : [];
      const tradeStartDates = q.trade_start_dates || {};
      const tradesScheduled = Object.keys(tradeStartDates).filter(k => tradeStartDates[k]).length;

      return {
        quote_id: q.id,
        quote_number: q.quote_number || '',
        customer_name: q.customer_name || '',
        sales_rep_name: q.sales_rep_name || '',
        renovation_type: q.renovation_type || '',
        region: q.region || '',
        sold_date: q.sold_date || q.quote_date || '',
        job_start_date: q.job_start_date || '',
        scheduling_notified: !!q.scheduling_notified,
        // Customer call
        called_customer: !!q.called_customer,
        called_customer_by: q.called_customer_by || '',
        called_customer_by_name: resolveName(q.called_customer_by),
        called_customer_at: q.called_customer_at || '',
        // Tentative start
        called_tentative_start: !!q.called_tentative_start,
        called_tentative_start_by: q.called_tentative_start_by || '',
        called_tentative_start_by_name: resolveName(q.called_tentative_start_by),
        called_tentative_start_at: q.called_tentative_start_at || '',
        // Confirmed start
        called_confirmed_start: !!q.called_confirmed_start,
        called_confirmed_start_by: q.called_confirmed_start_by || '',
        called_confirmed_start_by_name: resolveName(q.called_confirmed_start_by),
        called_confirmed_start_at: q.called_confirmed_start_at || '',
        // Contractor acceptance verified
        contractor_acceptance_verified: !!q.contractor_acceptance_verified,
        contractor_acceptance_verified_by: q.contractor_acceptance_verified_by || '',
        contractor_acceptance_verified_by_name: resolveName(q.contractor_acceptance_verified_by),
        contractor_acceptance_verified_at: q.contractor_acceptance_verified_at || '',
        // Scopes + notes
        scopes_sent_count: scopeSentTrades.length,
        notes_count: notes.length,
        notes_authors: notes.map(n => n.author).filter(Boolean),
        trades_scheduled: tradesScheduled,
        _notes: notes,
        _scope_sent_trades: scopeSentTrades,
      };
    });
  }, [soldQuotes, nameByEmail]);

  // Collect every distinct scheduler email that has performed at least one action
  const schedulers = useMemo(() => {
    const set = new Map(); // email -> name
    jobRows.forEach(r => {
      [
        [r.called_customer_by, r.called_customer_by_name],
        [r.called_tentative_start_by, r.called_tentative_start_by_name],
        [r.called_confirmed_start_by, r.called_confirmed_start_by_name],
        [r.contractor_acceptance_verified_by, r.contractor_acceptance_verified_by_name],
      ].forEach(([email, name]) => {
        if (email) set.set(email.toLowerCase(), name || email);
      });
      r.notes_authors.forEach(a => {
        if (a) set.set(a.toLowerCase(), resolveName(a));
      });
    });
    return Array.from(set.entries()).map(([email, name]) => ({ email, name }));
  }, [jobRows]);

  // Per-scheduler KPI aggregates
  const schedulerStats = useMemo(() => {
    const init = () => ({
      name: '',
      calls: 0,
      tentative: 0,
      confirmed: 0,
      acceptances: 0,
      notes: 0,
      jobsTouched: new Set(),
    });
    const map = {};
    const ensure = (email) => {
      const key = (email || '').toLowerCase();
      if (!key) return null;
      if (!map[key]) map[key] = { ...init(), name: resolveName(email) };
      return map[key];
    };

    jobRows.forEach(r => {
      if (r.called_customer) {
        const s = ensure(r.called_customer_by);
        if (s) { s.calls += 1; s.jobsTouched.add(r.quote_id); }
      }
      if (r.called_tentative_start) {
        const s = ensure(r.called_tentative_start_by);
        if (s) { s.tentative += 1; s.jobsTouched.add(r.quote_id); }
      }
      if (r.called_confirmed_start) {
        const s = ensure(r.called_confirmed_start_by);
        if (s) { s.confirmed += 1; s.jobsTouched.add(r.quote_id); }
      }
      if (r.contractor_acceptance_verified) {
        const s = ensure(r.contractor_acceptance_verified_by);
        if (s) { s.acceptances += 1; s.jobsTouched.add(r.quote_id); }
      }
      r._notes.forEach(n => {
        const s = ensure(n.author);
        if (s) { s.notes += 1; s.jobsTouched.add(r.quote_id); }
      });
    });

    return Object.entries(map).map(([email, s]) => ({
      email,
      name: s.name,
      calls: s.calls,
      tentative: s.tentative,
      confirmed: s.confirmed,
      acceptances: s.acceptances,
      notes: s.notes,
      jobsTouched: s.jobsTouched.size,
    })).sort((a, b) => (b.jobsTouched) - (a.jobsTouched));
  }, [jobRows]);

  // Overall KPIs
  const totals = useMemo(() => {
    const t = { jobs: jobRows.length, calls: 0, tentative: 0, confirmed: 0, acceptances: 0, notes: 0, scopes: 0, noCall: 0 };
    jobRows.forEach(r => {
      if (r.called_customer) t.calls += 1;
      if (r.called_tentative_start) t.tentative += 1;
      if (r.called_confirmed_start) t.confirmed += 1;
      if (r.contractor_acceptance_verified) t.acceptances += 1;
      t.notes += r.notes_count;
      t.scopes += r.scopes_sent_count;
      if (!r.called_customer) t.noCall += 1;
    });
    return t;
  }, [jobRows]);

  // Filtered job rows
  const filteredRows = useMemo(() => {
    if (schedulerFilter === 'all') return jobRows;
    return jobRows.filter(r =>
      [r.called_customer_by, r.called_tentative_start_by, r.called_confirmed_start_by, r.contractor_acceptance_verified_by, ...r.notes_authors]
        .some(e => e && e.toLowerCase() === schedulerFilter.toLowerCase())
    );
  }, [jobRows, schedulerFilter]);

  const chartData = useMemo(() => schedulerStats.map(s => ({
    name: s.name.split(' ')[0],
    Calls: s.calls,
    Tentative: s.tentative,
    Confirmed: s.confirmed,
    Acceptances: s.acceptances,
  })), [schedulerStats]);

  const exportExcel = () => {
    const headers = [
      'Quote #', 'Customer', 'Sales Rep', 'Reno Type', 'Region', 'Sold Date', 'Job Start Date',
      'Customer Called', 'Called By', 'Called At',
      'Tentative Start Set', 'Tentative By', 'Tentative At',
      'Confirmed Start Set', 'Confirmed By', 'Confirmed At',
      'Contractor Accept. Verified', 'Verified By', 'Verified At',
      'Scopes Sent', 'Notes Count', 'Trades Scheduled',
    ];
    const rows = filteredRows.map(r => [
      r.quote_number, r.customer_name, r.sales_rep_name, r.renovation_type, r.region,
      fmtDate(r.sold_date), fmtDate(r.job_start_date),
      r.called_customer ? 'Yes' : 'No', r.called_customer_by_name, fmtDateTime(r.called_customer_at),
      r.called_tentative_start ? 'Yes' : 'No', r.called_tentative_start_by_name, fmtDateTime(r.called_tentative_start_at),
      r.called_confirmed_start ? 'Yes' : 'No', r.called_confirmed_start_by_name, fmtDateTime(r.called_confirmed_start_at),
      r.contractor_acceptance_verified ? 'Yes' : 'No', r.contractor_acceptance_verified_by_name, fmtDateTime(r.contractor_acceptance_verified_at),
      r.scopes_sent_count, r.notes_count, r.trades_scheduled,
    ]);
    const schedHeaders = ['Scheduler', 'Email', 'Jobs Touched', 'Calls Made', 'Tentative Starts', 'Confirmed Starts', 'Acceptances Verified', 'Notes Logged'];
    const schedRows = schedulerStats.map(s => [s.name, s.email, s.jobsTouched, s.calls, s.tentative, s.confirmed, s.acceptances, s.notes]);
    exportToExcel(`scheduling-performance-${formatDateISO(new Date())}`, [
      { name: 'By Scheduler', headers: schedHeaders, rows: schedRows },
      { name: 'Job Detail', headers, rows },
    ]);
  };

  return (
    <div className="space-y-6">
      {/* Overall KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title="Sold Jobs (period)" value={totals.jobs} icon={Users} color="text-foreground" sub={`${totals.noCall} never called`} />
        <KpiCard title="Customer Calls Made" value={totals.calls} icon={PhoneCall} color="text-emerald-600" />
        <KpiCard title="Tentative Starts Set" value={totals.tentative} icon={CalendarClock} color="text-amber-600" />
        <KpiCard title="Confirmed Starts Set" value={totals.confirmed} icon={CalendarCheck} color="text-blue-600" />
        <KpiCard title="Contractor Accept. Verified" value={totals.acceptances} icon={ShieldCheck} color="text-purple-600" />
        <KpiCard title="Scheduling Notes Logged" value={totals.notes} icon={MessageSquare} color="text-slate-600" />
        <KpiCard title="Scopes Sent" value={totals.scopes} icon={Download} color="text-cyan-600" />
        <div className="flex items-end">
          <ExcelExportButton onClick={exportExcel} label="Export Excel" count={filteredRows.length} className="w-full" />
        </div>
      </div>

      {/* Per-scheduler summary table */}
      <Card className="p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold">Scheduling Activity by Person</h3>
          <div className="flex items-center gap-2">
            <label className="text-xs text-muted-foreground">Filter by</label>
            <Select value={schedulerFilter} onValueChange={setSchedulerFilter}>
              <SelectTrigger className="h-8 text-sm w-52"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Schedulers</SelectItem>
                {schedulers.map(s => <SelectItem key={s.email} value={s.email}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-2 pr-4 font-medium">Scheduler</th>
                <th className="py-2 px-2 font-medium text-right">Jobs Touched</th>
                <th className="py-2 px-2 font-medium text-right">Calls Made</th>
                <th className="py-2 px-2 font-medium text-right">Tentative Starts</th>
                <th className="py-2 px-2 font-medium text-right">Confirmed Starts</th>
                <th className="py-2 px-2 font-medium text-right">Acceptances Verified</th>
                <th className="py-2 px-2 font-medium text-right">Notes Logged</th>
              </tr>
            </thead>
            <tbody>
              {schedulerStats.length === 0 && (
                <tr><td colSpan={7} className="py-8 text-center text-muted-foreground">No scheduling activity recorded for this period.</td></tr>
              )}
              {schedulerStats.map(s => (
                <tr key={s.email} className="border-b last:border-0 hover:bg-muted/40">
                  <td className="py-2.5 pr-4 font-medium">{s.name}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums">{s.jobsTouched}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums">{s.calls}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums">{s.tentative}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums">{s.confirmed}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums">{s.acceptances}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums">{s.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Comparison chart */}
      {chartData.length > 0 && (
        <Card className="p-6">
          <h3 className="text-sm font-semibold mb-4">Activity Comparison</h3>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={chartData} margin={{ left: 8, right: 16, bottom: 40 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} angle={-20} textAnchor="end" interval={0} />
              <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
              <Tooltip />
              <Legend />
              <Bar dataKey="Calls" fill="hsl(142, 71%, 45%)" radius={[3, 3, 0, 0]} />
              <Bar dataKey="Tentative" fill="hsl(38, 92%, 50%)" radius={[3, 3, 0, 0]} />
              <Bar dataKey="Confirmed" fill="hsl(217, 91%, 60%)" radius={[3, 3, 0, 0]} />
              <Bar dataKey="Acceptances" fill="hsl(262, 83%, 58%)" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      )}

      {/* Detailed job table */}
      <Card className="p-5">
        <h3 className="text-sm font-semibold mb-4">
          Job Detail {schedulerFilter !== 'all' && <span className="text-muted-foreground font-normal">— filtered by {schedulers.find(s => s.email.toLowerCase() === schedulerFilter.toLowerCase())?.name}</span>}
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-2 pr-3 font-medium">Quote / Customer</th>
                <th className="py-2 px-2 font-medium">Sold</th>
                <th className="py-2 px-2 font-medium">Start Date</th>
                <th className="py-2 px-2 font-medium">Customer Call</th>
                <th className="py-2 px-2 font-medium">Tentative Start</th>
                <th className="py-2 px-2 font-medium">Confirmed Start</th>
                <th className="py-2 px-2 font-medium">Contractor Accept.</th>
                <th className="py-2 px-2 font-medium text-right">Scopes</th>
                <th className="py-2 px-2 font-medium text-right">Notes</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.length === 0 && (
                <tr><td colSpan={9} className="py-8 text-center text-muted-foreground">No jobs match the current filter.</td></tr>
              )}
              {filteredRows.slice(0, 100).map(r => (
                <tr key={r.quote_id} className="border-b last:border-0 hover:bg-muted/40 align-top">
                  <td className="py-2.5 pr-3">
                    <div className="font-medium">{r.customer_name}</div>
                    <div className="text-xs text-muted-foreground">{r.quote_number} · {r.renovation_type}</div>
                  </td>
                  <td className="py-2.5 px-2 whitespace-nowrap text-xs">{fmtDate(r.sold_date)}</td>
                  <td className="py-2.5 px-2 whitespace-nowrap text-xs">{fmtDate(r.job_start_date) || <span className="text-muted-foreground">—</span>}</td>
                  <td className="py-2.5 px-2"><StepCell done={r.called_customer} by={r.called_customer_by_name} at={r.called_customer_at} /></td>
                  <td className="py-2.5 px-2"><StepCell done={r.called_tentative_start} by={r.called_tentative_start_by_name} at={r.called_tentative_start_at} /></td>
                  <td className="py-2.5 px-2"><StepCell done={r.called_confirmed_start} by={r.called_confirmed_start_by_name} at={r.called_confirmed_start_at} /></td>
                  <td className="py-2.5 px-2"><StepCell done={r.contractor_acceptance_verified} by={r.contractor_acceptance_verified_by_name} at={r.contractor_acceptance_verified_at} /></td>
                  <td className="py-2.5 px-2 text-right tabular-nums">{r.scopes_sent_count}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums">{r.notes_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filteredRows.length > 100 && (
          <p className="text-xs text-muted-foreground mt-3">Showing first 100 of {filteredRows.length} jobs. Export Excel for the full list.</p>
        )}
      </Card>
    </div>
  );
}

function KpiCard({ title, value, icon: Icon, color = 'text-foreground', sub }) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground">{title}</span>
        <Icon className={`w-4 h-4 ${color}`} />
      </div>
      <div className="text-2xl font-bold mt-2 tabular-nums">{value}</div>
      {sub && <div className="text-xs text-muted-foreground mt-1">{sub}</div>}
    </Card>
  );
}

function StepCell({ done, by, at }) {
  if (!done) return <span className="text-muted-foreground text-xs">—</span>;
  return (
    <div className="flex flex-col gap-0.5">
      <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 w-fit text-xs">Done</Badge>
      {by && <span className="text-xs font-medium">{by}</span>}
      {at && <span className="text-xs text-muted-foreground">{fmtDateTime(at)}</span>}
    </div>
  );
}