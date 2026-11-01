import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Search, Users } from 'lucide-react';
import SubcontractorScopePriceRow from '@/components/settings/SubcontractorScopePriceRow';

const norm = (v) => String(v ?? '').trim().toLowerCase();

/**
 * Subcontractor scope pricing manager, opened from Service Catalog settings.
 * Pick a subcontractor, find a catalog service, and set that contractor's price
 * per trade scope. The standard catalog price stays the fallback for every
 * contractor without an override.
 */
export default function SubcontractorScopePricingDialog({ open, onOpenChange, catalog = [] }) {
  const [subName, setSubName] = useState('');
  const [search, setSearch] = useState('');

  const { data: subcontractors = [] } = useQuery({
    queryKey: ['subcontractors-for-scope-pricing'],
    queryFn: () => base44.entities.Subcontractor.list('name', 500),
    enabled: open,
    staleTime: 5 * 60 * 1000,
  });

  const { data: overrides = [] } = useQuery({
    queryKey: ['subcontractor-scope-prices', subName],
    queryFn: async () => {
      const page = await base44.entities.SubcontractorScopePrice.filter(
        { subcontractor_name: subName },
        { limit: 2000 },
      );
      return page.items || [];
    },
    enabled: open && !!subName,
    staleTime: 0,
  });

  const subcontractor = useMemo(
    () => subcontractors.find(s => s.name === subName) || (subName ? { name: subName } : null),
    [subcontractors, subName],
  );

  const overridesFor = (service) => overrides.filter(r => {
    if (service.service_number && r.service_number) {
      return String(r.service_number) === String(service.service_number);
    }
    return !!service.line_item && norm(r.line_item) === norm(service.line_item);
  });

  const services = useMemo(() => {
    const q = norm(search);
    if (!q) {
      // No search yet: show the services this contractor already has rates for.
      const seen = new Set();
      return overrides
        .map(r => {
          // Enrich with the catalog record so the standard prices show alongside
          const cat = catalog.find(c =>
            (r.service_number && String(c.service_number) === String(r.service_number)) ||
            norm(c.line_item) === norm(r.line_item),
          );
          return {
            ...(cat || {}),
            id: cat?.id || r.service_id || r.service_number,
            service_number: r.service_number || cat?.service_number,
            line_item: r.line_item || cat?.line_item,
            service_title: r.service_title || cat?.title,
            region: r.region || cat?.region,
            renovation_type: r.renovation_type || cat?.renovation_type,
          };
        })
        .filter(s => {
          const key = `${s.service_number}|${norm(s.line_item)}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
    }
    return catalog
      .filter(c => norm(c.line_item).includes(q) || norm(c.title).includes(q) || String(c.service_number || '').includes(q))
      .slice(0, 30);
  }, [catalog, overrides, search]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="w-4 h-4 text-primary" /> Subcontractor Scope Pricing
          </DialogTitle>
        </DialogHeader>

        <p className="text-xs text-muted-foreground -mt-1">
          Set a subcontractor's custom scope price. On quotes and jobs, their rate replaces the standard catalog
          price for that trade; services without a rate keep the catalog price.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label className="text-xs">Subcontractor</Label>
            <Select value={subName} onValueChange={setSubName}>
              <SelectTrigger className="h-9 text-sm mt-1"><SelectValue placeholder="Select subcontractor" /></SelectTrigger>
              <SelectContent>
                {subcontractors.map(s => (
                  <SelectItem key={s.id} value={s.name}>
                    {s.name}{s.trade ? ` · ${s.trade}` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Find a service</Label>
            <div className="relative mt-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                className="pl-9 h-9 text-sm"
                placeholder="Search line item or service #"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="space-y-2">
          {!subName && (
            <p className="text-sm text-muted-foreground py-6 text-center">Select a subcontractor to set their rates.</p>
          )}
          {subName && services.length === 0 && (
            <p className="text-sm text-muted-foreground py-6 text-center">
              {search.trim() ? 'No catalog services match that search.' : 'No custom rates set for this subcontractor yet. Search for a service to add one.'}
            </p>
          )}
          {subName && services.map(service => (
            <SubcontractorScopePriceRow
              key={`${service.service_number}|${service.line_item}`}
              service={service}
              subcontractor={subcontractor}
              overrides={overridesFor(service)}
              onSaved={() => {}}
            />
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}