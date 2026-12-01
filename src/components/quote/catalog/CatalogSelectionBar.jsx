import React from 'react';
import { Button } from '@/components/ui/button';
import { Loader2, Plus } from 'lucide-react';

const money = (n) => `$${(Number(n) || 0).toFixed(2)}`;

/** Selection count, running total and the single "Add Selected" action. */
export default function CatalogSelectionBar({
  count,
  total,
  hidePrices,
  adding,
  disabled,
  french = false,
  onAdd,
  onClear,
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-background px-3 py-2.5 sm:px-4">
      <div className="min-w-0 text-xs text-muted-foreground">
        {count === 0 ? (
          <span>
            {french
              ? 'Sélectionnez des articles pour les ajouter en une seule fois.'
              : 'Select items to add them in one go.'}
          </span>
        ) : (
          <span>
            <span className="font-semibold text-foreground">{count}</span> {french ? 'sélectionné(s)' : 'selected'}
            {!hidePrices && total > 0 ? (
              <> · {french ? 'env.' : 'est.'} <span className="font-semibold text-foreground">{money(total)}</span></>
            ) : null}
          </span>
        )}
      </div>
      <div className="flex items-center gap-2">
        {count > 0 && (
          <Button type="button" variant="ghost" size="sm" className="h-8 text-xs" onClick={onClear} disabled={adding}>
            {french ? 'Effacer' : 'Clear'}
          </Button>
        )}
        <Button type="button" size="sm" className="h-8 gap-1.5 text-xs" onClick={onAdd} disabled={count === 0 || adding || disabled}>
          {adding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
          {french ? 'Ajouter la sélection' : 'Add Selected'}{count > 0 ? ` (${count})` : ''}
        </Button>
      </div>
    </div>
  );
}