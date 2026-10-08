import React, { useMemo } from 'react';
import { formatCurrency } from '@/lib/quoteUtils';

// Mirrors the "Contract notes preview · what changed" block from the AFS
// Configurator so the Purchasing / Material Order page sees the exact same
// summary of what the AFS add-on changed on the sold contract: price changes,
// additions, removals, and service additions/removals.
const C = {
  subtle: '#f8fafc',
  border: '#e2e8f0',
  emerald: '#10b981',
  amberBadgeText: '#92400e',
  textPrimary: '#0f172a',
  textSecondary: '#64748b',
  red: '#dc2626',
};

const num = (v) => Number(v) || 0;

// Parse an AFS Service Adjustment ServiceLineItem into an added/removed entry.
const SVC_PREFIXES = ['Added service — ', 'Service adjustment — ', 'Removed service — '];
function parseServiceLine(s) {
  const name = s.line_item_name || '';
  let kind = null;
  let base = name;
  for (const p of SVC_PREFIXES) {
    if (name.startsWith(p)) {
      base = name.slice(p.length).trim();
      kind = p.startsWith('Removed') ? 'removed' : 'added';
      break;
    }
  }
  if (!kind) return null;
  // Strip a trailing "(#service_number)" if present — service numbers are dotted
  // (e.g. "10.10.57"), so match digits and dots.
  const m = base.match(/^(.*?)\s*\(#?\d+(?:\.\d+)*\)\s*$/);
  const label = m ? m[1].trim() : base;
  return { kind, label, total: num(s.total_price) || num(s.unit_price) };
}

export default function AfsContractNotesPreview({ rows = [], serviceLines = [] }) {
  const groups = useMemo(() => {
    const priceChanges = [];
    const additions = [];
    const removals = [];

    rows.forEach((r) => {
      if (r.type === 'added') {
        const afsTotal = num(r.newPrice) * (num(r.qty) || 1);
        additions.push({
          label: `${r.material || '—'} (${r.sku || 'N/A'})`,
          detail: `Added · Qty ${num(r.qty).toFixed(2)} @ ${formatCurrency(num(r.newPrice))}`,
          net: `+${formatCurrency(afsTotal)}`,
          diff: afsTotal,
        });
      } else if (r.type === 'removed') {
        const originalVal = num(r.original);
        removals.push({
          label: `${r.material || '—'} (${r.sku || 'N/A'})`,
          detail: 'Removed · credit back',
          net: `-${formatCurrency(originalVal)}`,
          diff: -originalVal,
        });
      } else {
        // adjusted
        const originalVal = num(r.original);
        const afsTotal = num(r.newPrice) * (num(r.qty) || 1);
        const diff = afsTotal - originalVal;
        priceChanges.push({
          label: `${r.material || '—'} (${r.sku || 'N/A'})`,
          detail: `Original ${formatCurrency(originalVal)} → AFS ${formatCurrency(afsTotal)}`,
          net: `${diff >= 0 ? '+' : '-'}${formatCurrency(Math.abs(diff))}`,
          diff,
        });
      }
    });

    const svcAdditions = [];
    const svcRemovals = [];
    (serviceLines || []).forEach((s) => {
      const parsed = parseServiceLine(s);
      if (!parsed) return;
      if (parsed.kind === 'added') {
        svcAdditions.push({
          label: parsed.label,
          detail: `Added service · ${formatCurrency(parsed.total)}`,
          net: `+${formatCurrency(parsed.total)}`,
          diff: parsed.total,
        });
      } else {
        const val = Math.abs(parsed.total);
        svcRemovals.push({
          label: parsed.label,
          detail: 'Removed service · credit back',
          net: `-${formatCurrency(val)}`,
          diff: -val,
        });
      }
    });

    return { priceChanges, additions, removals, svcAdditions, svcRemovals };
  }, [rows, serviceLines]);

  const total =
    [...groups.priceChanges, ...groups.additions, ...groups.removals, ...groups.svcAdditions, ...groups.svcRemovals]
      .reduce((sum, g) => sum + g.diff, 0);

  const sections = [
    { key: 'price', heading: 'Price changes', color: C.amberBadgeText, items: groups.priceChanges },
    { key: 'add', heading: 'Added', color: C.emerald, items: groups.additions },
    { key: 'remove', heading: 'Removed', color: C.red, items: groups.removals },
    { key: 'svcadd', heading: 'Services added', color: C.emerald, items: groups.svcAdditions },
    { key: 'svcremove', heading: 'Services removed', color: C.red, items: groups.svcRemovals },
  ].filter((s) => s.items.length > 0);

  if (sections.length === 0) return null;

  return (
    <div className="rounded-md border px-3 py-2.5 mt-3" style={{ background: C.subtle, borderColor: C.border }}>
      <div className="flex items-center justify-between mb-1.5">
        <div className="text-[10px] uppercase tracking-wide font-semibold" style={{ color: C.textSecondary }}>
          Contract notes preview · what changed
        </div>
        <div className="text-[11px] font-semibold" style={{ color: total >= 0 ? C.emerald : C.red }}>
          Net {total >= 0 ? '+' : '-'}{formatCurrency(Math.abs(total))}
        </div>
      </div>
      <div className="space-y-2">
        {sections.map((sec) => (
          <div key={sec.key}>
            <div className="text-[10px] font-semibold mb-0.5" style={{ color: sec.color }}>
              {sec.heading} ({sec.items.length})
            </div>
            {sec.items.map((c, i) => (
              <div key={`${sec.key}${i}`} className="text-[11px] leading-snug flex justify-between gap-2" style={{ color: C.textPrimary }}>
                <span className="min-w-0 break-words">{c.label} — {c.detail}</span>
                <span className="shrink-0 font-semibold whitespace-nowrap" style={{ color: c.diff >= 0 ? C.emerald : C.red }}>{c.net}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}