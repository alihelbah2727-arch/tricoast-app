import React from 'react';
import CatalogPanel from '@/components/quote/catalog/CatalogPanel';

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
}) {
  return (
    <CatalogPanel
      open={open}
      onOpenChange={onOpenChange}
      renovationType={quote.renovation_type}
      region={quote.region}
      quoteId={quote.id || ''}
      existingLines={serviceItems}
      incompatibleLines={catalog?.incompatibleLines || []}
      readOnly={isSold && !isAdmin}
      hidePrices={hidePrices}
      adjustmentPct={adjustmentPct}
      onAdd={catalog?.addFromCatalog}
      onRemoveIncompatible={catalog?.removeIncompatible}
    />
  );
}