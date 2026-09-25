import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Loader2, X, GitBranch, ArrowRight, MinusCircle } from 'lucide-react';
import { useIsMobile } from '@/hooks/use-mobile';
import { toast } from 'sonner';
import SkuInput from '@/components/quote/SkuInput';

// Design contract palette (enterprise AFS configurator)
const C = {
  slate: '#0f172a',
  white: '#ffffff',
  subtle: '#f8fafc',
  border: '#e2e8f0',
  inputBorder: '#cbd5e1',
  emerald: '#10b981',
  emeraldHover: '#059669',
  amber: '#f59e0b',
  amberBadgeBg: '#fef3c7',
  amberBadgeText: '#92400e',
  textPrimary: '#0f172a',
  textSecondary: '#64748b',
};

const num = (v) => parseFloat(v) || 0;

// Recompute derived price fields for a working row (mirrors MaterialLines logic)
const recompute = (row) => {
  const qty = num(row.quantity) || 1;
  const totalAllowance = qty * num(row.material_allowance);
  const effectivePrice = num(row.unit_price) > 0 ? num(row.unit_price) : num(row.material_allowance);
  const retail = qty * effectivePrice;
  // Preserve the raw editable numeric values (strings while typing decimals);
  // only the derived totals are recomputed from parsed values.
  return { ...row, total_allowance: totalAllowance, retail };
};

const rowDiff = (row) => {
  const originalVal = num(row.retail) > 0 ? num(row.retail) : num(row.total_allowance);
  const afsTotal = num(row.price_per_unit_sold) * (num(row.quantity) || 1);
  return afsTotal - originalVal;
};

const cloneRows = (items) =>
  (items || []).map((it, i) => {
    const base = {
      _key: it._key || it.id || `afs-${i}-${Date.now()}`,
      material: it.material || '',
      sku: it.sku || '',
      description: it.description || '',
      quantity: num(it.quantity) || 1,
      qty_unit: it.qty_unit || 'Each',
      material_allowance: num(it.material_allowance) || 0,
      unit_price: num(it.unit_price) || 0,
      retail: num(it.retail) || 0,
      total_allowance: num(it.total_allowance) || 0,
      price_per_unit_sold: num(it.price_per_unit_sold) || 0,
      store: it.store || '',
    };
    return recompute(base);
  });

