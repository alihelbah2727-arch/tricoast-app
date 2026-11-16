import { useMemo } from 'react';
import { buildAfsChangeMap } from '@/lib/afsInlineChanges';

/**
 * The final item list for a job's purchase order: what the PO actually orders
 * once every AFS change is applied — the original contract lines (annotated
 * with the fields an AFS changed), the lines an AFS added, and the lines an AFS
 * removed (kept visible, struck through, so nothing silently disappears).
 *
 * Also returns the removed lines that have no matching line in the PO tables,
 * so the table can list them as "do not order".
 */
export function useFinalPoItems({ materials, afsChangeRows, afsChangeMap, sendableMaterials, alreadySentMaterials }) {
  const finalItems = useMemo(() => {
    const parentItems = (materials || []).map((m) => {
      const change = afsChangeMap?.get(m.id) || null;
      return {
        id: m.id,
        material: m.material,
        sku: m.sku || '',
        quantity: m.quantity ?? 1,
        unit_price: m.unit_price ?? 0,
        status: change ? 'changed' : 'original',
        change,
      };
    });

    const addedItems = (afsChangeRows || [])
      .filter((r) => r.type === 'added')
      .map((r) => ({
        id: `afs:${r.id}`,
        material: r.material || '—',
        sku: r.sku || '',
        quantity: r.qty || 1,
        unit_price: r.qty > 0 ? r.amount / r.qty : (r.newPrice || 0),
        status: 'added',
      }));

    const orderableNames = new Set(parentItems.map((i) => String(i.material || '').trim().toLowerCase()));
    addedItems.forEach((i) => orderableNames.add(String(i.material || '').trim().toLowerCase()));

    const removedItems = (afsChangeRows || [])
      .filter((r) => r.type === 'removed' && !orderableNames.has(String(r.material || '').trim().toLowerCase()))
      .map((r) => ({
        id: `afs-removed:${r.id}`,
        material: r.material || '—',
        sku: r.sku || '',
        quantity: r.qty || 1,
        unit_price: r.newPrice || 0,
        status: 'removed',
      }));

    return [...parentItems, ...addedItems, ...removedItems];
  }, [materials, afsChangeMap, afsChangeRows]);

  const removedTableRows = useMemo(() => {
    const inTable = new Set([
      ...(sendableMaterials || []).map((m) => String(m.material || '').trim().toLowerCase()),
      ...(alreadySentMaterials || []).map((m) => String(m.material || '').trim().toLowerCase()),
    ]);
    return (afsChangeRows || []).filter((r) => {
      if (r.type !== 'removed') return false;
      return !inTable.has(String(r.material || '').trim().toLowerCase());
    });
  }, [afsChangeRows, sendableMaterials, alreadySentMaterials]);

  return { finalItems, removedTableRows };
}

export { buildAfsChangeMap };