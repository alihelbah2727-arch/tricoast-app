import { getAddOnType } from '@/lib/quoteUtils';

/**
 * Purchasing Hub — AFS materials folded into the parent job's material list.
 *
 * An AFS add-on keeps its own ServiceLineItems ("AFS Adjustment") and archived
 * MaterialLineItems (source 'AFS Archive') on the child quote, which is what
 * preserves the audit trail back to the change order. Purchasing no longer
 * shows that add-on as its own purchase order: its material changes are listed
 * inside the parent job's material list instead, each row still carrying the
 * originating add-on id / number.
 *
 * Rows are keyed by the record they came from (archive id, falling back to the
 * adjustment id), so a refresh or a hub reload can never list the same AFS
 * material twice.
 */

/** True when this MaterialOrder belongs to an AFS add-on quote. */
export function isAfsOrder(order, childQuoteByOrder) {
  const childQuote = childQuoteByOrder?.[order?.id];
  return !!childQuote && getAddOnType(childQuote) === 'afs';
}

/**
 * Split a job's child POs: AFS add-on POs are folded into the parent job's
 * material list (and hidden as separate POs), every other add-on PO stays a
 * PO of its own.
 */
export function splitChildOrders(childOrders, childQuoteByOrder) {
  const afsOrders = [];
  const otherChildOrders = [];
  (childOrders || []).forEach((o) => {
    if (isAfsOrder(o, childQuoteByOrder)) afsOrders.push(o);
    else otherChildOrders.push(o);
  });
  return { afsOrders, otherChildOrders };
}

/**
 * The parent job's material list: its own PO lines first, then the AFS changes
 * from its add-ons. Removed AFS lines are not orderable, so they stay in the
 * AFS changes view only.
 */
export function buildJobMaterialList({ lineItems, afsRows } = {}) {
  const seen = new Set();
  const rows = [];

  (lineItems || []).forEach((m) => {
    if (!m?.id || seen.has(m.id)) return;
    seen.add(m.id);
    rows.push({
      key: `line:${m.id}`,
      id: m.id,
      material: m.material || '',
      sku: m.sku || '',
      description: m.description || '',
      quantity: m.quantity ?? 1,
      unit_price: m.unit_price ?? 0,
      source: m.source || '',
      is_afs: false,
      afs_addon_id: null,
      afs_addon_number: '',
    });
  });

  (afsRows || []).forEach((r) => {
    if (!r || r.type === 'removed') return;
    const key = r.archiveId ? `afs:${r.archiveId}` : `afs:${r.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({
      key,
      id: r.archiveId || r.id,
      material: r.material || '',
      sku: r.sku || '',
      description: r.description || '',
      quantity: r.qty ?? 1,
      unit_price: r.newPrice ?? 0,
      source: 'AFS',
      // The link back to the change order the material came from.
      is_afs: true,
      afs_addon_id: r.addonId || null,
      afs_addon_number: r.addonNumber || '',
    });
  });

  return rows;
}