import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { BookOpen, Search } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';

export default function ServiceCatalogSettings() {
  const [filterServiceType, setFilterServiceType] = useState('all');
  const [filterReno, setFilterReno] = useState('all');
  const [search, setSearch] = useState('');

  const { data: catalog = [], isLoading } = useQuery({
    queryKey: ['serviceCatalog'],
    queryFn: () => base44.entities.ServiceCatalog.list('service_number', 500),
  });

  const serviceTypes = useMemo(() => [...new Set(catalog.map(c => c.service_type).filter(Boolean))].sort(), [catalog]);
  const renoTypes = useMemo(() => [...new Set(catalog.map(c => c.renovation_type).filter(Boolean))].sort(), [catalog]);

  const filtered = useMemo(() => {
    return catalog.filter(c => {
      const matchType = filterServiceType === 'all' || c.service_type === filterServiceType;
      const matchReno = filterReno === 'all' || c.renovation_type === filterReno;
      const matchSearch = !search || c.line_item?.toLowerCase().includes(search.toLowerCase()) || c.description?.toLowerCase().includes(search.toLowerCase());
      return matchType && matchReno && matchSearch;
    });
  }, [catalog, filterServiceType, filterReno, search]);

  return (
    <Card className="p-6 mt-6">
      <div className="flex items-center gap-3 mb-4">
        <BookOpen className="w-4 h-4 text-primary" />
        <div>
          <h2 className="text-sm font-semibold text-foreground">Service Catalog</h2>
          <p className="text-xs text-muted-foreground mt-0.5">{catalog.length} items in catalog</p>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search line items..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9 h-9 text-sm"
          />
        </div>
        <Select value={filterServiceType} onValueChange={setFilterServiceType}>
          <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Service Type" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Service Types</SelectItem>
            {serviceTypes.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filterReno} onValueChange={setFilterReno}>
          <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Renovation Type" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Renovation Types</SelectItem>
            {renoTypes.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8">
          <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-8">No catalog items found.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                <th className="text-left py-2 pr-3 font-medium">#</th>
                <th className="text-left py-2 pr-3 font-medium">Service Type</th>
                <th className="text-left py-2 pr-3 font-medium">Line Item</th>
                <th className="text-left py-2 pr-3 font-medium">Renovation Type</th>
                <th className="text-left py-2 pr-3 font-medium">Region</th>
                <th className="text-right py-2 font-medium">Unit Price</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(item => (
                <tr key={item.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                  <td className="py-2 pr-3 text-muted-foreground font-mono text-xs">{item.service_number || '—'}</td>
                  <td className="py-2 pr-3">
                    <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-secondary/10 text-secondary">{item.service_type || '—'}</span>
                  </td>
                  <td className="py-2 pr-3 font-medium">{item.line_item}</td>
                  <td className="py-2 pr-3 text-muted-foreground text-xs">{item.renovation_type || 'All'}</td>
                  <td className="py-2 pr-3 text-muted-foreground text-xs">{item.region || 'All'}</td>
                  <td className="py-2 text-right font-semibold">{formatCurrency(item.unit_price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}