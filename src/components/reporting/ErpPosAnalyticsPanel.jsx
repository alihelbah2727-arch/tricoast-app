import React, { useMemo, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatCurrency } from '@/lib/reportingCurrency';
import { exportToExcel } from '@/lib/exportExcel';
import ExcelExportButton from '@/components/reporting/ExcelExportButton';
import ReportingKPICard from '@/components/reporting/ReportingKPICard';
import ErpPosTransactionsTable from '@/components/reporting/ErpPosTransactionsTable';
import { CreditCard, Coins, Receipt, AlertTriangle } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

const STAGES = ['all', 'Payment 1', 'Payment 2', 'Payment 3'];

/**
 * Reporting → ERP & POS Analytics. POS sales transactions read straight from
 * the payment stages recorded on every sold job, so the figures follow the
 * page's date / region / store / consultant / renovation filters.
 */
export default function ErpPosAnalyticsPanel({ soldQuotes = [], reportMap = {} }) {
  const [stage, setStage] = useState('all');
  const [search, setSearch] = useState('');

  // A payment counts as received once it carries a date — the same rule the
  // Finance report and Payment Summary use, so the totals agree.
  const transactions = useMemo(() => {
    const rows = [];
    soldQuotes.forEach(q => {
      const r = reportMap[q.id] || {};
      [1, 2, 3].forEach(i => {
        const amount = Number(r[`payment_${i}_amount`]) || 0;
        const date = r[`payment_${i}_date`] || '';
        if (!amount && !date) return;
        const declined = r[`payment_${i}_status`] === 'Declined';
        const verified = !!r[`payment_${i}_verified`];
        rows.push({
          id: `${q.id}-p${i}`,
          quote_id: q.id,
          quote_number: q.quote_number || '',
          customer_name: q.customer_name || '',
          store_number: q.store_number || '',
          sales_rep_name: q.sales_rep_name || '',
          renovation_type: q.renovation_type || '',
          stage: `Payment ${i}`,
          amount,
          date: date || '',
          status: declined ? 'Declined' : date ? (verified ? 'Collected' : 'Received') : 'Scheduled',
        });
      });
    });
    return rows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [soldQuotes, reportMap]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return transactions.filter(t => {
      if (stage !== 'all' && t.stage !== stage) return false;
      if (!term) return true;
      return [t.customer_name, t.quote_number, t.store_number, t.sales_rep_name]
        .some(v => (v || '').toLowerCase().includes(term));
    });
  }, [transactions, stage, search]);

  const kpis = useMemo(() => {
    const posted = transactions.filter(t => t.date && t.status !== 'Declined');
    const collected = posted.reduce((s, t) => s + t.amount, 0);
    const declined = transactions.filter(t => t.status === 'Declined');
    const scheduled = transactions.filter(t => t.status === 'Scheduled');
    return {
      postedCount: posted.length,
      collected,
      avg: posted.length ? collected / posted.length : 0,
      declinedCount: declined.length,
      scheduledAmount: scheduled.reduce((s, t) => s + t.amount, 0),
    };
  }, [transactions]);

  const monthly = useMemo(() => {
    const map = {};
    transactions.forEach(t => {
      if (!t.date || t.status === 'Declined') return;
      const key = t.date.slice(0, 7);
      if (!map[key]) map[key] = { month: key, collected: 0, count: 0 };
      map[key].collected += t.amount;
      map[key].count += 1;
    });
    return Object.values(map).sort((a, b) => a.month.localeCompare(b.month)).slice(-12);
  }, [transactions]);

  const byStore = useMemo(() => {
    const map = {};
    transactions.forEach(t => {
      if (!t.date || t.status === 'Declined') return;
      const key = t.store_number || 'No store';
      if (!map[key]) map[key] = { store: key, collected: 0 };
      map[key].collected += t.amount;
    });
    return Object.values(map).sort((a, b) => b.collected - a.collected).slice(0, 8);
  }, [transactions]);

  const exportTransactions = () => {
    const headers = ['Posted', 'Quote #', 'Customer', 'Store', 'Consultant', 'Renovation Type', 'Stage', 'Amount', 'Status'];
    const rows = visible.map(t => [
      t.date, t.quote_number, t.customer_name, t.store_number, t.sales_rep_name,
      t.renovation_type, t.stage, t.amount, t.status,
    ]);
    exportToExcel(`erp-pos-transactions-${new Date().toISOString().slice(0, 10)}`, [
      { name: 'POS Transactions', headers, rows },
    ]);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <ReportingKPICard title="POS Transactions" value={kpis.postedCount} icon={CreditCard} color="text-blue-600" sub="Posted in period" />
        <ReportingKPICard title="Amount Collected" value={formatCurrency(kpis.collected)} icon={Coins} color="text-emerald-600" sub="Dated payments" />
        <ReportingKPICard title="Avg Transaction" value={formatCurrency(kpis.avg)} icon={Receipt} color="text-purple-600" sub="Per posted payment" />
        <ReportingKPICard
          title="Declined / Scheduled"
          value={`${kpis.declinedCount} / ${formatCurrency(kpis.scheduledAmount)}`}
          icon={AlertTriangle}
          color={kpis.declinedCount > 0 ? 'text-red-600' : 'text-amber-600'}
          sub="Declined count / amount still due"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6">
          <h3 className="text-sm font-semibold mb-4">Monthly Collections</h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={monthly} margin={{ left: 4, right: 12 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis tickFormatter={v => `$${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
              <Tooltip formatter={v => formatCurrency(v)} />
              <Bar dataKey="collected" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card className="p-6">
          <h3 className="text-sm font-semibold mb-4">Collections by Store</h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={byStore} layout="vertical" margin={{ left: 8, right: 16 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis type="number" tickFormatter={v => `$${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
              <YAxis type="category" dataKey="store" tick={{ fontSize: 11 }} width={80} />
              <Tooltip formatter={v => formatCurrency(v)} />
              <Bar dataKey="collected" fill="hsl(var(--secondary))" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>

      <Card className="p-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-4">
          <h3 className="text-sm font-semibold flex-1">POS Sales Transactions</h3>
          <Select value={stage} onValueChange={setStage}>
            <SelectTrigger className="h-9 text-sm w-full sm:w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              {STAGES.map(s => (
                <SelectItem key={s} value={s}>{s === 'all' ? 'All Payment Stages' : s}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            placeholder="Search customer, quote #, store..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="h-9 text-sm w-full sm:w-64"
          />
          <ExcelExportButton onClick={exportTransactions} count={visible.length} label="Export Excel" className="h-9" />
        </div>
        <ErpPosTransactionsTable transactions={visible} />
      </Card>
    </div>
  );
}