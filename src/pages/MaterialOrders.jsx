import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Search, Package, Download, Eye } from 'lucide-react';
import { format } from 'date-fns';
import { useNavigate } from 'react-router-dom';

export default function MaterialOrders() {
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('All');
  const navigate = useNavigate();

  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['allQuotes'],
    queryFn: () => base44.entities.Quote.list('-created_date', 500),
  });

  const { data: materials = [], isLoading: loadingMaterials } = useQuery({
    queryKey: ['allMaterials'],
    queryFn: () => base44.entities.MaterialLineItem.list('-created_date', 1000),
  });

  const isLoading = loadingQuotes || loadingMaterials;

  // Create a map of quotes by ID for quick lookup
  const quoteMap = useMemo(() => {
    return quotes.reduce((acc, q) => {
      acc[q.id] = q;
      return acc;
    }, {});
  }, [quotes]);

  // Group materials by quote
  const groupedMaterials = useMemo(() => {
    const groups = {};
    materials.forEach(m => {
      if (!groups[m.quote_id]) {
        groups[m.quote_id] = [];
      }
      groups[m.quote_id].push(m);
    });
    return groups;
  }, [materials]);

  // Filter and search
  const filteredQuotes = useMemo(() => {
    return quotes
      .filter(q => groupedMaterials[q.id]?.length > 0)
      .filter(q => {
        const matchSearch = !search ||
          q.quote_number?.toLowerCase().includes(search.toLowerCase()) ||
          q.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
          q.store_name?.toLowerCase().includes(search.toLowerCase());
        
        const matchStatus = filterStatus === 'All' || q.status === filterStatus;
        return matchSearch && matchStatus;
      })
      .sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
  }, [quotes, groupedMaterials, search, filterStatus, quoteMap]);

  const exportCSV = () => {
    const headers = ['Quote #', 'Customer', 'Store', 'Material', 'SKU', 'Qty', 'Unit Price', 'Allowance', 'Total Allowance', 'Description'];
    const rows = [];

    filteredQuotes.forEach(q => {
      const mats = groupedMaterials[q.id] || [];
      mats.forEach(m => {
        rows.push([
          q.quote_number || '',
          q.customer_name || '',
          q.store_name || '',
          m.material || '',
          m.sku || '',
          m.quantity || 1,
          (m.unit_price || 0).toFixed(2),
          (m.material_allowance || 0).toFixed(2),
          (m.total_allowance || 0).toFixed(2),
          m.description || '',
        ]);
      });
    });

    const csv = [
      headers.map(h => `"${h}"`).join(','),
      ...rows.map(r => r.map(v => `"${v}"`).join(','))
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `material-orders-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <div className="flex items-center gap-3 mb-8">
        <div className="p-2.5 rounded-xl bg-primary/10">
          <Package className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">Material Orders</h1>
          <p className="text-sm text-muted-foreground">Manage all material orders across quotes</p>
        </div>
      </div>

      <Card className="p-4 mb-6">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search by quote, customer, or store..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={filterStatus} onValueChange={setFilterStatus}>
            <SelectTrigger className="w-full sm:w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="All">All Status</SelectItem>
              <SelectItem value="Draft">Draft</SelectItem>
              <SelectItem value="In-progress">In-progress</SelectItem>
              <SelectItem value="Sent">Sent</SelectItem>
              <SelectItem value="Sold">Sold</SelectItem>
              <SelectItem value="Sold Paid in Full">Sold Paid in Full</SelectItem>
            </SelectContent>
          </Select>
          <Button onClick={exportCSV} variant="outline" className="gap-2">
            <Download className="w-4 h-4" /> Export CSV
          </Button>
        </div>
      </Card>

      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filteredQuotes.length === 0 ? (
        <Card className="p-12 text-center">
          <Package className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">No material orders found</p>
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredQuotes.map(quote => {
            const materials = groupedMaterials[quote.id] || [];
            const totalAllowance = materials.reduce((sum, m) => sum + (m.total_allowance || 0), 0);

            return (
              <Card key={quote.id} className="p-6">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <div className="flex items-center gap-3 mb-2">
                      <h3 className="text-lg font-semibold">{quote.quote_number}</h3>
                      <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium bg-muted text-muted-foreground">
                        {quote.status}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm text-muted-foreground">
                      <div>
                        <span className="text-foreground font-medium">{quote.customer_name}</span>
                      </div>
                      <div>
                        <span className="text-foreground font-medium">{quote.store_name}</span>
                        {quote.store_number && <span className="text-muted-foreground text-xs"> (#{quote.store_number})</span>}
                      </div>
                      <div>
                        {quote.quote_date && format(new Date(quote.quote_date), 'MMM d, yyyy')}
                      </div>
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate(`/material-order/${quote.id}`)}
                    className="gap-2"
                  >
                    <Eye className="w-4 h-4" /> View PO
                  </Button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/50">
                        <th className="text-left px-3 py-2 font-medium text-xs text-muted-foreground">Material</th>
                        <th className="text-left px-3 py-2 font-medium text-xs text-muted-foreground">SKU</th>
                        <th className="text-center px-3 py-2 font-medium text-xs text-muted-foreground">Qty</th>
                        <th className="text-right px-3 py-2 font-medium text-xs text-muted-foreground">Unit Price</th>
                        <th className="text-right px-3 py-2 font-medium text-xs text-muted-foreground">Allowance</th>
                        <th className="text-right px-3 py-2 font-medium text-xs text-muted-foreground">Total</th>
                        <th className="text-left px-3 py-2 font-medium text-xs text-muted-foreground">Description</th>
                      </tr>
                    </thead>
                    <tbody>
                      {materials.map((m, idx) => (
                        <tr key={idx} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                          <td className="px-3 py-2 font-medium">{m.material}</td>
                          <td className="px-3 py-2 text-muted-foreground">{m.sku || '—'}</td>
                          <td className="px-3 py-2 text-center">{m.quantity || 1}</td>
                          <td className="px-3 py-2 text-right">${(m.unit_price || 0).toFixed(2)}</td>
                          <td className="px-3 py-2 text-right">${(m.material_allowance || 0).toFixed(2)}</td>
                          <td className="px-3 py-2 text-right font-semibold">${(m.total_allowance || 0).toFixed(2)}</td>
                          <td className="px-3 py-2 text-muted-foreground text-xs">{m.description || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 flex justify-end">
                  <div className="text-sm">
                    <span className="text-muted-foreground">Total Allowance: </span>
                    <span className="font-semibold text-lg">${totalAllowance.toFixed(2)}</span>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}