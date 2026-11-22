import React, { useMemo, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, PieChart, Pie, Cell } from 'recharts';
import { Package, Truck, CheckCircle2, Clock, AlertTriangle, DollarSign, FileText, Copy, Users } from 'lucide-react';
import ExcelExportButton from '@/components/reporting/ExcelExportButton';
import { exportToExcel } from '@/lib/exportExcel';
import { formatDateISO } from '@/lib/dateUtils';
import { formatCurrency } from '@/lib/reportingCurrency';

const fmtDate = (v) => (v ? formatDateISO(v) : '');
const fmtDateTime = (v) => (v ? new Date(v).toLocaleString('en-CA', { dateStyle: 'short', timeStyle: 'short' }) : '');

const PO_STATUS_COLORS = {
  'Pending': '#f59e0b',
  'Ordered': '#3b82f6',
  'Received': '#10b981',
};

/**
 * Purchasing Performance Report
 *
 * Summarizes PO (MaterialOrder) throughput for the purchasing team so
 * management can monitor procurement volume, approval backlog, delivery
 * performance, duplicate/credit-claim exposure, and per-purchaser activity.
 *
 * Purchaser attribution uses the fields stamped on each MaterialOrder when a
 * purchasing user performs an action:
 *   comments[].author_email, hd_order_attachments[].uploaded_by,
 *   approval_requested_by, credit_claim_initiated_by
 */
