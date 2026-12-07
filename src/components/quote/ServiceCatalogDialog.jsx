import { fetchCompleteRecords } from '@/lib/kpiFetch';
import React, { useState, useMemo, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { CONSTRUCTION_ORDER } from '@/lib/quoteUtils';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Plus, Search, Wrench, Hammer, Wind, Zap } from 'lucide-react';
import { SCOPE_TRADES } from '@/lib/catalogScopePricing';

const SERVICE_ICONS = {
  Plumbing: Wrench,
  Electrical: Zap,
  HVAC: Wind,
  Labour: Hammer,
  Custom: Plus,
};

export default function ServiceCatalogDialog({ open, onOpenChange, onAddService, renovationType, region }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [visibleCount, setVisibleCount] = useState(100);
  const LOAD_MORE_INCREMENT = 100;

  const { data: services = [], isLoading } = useQuery({
    queryKey: ['serviceCatalog', renovationType],
    queryFn: () => fetchCompleteRecords('Services', renovationType ? { renovation_type: { $in: [renovationType, 'All', '', null] } } : {}),
    enabled: open,
  });

  const filteredServices = useMemo(() => {
    return services
      .filter(service => {
        // Filter: only show services starting from 10.10.11; items with no service_number are always shown
        const serviceNum = service.service_number || '';
        if (serviceNum && serviceNum.localeCompare('10.10.11', undefined, { numeric: true }) < 0) return false;
        
        const matchesSearch = 
          service.line_item?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          service.description?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          service.service_number?.toString().includes(searchTerm);
        
        // Derive category from trade fields
        let serviceType = 'Custom';
        if (service.plumbing > 0) serviceType = 'Plumbing';
        else if (service.electrical > 0) serviceType = 'Electrical';
        else if (service.hvac > 0) serviceType = 'HVAC';
        else if (service.labour > 0) serviceType = 'Labour';
        
        const matchesCategory = categoryFilter === 'all' || serviceType === categoryFilter;
        // Don't filter by renovationType or region - show all catalog services
        const matchesRenoType = true;
        const matchesRegion = true;
        
        return matchesSearch && matchesCategory && matchesRenoType && matchesRegion;
      })
      .sort((a, b) => {
        // Sort by service_number
        const numA = a.service_number || '';
        const numB = b.service_number || '';
        return numA.localeCompare(numB, undefined, { numeric: true });
      });
  }, [services, searchTerm, categoryFilter, renovationType, region]);

  // Reset visible count when filters change
  React.useEffect(() => {
    setVisibleCount(100);
  }, [searchTerm, categoryFilter]);

  const visibleServices = filteredServices.slice(0, visibleCount);
  const hasMore = visibleCount < filteredServices.length;

  const categories = useMemo(() => {
    // Derive category from trade fields
    const cats = new Set(services.map(s => {
      if (s.plumbing > 0) return 'Plumbing';
      if (s.electrical > 0) return 'Electrical';
      if (s.hvac > 0) return 'HVAC';
      if (s.labour > 0) return 'Labour';
      return 'Custom';
    }).filter(Boolean));
    return ['all', ...Array.from(cats)];
  }, [services]);

  const handleAddService = (service) => {
    // Determine service type from the trade with non-zero value
    let serviceType = 'Labour';
    if (service.plumbing > 0) serviceType = 'Plumbing';
    else if (service.electrical > 0) serviceType = 'Electrical';
    else if (service.hvac > 0) serviceType = 'HVAC';
    else if (service.labour > 0) serviceType = 'Labour';

    onAddService({
      service_type: serviceType,
      category: serviceType,
      line_item_name: service.line_item,
      description: service.description || '',
      labour_description: service.labour_description || '',
      plumbing_description: service.plumbing_description || '',
      electrical_description: service.electrical_description || '',
      hvac_description: service.hvac_description || '',
      contractor_notes: '',
      quantity: 1,
      unit_price: service.unit_price || 0,
      total_price: service.unit_price || 0,
      is_custom: false,
      is_optional: false,
      approval_status: 'N/A',
      sort_order: 0,
      service_number: service.service_number ? String(service.service_number) : '',
      scope_labour_prices: {
        Labour: service.labour || 0,
        Plumbing: service.plumbing || 0,
        Electrical: service.electrical || 0,
        HVAC: service.hvac || 0,
      },
      // The trades the catalog prices this service under, so the line reaches
      // the trade scope documents it belongs to.
      assigned_scopes: SCOPE_TRADES.filter(trade => ({
        Labour: service.labour,
        Plumbing: service.plumbing,
        Electrical: service.electrical,
        HVAC: service.hvac,
      }[trade] > 0)),
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[80vh]">
        <DialogHeader>
          <DialogTitle>Add Service from Catalog</DialogTitle>
          <DialogDescription>
            Search and select services to add to your quote.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Filters */}
          <div className="flex gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search by name, description, or number..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="w-40">
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent>
                {categories.map(cat => (
                  <SelectItem key={cat} value={cat}>
                    {cat === 'all' ? 'All Categories' : cat}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Results count */}
          <div className="flex justify-between items-center text-sm text-muted-foreground">
            <span>
              Showing {visibleServices.length} of {filteredServices.length} services
              {hasMore && ` (loading more available)`}
            </span>
          </div>

          {/* Table */}
          <ScrollArea className="h-[60vh]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Service Name</TableHead>
                  <TableHead>Service #</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="text-right">Price</TableHead>
                  <TableHead className="w-20"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8">
                      Loading services...
                    </TableCell>
                  </TableRow>
                ) : filteredServices.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                      No services found
                    </TableCell>
                  </TableRow>
                ) : (
                  visibleServices.map((service) => {
                    // Derive service type from trade fields
                    let serviceType = 'Custom';
                    if (service.plumbing > 0) serviceType = 'Plumbing';
                    else if (service.electrical > 0) serviceType = 'Electrical';
                    else if (service.hvac > 0) serviceType = 'HVAC';
                    else if (service.labour > 0) serviceType = 'Labour';
                    
                    const Icon = SERVICE_ICONS[serviceType] || Plus;
                    return (
                      <TableRow key={service.id} className="hover:bg-muted/50">
                        <TableCell className="font-medium">
                          {service.title || service.line_item}
                        </TableCell>
                        <TableCell className="font-mono text-sm">
                          {service.service_number || '—'}
                        </TableCell>
                        <TableCell className="max-w-xs text-sm text-muted-foreground whitespace-normal break-words">
                         {service.description}
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          ${service.unit_price?.toFixed(2) || '0.00'}
                        </TableCell>
                        <TableCell>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleAddService(service)}
                          >
                            <Plus className="w-4 h-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </ScrollArea>

          {/* Load More Button */}
          {hasMore && (
            <div className="flex justify-center pt-4">
              <Button
                onClick={() => setVisibleCount(prev => prev + LOAD_MORE_INCREMENT)}
                variant="outline"
                className="w-full"
              >
                Load More ({Math.min(LOAD_MORE_INCREMENT, filteredServices.length - visibleCount)} remaining)
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}