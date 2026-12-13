import React, { useState, useRef, useEffect } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Search, Plus, Check, Loader2, X, Store, ExternalLink } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import HdStockBadge from './HdStockBadge';

const num = (v) => parseFloat(v) || 0;

/**
 * Searchable material catalog picker. Extracted from MaterialLines so the
 * AFS / Add-on side panel can reuse the exact same picker behavior.
 *
 * When `onCreateMaterial(draft)` is supplied the picker also lets the user save
 * a new material to their own list straight from the dropdown. The caller
 * persists it and applies it to its row.
 */
export default function MaterialSearch({ value, materials, onChange, disabled, triggerClassName = 'h-7', onCreateMaterial, hdSearch = true }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState({ name: '', sku: '', unit_price: '' });
  const containerRef = useRef(null);
  const listRef = useRef(null);
  const [hdLoading, setHdLoading] = useState(false);
  const [hdResults, setHdResults] = useState([]);
  const [hdError, setHdError] = useState('');
  const searchRef = useRef('');
  const lastAutoQuery = useRef('');

  const filtered = materials.filter(m => {
    if (!search) return true;
    const s = search.toLowerCase();
    return m.name.toLowerCase().includes(s)
      || (m.sku || '').toLowerCase().includes(s)
      || (m.description || '').toLowerCase().includes(s);
  });

  const closeDropdown = () => {
    setOpen(false);
    setSearch('');
    setFocusedIndex(-1);
    setCreating(false);
    setHdResults([]);
    setHdError('');
    lastAutoQuery.current = '';
  };

  useEffect(() => {
    const handler = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        closeDropdown();
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => { setFocusedIndex(-1); }, [search, open]);

  useEffect(() => {
    if (focusedIndex >= 0 && listRef.current) {
      const el = listRef.current.children[focusedIndex];
      if (el) el.scrollIntoView({ block: 'nearest' });
    }
  }, [focusedIndex]);

  // The whole catalog row is forwarded, so a caller fills the SKU, description
  // and price straight from the row it picked (name-only rows stay name-only).
  const selectItem = (m) => { onChange(m.name, m); closeDropdown(); };

  // Live search of homedepot.ca for materials that are not in the catalog yet;
  // picking a result applies its name, SKU, price and description.
  const searchHomeDepot = async (rawQuery) => {
    const q = String(rawQuery ?? search).trim();
    if (q.length < 2) return;
    searchRef.current = q;
    setHdLoading(true);
    setHdError('');
    setHdResults([]);
    try {
      const res = await base44.functions.invoke('searchHomeDepotProduct', { query: q });
      if (searchRef.current !== q) return;
      const results = res?.data?.results || [];
      setHdResults(results);
      if (!results.length) setHdError(`No homedepot.ca products matched “${q}”.`);
    } catch (e) {
      if (searchRef.current !== q) return;
      setHdError('Home Depot search failed — try again.');
    } finally {
      setHdLoading(false);
    }
  };

  // Typing searches homedepot.ca live (debounced, one call per settled query) so
  // live Home Depot matches always appear in their own section next to the catalog.
  useEffect(() => {
    if (!open || !hdSearch) return;
    const q = search.trim();
    if (q.length < 2) return;
    if (lastAutoQuery.current === q) return;
    const timer = setTimeout(() => {
      lastAutoQuery.current = q;
      searchHomeDepot(q);
    }, 700);
    return () => clearTimeout(timer);
  }, [search, open]);

  const selectHdResult = (product) => {
    onChange(product.name, {
      name: product.name,
      sku: product.sku || '',
      description: product.description || '',
      unit_price: typeof product.unit_price === 'number' ? product.unit_price : 0,
      store: 'Home Depot Canada',
      product_url: product.product_url || '',
    });
    closeDropdown();
  };

  const openCreate = () => {
    setDraft({ name: search.trim(), sku: '', unit_price: '' });
    setCreating(true);
  };

  const saveNew = async () => {
    const name = draft.name.trim();
    if (!name || !onCreateMaterial || saving) return;
    setSaving(true);
    try {
      const saved = await onCreateMaterial({ name, sku: draft.sku, unit_price: num(draft.unit_price) });
      if (saved) closeDropdown();
    } finally {
      setSaving(false);
    }
  };

  const dropdownHeight = hdResults.length > 0 ? 620 : (onCreateMaterial ? 470 : 400);

  return (
    <div ref={containerRef} className="relative flex-1">
      <div
        className={`${triggerClassName} flex items-center justify-between px-2 rounded-md border border-input bg-transparent text-xs gap-1.5 ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-accent/10 transition-colors'}`}
        onClick={() => { if (!disabled) { if (open) { closeDropdown(); } else { setCreating(false); setOpen(true); setSearch(''); } } }}
      >
        <span className={`truncate flex-1 ${value ? 'text-foreground' : 'text-muted-foreground'}`}>
          {value || 'Select material'}
        </span>
        <Search className="w-3 h-3 text-muted-foreground shrink-0" />
      </div>
      {open && (
        <div className="fixed z-[100] bg-popover border border-border rounded-md shadow-lg overflow-hidden" data-testid="material-search-list"
          style={(() => {
            const rect = containerRef.current?.getBoundingClientRect();
            const DROPDOWN_HEIGHT = dropdownHeight;
            const spaceBelow = rect ? window.innerHeight - rect.bottom : 0;
            const openUpward = rect ? spaceBelow < DROPDOWN_HEIGHT && rect.top > DROPDOWN_HEIGHT : false;
            return {
              top: openUpward ? Math.max(8, rect.top - DROPDOWN_HEIGHT - 4) : (rect ? rect.bottom + 4 : 0),
              left: rect ? Math.max(8, Math.min(rect.left, window.innerWidth - Math.max(640, rect.width) - 8)) : 0,
              // New UI: wide enough to line the columns up under the field
              width: rect ? Math.min(window.innerWidth - 16, Math.max(640, rect.width)) : 640,
              maxHeight: DROPDOWN_HEIGHT,
            };
          })()}>
          <div className="p-2 border-b">
            <Input
              autoFocus
              placeholder="Search by name, SKU..."
              value={search}
              onChange={e => {
                const next = e.target.value;
                searchRef.current = next;
                lastAutoQuery.current = '';
                setSearch(next);
                setHdResults([]);
                setHdError('');
              }}
              onKeyDown={e => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setFocusedIndex(prev => Math.min(prev + 1, filtered.length - 1)); }
                else if (e.key === 'ArrowUp') { e.preventDefault(); setFocusedIndex(prev => Math.max(prev - 1, 0)); }
                else if (e.key === 'Enter') {
                  e.preventDefault();
                  if (focusedIndex >= 0 && filtered[focusedIndex]) selectItem(filtered[focusedIndex]);
                  else if (hdSearch) searchHomeDepot();
                }
                else if (e.key === 'Escape') { closeDropdown(); }
              }}
              className="h-8 text-sm"
              onClick={e => e.stopPropagation()}
            />
          </div>
          {hdSearch && (<>
          <div className="px-3 py-1.5 border-b bg-muted/40">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                <Store className="w-3 h-3" /> Home Depot Canada
              </span>
              <span className="inline-flex items-center gap-1.5">
                {hdLoading ? (
                  <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                    <Loader2 className="w-3 h-3 animate-spin" /> Searching…
                  </span>
                ) : (
                  <button
                    type="button"
                    onMouseDown={e => { e.preventDefault(); searchHomeDepot(); }}
                    disabled={search.trim().length < 2}
                    className="text-[10px] font-semibold text-primary disabled:opacity-40 disabled:cursor-not-allowed hover:underline"
                  >
                    Search again
                  </button>
                )}
                <a
                  href={`https://www.homedepot.ca/s/${encodeURIComponent(search.trim())}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 border border-orange-200 hover:underline"
                  onMouseDown={e => e.stopPropagation()}
                >
                  homedepot.ca <ExternalLink className="w-2.5 h-2.5" />
                </a>
              </span>
            </div>
            {hdError && <div className="text-[11px] text-muted-foreground mt-0.5">{hdError}</div>}
            {!hdError && hdResults.length === 0 && search.trim().length < 2 && (
              <div className="text-[11px] text-muted-foreground mt-0.5">
                Type a name or SKU to search live Home Depot Canada products.
              </div>
            )}
          </div>
          {hdResults.length > 0 && (
            <div className="max-h-52 overflow-y-auto border-b">
              {hdResults.map((product, hdIndex) => (
                <div
                  key={`hd-${hdIndex}-${product.name}`}
                  className="px-3 py-2 text-sm cursor-pointer transition-colors hover:bg-accent hover:text-accent-foreground"
                  onMouseDown={e => { e.preventDefault(); selectHdResult(product); }}
                >
                  <div className="font-medium leading-snug">{product.name}</div>
                  {product.description && (
                    <div className="text-xs text-muted-foreground line-clamp-2">{product.description}</div>
                  )}
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <HdStockBadge availability={product.availability} />
                    {product.sku && <span>SKU: {product.sku}</span>}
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
          </>)}
          <div className="px-3 py-1.5 bg-muted/40 border-b">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              Materials catalog{filtered.length > 0 ? ` · ${filtered.length}` : ''}
            </span>
          </div>
          {filtered.length > 0 && (
            <div className="grid grid-cols-[1fr_150px_150px_90px] gap-3 border-b bg-muted/40 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              <span>Material</span><span>SKU</span><span>Store / type</span><span className="text-right">Unit $</span>
            </div>
          )}
          <div ref={listRef} className={`${hdResults.length > 0 ? 'max-h-44' : 'max-h-72'} overflow-y-auto [scrollbar-width:thin]`} role="listbox">
            {filtered.length === 0 ? (
              <div className="px-3 py-2 text-sm text-muted-foreground">
                {!hdSearch
                  ? 'No materials found — use the Home Depot search to look one up.'
                  : hdLoading
                    ? 'No catalog match — searching homedepot.ca…'
                    : search.trim().length >= 2
                      ? 'No catalog match — Home Depot results are listed above.'
                      : 'No materials found'}
              </div>
            ) : (
              filtered.map((m, index) => (
                <div
                  key={m.id}
                  role="option"
                  className={`px-3 py-2 text-sm cursor-pointer transition-colors ${value === m.name ? 'bg-accent/50 font-medium' : ''} ${index === focusedIndex ? 'bg-accent text-accent-foreground' : 'hover:bg-accent hover:text-accent-foreground'}`}
                  onMouseEnter={() => setFocusedIndex(index)}
                  onMouseDown={e => { e.preventDefault(); selectItem(m); }}
                >
                  <div className="grid grid-cols-[1fr_150px_150px_90px] items-baseline gap-3">
                    <div className="min-w-0">
                      <span className="font-medium">{m.name}</span>
                      {m.personal && (
                        <span className="ml-1.5 align-middle text-[9px] font-semibold px-1 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200">
                          Mine
                        </span>
                      )}
                      {m.description && m.description !== m.name && <div className="truncate text-xs text-muted-foreground" title={m.description}>{m.description}</div>}
                    </div>
                    <span className="truncate font-mono text-xs text-muted-foreground" title={m.sku || ''}>{m.sku || '—'}</span>
                    <span className="truncate text-xs text-muted-foreground">{[m.store, m.material_type || m.category].filter(Boolean).join(' · ') || '—'}</span>
                    <span className="text-right text-xs tabular-nums">{typeof m.unit_price === 'number' && m.unit_price > 0 ? `$${m.unit_price.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—'}</span>
                  </div>
                </div>
              ))
            )}
          </div>
          {onCreateMaterial && (
            <div className="border-t">
              {creating ? (
                <div className="p-2 space-y-1.5">
                  <Input
                    autoFocus
                    placeholder="Material name"
                    value={draft.name}
                    onChange={e => setDraft(d => ({ ...d, name: e.target.value }))}
                    className="h-8 text-sm"
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <Input
                      placeholder="SKU (optional)"
                      value={draft.sku}
                      onChange={e => setDraft(d => ({ ...d, sku: e.target.value }))}
                      className="h-8 text-xs"
                    />
                    <Input
                      type="number"
                      inputMode="decimal"
                      placeholder="Unit price (optional)"
                      value={draft.unit_price}
                      onChange={e => setDraft(d => ({ ...d, unit_price: e.target.value }))}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="flex gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      onClick={saveNew}
                      disabled={saving || !draft.name.trim()}
                      className="flex-1 h-8 text-xs font-semibold gap-1.5"
                      style={{ background: '#10b981', color: '#fff' }}
                    >
                      {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      Save to my materials
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setCreating(false)}
                      disabled={saving}
                      className="h-8 px-2.5 text-xs font-semibold gap-1"
                    >
                      <X className="w-3.5 h-3.5" /> Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onMouseDown={e => { e.preventDefault(); openCreate(); }}
                  className="w-full flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-left text-emerald-700 transition-colors hover:bg-accent"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {search.trim() ? `Add "${search.trim()}" to my materials` : 'Add a new material to my materials'}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}