export default function PurchasingPerformancePanel({ materialOrders, allUsers, filterDateFrom, filterDateTo }) {
  const [purchaserFilter, setPurchaserFilter] = useState('all');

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

  // Restrict POs to the selected date range by order_date
  const periodOrders = useMemo(() => {
    return materialOrders.filter(po => {
      const d = po.order_date || po.created_date;
      if (!d) return false;
      if (filterDateFrom && d < filterDateFrom) return false;
      if (filterDateTo && d > filterDateTo) return false;
      return true;
    });
  }, [materialOrders, filterDateFrom, filterDateTo]);

  // Collect every distinct purchaser email that has touched at least one PO
  const purchasers = useMemo(() => {
    const set = new Map(); // email -> name
    periodOrders.forEach(po => {
      const addEmail = (e) => {
        if (!e) return;
        const key = String(e).toLowerCase();
        set.set(key, resolveName(e));
      };
      addEmail(po.approval_requested_by);
      addEmail(po.credit_claim_initiated_by);
      (Array.isArray(po.comments) ? po.comments : []).forEach(c => addEmail(c.author_email || c.author));
      (Array.isArray(po.hd_order_attachments) ? po.hd_order_attachments : []).forEach(a => addEmail(a.uploaded_by));
    });
    return Array.from(set.entries()).map(([email, name]) => ({ email, name }));
  }, [periodOrders, nameByEmail]);

  // Per-purchaser activity aggregates
  const purchaserStats = useMemo(() => {
    const init = () => ({
      name: '',
      approvalsRequested: 0,
      attachments: 0,
      comments: 0,
      creditClaims: 0,
      posTouched: new Set(),
    });
    const map = {};
    const ensure = (email) => {
      const key = (email || '').toLowerCase();
      if (!key) return null;
      if (!map[key]) map[key] = { ...init(), name: resolveName(email) };
      return map[key];
    };

    periodOrders.forEach(po => {
      if (po.approval_status === 'pending_approval') {
        const s = ensure(po.approval_requested_by);
        if (s) { s.approvalsRequested += 1; s.posTouched.add(po.id); }
      }
      if (po.credit_claim_status) {
        const s = ensure(po.credit_claim_initiated_by);
        if (s) { s.creditClaims += 1; s.posTouched.add(po.id); }
      }
      (Array.isArray(po.comments) ? po.comments : []).forEach(c => {
        const s = ensure(c.author_email || c.author);
        if (s) { s.comments += 1; s.posTouched.add(po.id); }
      });
      (Array.isArray(po.hd_order_attachments) ? po.hd_order_attachments : []).forEach(a => {
        const s = ensure(a.uploaded_by);
        if (s) { s.attachments += 1; s.posTouched.add(po.id); }
      });
    });

    return Object.entries(map).map(([email, s]) => ({
      email,
      name: s.name,
      approvalsRequested: s.approvalsRequested,
      attachments: s.attachments,
      comments: s.comments,
      creditClaims: s.creditClaims,
      posTouched: s.posTouched.size,
    })).sort((a, b) => b.posTouched - a.posTouched);
  }, [periodOrders, nameByEmail]);

  // Overall KPIs
  const totals = useMemo(() => {
    const t = {
      poCount: periodOrders.length,
      ordered: 0,
      received: 0,
      pendingApproval: 0,
      totalSpend: 0,
      duplicates: 0,
      creditClaims: 0,
      creditClaimAmount: 0,
      overdue: 0,
      withDeliveryDate: 0,
    };
    const today = new Date().toISOString().slice(0, 10);
    periodOrders.forEach(po => {
      if (po.po_status === 'Ordered') t.ordered += 1;
      if (po.po_status === 'Received') t.received += 1;
      if (po.approval_status === 'pending_approval') t.pendingApproval += 1;
      t.totalSpend += Number(po.total_amount) || 0;
      if (po.duplicate_flag) t.duplicates += 1;
      if (po.credit_claim_status) {
        t.creditClaims += 1;
        t.creditClaimAmount += Number(po.credit_claim_amount) || 0;
      }
      if (po.delivery_date) {
        t.withDeliveryDate += 1;
        if (po.po_status !== 'Received' && po.delivery_date < today) t.overdue += 1;
      }
    });
    return t;
  }, [periodOrders]);

  const avgPoValue = totals.poCount > 0 ? totals.totalSpend / totals.poCount : 0;

  // PO status breakdown
  const statusBreakdown = useMemo(() => {
    const counts = {};
    periodOrders.forEach(po => {
      const s = po.po_status || 'Pending';
      counts[s] = (counts[s] || 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [periodOrders]);

  // Monthly PO volume (by order_date)
  const monthlyVolume = useMemo(() => {
    const counts = {};
    periodOrders.forEach(po => {
      const d = po.order_date || po.created_date;
      if (!d) return;
      const key = d.slice(0, 7); // YYYY-MM
      counts[key] = (counts[key] || 0) + 1;
    });
    return Object.entries(counts)
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-8)
      .map(([month, count]) => {
        const [y, m] = month.split('-');
        const label = new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('en-CA', { month: 'short', year: '2-digit' });
        return { month: label, count };
      });
  }, [periodOrders]);

  // Filtered PO rows
  const filteredRows = useMemo(() => {
    if (purchaserFilter === 'all') return periodOrders;
    const key = purchaserFilter.toLowerCase();
    return periodOrders.filter(po => {
      const emails = new Set();
      const add = (e) => { if (e) emails.add(String(e).toLowerCase()); };
      add(po.approval_requested_by);
      add(po.credit_claim_initiated_by);
      (Array.isArray(po.comments) ? po.comments : []).forEach(c => add(c.author_email || c.author));
      (Array.isArray(po.hd_order_attachments) ? po.hd_order_attachments : []).forEach(a => add(a.uploaded_by));
      return emails.has(key);
    });
  }, [periodOrders, purchaserFilter]);

  const exportExcel = () => {
    const poHeaders = [
      'PO #', 'Customer', 'Quote #', 'Brand', 'Store #', 'Store Name', 'Vendor',
      'PO Status', 'Approval Status', 'Order Date', 'Delivery Date', 'Materials Arrived',
      'Total Amount', 'Duplicate Flag', 'Credit Claim Status', 'Credit Claim Amount',
    ];
    const poRows = filteredRows.map(po => [
      po.order_number || '', po.customer_name || '', po.quote_id || '',
      po.brand || '', po.target_store_number || '', po.target_store_name || '', po.vendor_name || '',
      po.po_status || '', po.approval_status || '',
      fmtDate(po.order_date), fmtDate(po.delivery_date), fmtDate(po.materials_arrived_date),
      Number(po.total_amount) || 0,
      po.duplicate_flag ? 'Yes' : 'No',
      po.credit_claim_status || '',
      Number(po.credit_claim_amount) || 0,
    ]);
    const purchHeaders = ['Purchaser', 'Email', 'POs Touched', 'Approvals Requested', 'Attachments Uploaded', 'Comments Logged', 'Credit Claims Initiated'];
    const purchRows = purchaserStats.map(s => [s.name, s.email, s.posTouched, s.approvalsRequested, s.attachments, s.comments, s.creditClaims]);
    exportToExcel(`purchasing-performance-${formatDateISO(new Date())}`, [
      { name: 'By Purchaser', headers: purchHeaders, rows: purchRows },
      { name: 'PO Detail', headers: poHeaders, rows: poRows },
    ]);
  };

  return (
    <div className="space-y-6">
      {/* Overall KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title="Total POs (period)" value={totals.poCount} icon={Package} color="text-foreground" sub={`${totals.withDeliveryDate} with delivery date`} />
        <KpiCard title="POs Ordered" value={totals.ordered} icon={Truck} color="text-blue-600" />
        <KpiCard title="POs Received" value={totals.received} icon={CheckCircle2} color="text-emerald-600" />
        <KpiCard title="Awaiting Approval" value={totals.pendingApproval} icon={Clock} color="text-amber-600" />
        <KpiCard title="Total PO Spend" value={formatCurrency(totals.totalSpend)} icon={DollarSign} color="text-emerald-600" sub={`Avg ${formatCurrency(avgPoValue)}`} />
        <KpiCard title="Overdue Deliveries" value={totals.overdue} icon={AlertTriangle} color="text-red-600" sub="Past delivery date, not received" />
        <KpiCard title="Duplicate Flags" value={totals.duplicates} icon={Copy} color="text-orange-600" />
        <KpiCard title="Credit Claims" value={totals.creditClaims} icon={FileText} color="text-purple-600" sub={totals.creditClaimAmount > 0 ? formatCurrency(totals.creditClaimAmount) : ''} />
      </div>

      {/* Per-purchaser summary table */}
      <Card className="p-5">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
          <h3 className="text-sm font-semibold">Purchasing Activity by Person</h3>
          <div className="flex items-center gap-2">
            <label className="text-xs text-muted-foreground">Filter by</label>
            <Select value={purchaserFilter} onValueChange={setPurchaserFilter}>
              <SelectTrigger className="h-8 text-sm w-52"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Purchasers</SelectItem>
                {purchasers.map(p => <SelectItem key={p.email} value={p.email}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <ExcelExportButton onClick={exportExcel} label="Export Excel" count={filteredRows.length} className="h-8" />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-2 pr-4 font-medium">Purchaser</th>
                <th className="py-2 px-2 font-medium text-right">POs Touched</th>
                <th className="py-2 px-2 font-medium text-right">Approvals Requested</th>
                <th className="py-2 px-2 font-medium text-right">Attachments Uploaded</th>
                <th className="py-2 px-2 font-medium text-right">Comments Logged</th>
                <th className="py-2 px-2 font-medium text-right">Credit Claims Initiated</th>
              </tr>
            </thead>
            <tbody>
              {purchaserStats.length === 0 && (
                <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">No purchasing activity recorded for this period.</td></tr>
              )}
              {purchaserStats.map(s => (
                <tr key={s.email} className="border-b last:border-0 hover:bg-muted/40">
                  <td className="py-2.5 pr-4 font-medium">{s.name}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums">{s.posTouched}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums">{s.approvalsRequested}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums">{s.attachments}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums">{s.comments}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums">{s.creditClaims}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6">
          <h3 className="text-sm font-semibold mb-4">POs by Status</h3>
          {statusBreakdown.length === 0 ? (
            <EmptyChart />
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <PieChart>
                <Pie data={statusBreakdown} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label={({ name, value }) => `${name}: ${value}`}>
                  {statusBreakdown.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={PO_STATUS_COLORS[entry.name] || '#94a3b8'} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card className="p-6">
          <h3 className="text-sm font-semibold mb-4">Monthly PO Volume</h3>
          {monthlyVolume.length === 0 ? (
            <EmptyChart />
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={monthlyVolume} margin={{ left: 8, right: 16, bottom: 30 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} angle={-20} textAnchor="end" interval={0} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" name="POs" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>
      </div>

      {/* Detailed PO table */}
      <Card className="p-5">
        <h3 className="text-sm font-semibold mb-4">
          PO Detail {purchaserFilter !== 'all' && <span className="text-muted-foreground font-normal">— filtered by {purchasers.find(p => p.email.toLowerCase() === purchaserFilter.toLowerCase())?.name}</span>}
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-2 pr-3 font-medium">PO # / Customer</th>
                <th className="py-2 px-2 font-medium">Store</th>
                <th className="py-2 px-2 font-medium">Status</th>
                <th className="py-2 px-2 font-medium">Approval</th>
                <th className="py-2 px-2 font-medium">Order Date</th>
                <th className="py-2 px-2 font-medium">Delivery Date</th>
                <th className="py-2 px-2 font-medium">Arrived</th>
                <th className="py-2 px-2 font-medium text-right">Amount</th>
                <th className="py-2 px-2 font-medium">Flags</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.length === 0 && (
                <tr><td colSpan={9} className="py-8 text-center text-muted-foreground">No POs match the current filter.</td></tr>
              )}
              {filteredRows.slice(0, 100).map(po => {
                const today = new Date().toISOString().slice(0, 10);
                const overdue = po.delivery_date && po.po_status !== 'Received' && po.delivery_date < today;
                return (
                  <tr key={po.id} className="border-b last:border-0 hover:bg-muted/40 align-top">
                    <td className="py-2.5 pr-3">
                      <div className="font-medium">{po.customer_name || '—'}</div>
                      <div className="text-xs text-muted-foreground">{po.order_number || ''}</div>
                    </td>
                    <td className="py-2.5 px-2 text-xs whitespace-nowrap">
                      {po.target_store_number || po.target_store_name || <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="py-2.5 px-2"><StatusBadge status={po.po_status} /></td>
                    <td className="py-2.5 px-2"><ApprovalBadge status={po.approval_status} /></td>
                    <td className="py-2.5 px-2 whitespace-nowrap text-xs">{fmtDate(po.order_date) || <span className="text-muted-foreground">—</span>}</td>
                    <td className="py-2.5 px-2 whitespace-nowrap text-xs">
                      {fmtDate(po.delivery_date) || <span className="text-muted-foreground">—</span>}
                      {overdue && <div className="text-xs text-red-600 font-medium">Overdue</div>}
                    </td>
                    <td className="py-2.5 px-2 whitespace-nowrap text-xs">{fmtDate(po.materials_arrived_date) || <span className="text-muted-foreground">—</span>}</td>
                    <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap">{formatCurrency(Number(po.total_amount) || 0)}</td>
                    <td className="py-2.5 px-2">
                      <div className="flex flex-col gap-1">
                        {po.duplicate_flag && <Badge variant="outline" className="bg-orange-50 text-orange-700 border-orange-200 w-fit text-xs">Duplicate</Badge>}
                        {po.credit_claim_status && <Badge variant="outline" className="bg-purple-50 text-purple-700 border-purple-200 w-fit text-xs">Credit Claim</Badge>}
                        {!po.duplicate_flag && !po.credit_claim_status && <span className="text-muted-foreground text-xs">—</span>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {filteredRows.length > 100 && (
          <p className="text-xs text-muted-foreground mt-3">Showing first 100 of {filteredRows.length} POs. Export Excel for the full list.</p>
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

function StatusBadge({ status }) {
  const map = {
    'Pending': 'bg-amber-50 text-amber-700 border-amber-200',
    'Ordered': 'bg-blue-50 text-blue-700 border-blue-200',
    'Received': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  };
  return <Badge variant="outline" className={`w-fit text-xs ${map[status] || ''}`}>{status || 'Pending'}</Badge>;
}

function ApprovalBadge({ status }) {
  const map = {
    'not_required': 'bg-muted/40 text-muted-foreground border-border',
    'pending_approval': 'bg-amber-50 text-amber-700 border-amber-200',
    'approved': 'bg-emerald-50 text-emerald-700 border-emerald-200',
    'rejected': 'bg-red-50 text-red-700 border-red-200',
  };
  const label = status === 'not_required' ? 'N/A' : (status || 'N/A').replace('_', ' ');
  return <Badge variant="outline" className={`w-fit text-xs capitalize ${map[status] || ''}`}>{label}</Badge>;
}

function EmptyChart() {
  return (
    <div className="flex items-center justify-center h-[240px] text-sm text-muted-foreground">
      No data for this period.
    </div>
  );
}