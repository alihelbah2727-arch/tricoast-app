import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Building2, Search, ChevronDown, ChevronRight, PackageSearch, AlertCircle, CheckCircle2, Clock } from 'lucide-react';

export default function VendorPendingOrders() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState({});

  const { data: materials = [], isLoading: loadingMaterials } = useQuery({
    queryKey: ['vendor-pending-materials'],
    queryFn: () => base44.entities.MaterialLineItem.list('-created_date', 5000),
    enabled: !!user,
    staleTime: 30000,
  });

  const { data: quotes = [] } = useQuery({
    queryKey: ['vendor-pending-quotes'],
    queryFn: () => base44.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full'] } }, '-quote_date', 2000),
    enabled: !!user,
    staleTime: 30000,
  });

  const { data: vendors = [] } = useQuery({
    queryKey: ['purchasing-vendors'],
    queryFn: () => base44.entities.Vendor.list(),
    enabled: !!user,
    staleTime: 60000,
  });

  const quoteMap = useMemo(() => {
    const m = {};
    quotes.forEach(q => { m[q.id] = q; });
    return m;
  }, [quotes]);

  const vendorMap = useMemo(() => {
    const m = {};
    vendors.forEach(v => { m[v.id] = v; });
    return m;
  }, [vendors]);

  // Only pending items: not received, linked to a sold quote
  const pendingItems = useMemo(() => {
    return materials.filter(m => {
      if (m.received_on_site) return false;
      const q = quoteMap[m.quote_id];
      return q && ['Sold', 'Sold Paid in Full'].includes(q.status);
    });
  }, [materials, quoteMap]);

  // Group by vendor name (fall back to vendor_id or "No Vendor")
  const groups = useMemo(() => {
    const map = {};
    pendingItems.forEach(item => {
      const vendorName = item.vendor_name || (item.vendor_id && vendorMap[item.vendor_id]?.name) || 'Unassigned';
      if (!map[vendorName]) map[vendorName] = { items: [], totalValue: 0, email: vendorMap[item.vendor_id]?.email || '' };
      map[vendorName].items.push(item);
      map[vendorName].totalValue += (item.unit_price || 0) * (item.quantity || 1);
    });
    return Object.entries(map)
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.items.length - a.items.length);
  }, [pendingItems, vendorMap]);

  const filtered = useMemo(() => {
    if (!search) return groups;
    const s = search.toLowerCase();
    return groups.filter(g =>
      g.name.toLowerCase().includes(s) ||
      g.items.some(i => i.material?.toLowerCase().includes(s) || quoteMap[i.quote_id]?.customer_name?.toLowerCase().includes(s))
    );
  }, [groups, search, quoteMap]);

  const toggle = (name) => setExpanded(prev => ({ ...prev, [name]: !prev[name] }));

  const getItemStatus = (item) => {
    if (item.received_on_site) return { label: 'Received', color: 'text-emerald-700 bg-emerald-50 border-emerald-200' };
    if (item.source === 'Online' && item.online_order_date) return { label: 'Ordered', color: 'text-blue-700 bg-blue-50 border-blue-200' };
    if (item.po_sent_date) return { label: 'PO Sent', color: 'text-violet-700 bg-violet-50 border-violet-200' };
    return { label: 'Pending', color: 'text-amber-700 bg-amber-50 border-amber-200' };
  };

  if (loadingMaterials) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Summary */}
      <div className="flex flex-wrap gap-3">
        <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-2 text-sm">
          <span className="font-semibold text-blue-800">{filtered.length}</span>
          <span className="text-blue-600 ml-1">Vendors</span>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-2 text-sm">
          <span className="font-semibold text-amber-800">{pendingItems.length}</span>
          <span className="text-amber-600 ml-1">Pending Items</span>
        </div>
        <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-2 text-sm">
          <span className="font-semibold text-slate-800">
            ${pendingItems.reduce((s, m) => s + (m.unit_price || 0) * (m.quantity || 1), 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
          <span className="text-slate-600 ml-1">Total Pending Value</span>
        </div>
      </div>

      {/* Search */}
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Search vendor, material, customer…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      {/* Groups */}
      {filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <PackageSearch className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">No pending materials found</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map(group => {
            const isOpen = expanded[group.name] ?? true;
            const pendingCount = group.items.filter(i => !i.po_sent_date && !i.online_order_date).length;
            const poSentCount = group.items.filter(i => i.po_sent_date && !i.received_on_site).length;
            const orderedCount = group.items.filter(i => i.online_order_date && !i.received_on_site).length;

            return (
              <Card key={group.name} className="overflow-hidden">
                {/* Vendor Header */}
                <button
                  className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/30 transition-colors text-left"
                  onClick={() => toggle(group.name)}
                >
                  <div className="w-8 h-8 rounded-full bg-secondary/10 flex items-center justify-center shrink-0">
                    <Building2 className="w-4 h-4 text-secondary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-sm">{group.name}</div>
                    {group.email && <div className="text-xs text-muted-foreground">{group.email}</div>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {pendingCount > 0 && (
                      <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                        <Clock className="w-3 h-3" />{pendingCount} pending
                      </span>
                    )}
                    {poSentCount > 0 && (
                      <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-violet-50 text-violet-700 border border-violet-200">
                        {poSentCount} PO sent
                      </span>
                    )}
                    {orderedCount > 0 && (
                      <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                        {orderedCount} ordered
                      </span>
                    )}
                    <span className="text-xs font-semibold text-muted-foreground">
                      ${group.totalValue.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                    {isOpen ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
                  </div>
                </button>

                {/* Items Table */}
                {isOpen && (
                  <div className="border-t">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-muted/40 border-b">
                          <th className="text-left font-semibold text-muted-foreground px-4 py-2">Material</th>
                          <th className="text-left font-semibold text-muted-foreground px-4 py-2">SKU</th>
                          <th className="text-left font-semibold text-muted-foreground px-4 py-2">Quote / Customer</th>
                          <th className="text-center font-semibold text-muted-foreground px-4 py-2">Qty</th>
                          <th className="text-right font-semibold text-muted-foreground px-4 py-2">Value</th>
                          <th className="text-left font-semibold text-muted-foreground px-4 py-2">Status</th>
                          <th className="text-left font-semibold text-muted-foreground px-4 py-2">Source</th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.items.map(item => {
                          const q = quoteMap[item.quote_id];
                          const status = getItemStatus(item);
                          return (
                            <tr
                              key={item.id}
                              className="border-b last:border-0 hover:bg-muted/20 cursor-pointer"
                              onClick={() => q && navigate(`/material-order/${q.id}`)}
                            >
                              <td className="px-4 py-2.5 font-medium max-w-[200px] truncate">{item.material}</td>
                              <td className="px-4 py-2.5 text-muted-foreground font-mono">{item.sku || '—'}</td>
                              <td className="px-4 py-2.5">
                                {q ? (
                                  <div>
                                    <div className="font-medium text-primary">{q.quote_number}</div>
                                    <div className="text-muted-foreground truncate max-w-[150px]">{q.customer_name}</div>
                                  </div>
                                ) : '—'}
                              </td>
                              <td className="px-4 py-2.5 text-center">{item.quantity || 1}</td>
                              <td className="px-4 py-2.5 text-right font-semibold">
                                ${((item.unit_price || 0) * (item.quantity || 1)).toFixed(2)}
                              </td>
                              <td className="px-4 py-2.5">
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium border ${status.color}`}>
                                  {status.label}
                                </span>
                              </td>
                              <td className="px-4 py-2.5 text-muted-foreground">{item.source || '—'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}