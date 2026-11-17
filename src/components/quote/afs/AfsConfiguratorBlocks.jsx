import React from 'react';
import { Button } from '@/components/ui/button';
import { RotateCcw, Trash2, Loader2 } from 'lucide-react';
import { useAfsLabels } from '@/lib/i18n/afsFr';

// Design contract palette (enterprise AFS configurator)
const C = {
  white: '#ffffff',
  subtle: '#f8fafc',
  border: '#e2e8f0',
  emerald: '#10b981',
  amberBadgeText: '#92400e',
  textPrimary: '#0f172a',
  textSecondary: '#64748b',
};

const money = (v) => `$${Math.abs(Number(v) || 0).toFixed(2)}`;

/** Structured "what changed" preview — mirrors the contract notes the backend records. */
export function AfsContractNotesPreview({ preview, previewCount }) {
  const tx = useAfsLabels();
  const row = (label, detail, net, color, key) => (
    <div key={key} className="text-[11px] leading-snug flex justify-between gap-2" style={{ color: C.textPrimary }}>
      <span className="min-w-0 truncate">{label} — {detail}</span>
      <span className="shrink-0 font-semibold" style={{ color }}>{net}</span>
    </div>
  );

  return (
    <div className="rounded-md border px-3 py-2.5" style={{ background: C.subtle, borderColor: C.border }}>
      <div className="text-[10px] uppercase tracking-wide font-semibold mb-1.5" style={{ color: C.textSecondary }}>
        {tx('Contract notes preview · what changed')}
      </div>
      {previewCount === 0 ? (
        <div className="text-[11px] py-1.5" style={{ color: C.textSecondary }}>
          {tx('No contract notes yet — adjustments will appear here as you make changes.')}
        </div>
      ) : (
        <div className="space-y-2">
          {preview.changes.length > 0 && (
            <div>
              <div className="text-[10px] font-semibold mb-0.5" style={{ color: C.amberBadgeText }}>
                {tx('Price changes ({n})', { n: preview.changes.length })}
              </div>
              {preview.changes.map((c, i) => row(c.label, c.detail, c.net, c.diff >= 0 ? C.emerald : '#dc2626', `c${i}`))}
            </div>
          )}
          {preview.additions.length > 0 && (
            <div>
              <div className="text-[10px] font-semibold mb-0.5" style={{ color: C.emerald }}>
                {tx('Added ({n})', { n: preview.additions.length })}
              </div>
              {preview.additions.map((a, i) => row(a.label, a.detail, a.net, C.emerald, `a${i}`))}
            </div>
          )}
          {preview.removals.length > 0 && (
            <div>
              <div className="text-[10px] font-semibold mb-0.5" style={{ color: '#dc2626' }}>
                {tx('Removed ({n})', { n: preview.removals.length })}
              </div>
              {preview.removals.map((rm, i) => row(rm.label, rm.detail, rm.net, '#dc2626', `r${i}`))}
            </div>
          )}
          {preview.svcChanges.length > 0 && (
            <div>
              <div className="text-[10px] font-semibold mb-0.5" style={{ color: C.amberBadgeText }}>
                {tx('Service changes ({n})', { n: preview.svcChanges.length })}
              </div>
              {preview.svcChanges.map((c, i) => row(c.label, c.detail, c.net, c.diff >= 0 ? C.emerald : '#dc2626', `sc${i}`))}
            </div>
          )}
          {preview.svcAdditions.length > 0 && (
            <div>
              <div className="text-[10px] font-semibold mb-0.5" style={{ color: C.emerald }}>
                {tx('Services added ({n})', { n: preview.svcAdditions.length })}
              </div>
              {preview.svcAdditions.map((a, i) => row(a.label, a.detail, a.net, C.emerald, `sa${i}`))}
            </div>
          )}
          {preview.svcRemovals.length > 0 && (
            <div>
              <div className="text-[10px] font-semibold mb-0.5" style={{ color: '#dc2626' }}>
                {tx('Services removed ({n})', { n: preview.svcRemovals.length })}
              </div>
              {preview.svcRemovals.map((rm, i) => row(rm.label, rm.detail, rm.net, '#dc2626', `sr${i}`))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Removed rows held for a credit, each with a Restore action. */
export function AfsRemovedItemsBlock({ rows, isLocked, onRestore, kind = 'material' }) {
  const tx = useAfsLabels();
  if (!rows || rows.length === 0) return null;
  return (
    <div className="rounded-md border px-3 py-2.5" style={{ borderColor: '#fecaca', background: '#fef2f2' }}>
      <div className="text-[10px] uppercase tracking-wide font-semibold mb-1.5" style={{ color: '#dc2626' }}>
        {kind === 'service'
          ? tx('Removed services ({n}) — credited back', { n: rows.length })
          : tx('Removed materials ({n}) — credited back', { n: rows.length })}
      </div>
      <div className="space-y-1">
        {rows.map((r, i) => {
          const originalVal = Number(r.retail) > 0 ? Number(r.retail) : Number(r.total_allowance);
          const label = kind === 'service'
            ? (r.line_item_name || '—')
            : `${r.material || '—'} (${r.sku || 'N/A'})`;
          const shown = kind === 'service'
            ? (Number(r.total_price) > 0 ? Number(r.total_price) : Number(r.unit_price) * (Number(r.quantity) || 1))
            : originalVal;
          return (
            <div key={i} className="text-[11px] leading-snug flex items-center justify-between gap-2" style={{ color: C.textPrimary }}>
              <span className="min-w-0 truncate">{label}</span>
              <span className="shrink-0 flex items-center gap-2">
                <span className="font-semibold" style={{ color: '#dc2626' }}>-{money(shown)}</span>
                {!isLocked && (
                  <button onClick={() => onRestore(i)} className="text-[10px] text-emerald-600 hover:underline">
                    {tx('Restore')}
                  </button>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Confirm wiping every AFS price before saving an empty add-on. */
export function AfsClearConfirmCard({ open, onCancel, onConfirm }) {
  const tx = useAfsLabels();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center" style={{ background: 'rgba(15,23,42,0.5)' }}>
      <div className="mx-4 w-full max-w-sm rounded-lg border shadow-xl p-5" style={{ background: C.white, borderColor: C.border }}>
        <div className="text-sm font-semibold" style={{ color: C.textPrimary }}>{tx('Clear all AFS adjustments?')}</div>
        <div className="text-xs mt-1.5" style={{ color: C.textSecondary }}>
          {tx('Every AFS sold price has been removed. Saving will clear the existing add-on contract and remove all recorded adjustments.')}
        </div>
        <div className="flex gap-2 mt-4">
          <Button variant="outline" onClick={onCancel} className="flex-1 h-9 text-xs font-semibold" style={{ borderRadius: 6 }}>
            {tx('Cancel')}
          </Button>
          <Button onClick={onConfirm} className="flex-1 h-9 text-xs font-semibold gap-1.5" style={{ background: '#dc2626', color: '#fff', borderRadius: 6 }}>
            <Trash2 className="w-3.5 h-3.5" /> {tx('Clear add-on')}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Confirm the toolbar's "Clear All" — wipes saved and unsaved adjustments. */
export function AfsClearAllCard({ open, onCancel, onConfirm, hasSavedAddon, clearing }) {
  const tx = useAfsLabels();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center" style={{ background: 'rgba(15,23,42,0.5)' }}>
      <div className="mx-4 w-full max-w-sm rounded-lg border shadow-xl p-5" style={{ background: C.white, borderColor: C.border }}>
        <div className="flex items-center gap-2">
          <RotateCcw className="w-4 h-4" style={{ color: '#dc2626' }} />
          <div className="text-sm font-semibold" style={{ color: C.textPrimary }}>{tx('Clear all AFS adjustments?')}</div>
        </div>
        <div className="text-xs mt-1.5" style={{ color: C.textSecondary }}>
          {tx('This removes every AFS adjustment')}
          {hasSavedAddon ? tx(' — including the ones already saved on this add-on —') : ''}
          {tx(' and resets the configurator to the original contract so you can start over. This cannot be undone.')}
        </div>
        <div className="flex gap-2 mt-4">
          <Button variant="outline" onClick={onCancel} disabled={clearing} className="flex-1 h-9 text-xs font-semibold" style={{ borderRadius: 6 }}>
            {tx('Cancel')}
          </Button>
          <Button onClick={onConfirm} disabled={clearing} className="flex-1 h-9 text-xs font-semibold gap-1.5" style={{ background: '#dc2626', color: '#fff', borderRadius: 6 }}>
            {clearing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />} {tx('Yes, clear all')}
          </Button>
        </div>
      </div>
    </div>
  );
}