export default function AfsConfiguratorPanel({
  open,
  onClose,
  quoteId,
  parentQuote,
  mode = 'create',
  existingAfsAddOn,
  sourceMaterialItems,
  onSaved,
  onRequestMaterialAddon,
}) {
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  // Initialize the working copy whenever the panel opens.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        // Update mode pre-fills from the existing add-on's archived material
        // line copy when available, falling back to the parent material lines.
        if (mode === 'update' && existingAfsAddOn?.id) {
          try {
            const archived = await base44.entities.MaterialLineItem.filter({ quote_id: existingAfsAddOn.id });
            if (!cancelled && archived && archived.length > 0) {
              setRows(cloneRows(archived));
              return;
            }
          } catch (e) { /* fall through to parent lines */ }
        }
        if (!cancelled) setRows(cloneRows(sourceMaterialItems));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, existingAfsAddOn?.id]);

  const updateRow = (idx, field, value) => {
    setRows(prev => {
      const next = [...prev];
      next[idx] = recompute({ ...next[idx], [field]: value });
      return next;
    });
  };

  const totals = useMemo(() => {
    const rate = num(parentQuote?.tax_rate) || 13;
    const subtotal = rows.reduce((sum, r) => sum + rowDiff(r), 0);
    const tax = subtotal * (rate / 100);
    const total = subtotal + tax;
    return { rate, subtotal, tax, total };
  }, [rows, parentQuote?.tax_rate]);

  const originalTotal = useMemo(
    () => (sourceMaterialItems || []).reduce((s, r) => s + (num(r.retail) > 0 ? num(r.retail) : num(r.total_allowance)), 0),
    [sourceMaterialItems]
  );

  const handleCreate = async () => {
    if (!parentQuote || !quoteId || quoteId === 'new') return;
    if (savingRef.current) return;

    // Pre-flight: every row with an AFS sold price needs valid qty + material name + positive price
    const errors = [];
    rows.forEach((r, i) => {
      const afs = num(r.price_per_unit_sold);
      if (afs <= 0) return; // rows without an AFS price are not adjustments
      const missing = [];
      if (!String(r.material || '').trim()) missing.push('material name');
      if (!Number.isFinite(num(r.quantity)) || num(r.quantity) <= 0) missing.push('quantity');
      if (!Number.isFinite(afs) || afs <= 0) missing.push('AFS sold unit price');
      if (missing.length) errors.push(`${r.material || `Row ${i + 1}`}: ${missing.join(', ')}`);
    });
    if (errors.length) {
      toast.error('Cannot create AFS add-on — missing fields', { description: errors.join(' · '), duration: 8000 });
      return;
    }

    const afsItems = rows
      .filter(r => num(r.price_per_unit_sold) > 0 && Math.abs(rowDiff(r)) > 0)
      .map(r => ({
        material: r.material, sku: r.sku, quantity: num(r.quantity),
        retail: num(r.retail), total_allowance: num(r.total_allowance),
        price_per_unit_sold: num(r.price_per_unit_sold),
      }));

    if (afsItems.length === 0 && (mode === 'create' || !existingAfsAddOn)) {
      toast.info('No AFS adjustments to capture — set an AFS sold unit price different from the original.');
      return;
    }

    // Archived material-line copy (all rows) for record-keeping on the add-on quote
    const materialLines = rows.map(r => ({
      material: r.material, sku: r.sku, description: r.description,
      quantity: num(r.quantity), qty_unit: r.qty_unit,
      material_allowance: num(r.material_allowance), unit_price: num(r.unit_price),
      retail: num(r.retail), price_per_unit_sold: num(r.price_per_unit_sold),
      total_allowance: num(r.total_allowance), store: r.store || '',
    }));

    savingRef.current = true;
    setSaving(true);
    try {
      const result = await base44.functions.invoke('createAfsAddon', {
        quoteId,
        taxRate: parentQuote.tax_rate || 13,
        mode,
        addonId: mode === 'update' ? existingAfsAddOn?.id : undefined,
        afsItems,
        materialLines,
        parentQuote: {
          customer_id: parentQuote.customer_id, customer_name: parentQuote.customer_name,
          customer_email: parentQuote.customer_email, customer_phone: parentQuote.customer_phone,
          customer_address: parentQuote.customer_address, store_number: parentQuote.store_number,
          store_name: parentQuote.store_name, district: parentQuote.district, region: parentQuote.region,
        },
      });
      const data = result?.data || result;
      if (!data || data.error) throw new Error(data?.error || 'Failed');

      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      queryClient.invalidateQueries({ queryKey: ['childAddOnQuotes', quoteId] });
      queryClient.invalidateQueries({ queryKey: ['quote', data.addonId] });
      queryClient.invalidateQueries({ queryKey: ['serviceLines', data.addonId] });
      queryClient.invalidateQueries({ queryKey: ['materialLines', data.addonId] });

      const summary = data.action === 'cleared'
        ? 'AFS add-on contract cleared — all adjustments removed.'
        : `AFS add-on contract ${data.action} (${afsItems.length} item${afsItems.length > 1 ? 's' : ''}) · Net: $${(data.total || 0).toFixed(2)}`;
      toast.success(summary, {
        action: { label: 'View', onClick: () => window.open(`/quote/${data.addonId}`, '_blank') },
      });
      onSaved?.(data);
      onClose?.();
    } catch (e) {
      toast.error('Failed to create AFS add-on: ' + (e?.message || 'Unknown error'));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  if (!open) return null;

  const hasAfsDiffs = rows.some(r => num(r.price_per_unit_sold) > 0 && Math.abs(rowDiff(r)) > 0);
  const actionLabel = saving
    ? (mode === 'update' ? 'Updating AFS Add-on...' : 'Creating AFS Add-on...')
    : (mode === 'update' ? 'Update AFS Add-on' : 'Create AFS Add-on');

  // ---- Mobile: full-viewport modal with stacked edit cards ----
  if (isMobile) {
    return (
      <div className="fixed inset-0 z-[60] flex flex-col" style={{ background: C.white }}>
        {/* sticky delta banner */}
        <div className="sticky top-0 z-10 px-4 pt-3 pb-3 border-b" style={{ background: C.slate, borderColor: C.slate }}>
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[11px] uppercase tracking-[0.05em] font-semibold" style={{ color: '#94a3b8' }}>AFS Add-on</div>
              <div className="text-base font-semibold" style={{ color: C.white, fontFamily: 'Plus Jakarta Sans, Inter, sans-serif' }}>
                {parentQuote?.customer_name || '—'}
              </div>
            </div>
            <button onClick={onClose} className="w-9 h-9 flex items-center justify-center rounded-md" style={{ color: '#cbd5e1' }}>
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs">
            <span className="px-2 py-0.5 rounded-full" style={{ background: C.amberBadgeBg, color: C.amberBadgeText }}>
              Δ Subtotal ${(totals.subtotal || 0).toFixed(2)}
            </span>
            <span style={{ color: '#cbd5e1' }}>Tax ${(totals.tax || 0).toFixed(2)}</span>
            <span className="ml-auto font-semibold" style={{ color: C.emerald }}>
              Total ${(totals.total || 0).toFixed(2)}
            </span>
          </div>
        </div>

        {/* scrollable cards */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3" style={{ background: C.subtle }}>
          {loading ? (
            <div className="flex items-center justify-center py-10"><Loader2 className="w-6 h-6 animate-spin" style={{ color: C.textSecondary }} /></div>
          ) : rows.length === 0 ? (
            <div className="text-sm py-10 text-center" style={{ color: C.textSecondary }}>No material lines on this quote.</div>
          ) : rows.map((r, idx) => {
            const diff = rowDiff(r);
            return (
              <div key={r._key} className="rounded-md border p-3 space-y-2.5" style={{ background: C.white, borderColor: C.border, borderRadius: 6 }}>
                <Input value={r.material} onChange={e => updateRow(idx, 'material', e.target.value)} placeholder="Material title" disabled className="h-9 text-sm font-medium opacity-60 cursor-not-allowed" style={{ borderColor: C.inputBorder, background: C.subtle }} />
                <div className="grid grid-cols-2 gap-2">
                  <SkuInput value={r.sku} onChange={v => updateRow(idx, 'sku', v)} className="h-9 text-xs" />
                  <Input type="number" inputMode="decimal" value={r.quantity} onChange={e => updateRow(idx, 'quantity', e.target.value)} className="h-9 text-xs" style={{ borderColor: C.inputBorder }} />
                </div>
                <Input value={r.description} onChange={e => updateRow(idx, 'description', e.target.value)} placeholder="Description" className="h-9 text-xs" style={{ borderColor: C.inputBorder }} />
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] uppercase tracking-wide font-medium block mb-1" style={{ color: C.textSecondary }}>Allowance</label>
                    <Input type="number" inputMode="decimal" value={r.material_allowance} onChange={e => updateRow(idx, 'material_allowance', e.target.value)} className="h-9 text-xs" style={{ borderColor: C.inputBorder }} />
                  </div>
                  <div>
                    <label className="text-[10px] uppercase tracking-wide font-medium block mb-1" style={{ color: C.textSecondary }}>Orig $</label>
                    <div className="h-9 flex items-center text-xs font-medium px-2 rounded-md border" style={{ borderColor: C.border, color: C.textPrimary }}>{num(r.unit_price).toFixed(2)}</div>
                  </div>
                </div>
                <div>
                  <label className="text-[10px] uppercase tracking-wide font-medium block mb-1" style={{ color: C.emerald }}>AFS Sold Unit Price</label>
                  <Input type="number" inputMode="decimal" value={r.price_per_unit_sold} onChange={e => updateRow(idx, 'price_per_unit_sold', e.target.value)} className="h-9 text-sm font-semibold" style={{ borderColor: C.emerald }} />
                </div>
                <div className="flex items-center justify-between text-xs pt-1 border-t" style={{ borderColor: C.border }}>
                  <span style={{ color: C.textSecondary }}>Per-row delta</span>
                  <span className="px-2 py-0.5 rounded-full font-semibold" style={{ background: C.amberBadgeBg, color: C.amberBadgeText }}>
                    {diff >= 0 ? '+' : '-'}${Math.abs(diff).toFixed(2)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* sticky action bar */}
        <div className="sticky bottom-0 px-4 py-3 border-t" style={{ background: C.white, borderColor: C.border }}>
          <div className="flex gap-2">
            <Button
              onClick={handleCreate}
              disabled={saving || loading || (!hasAfsDiffs && mode === 'create' && !existingAfsAddOn)}
              className="flex-1 h-11 text-sm font-semibold gap-2"
              style={{ background: C.emerald, color: C.white, borderRadius: 6 }}
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitBranch className="w-4 h-4" />}
              {saving ? actionLabel : 'Material Add-on/Credit & AFS'}
            </Button>
            {onRequestMaterialAddon && (
              <Button
                variant="outline"
                onClick={onRequestMaterialAddon}
                className="h-11 px-3 text-sm font-semibold gap-1.5 border-amber-300 text-amber-700 hover:bg-amber-50"
              >
                <MinusCircle className="w-4 h-4" /> Add-on / Credit
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ---- Desktop: 640px enterprise drawer ----
  return (
    <div className="fixed inset-0 z-[60] flex justify-end" style={{ background: 'rgba(15,23,42,0.45)' }} onClick={onClose}>
      <div
        className="h-full flex flex-col shadow-2xl"
        style={{ width: '880px', maxWidth: '94vw', background: C.white, borderLeft: `1px solid ${C.border}` }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header: original vs add-on comparison */}
        <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: C.border, background: C.slate }}>
          <div>
            <div className="text-[11px] uppercase tracking-[0.05em] font-semibold" style={{ color: '#94a3b8' }}>AFS Add-on Configurator</div>
            <div className="text-base font-semibold" style={{ color: C.white, fontFamily: 'Plus Jakarta Sans, Inter, sans-serif' }}>
              {parentQuote?.customer_name || '—'} · <span className="font-mono">{parentQuote?.quote_number || ''}</span>
            </div>
          </div>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-md" style={{ color: '#cbd5e1' }}>
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sticky comparison banner */}
        <div className="flex items-center gap-3 px-5 py-3 border-b" style={{ borderColor: C.border, background: C.subtle }}>
          <div className="flex-1">
            <div className="text-[10px] uppercase tracking-wide font-medium" style={{ color: C.textSecondary }}>Original Total</div>
            <div className="text-lg font-semibold" style={{ color: C.textPrimary, fontFamily: 'Plus Jakarta Sans, Inter, sans-serif' }}>${(originalTotal || 0).toFixed(2)}</div>
          </div>
          <ArrowRight className="w-4 h-4" style={{ color: C.textSecondary }} />
          <div className="flex-1">
            <div className="text-[10px] uppercase tracking-wide font-medium" style={{ color: C.textSecondary }}>Add-on Net</div>
            <div className="text-lg font-semibold" style={{ color: C.emerald, fontFamily: 'Plus Jakarta Sans, Inter, sans-serif' }}>${(totals.total || 0).toFixed(2)}</div>
          </div>
          <div className="flex-1 text-right">
            <div className="text-[10px] uppercase tracking-wide font-medium" style={{ color: C.textSecondary }}>Delta</div>
            <div className="inline-flex items-center px-2 py-0.5 rounded-full text-sm font-semibold" style={{ background: C.amberBadgeBg, color: C.amberBadgeText }}>
              {totals.subtotal >= 0 ? '+' : '-'}${Math.abs(totals.subtotal).toFixed(2)}
            </div>
          </div>
        </div>

        {/* Editable data table */}
        <div className="flex-1 overflow-auto">
          {loading ? (
            <div className="flex items-center justify-center py-16"><Loader2 className="w-6 h-6 animate-spin" style={{ color: C.textSecondary }} /></div>
          ) : rows.length === 0 ? (
            <div className="text-sm py-16 text-center" style={{ color: C.textSecondary }}>No material lines on this quote.</div>
          ) : (
            <>
              <div className="grid items-center gap-2 px-5 py-2 text-[10px] uppercase tracking-[0.05em] font-semibold border-b sticky top-0" style={{ color: C.textSecondary, background: C.white, borderColor: C.border, gridTemplateColumns: '1.6fr 1.2fr 0.7fr 0.5fr 0.6fr 0.7fr 0.7fr' }}>
                <span>Material Title</span>
                <span>SKU</span>
                <span className="text-right">Allowance</span>
                <span className="text-right">Qty</span>
                <span className="text-right">Orig $</span>
                <span className="text-right">AFS Sold $</span>
                <span className="text-right">Delta</span>
              </div>
              <div className="divide-y" style={{ borderColor: C.border }}>
                {rows.map((r, idx) => {
                  const diff = rowDiff(r);
                  return (
                    <div key={r._key} className="px-5 py-2" style={{ borderColor: C.border }}>
                      <div className="grid items-center gap-2" style={{ gridTemplateColumns: '1.6fr 1.2fr 0.7fr 0.5fr 0.6fr 0.7fr 0.7fr' }}>
                        <Input value={r.material} onChange={e => updateRow(idx, 'material', e.target.value)} placeholder="Material" disabled className="h-8 text-xs font-medium opacity-60 cursor-not-allowed" style={{ borderColor: C.inputBorder, background: C.subtle }} />
                        <SkuInput value={r.sku} onChange={v => updateRow(idx, 'sku', v)} className="h-8 text-xs" />
                        <Input type="number" inputMode="decimal" value={r.material_allowance} onChange={e => updateRow(idx, 'material_allowance', e.target.value)} className="h-8 text-xs text-right" style={{ borderColor: C.inputBorder }} />
                        <Input type="number" inputMode="decimal" value={r.quantity} onChange={e => updateRow(idx, 'quantity', e.target.value)} className="h-8 text-xs text-right" style={{ borderColor: C.inputBorder }} />
                        <div className="text-xs text-right font-medium" style={{ color: C.textPrimary }}>{num(r.unit_price).toFixed(2)}</div>
                        <Input type="number" inputMode="decimal" value={r.price_per_unit_sold} onChange={e => updateRow(idx, 'price_per_unit_sold', e.target.value)} className="h-8 text-xs text-right font-semibold" style={{ borderColor: C.emerald }} />
                        <div className="text-right">
                          <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold" style={{ background: C.amberBadgeBg, color: C.amberBadgeText }}>
                            {diff >= 0 ? '+' : '-'}${Math.abs(diff).toFixed(2)}
                          </span>
                        </div>
                      </div>
                      <Input value={r.description} onChange={e => updateRow(idx, 'description', e.target.value)} placeholder="Description" className="h-8 text-xs mt-1.5 w-full" style={{ borderColor: C.inputBorder }} />
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Sticky summary footer */}
        <div className="px-5 py-3 border-t flex items-center gap-4" style={{ borderColor: C.border, background: C.subtle }}>
          <div className="flex-1 flex items-center gap-5 text-xs">
            <div>
              <div className="text-[10px] uppercase tracking-wide font-medium" style={{ color: C.textSecondary }}>AFS Subtotal</div>
              <div className="text-sm font-semibold" style={{ color: C.textPrimary }}>${(totals.subtotal || 0).toFixed(2)}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wide font-medium" style={{ color: C.textSecondary }}>Tax ({totals.rate}%)</div>
              <div className="text-sm font-semibold" style={{ color: C.textPrimary }}>${(totals.tax || 0).toFixed(2)}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wide font-medium" style={{ color: C.textSecondary }}>Final Add-on Total</div>
              <div className="text-base font-semibold" style={{ color: C.emerald, fontFamily: 'Plus Jakarta Sans, Inter, sans-serif' }}>${(totals.total || 0).toFixed(2)}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              onClick={handleCreate}
              disabled={saving || loading || (!hasAfsDiffs && mode === 'create' && !existingAfsAddOn)}
              className="h-10 px-5 text-sm font-semibold gap-2"
              style={{ background: C.emerald, color: C.white, borderRadius: 6 }}
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitBranch className="w-4 h-4" />}
              Material Add-on/Credit & AFS
            </Button>
            {onRequestMaterialAddon && (
              <Button
                variant="outline"
                onClick={onRequestMaterialAddon}
                className="h-10 px-4 text-sm font-semibold gap-1.5 border-amber-300 text-amber-700 hover:bg-amber-50"
              >
                <MinusCircle className="w-4 h-4" /> Create Add-on / Credit
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}