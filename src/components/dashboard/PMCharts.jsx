import React, { useMemo } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  PieChart, Pie, Cell, Legend,
} from 'recharts';
import { Hammer, TrendingUp, DollarSign, Wallet } from 'lucide-react';

const RENO_COLORS = ['#0d9488', '#2563eb', '#9333ea', '#ea580c', '#16a34a', '#db2777', '#0891b2', '#ca8a04'];
const STATUS_COLORS = { Active: '#0d9488', 'Not Started': '#f59e0b', Complete: '#16a34a' };

const fmtMoney = (n) => {
  const v = Math.round(Number(n) || 0);
  return '$' + v.toLocaleString('en-CA');
};

export default function PMCharts({ quotes, quoteReports }) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  // Scope to this PM's active sold jobs (admins see all).
  const jobs = useMemo(() => {
    if (!user) return [];
    return quotes.filter(q =>
      (q.status === 'Sold' || q.status === 'Sold Paid in Full') &&
      q.is_active !== false &&
      (isAdmin || q.project_manager_email?.toLowerCase() === user.email?.toLowerCase())
    );
  }, [quotes, user, isAdmin]);

  const reportFor = (q) => quoteReports.find(r => r.quote_id === q.id);

  // ── Active renovation counts by renovation type ──
  const byRenoType = useMemo(() => {
    const map = {};
    jobs.forEach(q => {
      const key = q.renovation_type || 'Other';
      map[key] = (map[key] || 0) + 1;
    });
    return Object.entries(map)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [jobs]);

  // ── Status buckets: Active (trade started), Not Started, Complete ──
  const byStatus = useMemo(() => {
    const now = new Date();
    let active = 0, notStarted = 0, complete = 0;
    jobs.forEach(q => {
      const tradeDates = Object.values(q.trade_start_dates || {}).map(v => (v && typeof v === 'object' ? v.date : v)).filter(Boolean).map(d => new Date(typeof d === 'string' && !d.includes('T') ? d + 'T12:00:00' : d));
      const earliest = tradeDates.filter(d => !isNaN(d.getTime())).sort((a, b) => a - b)[0];
      const isComplete = q.status === 'Sold Paid in Full' || reportFor(q)?.payment_3_verified;
      if (isComplete) complete++;
      else if (earliest && earliest <= now) active++;
      else notStarted++;
    });
    return [
      { name: 'Active', value: active },
      { name: 'Not Started', value: notStarted },
      { name: 'Complete', value: complete },
    ].filter(s => s.value > 0);
  }, [jobs, quoteReports]);

  // ── Budget progress: total budget vs collected ──
  const budget = useMemo(() => {
    let totalBudget = 0, collected = 0;
    jobs.forEach(q => {
      totalBudget += Number(q.total) || 0;
      const r = reportFor(q);
      if (r) {
        if (r.payment_1_verified) collected += Number(r.payment_1_amount) || 0;
        if (r.payment_2_verified) collected += Number(r.payment_2_amount) || 0;
        if (r.payment_3_verified) collected += Number(r.payment_3_amount) || 0;
      }
    });
    const outstanding = Math.max(0, totalBudget - collected);
    const pct = totalBudget > 0 ? Math.round((collected / totalBudget) * 100) : 0;
    return { totalBudget, collected, outstanding, pct };
  }, [jobs, quoteReports]);

  if (jobs.length === 0) return null;

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {/* Active renovations by type */}
      <Card className="p-5 lg:col-span-2">
        <div className="flex items-center gap-2 mb-4">
          <div className="p-1.5 rounded-lg bg-teal-50 text-teal-600"><Hammer className="w-4 h-4" /></div>
          <div>
            <h3 className="text-sm font-semibold">Active Renovations by Type</h3>
            <p className="text-xs text-muted-foreground">{jobs.length} assigned project{jobs.length !== 1 ? 's' : ''}</p>
          </div>
        </div>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={byRenoType} margin={{ top: 4, right: 8, left: -16, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" vertical={false} />
            <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-15} textAnchor="end" height={56} />
            <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
            <Tooltip cursor={{ fill: 'hsl(var(--muted))' }} />
            <Bar dataKey="value" radius={[4, 4, 0, 0]} fill="#0d9488" name="Jobs" />
          </BarChart>
        </ResponsiveContainer>
      </Card>

      {/* Status breakdown */}
      <Card className="p-5">
        <div className="flex items-center gap-2 mb-4">
          <div className="p-1.5 rounded-lg bg-blue-50 text-blue-600"><TrendingUp className="w-4 h-4" /></div>
          <h3 className="text-sm font-semibold">Project Status</h3>
        </div>
        {byStatus.length === 0 ? (
          <p className="text-sm text-muted-foreground py-16 text-center">No active projects</p>
        ) : (
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie data={byStatus} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={45} outerRadius={80} paddingAngle={2}>
                {byStatus.map((s) => (
                  <Cell key={s.name} fill={STATUS_COLORS[s.name] || '#94a3b8'} />
                ))}
              </Pie>
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        )}
      </Card>

      {/* Budget progress */}
      <Card className="p-5 lg:col-span-3">
        <div className="flex items-center gap-2 mb-4">
          <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600"><DollarSign className="w-4 h-4" /></div>
          <h3 className="text-sm font-semibold">Budget Progress</h3>
          <span className="ml-auto text-xs text-muted-foreground">
            {budget.pct}% collected
          </span>
        </div>

        <div className="w-full h-3 rounded-full bg-muted overflow-hidden mb-4">
          <div
            className="h-full bg-emerald-500 transition-all"
            style={{ width: `${budget.pct}%` }}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-blue-50 text-blue-600"><Wallet className="w-4 h-4" /></div>
            <div>
              <p className="text-xs text-muted-foreground">Total Budget</p>
              <p className="text-lg font-bold">{fmtMoney(budget.totalBudget)}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600"><DollarSign className="w-4 h-4" /></div>
            <div>
              <p className="text-xs text-muted-foreground">Collected</p>
              <p className="text-lg font-bold text-emerald-600">{fmtMoney(budget.collected)}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-amber-50 text-amber-600"><TrendingUp className="w-4 h-4" /></div>
            <div>
              <p className="text-xs text-muted-foreground">Outstanding</p>
              <p className="text-lg font-bold text-amber-600">{fmtMoney(budget.outstanding)}</p>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}