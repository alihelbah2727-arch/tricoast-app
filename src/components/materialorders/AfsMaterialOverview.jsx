import React from 'react';
import AfsFinalItemList from './AfsFinalItemList';

/**
 * Plain-language header for a job's material changes, shown above the PO table.
 * Answers the three questions the badges alone leave open:
 *   - what is original (on the signed contract),
 *   - what an AFS added (order it),
 *   - what an AFS removed (do NOT order it, it is not on this PO).
 */

const CHIP = 'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide';

export default function AfsMaterialOverview({ rows = [], changeMap, items = [] }) {
  if (!rows.length) return null;

  const added = rows.filter((r) => r.type === 'added' && Number(r.amount) > 0);
  const removed = rows.filter((r) => r.type === 'removed');
  const changed = changeMap ? changeMap.size : 0;

  return (
    <div className="no-print rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2.5 mb-3">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[11px] font-semibold text-foreground">AFS changes on this job:</span>

        <span className={CHIP} style={{ color: '#065F46', background: '#D1FAE5', border: '1px solid #6EE7B7' }}>
          {added.length} added
        </span>
        <span className={CHIP} style={{ color: '#1E40AF', background: '#DBEAFE', border: '1px solid #93C5FD' }}>
          {changed} changed
        </span>
        <span className={CHIP} style={{ color: '#991B1B', background: '#FEE2E2', border: '1px solid #FCA5A5' }}>
          {removed.length} removed
        </span>
      </div>

      <p className="text-[11px] text-muted-foreground mt-1.5 leading-relaxed">
        <span className="font-semibold text-foreground">Original</span> = came from the signed contract (unchanged).
        {' '}<span className="font-semibold text-[#9A3412]">AFS</span> = added or changed after signing — the change is written under the material.
        {' '}<span className="font-semibold text-[#991B1B]">Removed</span> = cancelled after signing, so it is not on this PO.
      </p>

      {removed.length > 0 && (
        <div className="mt-1.5 rounded-md border border-red-200 bg-red-50 px-2 py-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wide text-red-700 mb-0.5">
            Removed by AFS — do not order
          </p>
          <ul className="text-[11px] text-red-800 list-disc pl-4 leading-snug">
            {removed.map((r) => (
              <li key={r.id}>
                {r.material || 'Unnamed material'}
                {r.sku ? ` · SKU ${r.sku}` : ''}
                {r.addonNumber ? ` · ${r.addonNumber}` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}

      {items.length > 0 && <AfsFinalItemList items={items} />}
    </div>
  );
}