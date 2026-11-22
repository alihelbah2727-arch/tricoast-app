import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Package, Search, ChevronDown, ChevronUp, Download, AlertCircle } from 'lucide-react';
import { format } from 'date-fns';

function ProjectMaterialCard({ po, materials, quotes }) {
  const [expanded, setExpanded] = useState(false);
  const quote = quotes.find(q => q.quote_number === po.order_number);
  
  const receivedCount = materials.filter(m => m.received_on_site).length;
  const onlineWithEta = materials.filter(m => m.source === 'Online' && m.eta).length;
  const totalCount = materials.length;
  const completionPercent = totalCount > 0 ? Math.round((receivedCount / totalCount) * 100) : 0;
  const totalValue = materials.reduce((sum, m) => sum + (m.total_allowance || 0), 0);

  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-4 mb-3">
        <div className="flex-1">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <h3 className="text-lg font-semibold">{po.order_number}</h3>
            {completionPercent === 100 && (
              <span className="text-xs bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded font-medium">Ready to Install</span>
            )}
            {completionPercent > 0 && completionPercent < 100 && (
              <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded font-medium">Partial Arrival</span>
            )}
          </div>
          <div className="text-sm text-muted-foreground space-y-1">
            <div className="font-medium text-foreground">{po.customer_name}</div>
            {quote && <div>{quote.renovation_type}</div>}
            {po.delivery_date && (
              <div>Expected Delivery: {format(new Date(po.delivery_date), 'MMM d, yyyy')}</div>
            )}
            <div>Arrived: {format(new Date(po.materials_arrived_date), 'MMM d, yyyy')}</div>
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="text-2xl font-bold text-primary">${totalValue.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          <div className="text-xs text-muted-foreground mt-1">{totalCount} items</div>
          <div className="mt-2">
            <div className="w-32 h-2 bg-muted rounded-full overflow-hidden">
              <div 
                className="h-full bg-emerald-500 transition-all" 
                style={{ width: `${completionPercent}%` }}
              />
            </div>
            <div className="text-xs text-muted-foreground mt-1">{receivedCount}/{totalCount} confirmed{onlineWithEta > 0 ? ` • ${onlineWithEta} online pending` : ''}</div>
          </div>
        </div>
      </div>

      {materials.length > 0 && (
        <>
          <button
            onClick={() => setExpanded(!expanded)}
            className="text-sm text-primary hover:underline flex items-center gap-1 mb-3"
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            {expanded ? 'Hide details' : 'Show materials'}
          </button>

          {expanded && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="text-left px-3 py-2 font-medium text-xs text-muted-foreground">Material</th>
                    <th className="text-left px-3 py-2 font-medium text-xs text-muted-foreground">SKU</th>
                    <th className="text-center px-3 py-2 font-medium text-xs text-muted-foreground">Qty</th>
                    <th className="text-right px-3 py-2 font-medium text-xs text-muted-foreground">Total</th>
                    <th className="text-center px-3 py-2 font-medium text-xs text-muted-foreground">Source</th>
                    <th className="text-center px-3 py-2 font-medium text-xs text-muted-foreground">ETA</th>
                    <th className="text-center px-3 py-2 font-medium text-xs text-muted-foreground">Confirmed</th>
                  </tr>
                </thead>
                <tbody>
                  {materials.map((m, idx) => (
                    <tr key={idx} className="border-b last:border-0 hover:bg-muted/30">
                      <td className="px-3 py-2 font-medium">{m.material}</td>
                      <td className="px-3 py-2 text-muted-foreground text-xs">{m.sku || '—'}</td>
                      <td className="px-3 py-2 text-center text-sm">{m.quantity || 1}</td>
                      <td className="px-3 py-2 text-right font-semibold">${(m.total_allowance || 0).toFixed(2)}</td>
                      <td className="px-3 py-2 text-center text-xs">
                        {m.source === 'Online' ? (
                          <span className="bg-blue-100 text-blue-700 px-2 py-0.5 rounded">Online</span>
                        ) : m.source === 'Stock' ? (
                          <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded">Stock</span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-center text-xs">
                        {m.eta ? format(new Date(m.eta), 'MMM d') : '—'}
                      </td>
                      <td className="px-3 py-2 text-center">
                        {m.received_on_site ? (
                          <span className="text-xs bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded">✓ Yes</span>
                        ) : (
                          <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded">Pending</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

export default function ArrivedMaterialsReport() {
  const [search, setSearch] = useState('');
  const [filterReady, setFilterReady] = useState('All');

  const { data: materialOrders = [], isLoading: loadingOrders } = useQuery({
    queryKey: ['arrivedMaterialOrders'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 500),
  });

  const { data: materials = [] } = useQuery({
    queryKey: ['allMaterialsForReport'],
    queryFn: () => base44.entities.MaterialLineItem.list('-created_date', 1000),
  });

  const { data: quotes = [] } = useQuery({
    queryKey: ['quotesForReport'],
    queryFn: () => base44.entities.Quote.list('-created_date', 500),
  });

  const arrivedOrders = useMemo(() => {
    return materialOrders.filter(po => po.materials_arrived_date);
  }, [materialOrders]);

  const filteredOrders = useMemo(() => {
    let list = arrivedOrders
      .filter(po => {
        const matchSearch = !search ||
          po.order_number?.toLowerCase().includes(search.toLowerCase()) ||
          po.customer_name?.toLowerCase().includes(search.toLowerCase());
        return matchSearch;
      });

    // Filter by readiness
    if (filterReady !== 'All') {
      list = list.filter(po => {
        const poMaterials = materials.filter(m => m.material_order_id === po.id);
        const receivedCount = poMaterials.filter(m => m.received_on_site).length;
        const isReady = receivedCount === poMaterials.length && poMaterials.length > 0;
        return filterReady === 'Ready' ? isReady : !isReady;
      });
    }

    return list.sort((a, b) => new Date(b.materials_arrived_date) - new Date(a.materials_arrived_date));
  }, [arrivedOrders, materials, search, filterReady]);

  const stats = useMemo(() => {
    const ready = arrivedOrders.filter(po => {
      const poMaterials = materials.filter(m => m.material_order_id === po.id);
      const receivedCount = poMaterials.filter(m => m.received_on_site).length;
      return receivedCount === poMaterials.length && poMaterials.length > 0;
    });
    return {
      total: arrivedOrders.length,
      ready: ready.length,
      partial: arrivedOrders.length - ready.length,
      totalValue: arrivedOrders.reduce((sum, po) => {
        return sum + (materials.filter(m => m.material_order_id === po.id).reduce((s, m) => s + (m.total_allowance || 0), 0));
      }, 0),
    };
  }, [arrivedOrders, materials]);

  return (
    <div>
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <div className="p-2.5 rounded-xl bg-primary/10">
          <Package className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">Arrived Materials Report</h1>
          <p className="text-sm text-muted-foreground">Track all projects ready for installation</p>
        </div>
      </div>

      {/* Summary Cards */}
      {!loadingOrders && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          <Card className="p-4">
            <div className="text-xs text-muted-foreground mb-1">Projects with Arrivals</div>
            <div className="text-2xl font-bold">{stats.total}</div>
          </Card>
          <Card className="p-4 border-emerald-300 bg-emerald-50">
            <div className="text-xs text-emerald-700 font-medium mb-1">Ready to Install</div>
            <div className="text-2xl font-bold text-emerald-700">{stats.ready}</div>
          </Card>
          <Card className="p-4 border-amber-300 bg-amber-50">
            <div className="text-xs text-amber-700 font-medium mb-1">Partial Arrivals</div>
            <div className="text-2xl font-bold text-amber-700">{stats.partial}</div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-muted-foreground mb-1">Total Value</div>
            <div className="text-2xl font-bold text-primary">${stats.totalValue.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          </Card>
        </div>
      )}

      {/* Filters */}
      <Card className="p-4 mb-6">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search by project or customer..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={filterReady} onValueChange={setFilterReady}>
            <SelectTrigger className="w-full sm:w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="All">All Status</SelectItem>
              <SelectItem value="Ready">Ready to Install</SelectItem>
              <SelectItem value="Partial">Partial Arrivals</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </Card>

      {/* Results */}
      {loadingOrders ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filteredOrders.length === 0 ? (
        <Card className="p-12 text-center">
          <AlertCircle className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">No arrived materials found</p>
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredOrders.map(po => (
            <ProjectMaterialCard
              key={po.id}
              po={po}
              materials={materials.filter(m => m.material_order_id === po.id)}
              quotes={quotes}
            />
          ))}
        </div>
      )}
    </div>
  );
}