import React, { memo } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const RENOVATION_TYPES = ['3PC Bathroom','4 Piece Bathroom','Powder Room','Basement Bath New Build','Full Kitchen Renovation','Miscellaneous Fees','Tub to Shower Conversion','Tile Install'];
const ALL_REGIONS = ['Ontario','GTA','Ottawa','British Columbia','Vancouver - Mainland','Victoria','Kelowna','Alberta','Calgary','Edmonton','Red Deer','Quebec','Montreal','Quebec City'];

// Memoized selection grids for the Service Catalog add/edit form. Each grid
// only re-renders when its own value (or a stable callback) changes, so typing
// into text fields (line item, descriptions, prices) no longer re-renders the
// full Service Type / Renovation Type / Regions option lists.
export const ServiceTypeGrid = memo(function ServiceTypeGrid({ serviceTypes, value, onSelect, customValue, onCustomChange }) {
  return (
    <div className="col-span-2">
      <Label className="text-xs text-muted-foreground mb-1 block">Service Type</Label>
      <div className="grid grid-cols-3 gap-1.5 border rounded-md p-2 bg-muted/20">
        {[...serviceTypes, '__custom__'].map(t => (
          <label key={t} className="flex items-center gap-2 text-sm cursor-pointer hover:text-foreground">
            <input
              type="radio"
              name="catalog-service-type"
              className="rounded"
              checked={t === '__custom__' ? value === '__custom__' : value === t}
              onChange={() => onSelect(t === '__custom__' ? '__custom__' : t)}
            />
            {t === '__custom__' ? 'Other (custom)' : t}
          </label>
        ))}
      </div>
      {value === '__custom__' && (
        <Input className="mt-1.5" value={customValue || ''} onChange={e => onCustomChange(e.target.value)} placeholder="e.g. Plumbing" />
      )}
    </div>
  );
});

export const RenovationTypeGrid = memo(function RenovationTypeGrid({ value, onSelect }) {
  return (
    <div className="col-span-2">
      <Label className="text-xs text-muted-foreground mb-1 block">Renovation Type</Label>
      <div className="grid grid-cols-2 gap-1.5 border rounded-md p-2 bg-muted/20">
        {RENOVATION_TYPES.map(t => (
          <label key={t} className="flex items-center gap-2 text-sm cursor-pointer hover:text-foreground">
            <input
              type="radio"
              name="catalog-reno-type"
              className="rounded"
              checked={(value || []).includes(t)}
              onChange={() => onSelect([t])}
            />
            {t}
          </label>
        ))}
      </div>
    </div>
  );
});

export const RegionsGrid = memo(function RegionsGrid({ value, onToggle, editing }) {
  return (
    <div className="col-span-2">
      <Label className="text-xs text-muted-foreground mb-1 block">
        Regions <span className="text-primary font-normal">(select one or more{editing ? ' — changes apply to all selected' : ''})</span>
      </Label>
      <div className="flex gap-3 flex-wrap border rounded-md p-2 bg-muted/20">
        {ALL_REGIONS.map(r => (
          <label key={r} className="flex items-center gap-2 text-sm cursor-pointer hover:text-foreground">
            <input
              type="checkbox"
              className="rounded"
              checked={(value || []).includes(r)}
              onChange={() => onToggle(r)}
            />
            {r}
          </label>
        ))}
      </div>
      {!editing && (value || []).length > 0 && (
        <p className="text-xs text-muted-foreground mt-1">{(value || []).length} selected</p>
      )}
    </div>
  );
});