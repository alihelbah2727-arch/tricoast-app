import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AlertTriangle, Loader2, Search } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { useCatalogSearch } from '@/hooks/useCatalogSearch';
import { useCatalogUsage } from '@/hooks/useCatalogUsage';
import {
  buildLineFromCatalog,
  catalogKey,
  catalogKeys,
  existingCatalogKeys,
  findDuplicateLine,
  isCompatibleRenovation,
  sortSectionsByConstructionOrder,
} from '@/lib/catalogMatching';
import { adjustedUnitPrice } from '@/lib/quoteUtils';
import { isFrenchQuote } from '@/lib/catalogFrench';
import { useLanguage } from '@/lib/LanguageContext';
import { labelFr } from '@/lib/i18n/labelTable';
import CatalogRow from '@/components/quote/catalog/CatalogRow';
import CatalogServiceFilter from '@/components/quote/catalog/CatalogServiceFilter';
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
  const { isFrench } = useLanguage();
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [service, setService] = useState('all');
  const [selection, setSelection] = useState(new Map());
  const [activeIndex, setActiveIndex] = useState(-1);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');
  const [duplicates, setDuplicates] = useState(null);
  const searchRef = useRef(null);
  const listRef = useRef(null);

  const hasReno = !!renovationType;
  // A Quebec quote browses its catalog in French: rows read the reviewed French
  // wording and the lines they add carry the French descriptions. A Quebec-region
  // user working in the French interface browses in French too, whatever the
  // quote's own region — but then only the wording shown changes, so the lines
  // added keep the quote's own language.
  const docFrench = isFrenchQuote({ region });
  const french = docFrench || isFrench;
  // The panel speaks the quote's language: a Quebec quote browses in French.
  const tx = (en, fr) => (french ? fr : en);

  // Opening the panel starts clean and puts the cursor in the search box; a
  // renovation-type change wipes pending selections, quantities and filters so
  // nothing picked for the previous type can be added.
  useEffect(() => {
    if (!open) return;
    setTab('all');
    setSearch('');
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

  // Filter chips read the section's French title on a Quebec quote; the chip
  // value stays the stored English title so the row filter keeps matching.
  const serviceLabels = useMemo(() => {
    if (!french) return {};
    const map = {};
    rows.forEach((row) => {
      const en = sectionOf(row);
      const fr = String(row.title_fr || '').trim();
      if (en && fr && !map[en]) map[en] = fr;
    });
    return map;
  }, [rows, french]);

  const visibleRows = useMemo(
    () => (service === 'all' ? rows : rows.filter((row) => sectionOf(row) === service)),
    [rows, service],
  );

  // A search change can leave the chosen service with nothing left to show; drop
  // back to all services instead of an empty list.
  useEffect(() => {
    if (service !== 'all' && !serviceOptions.includes(service)) setService('all');
  }, [service, serviceOptions]);

  useEffect(() => {
    setActiveIndex(-1);
  }, [tab, search, service]);

  // Everything the quote already carries, by service number or by name+section,
  // including lines already assigned to trade scopes.
  const existingKeys = useMemo(() => existingCatalogKeys(existingLines), [existingLines]);

  const isOnQuote = (row) => catalogKeys(row).some((key) => existingKeys.has(key));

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
    const newLines = [];
    const increments = [];
    const usedServices = [];

    selected.forEach(({ service, quantity }) => {
      // Revalidate at the moment of adding — a stale page or a stored favorite
      // must never let another renovation type into the quote.
      if (!isCompatibleRenovation(service.renovation_type, renovationType)) return;
      if (isOnQuote(service)) {
        if (mode === 'skip') return;
        const existing = findDuplicateLine(existingLines, service);
        if (existing) {
          increments.push({ key: String(existing._key ?? existing.id ?? ''), quantity, line_item_name: existing.line_item_name });
          usedServices.push(service);
          return;
        }
      }
      newLines.push(buildLineFromCatalog(service, { quantity, adjustmentPct, quoteId, french: docFrench }));
      usedServices.push(service);
    });

    if (newLines.length === 0 && increments.length === 0) {
      setDuplicates(null);
      toast.info(tx('Nothing to add — every selected item was skipped.', 'Rien à ajouter — tous les articles sélectionnés ont été ignorés.'));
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
      if (newLines.length) {
        parts.push(tx(
          `${newLines.length} item${newLines.length === 1 ? '' : 's'} added`,
          `${newLines.length} article${newLines.length === 1 ? '' : 's'} ajouté${newLines.length === 1 ? '' : 's'}`,
        ));
      }
      if (increments.length) {
        parts.push(tx(
          `${increments.length} quantity updated`,
          `${increments.length} quantité${increments.length === 1 ? '' : 's'} mise${increments.length === 1 ? '' : 's'} à jour`,
        ));
      }
      toast.success(parts.join(' · '));
    } catch (err) {
      setAddError(err?.message || tx(
        'Those items could not be added. Your selection is still here — try again.',
        'Ces articles n’ont pas pu être ajoutés. Votre sélection est conservée — réessayez.',
      ));
    } finally {
      setAdding(false);
    }
  };

  const handleAddClick = () => {
    if (adding || selected.length === 0) return;
    const dupes = selected
      .filter(({ service }) => isOnQuote(service))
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
      {/* The catalog is opened from inside the AFS drawers (z-60) and their confirm
          cards (z-70), so it must paint above them — otherwise it opens behind the
          panel it was launched from. Its own backdrop is lifted with it. */}
      <DialogContent
        className="z-[80] flex h-[90dvh] w-[min(920px,96vw)] max-w-[920px] flex-col gap-0 overflow-hidden p-0 sm:rounded-xl"
        overlayClassName="z-[80]"
      >
        <DialogHeader className="space-y-1 border-b px-4 py-3 text-left">
          <DialogTitle className="text-base">{tx('Service Catalog', 'Catalogue de services')}</DialogTitle>
          <DialogDescription className="text-xs">
            {hasReno
              ? tx(
                  `Showing items for ${renovationType}. Select several items, set quantities, then add them together.`,
                  `Articles pour ${labelFr(renovationType)}. Sélectionnez plusieurs articles, indiquez les quantités, puis ajoutez-les ensemble.`,
                )
              : tx(NO_RENO_MESSAGE, 'Sélectionnez un type de rénovation pour voir les articles disponibles.')}
          </DialogDescription>
        </DialogHeader>

        {readOnly && (
          <div className="flex items-center gap-2 border-b bg-muted/40 px-4 py-2 text-xs text-muted-foreground">
            <AlertTriangle className="h-3.5 w-3.5" />
            {tx(
              'This quote is sold and locked — items can be reviewed but not added.',
              'Cette soumission est vendue et verrouillée — les articles peuvent être consultés mais non ajoutés.',
            )}
          </div>
        )}

        {incompatibleLines.length > 0 && !readOnly && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-amber-50 px-4 py-2 text-xs text-amber-900">
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5" />
              {tx(
                `${incompatibleLines.length} existing line${incompatibleLines.length === 1 ? ' does' : 's do'} not belong to ${renovationType}.`,
                `${incompatibleLines.length} ligne${incompatibleLines.length === 1 ? ' existante n’appartient' : 's existantes n’appartiennent'} pas à ${labelFr(renovationType)}.`,
              )}
            </span>
            {onRemoveIncompatible && (
              <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={removeIncompatible}>
                {tx('Remove them', 'Les retirer')}
              </Button>
            )}
          </div>
        )}

        {!hasReno ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
            <AlertTriangle className="h-6 w-6 text-muted-foreground" />
            <p className="text-sm font-medium">
              {tx(NO_RENO_MESSAGE, 'Sélectionnez un type de rénovation pour voir les articles disponibles.')}
            </p>
            <p className="max-w-sm text-xs text-muted-foreground">
              {tx(
                "The catalog is scoped to the quote's renovation type. Set the renovation type on the quote, then reopen the catalog.",
                'Le catalogue dépend du type de rénovation de la soumission. Indiquez le type de rénovation, puis rouvrez le catalogue.',
              )}
            </p>
          </div>
        ) : (
          <>
            <Tabs value={tab} onValueChange={setTab} className="border-b px-3 pt-2">
              <TabsList className="h-8">
                <TabsTrigger value="all" className="text-xs">{tx('All Items', 'Tous les articles')}</TabsTrigger>
                <TabsTrigger value="favorites" className="text-xs">
                  {tx('Favorites', 'Favoris')}{favorites.length ? ` (${favorites.length})` : ''}
                </TabsTrigger>
                <TabsTrigger value="recent" className="text-xs">
                  {tx('Recently Used', 'Utilisés récemment')}{recent.length ? ` (${recent.length})` : ''}
                </TabsTrigger>
              </TabsList>
            </Tabs>

            <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  ref={searchRef}
                  className="h-9 pl-9 text-sm"
                  placeholder={tx('Search by name, description or service #…', 'Rechercher par nom, description ou no de service…')}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  aria-label={tx('Search the service catalog', 'Rechercher dans le catalogue de services')}
                />
              </div>
            </div>

            <div ref={listRef} role="listbox" aria-multiselectable="true" className="min-h-0 flex-1 overflow-y-auto">
              <CatalogServiceFilter
                services={serviceOptions}
                labels={serviceLabels}
                allLabel={tx('All services', 'Tous les services')}
                value={service}
                onChange={setService}
                disabled={readOnly}
              />

              {tab === 'all' && isLoading ? (
                <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> {tx('Loading catalog…', 'Chargement du catalogue…')}
                </div>
              ) : visibleRows.length === 0 ? (
                <div className="px-6 py-10 text-center text-sm text-muted-foreground">
                  {tab === 'favorites'
                    ? tx(
                        'No favorites for this renovation type yet. Star an item to keep it here.',
                        'Aucun favori pour ce type de rénovation. Ajoutez une étoile à un article pour le garder ici.',
                      )
                    : tab === 'recent'
                      ? tx(
                          'Nothing used yet for this renovation type. Items you add will show up here.',
                          'Rien d’utilisé pour ce type de rénovation. Les articles que vous ajoutez apparaîtront ici.',
                        )
                      : searchError
                        ? tx(
                            'The catalog could not be loaded. Close and reopen the panel to try again.',
                            'Le catalogue n’a pas pu être chargé. Fermez et rouvrez le panneau pour réessayer.',
                          )
                        : tx('No items match those filters.', 'Aucun article ne correspond à ces filtres.')}
                </div>
              ) : (
                visibleRows.map((row, index) => {
                  const key = catalogKey(row);
                  return (
                    <CatalogRow
                      key={row.id || key}
                      service={row}
                      french={french}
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
                    {tx('Load more items', 'Charger plus d’articles')}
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
              french={french}
              onAdd={handleAddClick}
              onClear={() => setSelection(new Map())}
            />
          </>
        )}

        <CatalogDuplicatePrompt
          open={!!duplicates}
          duplicates={duplicates || []}
          busy={adding}
          french={french}
          onCancel={() => setDuplicates(null)}
          onConfirm={(mode) => commitAdd(mode)}
        />
      </DialogContent>
    </Dialog>
  );
}