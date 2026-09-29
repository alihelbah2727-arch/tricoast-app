import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Search, CheckSquare, Plus, AlertTriangle } from 'lucide-react';
import { regionMatches } from '@/lib/regionUtils';
import { CONSTRUCTION_ORDER } from '@/lib/quoteUtils';
import { toast } from 'sonner';

/**
 * Multi-select picker for adding several catalog service line items to a quote at once.
 * Mirrors the single-item selection logic in ServiceLines (price adjustment, scope labour
 * prices, dependency auto-add for Electrical permits) but lets the user check many items
 * and add them in one action.
 */
export default function BulkAddServiceItemsDialog({
  open,
  onOpenChange,
  catalog,
  dependencies = [],
  salesRepPriceAdjustment = 0,
  region,
  effectiveReno,
  availableServiceTypes = [],
  existingItems = [],
  onAdd,
}) {
  const [serviceType, setServiceType] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(new Set()); // catalog item ids
  const listRef = useRef(null);

  // Deduplicate the catalog for the current renovation type so every unique
  // line item appears once. We keep the quote's region's version when it
  // exists, and fall back to another region's version otherwise — this way
  // items that simply aren't sold in the quote's region (e.g. "Flooring" on a
  // Full Kitchen Ontario quote, which only exists for NS/Victoria) still show
  // up instead of disappearing, matching what the single-add catalog browser
  // shows, without surfacing 4 regional copies of the same line item.
  const dedupedCatalog = useMemo(() => {
    const byLine = new Map();
    catalog.forEach(c => {
      if (!c.line_item) return;
      const matchReno = !c.renovation_type || c.renovation_type === 'All' || !effectiveReno || c.renovation_type === effectiveReno;
      if (!matchReno) return;
      const existing = byLine.get(c.line_item);
      if (!existing) {
        byLine.set(c.line_item, c);
      } else if (regionMatches(c.region, region) && !regionMatches(existing.region, region)) {
        byLine.set(c.line_item, c);
      }
    });
    return [...byLine.values()];
  }, [catalog, effectiveReno, region]);

  // Reset state whenever the dialog opens fresh — pre-select every catalog
  // item for the current renovation type so the user can just review + add.
  useEffect(() => {
    if (open) {
      setServiceType('');
      setSearch('');
      setSelected(new Set(dedupedCatalog.map(c => c.id)));
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = useMemo(() => {
    return dedupedCatalog.filter(c => {
      const matchType = !serviceType || c.service_type === serviceType;
      if (!matchType) return false;
      if (!search) return true;
      const s = search.toLowerCase();
      return (c.line_item || '').toLowerCase().includes(s)
        || (c.description || '').toLowerCase().includes(s)
        || (c.service_number?.toString() || '').includes(s);
    });
  }, [dedupedCatalog, serviceType, search]);

  // Group filtered items by service_type, ordered by construction sequence
  const grouped = useMemo(() => {
    const groups = new Map();
    filtered.forEach(c => {
      const st = c.service_type || 'Other';
      if (!groups.has(st)) groups.set(st, []);
      groups.get(st).push(c);
    });
    const order = [...CONSTRUCTION_ORDER, 'Other'];
    return [...groups.entries()].sort((a, b) => {
      const ai = order.indexOf(a[0]);
      const bi = order.indexOf(b[0]);
      return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
    });
  }, [filtered]);

  const allChecked = filtered.length > 0 && filtered.every(c => selected.has(c.id));

  const toggleAll = () => {
    setSelected(prev => {
      const next = new Set(prev);
      if (allChecked) {
        filtered.forEach(c => next.delete(c.id));
      } else {
        filtered.forEach(c => next.add(c.id));
      }
      return next;
    });
  };

  const toggleOne = (id) => {
    setSelected(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const buildRow = (catalogItem) => {
    const basePrice = catalogItem.unit_price ?? 0;
    const computedPrice = basePrice * (1 + salesRepPriceAdjustment / 100);
    const autoCategory = catalogItem.service_type || 'Custom';
    return {
      _key: `${catalogItem.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      category: autoCategory,
      service_type: catalogItem.service_type || '',
      line_item_name: catalogItem.line_item || '',
      description: catalogItem.description || '',
      labour_description: catalogItem.labour_description || '',
      plumbing_description: catalogItem.plumbing_description || '',
      electrical_description: catalogItem.electrical_description || '',
      hvac_description: catalogItem.hvac_description || '',
      quantity: 1,
      unit_price: computedPrice,
      total_price: computedPrice,
      is_custom: false,
      is_optional: false,
      approval_status: 'N/A',
      sort_order: CONSTRUCTION_ORDER.indexOf(autoCategory) + 1,
      service_number: catalogItem.service_number ? String(catalogItem.service_number) : '',
      quote_id: '',
      scope_labour_prices: {
        Labour: catalogItem.labour || 0,
        Plumbing: catalogItem.plumbing || 0,
        Electrical: catalogItem.electrical || 0,
        HVAC: catalogItem.hvac || 0,
      },
    };
  };

  const handleAdd = () => {
    const chosen = catalog.filter(c => selected.has(c.id));
    if (chosen.length === 0) return;

    // Existing service numbers / line item names already on the quote
    const existingNums = new Set(existingItems.map(s => String(s.service_number)).filter(Boolean));
    const existingNames = new Set(existingItems.map(s => s.line_item_name).filter(Boolean));

    const rows = [];
    const addedPermitNums = new Set();
    const skipped = [];

    const isAlreadyOnQuote = (ci) =>
      (ci.service_number && existingNums.has(String(ci.service_number))) ||
      existingNames.has(ci.line_item);

    chosen.forEach(ci => {
      if (isAlreadyOnQuote(ci)) return; // don't duplicate

      // Dependency check (mirrors single-add behaviour)
      const selectedServiceNum = ci.service_number ? String(ci.service_number) : '';
      const dep = selectedServiceNum ? dependencies.find(d => String(d.service_number) === selectedServiceNum) : null;
      if (dep && dep.depends_on_service_number) {
        const permitServiceNum = String(dep.depends_on_service_number);
        const permitAlreadyOnQuote =
          existingNums.has(permitServiceNum) ||
          existingItems.some(s => s.line_item_name === (catalog.find(c => String(c.service_number) === permitServiceNum)?.line_item));
        const permitInBatch = addedPermitNums.has(permitServiceNum) || rows.some(r => String(r.service_number) === permitServiceNum);
        if (!permitAlreadyOnQuote && !permitInBatch) {
          const permitCatalogItem = catalog.find(c => String(c.service_number) === permitServiceNum);
          if (permitCatalogItem) {
            if (permitCatalogItem.service_type === 'Electrical') {
              rows.push(buildRow(permitCatalogItem));
              addedPermitNums.add(permitServiceNum);
              toast.info(`"${permitCatalogItem.line_item}" added automatically.`);
            } else {
              // Non-Electrical dependency: block this item, user must add the parent first
              skipped.push(`${ci.line_item} (requires "${permitCatalogItem.line_item}")`);
              return;
            }
          }
        }
      }

      rows.push(buildRow(ci));
    });

    if (rows.length > 0) {
      onAdd(rows);
      toast.success(`Added ${rows.length} service line item${rows.length === 1 ? '' : 's'}.`);
    }
    if (skipped.length > 0) {
      toast.warning(`Skipped ${skipped.length} item${skipped.length === 1 ? '' : 's'} — add the required parent first:\n${skipped.join('\n')}`);
    }

    onOpenChange(false);
  };

  const selectedCount = selected.size;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CheckSquare className="w-4 h-4 text-primary" /> Bulk Add Service Line Items
          </DialogTitle>
          <p className="text-xs text-muted-foreground">
            Check multiple items and add them all at once. Required Electrical permits are added automatically.
          </p>
        </DialogHeader>

        <div className="flex gap-2 flex-wrap">
          <Input
            placeholder="Search items..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="h-8 text-sm flex-1 min-w-40"
          />
          <select
            className="text-xs border border-input rounded-md px-2 py-1 bg-transparent focus:outline-none h-8"
            value={serviceType}
            onChange={e => setServiceType(e.target.value)}
          >
            <option value="">All services</option>
            {availableServiceTypes.filter(t => t !== 'Custom').map(t => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between text-xs text-muted-foreground px-1 pb-1 border-b">
          <label className="flex items-center gap-1.5 cursor-pointer font-medium">
            <Checkbox checked={allChecked} onCheckedChange={toggleAll} />
            {allChecked ? 'Deselect all' : 'Select all'} ({filtered.length})
          </label>
          <span>{selectedCount} selected</span>
        </div>

        <div ref={listRef} className="overflow-y-auto flex-1 space-y-3 mt-1 pr-1">
          {filtered.length === 0 ? (
            <div className="text-center py-8 text-sm text-muted-foreground">No items found</div>
          ) : (
            grouped.map(([serviceType, items]) => {
              const groupChecked = items.length > 0 && items.every(c => selected.has(c.id));
              const toggleGroup = () => setSelected(prev => {
                const next = new Set(prev);
                if (groupChecked) items.forEach(c => next.delete(c.id));
                else items.forEach(c => next.add(c.id));
                return next;
              });
              return (
                <div key={serviceType}>
                  <div className="sticky top-0 z-10 flex items-center justify-between bg-muted/70 backdrop-blur px-2 py-1.5 rounded-t-md border-b text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <Checkbox checked={groupChecked} onCheckedChange={toggleGroup} />
                      {serviceType}
                    </label>
                    <span className="text-[10px] font-medium normal-case tracking-normal">{items.length} item{items.length !== 1 ? 's' : ''}</span>
                  </div>
                  <div className="space-y-1 pt-1">
                    {items.map(c => {
                      const checked = selected.has(c.id);
                      const alreadyAdded = existingItems.some(s =>
                        (c.service_number && String(s.service_number) === String(c.service_number)) ||
                        s.line_item_name === c.line_item
                      );
                      const dep = c.service_number ? dependencies.find(d => String(d.service_number) === String(c.service_number)) : null;
                      const permitName = dep ? (catalog.find(cc => String(cc.service_number) === String(dep.depends_on_service_number))?.line_item) : null;
                      return (
                        <label
                          key={c.id}
                          className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-sm transition-colors cursor-pointer ${
                            alreadyAdded ? 'bg-muted/40 border-border opacity-60' :
                            checked ? 'bg-primary/5 border-primary/40' : 'bg-white border-border hover:bg-muted/30'
                          }`}
                        >
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() => { if (!alreadyAdded) toggleOne(c.id); }}
                            disabled={alreadyAdded}
                          />
                          <div className="flex-1 min-w-0">
                            <div className="font-medium truncate flex items-center gap-1.5">
                              {c.line_item}
                              {dep && !alreadyAdded && (
                                <span className="inline-flex items-center gap-0.5 text-xs text-amber-700">
                                  <AlertTriangle className="w-3 h-3" /> needs "{permitName}"
                                </span>
                              )}
                            </div>
                            {c.description && <div className="text-xs text-muted-foreground truncate">{c.description}</div>}
                          </div>
                          <div className="flex items-center gap-2 shrink-0 ml-2">
                            {c.unit_price > 0 && <span className="text-xs font-semibold text-foreground">${c.unit_price.toFixed(2)}</span>}
                            {alreadyAdded && <span className="text-xs text-muted-foreground">Added</span>}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button size="sm" className="gap-1.5" disabled={selectedCount === 0} onClick={handleAdd}>
            <Plus className="w-4 h-4" />
            Add {selectedCount > 0 ? `${selectedCount} ` : ''}Item{selectedCount === 1 ? '' : 's'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}