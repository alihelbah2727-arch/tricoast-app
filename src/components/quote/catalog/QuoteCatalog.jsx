import React from 'react';
import CatalogPanel from '@/components/quote/catalog/CatalogPanel';
import CatalogErrorBoundary from '@/components/quote/catalog/CatalogErrorBoundary';

/**
 * Binds the catalog panel to the quote being edited: the quote's renovation
 * type and region scope everything shown, its existing lines drive duplicate
 * detection, and a sold/locked quote is read-only.
 */
export default function QuoteCatalog({
  open,
  onOpenChange,
  quote = {},
  serviceItems = [],
  hidePrices = false,
  isSold = false,
  isAdmin = false,
  adjustmentPct = 0,
  catalog,
  // The active renovation section: its own type filters the catalog and its own
  // lines drive duplicate detection, so a second renovation never inherits the
  // first one's scope.
  renovationType,
  existingLines,
  incompatibleLines,
  onAdd,
}) {
  return (
    <CatalogErrorBoundary resetKey={open} onClose={() => onOpenChange?.(false)}>
      <CatalogPanel
        open={open}
        onOpenChange={onOpenChange}
        renovationType={renovationType || quote.renovation_type}
        region={quote.region}
        quoteId={quote.id || ''}
        existingLines={existingLines || serviceItems}
        incompatibleLines={incompatibleLines ?? (catalog?.incompatibleLines || [])}
        readOnly={isSold && !isAdmin}
        hidePrices={hidePrices}
        adjustmentPct={adjustmentPct}
        onAdd={onAdd || catalog?.addFromCatalog}
        onRemoveIncompatible={catalog?.removeIncompatible}
      />
    </CatalogErrorBoundary>
  );
}