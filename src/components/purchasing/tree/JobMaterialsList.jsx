import React, { useMemo, useState } from 'react';
import { Package, ChevronDown, ChevronRight, GitBranch, FileCheck2 } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { buildJobMaterialList } from '@/lib/purchasingAfsMaterials';
import MaterialOriginTag from '@/components/materialorders/MaterialOriginTag';

// The parent job's material list in the Purchasing Hub. AFS changes made after
// signing are listed here as part of the same job instead of sitting on a
// separate AFS purchase order — each AFS row still shows the change order it
// came from, so the trail back to the add-on is kept.
export default function JobMaterialsList({ lineItems = [], afsRows = [], collapsedByDefault = false }) {
  const [open, setOpen] = useState(!collapsedByDefault);

  const rows = useMemo(() => buildJobMaterialList({ lineItems, afsRows }), [lineItems, afsRows]);
  const afsCount = rows.filter((r) => r.is_afs).length;
  const originalCount = rows.length - afsCount;
  const total = rows.reduce((s, r) => s + (Number(r.unit_price) || 0) * (Number(r.quantity) || 1), 0);

  if (rows.length === 0) {
    return (
      <div className="border border-dashed border-border rounded-lg p-3 text-center text-xs text-muted-foreground">
        No materials on this job yet — they are added on the PO Page or by an AFS change.
      </div>
    );
  }

  return (
    <div className="border border-border rounded-lg bg-card overflow-hidden">
      <button
        className="w-full flex items-center gap-2 px-3 py-2 hover:bg-muted/30 transition-colors text-left"
        onClick={() => setOpen((o) => !o)}
      >
        {open ? <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />}
        <Package className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Job Materials ({rows.length})</span>
        {originalCount > 0 && (
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-700 bg-slate-100 border border-slate-300 rounded-full px-1.5 py-0.5">
            <FileCheck2 className="w-3 h-3" /> {originalCount} original
          </span>
        )}
        {afsCount > 0 && (
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-orange-700 bg-orange-50 border border-orange-200 rounded-full px-1.5 py-0.5">
            <GitBranch className="w-3 h-3" /> {afsCount} from AFS
          </span>
        )}
        <span className="ml-auto text-xs font-semibold tabular-nums">{formatCurrency(total)}</span>
      </button>

      {open && (
        <div className="border-t border-border">
          <div className="grid grid-cols-[1fr_auto_auto] gap-2 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground bg-muted/30">
            <span>Material</span>
            <span className="text-right">Qty</span>
            <span className="text-right w-20">Price</span>
          </div>
          <ul className="divide-y divide-border/60 max-h-72 overflow-y-auto">
            {rows.map((r) => (
              <li
                key={r.key}
                className={`grid grid-cols-[1fr_auto_auto] gap-2 px-3 py-1.5 items-start border-l-2 ${
                  r.is_afs ? 'bg-orange-50/50 border-l-orange-400' : 'bg-card border-l-slate-300'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs font-medium truncate" title={r.material}>{r.material || '—'}</span>
                    <MaterialOriginTag afs={r.is_afs} className="shrink-0" />
                  </div>
                  <div className="text-[10px] text-muted-foreground truncate">
                    {r.sku ? <span className="font-mono">{r.sku}</span> : null}
                    {r.sku && r.afs_addon_number ? ' · ' : null}
                    {r.afs_addon_number ? `${r.afs_addon_number} (AFS)` : null}
                    {!r.sku && !r.afs_addon_number && (r.source || '—')}
                  </div>
                </div>
                <span className="text-xs tabular-nums text-right">{r.quantity}</span>
                <span className="text-xs tabular-nums text-right w-20">{formatCurrency(Number(r.unit_price) || 0)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}