import React, { useState } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Star, ChevronDown, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { primaryTrade } from '@/lib/catalogMatching';
import { adjustedUnitPrice } from '@/lib/quoteUtils';
import { labelFr } from '@/lib/i18n/labelTable';

const money = (n) => `$${(Number(n) || 0).toFixed(2)}`;

/**
 * One catalog row in the Quote Builder catalog panel: select it, set a
 * quantity, star it as a favorite, or expand it for the full description.
 */
export default function CatalogRow({
  service,
  french = false,
  index,
  selected,
  quantity,
  favorite,
  active,
  inQuote,
  readOnly,
  hidePrices,
  adjustmentPct,
  onToggleSelect,
  onQuantity,
  onToggleFavorite,
  onActivate,
}) {
  const [expanded, setExpanded] = useState(false);
  const trade = primaryTrade(service);
  const price = adjustedUnitPrice(service.unit_price || 0, adjustmentPct, service.renovation_type);
  // A Quebec quote reads the catalog in French — the reviewed wording when the
  // catalog carries it, the English text otherwise.
  const wording = (field) => (french && String(service[`${field}_fr`] || '').trim()) || service[field] || '';
  const name = (french && String(service.line_item_fr || '').trim()) || service.line_item || '';
  const label = (text) => (french ? labelFr(text) : text);
  const descriptions = [
    [label('Description'), wording('description')],
    [label('Labour'), wording('labour_description')],
    [label('Plumbing'), wording('plumbing_description')],
    [label('Electrical'), wording('electrical_description')],
    [label('HVAC'), wording('hvac_description')],
  ].filter(([, text]) => String(text || '').trim());

  return (
    <div
      data-row-index={index}
      role="option"
      aria-selected={!!selected}
      className={cn(
        'border-b border-border/60 transition-colors',
        active && 'bg-primary/5',
        selected && 'bg-primary/[0.03]',
      )}
      onMouseEnter={() => onActivate?.(index)}
    >
      <div className="flex items-start gap-2 px-3 py-2 sm:px-4">
        <Checkbox
          className="mt-1"
          checked={!!selected}
          disabled={readOnly}
          onCheckedChange={() => onToggleSelect(service)}
          aria-label={`Select ${name || 'catalog item'}`}
        />

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={cn('h-7 w-7 shrink-0', favorite ? 'text-amber-500' : 'text-muted-foreground/60')}
          onClick={() => onToggleFavorite(service)}
          aria-label={favorite ? label('Remove from favorites') : label('Save to favorites')}
          aria-pressed={!!favorite}
        >
          <Star className={cn('h-4 w-4', favorite && 'fill-current')} />
        </Button>

        <button
          type="button"
          className="min-w-0 flex-1 text-left"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
        >
          <div className="flex items-center gap-1.5">
            <p className="truncate text-sm font-medium text-foreground">{name || '(untitled service)'}</p>
            {expanded ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted-foreground">
            {service.service_number ? <span className="font-mono">#{service.service_number}</span> : null}
            {service.title ? <span>{wording('title')}</span> : <span>{trade}</span>}
            {inQuote ? (
              <span className="rounded-full bg-emerald-50 px-1.5 py-px font-medium text-emerald-700">{label('In quote')}</span>
            ) : null}
          </div>
        </button>

        {!hidePrices ? (
          <div className="shrink-0 text-right text-xs leading-tight">
            <div className="font-semibold text-foreground">{money(price)}</div>
            {quantity > 1 ? (
              <div className="text-muted-foreground">{money(price * quantity)}</div>
            ) : (
              <div className="text-muted-foreground">{label('each')}</div>
            )}
          </div>
        ) : null}

        <Input
          className="h-8 w-14 shrink-0 text-center text-sm"
          value={selected ? quantity : ''}
          placeholder="—"
          inputMode="numeric"
          disabled={!selected || readOnly}
          onChange={(e) => onQuantity(service, e.target.value)}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
          aria-label={`Quantity for ${name || 'catalog item'}`}
        />
      </div>

      {expanded && (
        <div className="space-y-1.5 bg-muted/20 px-4 pb-3 pl-14 pt-1 text-xs text-muted-foreground">
          {descriptions.length === 0 ? (
            <p className="italic">{label('No additional details available.')}</p>
          ) : (
            descriptions.map(([fieldLabel, text]) => (
              <p key={fieldLabel} className="whitespace-pre-wrap break-words">
                <span className="font-semibold text-foreground">{fieldLabel} : </span>
                {text}
              </p>
            ))
          )}
          {service.region ? (
            <p className="text-[11px] uppercase tracking-wide">{label('Priced for')} {service.region}</p>
          ) : null}
        </div>
      )}
    </div>
  );
}