import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatCurrency } from '@/lib/quoteUtils';
import { Search, Package, Clock, CheckCircle2, Truck, AlertTriangle, ExternalLink } from 'lucide-react';
import { format, parseISO } from 'date-fns';

const STATUS_CONFIG = {
  draft:     { label: 'Draft',     className: 'bg-muted text-muted-foreground border-border' },
  sent:      { label: 'Sent',      className: 'bg-blue-50 text-blue-700 border-blue-200' },
  confirmed: { label: 'Confirmed', className: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  partial:   { label: 'Partial',   className: 'bg-amber-50 text-amber-700 border-amber-200' },
  received:  { label: 'Received',  className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  cancelled: { label: 'Cancelled', className: 'bg-red-50 text-red-700 border-red-200' },
};

export default function POTracking() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [vendorFilter, setVendorFilter] = useState('all');

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ['po-tracking-orders'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 500),
  });

  const vendors = useMemo(() => [...new Set(orders.map(o => o.vendor_name).filter(Boolean))].sort(), [orders]);

  const filtered = useMemo(() => orders.filter(o => {
    if (statusFilter !== 'all' && o.status !== statusFilter) return false;
    if (vendorFilter !== 'all' && o.vendor_name !== vendorFilter) return false;
    if (search) {
      const s = search.toLowerCase();
      return o.order_number?.toLowerCase().includes(s) || o.vendor_name?.toLowerCase().includes(s) || o.quote_number?.toLowerCase().includes(s) || o.customer_name?.toLowerCase().includes(s);
    }
    return true;
  }), [orders, statusFilter, vendorFilter, search]);

  const stats = useMemo(() => ({
    total: orders.length,
    sent: orders.filter(o => o.status === 'sent').length,
    partial: orders.filter(o => o.status === 'partial').length,
    received: orders.filter(o => o.status === 'received').length,
  }), [orders]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">PO Tracking</h1>
        <p className="text-sm text-muted-foreground mt-1">Monitor the status of all purchase orders from creation to delivery</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 flex items-center gap-3"><div className="p-2 rounded-lg bg-blue-100"><Package className="w-5 h-5 text-blue-600" /></div><div><p className="text-xl font-bold">{stats.total}</p><p className="text-xs text-muted-foreground">Total POs</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><div className="p-2 rounded-lg bg-indigo-100"><Clock className="w-5 h-5 text-indigo-600" /></div><div><p className="text-xl font-bold">{stats.sent}</p><p className="text-xs text-muted-foreground">Sent / Pending</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><div className="p-2 rounded-lg bg-amber-100"><Truck className="w-5 h-5 text-amber-600" /></div><div><p className="text-xl font-bold">{stats.partial}</p><p className="text-xs text-muted-foreground">Partially Received</p></div></Card>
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
                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Created</th>
                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Expected</th>
                <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Total</th>
                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Status</th>
                <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Actions</th>
              </tr></thead>
              <tbody>
                {filtered.map(o => {
                  const cfg = STATUS_CONFIG[o.status] || STATUS_CONFIG.draft;
                  const isOverdue = o.expected_delivery_date && o.status !== 'received' && new Date(o.expected_delivery_date) < new Date();
                  return (
                    <tr key={o.id} className="border-b last:border-0 hover:bg-muted/20">
                      <td className="px-4 py-3 font-mono font-medium text-primary">{o.order_number || '—'}</td>
                      <td className="px-4 py-3 font-medium">{o.vendor_name || '—'}</td>
                      <td className="px-4 py-3"><div className="text-sm font-medium">{o.customer_name || '—'}</div>{o.quote_number && <div className="text-xs text-muted-foreground">{o.quote_number}</div>}</td>
                      <td className="px-4 py-3 text-muted-foreground text-xs">{o.created_date ? format(parseISO(o.created_date), 'MMM d, yyyy') : '—'}</td>
                      <td className="px-4 py-3">
                        {o.expected_delivery_date ? (
                          <span className={`text-xs font-medium ${isOverdue ? 'text-red-600' : 'text-muted-foreground'}`}>
                            {isOverdue && <AlertTriangle className="w-3 h-3 inline mr-1" />}
                            {format(parseISO(o.expected_delivery_date), 'MMM d, yyyy')}
                          </span>
                        ) : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold">{o.total_amount ? formatCurrency(o.total_amount) : '—'}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded border text-xs font-medium ${cfg.className}`}>{cfg.label}</span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button variant="ghost" size="sm" className="h-8 text-xs gap-1.5" onClick={() => navigate(`/material-order/${o.id}`)}>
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