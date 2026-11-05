import React from 'react';
import { Loader2, ExternalLink, Store } from 'lucide-react';
import HdStockBadge from '@/components/quote/HdStockBadge';

/**
 * Home Depot Canada results block shared by every material selector.
 * Shows the product name, stock availability, SKU and price for each match so
 * the picker can copy those details straight into the material row.
 */
export default function HdProductResults({ results = [], loading, error, query = '', onSelect, onSearchAgain, maxHeight = 'max-h-52' }) {
  const q = String(query || '').trim();

  return (
    <div className="border-b">
      <div className="px-2.5 py-1.5 bg-muted/40 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          <Store className="w-3 h-3" /> Home Depot Canada
        </span>
        <span className="inline-flex items-center gap-1.5">
          {loading ? (
            <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
              <Loader2 className="w-3 h-3 animate-spin" /> Searching…
            </span>
          ) : (
            <button
              type="button"
              onMouseDown={e => { e.preventDefault(); onSearchAgain?.(q); }}
              disabled={q.length < 2}
              className="text-[10px] font-semibold text-primary disabled:opacity-40 disabled:cursor-not-allowed hover:underline"
            >
              Search again
            </button>
          )}
          <a
            href={`https://www.homedepot.ca/s/${encodeURIComponent(q)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 border border-orange-200 hover:underline"
            onMouseDown={e => e.stopPropagation()}
          >
            homedepot.ca <ExternalLink className="w-2.5 h-2.5" />
          </a>
        </span>
      </div>

      {error && <div className="px-3 py-1.5 text-[11px] text-muted-foreground">{error}</div>}
      {!error && !loading && results.length === 0 && q.length < 2 && (
        <div className="px-3 py-1.5 text-[11px] text-muted-foreground">
          Type a name or SKU to search live Home Depot Canada products.
        </div>
      )}

      {results.length > 0 && (
        <div className={`${maxHeight} overflow-y-auto`}>
          {results.map((product, index) => (
            <div
              key={`hd-${index}-${product.name}`}
              className="px-3 py-2 text-xs cursor-pointer transition-colors hover:bg-accent hover:text-accent-foreground"
              onMouseDown={e => { e.preventDefault(); onSelect?.(product); }}
            >
              <div className="font-medium leading-snug">{product.name}</div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground mt-0.5">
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
                    className="inline-flex items-center gap-0.5 text-primary hover:underline"
                    onMouseDown={e => e.stopPropagation()}
                  >
                    View <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}