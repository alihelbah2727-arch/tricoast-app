import React, { memo, useMemo } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { dedupeLabels } from '@/lib/dedupeLabels';
import { CONSTRUCTION_ORDER } from '@/lib/quoteUtils';

const RENOVATION_TYPES = ['3PC Bathroom','4 Piece Bathroom','Powder Room','Basement Bath New Build','Full Kitchen Renovation','Miscellaneous Fees','Tub to Shower Conversion','Tile Install'];
const ALL_REGIONS = ['Ontario','GTA','Ottawa','British Columbia','Vancouver - Mainland','Victoria','Kelowna','Alberta','Calgary','Edmonton','Red Deer','Quebec','Montreal','Quebec City'];

// Construction-order rank lookup. Matched case/whitespace-insensitively so both
// 'Add ons / custom finishes' and 'Add ons / Custom Finishes' resolve to the same
// rank. Unknown types fall to the end (999) and sort alphabetically among themselves.
const CONSTRUCTION_ORDER_LOWER = CONSTRUCTION_ORDER.map(s => String(s).toLowerCase().trim());
const constructionRank = (label) => {
  const idx = CONSTRUCTION_ORDER_LOWER.indexOf(String(label || '').toLowerCase().trim());
  return idx === -1 ? 999 : idx;
};

