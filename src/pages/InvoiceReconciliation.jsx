import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatCurrency } from '@/lib/quoteUtils';
import { Search, FileText, CheckCircle2, AlertTriangle, Clock } from 'lucide-react';

export default function InvoiceReconciliation() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ['invoice-recon-orders'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 500),
  });

  const { data: lineItems = [] } = useQuery({
    queryKey: ['invoice-recon-items'],
    queryFn: () => base44.entities.MaterialLineItem.list('-created_date', 1000),
  });

  const itemsByOrder = useMemo(() => {
    const map = {};
    lineItems.forEach(item => {
      if (item.material_order_id) {
        if (!map[item.material_order_id]) map[item.material_order_id] = [];
        map[item.material_order_id].push(item);
      }
    });
    return map;
  }, [lineItems]);

  const enriched = useMemo(() => orders.map(o => {
    const items = itemsByOrder[o.id] || [];
    const poTotal = items.reduce((s, i) => s + ((i.unit_price || 0) * (i.quantity || 1)), 0);
    const invoiceTotal = o.invoice_total || 0;
    const diff = invoiceTotal - poTotal;
    const status = !invoiceTotal ? 'pending' : Math.abs(diff) < 0.01 ? 'matched' : diff > 0 ? 'over' : 'under';
    return { ...o, items, poTotal, invoiceTotal, diff, status };
  }), [orders, itemsByOrder]);

  const filtered = useMemo(() => enriched.filter(o => {
    if (statusFilter !== 'all' && o.status !== statusFilter) return false;
    if (search) {
      const s = search.toLowerCase();
      return o.order_number?.toLowerCase().includes(s) || o.vendor_name?.toLowerCase().includes(s) || o.quote_number?.toLowerCase().includes(s);
    }
    return true;
  }), [enriched, statusFilter, search]);

  const stats = useMemo(() => ({
    matched: enriched.filter(o => o.status === 'matched').length,
    over: enriched.filter(o => o.status === 'over').length,
    under: enriched.filter(o => o.status === 'under').length,
    pending: enriched.filter(o => o.status === 'pending').length,
  }), [enriched]);

  const statusConfig = {
    matched: { label: 'Matched', className: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: CheckCircle2 },
    over: { label: 'Overbilled', className: 'bg-red-50 text-red-700 border-red-200', icon: AlertTriangle },
    under: { label: 'Underbilled', className: 'bg-amber-50 text-amber-700 border-amber-200', icon: AlertTriangle },
    pending: { label: 'No Invoice', className: 'bg-muted text-muted-foreground border-border', icon: Clock },
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Invoice Reconciliation</h1>
        <p className="text-sm text-muted-foreground mt-1">Compare PO amounts against received invoices</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 flex items-center gap-3"><div className="p-2 rounded-lg bg-emerald-100"><CheckCircle2 className="w-5 h-5 text-emerald-600" /></div><div><p className="text-xl font-bold">{stats.matched}</p><p className="text-xs text-muted-foreground">Matched</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><div className="p-2 rounded-lg bg-red-100"><AlertTriangle className="w-5 h-5 text-red-600" /></div><div><p className="text-xl font-bold text-red-700">{stats.over}</p><p className="text-xs text-muted-foreground">Overbilled</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><div className="p-2 rounded-lg bg-amber-100"><AlertTriangle className="w-5 h-5 text-amber-600" /></div><div><p className="text-xl font-bold text-amber-700">{stats.under}</p><p className="text-xs text-muted-foreground">Underbilled</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><div className="p-2 rounded-lg bg-muted"><Clock className="w-5 h-5 text-muted-foreground" /></div><div><p className="text-xl font-bold">{stats.pending}</p><p className="text-xs text-muted-foreground">No Invoice</p></div></Card>
      </div>

      <Card className="p-4">
        <div className="flex gap-3 flex-wrap">
          <div className="relative flex-1 min-w-48">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Search by order #, vendor, or quote..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="matched">Matched</SelectItem>
              <SelectItem value="over">Overbilled</SelectItem>
              <SelectItem value="under">Underbilled</SelectItem>
              <SelectItem value="pending">No Invoice</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </Card>

      {isLoading ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
      ) : filtered.length === 0 ? (
        <Card className="p-16 text-center"><FileText className="w-12 h-12 text-muted-foreground/30 mx-auto mb-4" /><p className="text-muted-foreground">No orders found.</p></Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b bg-muted/50">
                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Order #</th>
                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Vendor</th>
                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Quote #</th>
                <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">PO Total</th>
                <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Invoice Total</th>
                <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Difference</th>
                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Status</th>
              </tr></thead>
              <tbody>
                {filtered.map(o => {
                  const cfg = statusConfig[o.status];
                  const Icon = cfg.icon;
                  return (
                    <tr key={o.id} className="border-b last:border-0 hover:bg-muted/20">
                      <td className="px-4 py-3 font-mono font-medium text-primary">{o.order_number || '—'}</td>
                      <td className="px-4 py-3 font-medium">{o.vendor_name || '—'}</td>
                      <td className="px-4 py-3 text-muted-foreground">{o.quote_number || '—'}</td>
                      <td className="px-4 py-3 text-right font-semibold">{formatCurrency(o.poTotal)}</td>
                      <td className="px-4 py-3 text-right">{o.invoiceTotal ? formatCurrency(o.invoiceTotal) : <span className="text-muted-foreground">—</span>}</td>
                      <td className={`px-4 py-3 text-right font-semibold ${o.diff > 0 ? 'text-red-600' : o.diff < 0 ? 'text-amber-600' : 'text-muted-foreground'}`}>
                        {o.invoiceTotal ? (o.diff >= 0 ? '+' : '') + formatCurrency(o.diff) : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-xs font-medium ${cfg.className}`}>
                          <Icon className="w-3 h-3" />{cfg.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}