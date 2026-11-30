import React, { useEffect } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Search, Loader2, ExternalLink, Store, ArrowRight } from 'lucide-react';
import useHdProductSearch from '@/lib/useHdProductSearch';
import HdStockBadge from '@/components/quote/HdStockBadge';

/**
 * Dedicated Home Depot Canada search panel for the quote builder.
 * Kept deliberately separate from the materials catalog dropdown: the catalog
 * picker only lists saved materials, and this side panel is the one place that
 * searches homedepot.ca. Picking a product hands its name, SKU, price and
 * description back to the material line it was opened from.
 */
export default function HdMaterialPanel({ open, onOpenChange, onSelect }) {
  const hd = useHdProductSearch({ enabled: open });
  const query = hd.query.trim();
  const canSearch = query.length >= 2;

  // A fresh panel every time it opens — no stale results from the last row.
  useEffect(() => {
    if (!open) hd.reset();
  }, [open]);

  const pick = (product) => {
    onSelect?.(product);
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-lg">
        <SheetHeader className="border-b px-5 pb-3 pt-5">
          <SheetTitle className="flex items-center gap-2 text-base">
            <Store className="h-4 w-4 text-orange-600" />
            Search Home Depot materials
          </SheetTitle>
          <SheetDescription className="text-xs">
            Find a homedepot.ca product — its name, SKU, price and description fill the material line.
            {hd.region && <span className="mt-1 block font-medium text-foreground">Checking stock in {hd.region} stores.</span>}
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-2 border-b px-5 py-3">
          <div className="flex gap-2">
            <Input
              autoFocus
              value={hd.query}
              onChange={(e) => hd.setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (canSearch) hd.search(hd.query);
                }
              }}
              placeholder="Search homedepot.ca by name or SKU"
              className="h-9"
            />
            <Button
              type="button"
              className="h-9 shrink-0 gap-1.5 px-3"
              disabled={!canSearch || hd.loading}
              onClick={() => hd.search(hd.query)}
            >
              {hd.loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              Search
            </Button>
          </div>
          {canSearch && (
            <a
              href={`https://www.homedepot.ca/s/${encodeURIComponent(query)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-800 hover:underline"
            >
              Open this search on homedepot.ca <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>

        <div className="flex-1 overflow-y-auto">
          {!canSearch && !hd.results.length && (
            <div className="px-5 py-10 text-center text-sm text-muted-foreground">
              Type a product name or SKU to search live Home Depot Canada products.
            </div>
          )}

          {hd.loading && (
            <div className="flex items-center justify-center gap-2 px-5 py-10 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Searching homedepot.ca…
            </div>
          )}

          {!hd.loading && hd.error && (
            <div className="px-5 py-10 text-center text-sm text-muted-foreground">{hd.error}</div>
          )}

          {!hd.loading && hd.results.length > 0 && (
            <div className="divide-y">
              {hd.results.map((product, index) => (
                <button
                  key={`hd-${index}-${product.sku || product.name}`}
                  type="button"
                  onClick={() => pick(product)}
                  className="group flex w-full items-start gap-3 px-5 py-3 text-left transition-colors hover:bg-accent"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium leading-snug">{product.name}</div>
                    {product.description && (
                      <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{product.description}</div>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      <HdStockBadge availability={product.availability} />
                      {product.sku && <span className="font-mono">SKU: {product.sku}</span>}
                      {typeof product.unit_price === 'number' && product.unit_price > 0 && (
                        <span className="font-semibold text-foreground">${product.unit_price.toFixed(2)}</span>
                      )}
                      {product.product_url && (
                        <a
                          href={product.product_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-0.5 text-primary hover:underline"
                        >
                          View <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                  <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                </button>
              ))}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}