import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AlertTriangle, Loader2, Search } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { useCatalogSearch } from '@/hooks/useCatalogSearch';
import { useCatalogUsage } from '@/hooks/useCatalogUsage';
import {
  TRADES,
  buildLineFromCatalog,
  catalogKey,
  findDuplicateLine,
  isCompatibleRenovation,
  sortSectionsByConstructionOrder,
} from '@/lib/catalogMatching';
import { adjustedUnitPrice } from '@/lib/quoteUtils';
import CatalogRow from '@/components/quote/catalog/CatalogRow';
import CatalogSelectionBar from '@/components/quote/catalog/CatalogSelectionBar';
import CatalogDuplicatePrompt from '@/components/quote/catalog/CatalogDuplicatePrompt';

const NO_RENO_MESSAGE = 'Select a renovation type to view available items.';

/** The catalog service section a row belongs to (its title). */
const sectionOf = (row) => String(row?.title || row?.service_type || '').trim();

/**
 * The Quote Builder catalog (the old read-only "View Catalog"): now scoped to
 * the quote's renovation type, with multi-select add, per-user favorites and
 * recently used items, duplicate protection and keyboard entry.
 */
export default function CatalogPanel({
  open,
  onOpenChange,
  renovationType,
  region,
  quoteId = '',
  existingLines = [],
  incompatibleLines = [],
  readOnly = false,
  hidePrices = false,
  adjustmentPct = 0,
  onAdd,
  onRemoveIncompatible,
}) {
  const { user } = useAuth();
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [trade, setTrade] = useState('all');
  const [service, setService] = useState('all');
  const [selection, setSelection] = useState(new Map());
  const [activeIndex, setActiveIndex] = useState(-1);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');
  const [duplicates, setDuplicates] = useState(null);
  const searchRef = useRef(null);
  const listRef = useRef(null);

  const hasReno = !!renovationType;

  // Opening the panel starts clean and puts the cursor in the search box; a
  // renovation-type change wipes pending selections, quantities and filters so
  // nothing picked for the previous type can be added.
  useEffect(() => {
    if (!open) return;
    setTab('all');
    setSearch('');
    setTrade('all');
    setService('all');
    setSelection(new Map());
    setActiveIndex(-1);
    setAddError('');
    setDuplicates(null);
    const timer = setTimeout(() => searchRef.current?.focus(), 60);
    return () => clearTimeout(timer);
  }, [open, renovationType]);

  const {
    items,
    isLoading,
    hasMore,
    loadMore,
    isLoadingMore,
    error: searchError,
  } = useCatalogSearch({
    renovationType,
    region,
    search,
    trade: trade === 'all' ? '' : trade,
    enabled: open && hasReno && tab === 'all',
  });

  const { favorites, recent, isFavorite, toggleFavorite, recordUsage } = useCatalogUsage({
    userEmail: user?.email,
    renovationType,
    region,
    enabled: open && hasReno,
  });

  const rows = useMemo(() => {
    const list = tab === 'favorites' ? favorites : tab === 'recent' ? recent : items;
    return list.filter((row) => isCompatibleRenovation(row.renovation_type, renovationType));
  }, [tab, favorites, recent, items, renovationType]);

  // The service filter narrows the visible list in place: every option comes
  // from the rows already loaded for this renovation type, in build sequence,
  // so it can never offer a service the quote cannot use.
  const serviceOptions = useMemo(
    () => sortSectionsByConstructionOrder([...new Set(rows.map(sectionOf).filter(Boolean))]),
    [rows],
  );

  const visibleRows = useMemo(
    () => (service === 'all' ? rows : rows.filter((row) => sectionOf(row) === service)),
    [rows, service],
  );

  // A search or trade change can leave the chosen service with nothing left to
  // show; drop back to all services instead of an empty list.
  useEffect(() => {
    if (service !== 'all' && !serviceOptions.includes(service)) setService('all');
  }, [service, serviceOptions]);

  useEffect(() => {
    setActiveIndex(-1);
  }, [tab, trade, search, service]);

  const existingKeys = useMemo(() => {
    const set = new Set();
    existingLines.forEach((line) => {
      if (Array.isArray(line?.assigned_scopes) && line.assigned_scopes.length > 0) return;
      const key = catalogKey(line);
      if (key) set.add(key);
    });
    return set;
  }, [existingLines]);

  const toggleSelect = (service) => {
    if (readOnly || !hasReno) return;
    const key = catalogKey(service);
    if (!key) return;
    setSelection((prev) => {
      const next = new Map(prev);
      if (next.has(key)) next.delete(key);
      else next.set(key, { service, quantity: 1 });
      return next;
    });
  };

  const setQuantity = (service, raw) => {
    const key = catalogKey(service);
    if (!key) return;
    const quantity = Math.max(1, Math.floor(Number(raw) || 1));
    setSelection((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Map(prev);
      next.set(key, { ...next.get(key), quantity });
      return next;
    });
  };

  const selected = useMemo(() => [...selection.values()], [selection]);
  const selectedTotal = useMemo(
    () =>
      selected.reduce(
        (sum, { service, quantity }) =>
          sum + adjustedUnitPrice(service.unit_price || 0, adjustmentPct, service.renovation_type) * quantity,
        0,
      ),
    [selected, adjustmentPct],
  );

  const moveActive = (delta) => {
    if (visibleRows.length === 0) return;
    setActiveIndex((prev) => {
      const next = Math.min(visibleRows.length - 1, Math.max(0, (prev < 0 ? -1 : prev) + delta));
      const node = listRef.current?.querySelector(`[data-row-index="${next}"]`);
      node?.scrollIntoView({ block: 'nearest' });
      return next;
    });
  };

  const handleSearchKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveActive(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveActive(-1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const row = visibleRows[activeIndex];
      if (row) toggleSelect(row);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onOpenChange(false);
    }
  };

  const commitAdd = async (mode) => {
    if (adding || selected.length === 0) return;
    const duplicateKeys = new Set((duplicates || []).map((dup) => dup.key));
    const newLines = [];
    const increments = [];
    const usedServices = [];

    selected.forEach(({ service, quantity }) => {
      // Revalidate at the moment of adding — a stale page or a stored favorite
      // must never let another renovation type into the quote.
      if (!isCompatibleRenovation(service.renovation_type, renovationType)) return;
      const key = catalogKey(service);
      if (duplicateKeys.has(key)) {
        if (mode === 'skip') return;
        const existing = findDuplicateLine(existingLines, service);
        if (existing) {
          increments.push({ key: String(existing._key ?? existing.id ?? ''), quantity, line_item_name: existing.line_item_name });
          usedServices.push(service);
          return;
        }
      }
      newLines.push(buildLineFromCatalog(service, { quantity, adjustmentPct, quoteId }));
      usedServices.push(service);
    });

    if (newLines.length === 0 && increments.length === 0) {
      setDuplicates(null);
      toast.info('Nothing to add — every selected item was skipped.');
      return;
    }

    setAdding(true);
    setAddError('');
    try {
      await onAdd({ newLines, increments });
      await recordUsage(usedServices);
      setSelection(new Map());
      setDuplicates(null);
      const parts = [];
      if (newLines.length) parts.push(`${newLines.length} item${newLines.length === 1 ? '' : 's'} added`);
      if (increments.length) parts.push(`${increments.length} quantity updated`);
      toast.success(parts.join(' · '));
    } catch (err) {
      setAddError(err?.message || 'Those items could not be added. Your selection is still here — try again.');
    } finally {
      setAdding(false);
    }
  };

  const handleAddClick = () => {
    if (adding || selected.length === 0) return;
    const dupes = selected
      .filter(({ service }) => existingKeys.has(catalogKey(service)))
      .map(({ service, quantity }) => ({ key: catalogKey(service), service, quantity }));
    if (dupes.length > 0) {
      setDuplicates(dupes);
      return;
    }
    commitAdd('increase');
  };

  const removeIncompatible = () => {
    if (!onRemoveIncompatible) return;
    onRemoveIncompatible(incompatibleLines);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[90dvh] w-[min(920px,96vw)] max-w-[920px] flex-col gap-0 overflow-hidden p-0 sm:rounded-xl">
        <DialogHeader className="space-y-1 border-b px-4 py-3 text-left">
          <DialogTitle className="text-base">Service Catalog</DialogTitle>
          <DialogDescription className="text-xs">
            {hasReno
              ? `Showing items for ${renovationType}. Select several items, set quantities, then add them together.`
              : NO_RENO_MESSAGE}
          </DialogDescription>
        </DialogHeader>

        {readOnly && (
          <div className="flex items-center gap-2 border-b bg-muted/40 px-4 py-2 text-xs text-muted-foreground">
            <AlertTriangle className="h-3.5 w-3.5" />
            This quote is sold and locked — items can be reviewed but not added.
          </div>
        )}

        {incompatibleLines.length > 0 && !readOnly && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-amber-50 px-4 py-2 text-xs text-amber-900">
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5" />
              {incompatibleLines.length} existing line{incompatibleLines.length === 1 ? '' : 's'} do not belong to {renovationType}.
            </span>
            {onRemoveIncompatible && (
              <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={removeIncompatible}>
                Remove them
              </Button>
            )}
          </div>
        )}

        {!hasReno ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
            <AlertTriangle className="h-6 w-6 text-muted-foreground" />
            <p className="text-sm font-medium">{NO_RENO_MESSAGE}</p>
            <p className="max-w-sm text-xs text-muted-foreground">
              The catalog is scoped to the quote's renovation type. Set the renovation type on the quote, then reopen the catalog.
            </p>
          </div>
        ) : (
          <>
            <Tabs value={tab} onValueChange={setTab} className="border-b px-3 pt-2">
              <TabsList className="h-8">
                <TabsTrigger value="all" className="text-xs">All Items</TabsTrigger>
                <TabsTrigger value="favorites" className="text-xs">Favorites{favorites.length ? ` (${favorites.length})` : ''}</TabsTrigger>
                <TabsTrigger value="recent" className="text-xs">Recently Used{recent.length ? ` (${recent.length})` : ''}</TabsTrigger>
              </TabsList>
            </Tabs>

            <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  ref={searchRef}
                  className="h-9 pl-9 text-sm"
                  placeholder="Search by name, description or service #…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  aria-label="Search the service catalog"
                />
              </div>
              <Select value={service} onValueChange={setService}>
                <SelectTrigger className="h-9 w-[190px] text-xs" aria-label="Service filter">
                  <SelectValue placeholder="All services" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All services</SelectItem>
                  {serviceOptions.map((name) => (
                    <SelectItem key={name} value={name}>{name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={trade} onValueChange={setTrade} disabled={tab !== 'all'}>
                <SelectTrigger className="h-9 w-[150px] text-xs" aria-label="Trade filter">
                  <SelectValue placeholder="All trades" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All trades</SelectItem>
                  {TRADES.map((t) => (
                    <SelectItem key={t} value={t}>{t}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div ref={listRef} role="listbox" aria-multiselectable="true" className="min-h-0 flex-1 overflow-y-auto">
              {tab === 'all' && isLoading ? (
                <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading catalog…
                </div>
              ) : visibleRows.length === 0 ? (
                <div className="px-6 py-10 text-center text-sm text-muted-foreground">
                  {tab === 'favorites'
                    ? 'No favorites for this renovation type yet. Star an item to keep it here.'
                    : tab === 'recent'
                      ? 'Nothing used yet for this renovation type. Items you add will show up here.'
                      : searchError
                        ? 'The catalog could not be loaded. Close and reopen the panel to try again.'
                        : 'No items match those filters.'}
                </div>
              ) : (
                visibleRows.map((row, index) => {
                  const key = catalogKey(row);
                  return (
                    <CatalogRow
                      key={row.id || key}
                      service={row}
                      index={index}
                      selected={selection.has(key)}
                      quantity={selection.get(key)?.quantity || 1}
                      favorite={isFavorite(row)}
                      active={index === activeIndex}
                      inQuote={existingKeys.has(key)}
                      readOnly={readOnly}
                      hidePrices={hidePrices}
                      adjustmentPct={adjustmentPct}
                      onToggleSelect={toggleSelect}
                      onQuantity={setQuantity}
                      onToggleFavorite={toggleFavorite}
                      onActivate={setActiveIndex}
                    />
                  );
                })
              )}

              {tab === 'all' && hasMore && (
                <div className="p-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full text-xs"
                    onClick={() => loadMore()}
                    disabled={isLoadingMore}
                  >
                    {isLoadingMore ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
                    Load more items
                  </Button>
                </div>
              )}
            </div>

            {addError && (
              <div className="border-t bg-destructive/10 px-4 py-2 text-xs text-destructive">{addError}</div>
            )}

            <CatalogSelectionBar
              count={selected.length}
              total={selectedTotal}
              hidePrices={hidePrices}
              adding={adding}
              disabled={readOnly}
              onAdd={handleAddClick}
              onClear={() => setSelection(new Map())}
            />
          </>
        )}

        <CatalogDuplicatePrompt
          open={!!duplicates}
          duplicates={duplicates || []}
          busy={adding}
          onCancel={() => setDuplicates(null)}
          onConfirm={(mode) => commitAdd(mode)}
        />
      </DialogContent>
    </Dialog>
  );
}