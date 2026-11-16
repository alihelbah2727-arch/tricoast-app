import React from 'react';
import { summarizeAfsChanges } from '@/lib/afsInlineChanges';

/**
 * The final list of items this PO will actually order, after every AFS change
 * has been applied: the original contract lines (unchanged), the lines an AFS
 * changed, the lines an AFS added, and — struck through — the lines an AFS
 * removed so purchasing can see the whole picture in one place.
 */

const STATUS_TONE = {
  original: { label: 'Original', color: '#475569', background: '#F1F5F9', border: '1px solid #CBD5E1' },
  changed: { label: 'Changed by AFS', color: '#9A3412', background: '#FFEDD5', border: '1px solid #FDBA74' },
  added: { label: 'Added by AFS', color: '#065F46', background: '#D1FAE5', border: '1px solid #6EE7B7' },
  removed: { label: 'Removed by AFS', color: '#991B1B', background: '#FEE2E2', border: '1px solid #FCA5A5' },
};

const money = (v) => `$${Number(v || 0).toFixed(2)}`;

export default function AfsFinalItemList({ items = [] }) {
  if (!items.length) return null;

  const orderable = items.filter((i) => i.status !== 'removed');
  const total = orderable.reduce((sum, i) => sum + Number(i.quantity || 0) * Number(i.unit_price || 0), 0);
  const hasRemoved = items.some((i) => i.status === 'removed');

  return (
    <div className="mt-2.5 rounded-md border border-border bg-card overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-border bg-muted/40">
        <p className="text-[11px] font-semibold text-foreground">
          Final item list — {orderable.length} item{orderable.length === 1 ? '' : 's'} to order
        </p>
        <p className="text-[11px] font-semibold text-foreground">{money(total)}</p>
      </div>

      <table className="w-full border-collapse">
        <thead>
          <tr className="text-[9px] font-bold uppercase tracking-wide text-muted-foreground">
            <th className="text-left px-3 py-1">Material</th>
            <th className="text-left px-2 py-1">SKU</th>
            <th className="text-center px-2 py-1">Qty</th>
            <th className="text-right px-2 py-1">Unit</th>
            <th className="text-right px-3 py-1">Status</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const tone = STATUS_TONE[item.status] || STATUS_TONE.original;
            const removed = item.status === 'removed';
            return (
              <tr key={item.id} className="border-t border-border/60 align-top">
                <td className="px-3 py-1.5">
                  <span className={`text-[11px] ${removed ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
                    {item.material || '—'}
                  </span>
                  {item.change?.changes?.length > 0 && (
                    <div className="text-[10px] leading-snug" style={{ color: '#B4460F' }}>
                      {summarizeAfsChanges(item.change.changes)}
                    </div>
                  )}
                </td>
                <td className="px-2 py-1.5 text-[10px] font-mono text-muted-foreground">{item.sku || '—'}</td>
                <td className={`px-2 py-1.5 text-[11px] text-center ${removed ? 'line-through text-muted-foreground' : ''}`}>
                  {item.quantity ?? '—'}
                </td>
                <td className={`px-2 py-1.5 text-[11px] text-right ${removed ? 'line-through text-muted-foreground' : ''}`}>
                  {money(item.unit_price)}
                </td>
                <td className="px-3 py-1.5 text-right">
                  <span
                    style={{
                      ...tone,
                      display: 'inline-block',
                      fontSize: '9px',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                      lineHeight: 1,
                      padding: '2px 6px',
                      borderRadius: '999px',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {tone.label}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {hasRemoved && (
        <p className="px-3 py-1.5 text-[10px] text-red-800 border-t border-border bg-red-50">
          Struck-through items were removed by an AFS — they are excluded from this order.
        </p>
      )}
    </div>
  );
}