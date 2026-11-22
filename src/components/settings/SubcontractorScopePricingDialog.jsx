import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Search, Users } from 'lucide-react';
import SubcontractorScopePriceRow from '@/components/settings/SubcontractorScopePriceRow';

const norm = (v) => String(v ?? '').trim().toLowerCase();
const ALL = '__all__';

const CONTROL =
  'flex h-[42px] w-full min-w-0 items-center justify-between gap-2.5 rounded-[9px] border border-[#ded2c3] bg-white px-3 text-[13px] text-[#514438] shadow-[0_1px_2px_#3e2c1d0a] transition-[border-color,box-shadow,background-color] [transition-duration:160ms] hover:border-[#d08b68] hover:bg-[#fffdfa] hover:shadow-[0_2px_7px_#7a52301a] active:bg-[#f8eee3] focus:outline-none focus:ring-0 focus-visible:ring-0 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#e65f2e55] data-[placeholder]:text-[#81766b] [&>span]:min-w-0 [&>span]:truncate [&>svg]:h-3 [&>svg]:w-3 [&>svg]:shrink-0 [&>svg]:text-[#948477] [&>svg]:opacity-100';

const FILTER_CONTROL = `${CONTROL} h-[39px] text-[12px]`;

// Catalog line-item names can be very long (some run 250+ characters), which
// used to stretch the open dropdown far wider than its field. Keep every option
// list inside the width of the field it belongs to and truncate the labels.
const SELECT_CONTENT = 'w-[var(--radix-select-trigger-width)] max-w-[var(--radix-select-trigger-width)] overflow-hidden';

const SELECT_ITEM = '[&>span]:truncate';

const SEARCH_INPUT =
  'h-[42px] rounded-[9px] border-[#ded2c3] bg-white pl-9 text-[13px] text-[#514438] shadow-[0_1px_2px_#3e2c1d0a] placeholder:text-[#81766b] transition-[border-color,box-shadow,background-color] [transition-duration:160ms] hover:border-[#d08b68] hover:bg-[#fffdfa] hover:shadow-[0_2px_7px_#7a52301a] focus:outline-none focus:ring-0 focus-visible:ring-0 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#e65f2e55]';

const LABEL = 'text-[12px] font-[650] text-[#5b493a]';

const distinct = (rows, field) => {
  const seen = new Set();
  rows.forEach(r => {
    const v = String(r[field] ?? '').trim();
    if (v) seen.add(v);
  });
  return Array.from(seen).sort((a, b) => a.localeCompare(b));
};

/**
 * Subcontractor scope pricing manager, opened from Service Catalog settings.
 * Pick a subcontractor, narrow the catalog by renovation type, service type and
 * line item, then set that contractor's price per trade scope. The standard
 * catalog price stays the fallback for every contractor without an override.
 */