// Memoized selection grids for the Service Catalog add/edit form. Each grid
// only re-renders when its own value (or a stable callback) changes, so typing
// into text fields (line item, descriptions, prices) no longer re-renders the
// full Service Type / Renovation Type / Regions option lists.
// Service Type options grouped under their Renovation Type headings. Multi-select:
// each service type is a checkbox, so a single line item can be added under
// multiple services across multiple renovation types at once. Selecting a
// service auto-selects its renovation type so the combo is always valid.
export const ServiceTypeGroupedGrid = memo(function ServiceTypeGroupedGrid({
  renovationToServiceTypes,
  selectedTitles,
  selectedRenoTypes,
  onToggleService,
  customValue,
  onCustomChange,
  useCustom,
  onToggleCustom,
  lockedTitles = [],
}) {
  const allRenoTypes = useMemo(() => {
    const set = new Set(RENOVATION_TYPES);
    Object.keys(renovationToServiceTypes || {}).forEach(rt => set.add(rt));
    return [...set].sort((a, b) => {
      const ai = RENOVATION_TYPES.indexOf(a);
      const bi = RENOVATION_TYPES.indexOf(b);
      return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
    });
  }, [renovationToServiceTypes]);

  const titles = selectedTitles || [];
  const renoTypes = selectedRenoTypes || [];

  return (
    <div className="col-span-2">
      <Label className="text-xs text-muted-foreground mb-1 block">
        Service Type <span className="text-primary font-normal">(select one or more)</span>
      </Label>
      <div className="border rounded-md p-2 bg-muted/20 max-h-[280px] overflow-y-auto space-y-3">
        {allRenoTypes.map(rt => {
          const services = renovationToServiceTypes?.[rt] || [];
          const list = dedupeLabels(services).sort((a, b) => {
            const ra = constructionRank(a), rb = constructionRank(b);
            return ra !== rb ? ra - rb : String(a).localeCompare(String(b));
          });
          return (
            <div key={rt}>
              <div className="text-xs font-semibold px-1 text-foreground/80">{rt}</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 mt-1">
                {list.map(t => (
                  <label
                    key={t}
                    className={`flex items-center gap-2 text-sm ${lockedTitles.includes(t) ? 'opacity-70 cursor-default' : 'cursor-pointer hover:text-foreground'}`}
                    title={lockedTitles.includes(t) ? 'This item stays on this service' : undefined}
                  >
                    <input
                      type="checkbox"
                      className="rounded"
                      checked={titles.includes(t)}
                      disabled={lockedTitles.includes(t)}
                      onChange={() => onToggleService(t, rt)}
                    />
                    {t}
                  </label>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <label className="flex items-center gap-2 text-sm cursor-pointer hover:text-foreground mt-2">
        <input
          type="checkbox"
          className="rounded"
          checked={!!useCustom}
          onChange={e => onToggleCustom(e.target.checked)}
        />
        Other (custom)
      </label>
      {useCustom && (
        <Input className="mt-1.5" value={customValue || ''} onChange={e => onCustomChange(e.target.value)} placeholder="e.g. Plumbing" />
      )}
    </div>
  );
});

export const RenovationTypeGrid = memo(function RenovationTypeGrid({ value, onToggle }) {
  const selected = value || [];
  return (
    <div className="col-span-2">
      <Label className="text-xs text-muted-foreground mb-1 block">
        Renovation Type <span className="text-primary font-normal">(select one or more)</span>
      </Label>
      <div className="grid grid-cols-2 gap-1.5 border rounded-md p-2 bg-muted/20">
        {RENOVATION_TYPES.map(t => (
          <label key={t} className="flex items-center gap-2 text-sm cursor-pointer hover:text-foreground">
            <input
              type="checkbox"
              className="rounded"
              checked={selected.includes(t)}
              onChange={() => onToggle(t)}
            />
            {t}
          </label>
        ))}
      </div>
    </div>
  );
});

// Province groupings for quick multi-select. Clicking a group toggles every
// region in it (selecting all, or clearing if already fully selected), so a
// user can bulk-assign a whole province without ticking each box one by one.
const REGION_GROUPS = [
  { label: 'Ontario', regions: ['Ontario', 'GTA', 'Ottawa'] },
  { label: 'BC', regions: ['British Columbia', 'Vancouver - Mainland', 'Victoria', 'Kelowna'] },
  { label: 'Alberta', regions: ['Alberta', 'Calgary', 'Edmonton', 'Red Deer'] },
  { label: 'Quebec', regions: ['Quebec', 'Montreal', 'Quebec City'] },
];

export const RegionsGrid = memo(function RegionsGrid({ value, onToggle, onSetRegions, editing, lockedRegions = [] }) {
  const selected = value || [];

  const bulkToggle = (regions) => {
    if (!onSetRegions) return;
    const allSelected = regions.every(r => selected.includes(r));
    const next = allSelected
      ? selected.filter(r => !regions.includes(r))
      : [...new Set([...selected, ...regions])];
    // The row's own region always stays selected in edit mode.
    onSetRegions([...new Set([...lockedRegions, ...next])]);
  };

  return (
    <div className="col-span-2">
      <div className="flex items-center justify-between mb-1">
        <Label className="text-xs text-muted-foreground block">
          Regions <span className="text-primary font-normal">(select one or more{editing ? ' — extra regions get this item added' : ''})</span>
        </Label>
        <div className="flex gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => onSetRegions?.([...new Set([...lockedRegions, ...ALL_REGIONS])])}
            className="text-xs px-2 py-0.5 rounded border bg-background hover:bg-accent hover:text-accent-foreground"
          >
            Select All
          </button>
          {REGION_GROUPS.map(g => (
            <button
              key={g.label}
              type="button"
              onClick={() => bulkToggle(g.regions)}
              className={`text-xs px-2 py-0.5 rounded border hover:bg-accent hover:text-accent-foreground ${
                g.regions.every(r => selected.includes(r)) ? 'bg-primary/10 border-primary/40 text-primary' : 'bg-background'
              }`}
            >
              {g.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => onSetRegions?.([...lockedRegions])}
            disabled={selected.length === 0}
            className="text-xs px-2 py-0.5 rounded border bg-background hover:bg-accent hover:text-accent-foreground disabled:opacity-40"
          >
            Clear
          </button>
        </div>
      </div>
      <div className="flex gap-3 flex-wrap border rounded-md p-2 bg-muted/20">
        {ALL_REGIONS.map(r => (
          <label
            key={r}
            className={`flex items-center gap-2 text-sm ${lockedRegions.includes(r) ? 'opacity-70 cursor-default' : 'cursor-pointer hover:text-foreground'}`}
            title={lockedRegions.includes(r) ? 'This row stays in this region' : undefined}
          >
            <input
              type="checkbox"
              className="rounded"
              checked={selected.includes(r)}
              disabled={lockedRegions.includes(r)}
              onChange={() => onToggle(r)}
            />
            {r}
          </label>
        ))}
      </div>
      {!editing && selected.length > 0 && (
        <p className="text-xs text-muted-foreground mt-1">{selected.length} selected</p>
      )}
    </div>
  );
});