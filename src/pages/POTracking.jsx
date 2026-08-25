import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatCurrency } from '@/lib/quoteUtils';
import { Search, Package, Clock, Truck, CheckCircle2, Send, AlertTriangle, ExternalLink } from 'lucide-react';
import { format, parseISO, isToday, isPast } from 'date-fns';

// Lifecycle derived from the MaterialOrder's real fields:
//   created  — just created, not sent yet
//   sent     — po_email_sent_date is set (and no Ordered/Received yet)
//   ordered  — po_status === 'Ordered'
//   received — po_status === 'Received' OR materials_arrived_date set
const STATUS_CONFIG = {
  created:  { label: 'Created',  className: 'bg-muted text-muted-foreground border-border',             icon: Package },
  sent:     { label: 'Sent',     className: 'bg-blue-50 text-blue-700 border-blue-200',                 icon: Send },
  ordered:  { label: 'Ordered',  className: 'bg-indigo-50 text-indigo-700 border-indigo-200',          icon: Clock },
  received: { label: 'Received', className: 'bg-emerald-50 text-emerald-700 border-emerald-200',       icon: CheckCircle2 },
};

function deriveStatus(o) {
  if (o.po_status === 'Received' || o.materials_arrived_date) return 'received';
  if (o.po_status === 'Ordered') return 'ordered';
  if (o.po_email_sent_date) return 'sent';
  return 'created';
}

export default function POTracking() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [vendorFilter, setVendorFilter] = useState('all');

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ['po-tracking-orders'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 500),
  });

  // Linked quotes so we can surface the quote number in the table.
  const quoteIds = useMemo(() => [...new Set(orders.map(o => o.quote_id).filter(Boolean))], [orders]);
  const { data: quotes = [] } = useQuery({
    queryKey: ['po-tracking-quotes', quoteIds.join(',')],
    queryFn: () => (quoteIds.length ? base44.entities.Quote.filter({ id: { $in: quoteIds } }, null, quoteIds.length) : Promise.resolve([])),
    enabled: quoteIds.length > 0,
  });
  const quoteNumberById = useMemo(() => {
    const m = {};
    quotes.forEach(q => { if (q.id) m[q.id] = q.quote_number; });
    return m;
  }, [quotes]);

  const rows = useMemo(() => orders.map(o => ({
    ...o,
    _status: deriveStatus(o),
    _quoteNumber: o.quote_id ? quoteNumberById[o.quote_id] : '',
  })), [orders, quoteNumberById]);

  const vendors = useMemo(() => [...new Set(orders.map(o => o.vendor_name).filter(Boolean))].sort(), [orders]);

  const filtered = useMemo(() => rows.filter(o => {
    if (statusFilter !== 'all' && o._status !== statusFilter) return false;
    if (vendorFilter !== 'all' && o.vendor_name !== vendorFilter) return false;
    if (search) {
      const s = search.toLowerCase();
      return o.order_number?.toLowerCase().includes(s)
        || o.vendor_name?.toLowerCase().includes(s)
        || o._quoteNumber?.toLowerCase().includes(s)
        || o.customer_name?.toLowerCase().includes(s);
    }
    return true;
  }), [rows, statusFilter, vendorFilter, search]);

  const stats = useMemo(() => ({
    total: rows.length,
    sent: rows.filter(o => o._status === 'sent' || o._status === 'ordered').length,
    ordered: rows.filter(o => o._status === 'ordered').length,
    received: rows.filter(o => o._status === 'received').length,
  }), [rows]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">PO Tracking</h1>
        <p className="text-sm text-muted-foreground mt-1">Monitor the status of all purchase orders from creation to delivery</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 flex items-center gap-3"><div className="p-2 rounded-lg bg-blue-100"><Package className="w-5 h-5 text-blue-600" /></div><div><p className="text-xl font-bold">{stats.total}</p><p className="text-xs text-muted-foreground">Total POs</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><div className="p-2 rounded-lg bg-indigo-100"><Send className="w-5 h-5 text-indigo-600" /></div><div><p className="text-xl font-bold">{stats.sent}</p><p className="text-xs text-muted-foreground">Sent / Ordered</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><div className="p-2 rounded-lg bg-amber-100"><Truck className="w-5 h-5 text-amber-600" /></div><div><p className="text-xl font-bold">{stats.ordered}</p><p className="text-xs text-muted-foreground">On Order</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><div className="p-2 rounded-lg bg-emerald-100"><CheckCircle2 className="w-5 h-5 text-emerald-600" /></div><div><p className="text-xl font-bold">{stats.received}</p><p className="text-xs text-muted-foreground">Fully Received</p></div></Card>
      </div>

      <Card className="p-4">
        <div className="flex gap-3 flex-wrap">
          <div className="relative flex-1 min-w-48">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Search by order #, vendor, quote, or customer..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              {Object.entries(STATUS_CONFIG).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
            </SelectContent>
          </Select>
          {vendors.length > 0 && (
            <Select value={vendorFilter} onValueChange={setVendorFilter}>
              <SelectTrigger className="w-48"><SelectValue placeholder="All Vendors" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Vendors</SelectItem>
                {vendors.map(v => <SelectItem key={v} value={v}>{v}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
        </div>
      </Card>

      {isLoading ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
      ) : filtered.length === 0 ? (
        <Card className="p-16 text-center"><Package className="w-12 h-12 text-muted-foreground/30 mx-auto mb-4" /><p className="text-muted-foreground">No purchase orders found.</p></Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b bg-muted/50">
                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Order #</th>
                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Vendor</th>
                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Customer / Quote</th>
                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Sent</th>
                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Expected</th>
                <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Total</th>
                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Status</th>
                <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Actions</th>
              </tr></thead>
              <tbody>
                {filtered.map(o => {
                  const cfg = STATUS_CONFIG[o._status] || STATUS_CONFIG.created;
                  const StatusIcon = cfg.icon;
                  const deliveryDate = o.delivery_date;
                  const isOverdue = deliveryDate && o._status !== 'received' && isPast(parseISO(deliveryDate)) && !isToday(parseISO(deliveryDate));
                  return (
                    <tr key={o.id} className="border-b last:border-0 hover:bg-muted/20">
                      <td className="px-4 py-3 font-mono font-medium text-primary">{o.order_number || '—'}</td>
                      <td className="px-4 py-3 font-medium">{o.vendor_name || '—'}</td>
                      <td className="px-4 py-3">
                        <div className="text-sm font-medium">{o.customer_name || '—'}</div>
                        {o._quoteNumber && <div className="text-xs text-muted-foreground">{o._quoteNumber}</div>}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground text-xs">{o.po_email_sent_date ? format(parseISO(o.po_email_sent_date), 'MMM d, yyyy') : '—'}</td>
                      <td className="px-4 py-3">
                        {deliveryDate ? (
                          <span className={`text-xs font-medium ${isOverdue ? 'text-red-600' : 'text-muted-foreground'}`}>
                            {isOverdue && <AlertTriangle className="w-3 h-3 inline mr-1" />}
                            {format(parseISO(deliveryDate), 'MMM d, yyyy')}
                          </span>
                        ) : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold">{o.total_amount ? formatCurrency(o.total_amount) : '—'}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-xs font-medium ${cfg.className}`}>
                          <StatusIcon className="w-3 h-3" />{cfg.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button variant="ghost" size="sm" className="h-8 text-xs gap-1.5" onClick={() => navigate(`/material-order-edit/${o.id}`)}>
                          <ExternalLink className="w-3.5 h-3.5" />View
                        </Button>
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