export default function SubcontractorScopePricingDialog({ open, onOpenChange, catalog = [] }) {
  const [subName, setSubName] = useState('');
  const [search, setSearch] = useState('');
  const [region, setRegion] = useState(ALL);
  const [renovationType, setRenovationType] = useState(ALL);
  const [serviceType, setServiceType] = useState(ALL);
  const [lineItem, setLineItem] = useState(ALL);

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

  const regions = useMemo(() => distinct(catalog, 'region'), [catalog]);

  const renovationTypes = useMemo(
    () => distinct(
      catalog.filter(c => region === ALL || c.region === region),
      'renovation_type',
    ),
    [catalog, region],
  );

  const serviceTypes = useMemo(
    () => distinct(
      catalog.filter(c =>
        (region === ALL || c.region === region) &&
        (renovationType === ALL || c.renovation_type === renovationType),
      ),
      'service_type',
    ),
    [catalog, region, renovationType],
  );

  const lineItems = useMemo(
    () => distinct(
      catalog.filter(c =>
        (region === ALL || c.region === region) &&
        (renovationType === ALL || c.renovation_type === renovationType) &&
        (serviceType === ALL || c.service_type === serviceType),
      ),
      'line_item',
    ),
    [catalog, region, renovationType, serviceType],
  );

  const handleRegion = (v) => {
    setRegion(v);
    setRenovationType(ALL);
    setServiceType(ALL);
    setLineItem(ALL);
  };

  const handleRenovationType = (v) => {
    setRenovationType(v);
    setServiceType(ALL);
    setLineItem(ALL);
  };

  const handleServiceType = (v) => {
    setServiceType(v);
    setLineItem(ALL);
  };

  const isBrowsing =
    !!search.trim() || region !== ALL || renovationType !== ALL || serviceType !== ALL || lineItem !== ALL;

  const services = useMemo(() => {
    if (!isBrowsing) {
      // No filters yet: show the services this contractor already has rates for.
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

    const q = norm(search);
    const seen = new Set();
    return catalog
      .filter(c => {
        if (region !== ALL && c.region !== region) return false;
        if (renovationType !== ALL && c.renovation_type !== renovationType) return false;
        if (serviceType !== ALL && c.service_type !== serviceType) return false;
        if (lineItem !== ALL && c.line_item !== lineItem) return false;
        if (!q) return true;
        return (
          norm(c.line_item).includes(q) ||
          norm(c.title).includes(q) ||
          norm(c.service_type).includes(q) ||
          String(c.service_number || '').includes(q)
        );
      })
      .filter(c => {
        const key = `${c.service_number}|${norm(c.line_item)}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 40);
  }, [catalog, overrides, isBrowsing, search, region, renovationType, serviceType, lineItem]);

  const emptyMessage = !subName
    ? 'Select a subcontractor to set their rates.'
    : isBrowsing
      ? 'No catalog services match those filters.'
      : 'No custom rates set for this subcontractor yet. Pick a renovation type or search for a service to add one.';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[88vh] w-[min(1180px,94vw)] max-w-[1180px] gap-0 overflow-y-auto rounded-[18px] border border-[#dfd1bf] bg-[#f3ece0] p-7 text-[#30271f] shadow-[0_18px_44px_rgba(75,48,25,0.16),0_3px_8px_rgba(75,48,25,0.08)] sm:rounded-[18px]"
        style={{ animation: 'scopePriceArrive 0.42s cubic-bezier(.2,.75,.25,1) both' }}
      >
        <style>{'@keyframes scopePriceArrive{from{opacity:0;transform:translate(-50%,-50%) translateY(8px)}to{opacity:1;transform:translate(-50%,-50%) translateY(0)}}'}</style>

        <div className="mb-[14px] flex items-center gap-[11px]">
          <span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-[9px] bg-[#e65f2e] text-white shadow-[0_3px_7px_#e65f2e38]">
            <Users className="h-[17px] w-[17px]" />
          </span>
          <DialogTitle className="m-0 text-[20px] font-[720] leading-[1.2] tracking-[-0.035em] text-[#30271f]">
            Subcontractor Scope Pricing
          </DialogTitle>
        </div>

        <p className="m-0 mb-5 max-w-[790px] text-[13px] leading-[1.55] text-[#746557]">
          Set a subcontractor's custom scope price. On quotes and jobs, their rate replaces the standard catalog
          price for that trade; services without a rate keep the catalog price.
        </p>

        <div className="mb-[14px] grid grid-cols-1 gap-[14px] sm:grid-cols-2">
          <div className="flex flex-col gap-[6px]">
            <span className={LABEL}>Subcontractor</span>
            <Select value={subName} onValueChange={setSubName}>
              <SelectTrigger className={CONTROL}>
                <SelectValue placeholder="Select subcontractor" />
              </SelectTrigger>
              <SelectContent className={SELECT_CONTENT}>
                {subcontractors.map(s => (
                  <SelectItem key={s.id} value={s.name} className={SELECT_ITEM}>
                    {s.name}{s.trade ? ` · ${s.trade}` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-[6px]">
            <span className={LABEL}>Find a service</span>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9a8978]" />
              <Input
                className={SEARCH_INPUT}
                placeholder="Search line item or service #"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-[10px] rounded-[12px] border border-[#e2d2bf] bg-[#eee3d4] p-[13px] sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-[6px]">
            <span className={LABEL}>Region</span>
            <Select value={region} onValueChange={handleRegion}>
              <SelectTrigger className={FILTER_CONTROL}>
                <SelectValue placeholder="All regions" />
              </SelectTrigger>
              <SelectContent className={SELECT_CONTENT}>
                <SelectItem value={ALL} className={SELECT_ITEM}>All regions</SelectItem>
                {regions.map(v => (
                  <SelectItem key={v} value={v} className={SELECT_ITEM}>{v}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-[6px]">
            <span className={LABEL}>Renovation Type</span>
            <Select value={renovationType} onValueChange={handleRenovationType}>
              <SelectTrigger className={FILTER_CONTROL}>
                <SelectValue placeholder="All renovation types" />
              </SelectTrigger>
              <SelectContent className={SELECT_CONTENT}>
                <SelectItem value={ALL} className={SELECT_ITEM}>All renovation types</SelectItem>
                {renovationTypes.map(v => (
                  <SelectItem key={v} value={v} className={SELECT_ITEM}>{v}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-[6px]">
            <span className={LABEL}>Service Type</span>
            <Select value={serviceType} onValueChange={handleServiceType}>
              <SelectTrigger className={FILTER_CONTROL}>
                <SelectValue placeholder="All service types" />
              </SelectTrigger>
              <SelectContent className={SELECT_CONTENT}>
                <SelectItem value={ALL} className={SELECT_ITEM}>All service types</SelectItem>
                {serviceTypes.map(v => (
                  <SelectItem key={v} value={v} className={SELECT_ITEM}>{v}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-[6px]">
            <span className={LABEL}>Line Item</span>
            <Select value={lineItem} onValueChange={setLineItem}>
              <SelectTrigger className={FILTER_CONTROL}>
                <SelectValue placeholder="All line items" />
              </SelectTrigger>
              <SelectContent className={SELECT_CONTENT}>
                <SelectItem value={ALL} className={SELECT_ITEM}>All line items</SelectItem>
                {lineItems.map(v => (
                  <SelectItem key={v} value={v} className={SELECT_ITEM}>{v}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="mt-[14px] min-w-0 rounded-[11px] border border-[#e6d9c9] bg-[#fffdf9] px-[14px] py-[5px]">
          {services.length === 0 ? (
            <p className="m-0 px-2.5 py-[21px] text-center text-[13px] leading-[1.5] text-[#827467]">
              {emptyMessage}
            </p>
          ) : (
            <div className="space-y-2 py-2.5">
              {services.map(service => (
                <SubcontractorScopePriceRow
                  key={`${service.service_number}|${service.line_item}`}
                  service={service}
                  subcontractor={subcontractor}
                  overrides={overridesFor(service)}
                  onSaved={() => {}}
                />
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}