import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Wrench, Package, StickyNote } from 'lucide-react';
import { fetchCompleteRecords } from '@/lib/kpiFetch';

/**
 * New UI: what is in the quote shown in the lead panel, written to be read.
 * - "Work included": each service line once (the old list printed long typed scopes twice),
 *   with a long typed scope broken into points.
 * - "Materials": what is supplied, at cost.
 * - The notes the customer sees.
 * Calls `onLoaded({ materialsCost })` so the panel can explain the materials figure.
 */
export const money = (v) => `$${Number(v || 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();

// A scope typed as "- do this - do that" (or with line breaks or tabs) becomes a list of points.
function points(text) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  const parts = raw
    .split(/\n\s*[-•]?\s*|\t+|\s+[-–•]\s+(?=[A-Z0-9])/)
    .map((p) => p.replace(/^[-–•]\s*/, '').trim())
    .filter(Boolean);
  return parts.length >= 3 ? parts : [];
}

function Scope({ text }) {
  const [all, setAll] = useState(false);
  const list = points(text);
  if (!list.length) return <p className="text-sm leading-relaxed text-foreground">{tidy(text)}</p>;
  const shown = all ? list : list.slice(0, 5);
  return (
    <div>
      <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-foreground">
        {shown.map((p, i) => <li key={i}>{p}</li>)}
      </ul>
      {list.length > 5 && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-1.5 text-xs font-semibold text-primary hover:underline">
          {all ? 'Show less' : `Show all ${list.length} points`}
        </button>
      )}
    </div>
  );
}

function Heading({ icon: Icon, children, count }) {
  return (
    <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
      <Icon className="h-4 w-4 text-primary" /> {children}
      {count ? <span className="text-xs font-normal text-muted-foreground">{count}</span> : null}
    </p>
  );
}

// Lines are grouped under their section only when the quote really has more than one.
function bySection(rows) {
  const names = [...new Set(rows.map((r) => tidy(r.section_name)))];
  if (names.length < 2) return [{ name: '', rows }];
  return names.map((name) => ({ name: name || 'Other', rows: rows.filter((r) => tidy(r.section_name) === name) }));
}

export default function LeadQuoteLineSummary({ quote, onLoaded }) {
  const services = useQuery({
    queryKey: ['leadQuotePanelServices', quote.id],
    queryFn: () => fetchCompleteRecords('ServiceLineItem', { quote_id: quote.id }, { sort: 'sort_order' }),
    enabled: !!quote.id,
    staleTime: 60000,
  });
  const materials = useQuery({
    queryKey: ['leadQuotePanelMaterials', quote.id],
    queryFn: () => fetchCompleteRecords('MaterialLineItem', { quote_id: quote.id }),
    enabled: !!quote.id,
    staleTime: 60000,
  });

  const sv = services.data || [];
  const mt = materials.data || [];
  // Same rule as the rest of the app: the unit price when set, otherwise the material allowance.
  const unitOf = (m) => ((m.unit_price || 0) > 0 ? m.unit_price : (m.material_allowance || 0));
  const materialsCost = mt.reduce((n, m) => n + (m.quantity || 1) * unitOf(m), 0);
  const loaded = materials.isSuccess;
  React.useEffect(() => {
    if (loaded && onLoaded) onLoaded({ materialsCost });
    // onLoaded is a state setter from the panel; it does not change between renders
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, materialsCost]);

  if (services.isLoading || materials.isLoading) {
    return <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  }
  if (services.isError || materials.isError) {
    return (
      <p className="text-sm text-red-600">
        The lines of this quote could not be loaded.{' '}
        <button type="button" className="font-semibold underline" onClick={() => { services.refetch(); materials.refetch(); }}>Try again</button>
      </p>
    );
  }

  const hasNotes = !!(quote.notes || quote.after_sold_notes);

  return (
    <div className="space-y-6" data-testid="quote-lines">
      <div className="space-y-2">
        <Heading icon={Wrench} count={sv.length ? `${sv.length} line${sv.length === 1 ? '' : 's'}` : null}>Work included</Heading>
        {sv.length === 0 && <p className="text-sm text-muted-foreground">No work has been added to this quote yet.</p>}
        {bySection(sv).map((group) => (
          <div key={group.name || 'all'} className="space-y-2">
            {group.name && <p className="pt-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{group.name}</p>}
            {group.rows.map((s) => {
              const name = tidy(s.line_item_name);
              const desc = tidy(s.description);
              // A scope typed into the name field is the scope: show it once, as points.
              const nameIsScope = name.length > 140 || points(s.line_item_name).length > 0;
              const descRepeats = !desc || desc === name || name.startsWith(desc.replace(/…$/, '').slice(0, 80));
              return (
                <div key={s.id} className={`rounded-lg border p-3 ${s.is_optional ? 'border-dashed bg-muted/20' : 'bg-card'}`}>
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      {s.is_optional && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">Optional</span>}
                      {nameIsScope ? <Scope text={s.line_item_name} /> : <p className="text-sm font-semibold text-foreground">{name || 'Unnamed line'}</p>}
                      {!descRepeats && (nameIsScope ? <p className="text-xs text-muted-foreground">{desc}</p> : <Scope text={s.description} />)}
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-semibold tabular-nums text-foreground">{money(s.total_price)}</p>
                      {(s.quantity || 1) !== 1 && <p className="text-xs tabular-nums text-muted-foreground">{s.quantity} × {money(s.unit_price)}</p>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <Heading icon={Package} count={mt.length ? `${mt.length} item${mt.length === 1 ? '' : 's'} · ${money(materialsCost)} at cost` : null}>Materials</Heading>
        {mt.length === 0 && <p className="text-sm text-muted-foreground">No materials on this quote.</p>}
        {mt.length > 0 && (
          <div className="overflow-hidden rounded-lg border">
            {bySection(mt).map((group) => (
              <div key={group.name || 'all'}>
                {group.name && <p className="border-b bg-muted/40 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{group.name}</p>}
                {group.rows.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-4 border-b px-3 py-2 last:border-b-0">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{tidy(m.material) || tidy(m.description) || 'Unnamed material'}</p>
                      {(m.sku || m.vendor_name || m.is_optional) && (
                        <p className="truncate text-xs text-muted-foreground">{[m.is_optional ? 'Optional' : null, m.vendor_name, m.sku ? `SKU ${m.sku}` : null].filter(Boolean).join(' · ')}</p>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-semibold tabular-nums text-foreground">{money((m.quantity || 1) * unitOf(m))}</p>
                      <p className="text-xs tabular-nums text-muted-foreground">{m.quantity || 1}{m.qty_unit ? ` ${m.qty_unit}` : ''} × {money(unitOf(m))}</p>
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>

      {hasNotes && (
        <div className="space-y-2">
          <Heading icon={StickyNote}>Notes the customer sees</Heading>
          {quote.notes && <p className="whitespace-pre-wrap rounded-lg border bg-muted/20 p-3 text-sm text-foreground">{quote.notes}</p>}
          {quote.after_sold_notes && (
            <div>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Added after the sale</p>
              <p className="whitespace-pre-wrap rounded-lg border bg-muted/20 p-3 text-sm text-foreground">{quote.after_sold_notes}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
