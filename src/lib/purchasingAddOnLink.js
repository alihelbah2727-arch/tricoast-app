import { getAddOnType } from '@/lib/quoteUtils';

/**
 * Add-on / AFS purchasing link helpers.
 *
 * Add-on and AFS quotes carry Quote.parent_quote_id (see getAddOnType). Their
 * MaterialOrders are linked to the parent quote's primary MaterialOrder via
 * MaterialOrder.parent_material_order_id so every purchasing surface can fold
 * the add-on POs under the parent job instead of surfacing them as separate
 * standalone jobs.
 */

export function isAddOnQuote(q) {
  return !!getAddOnType(q);
}

export function quotesByIdMap(quotes) {
  const m = {};
  quotes.forEach((q) => { m[q.id] = q; });
  return m;
}

/**
 * Resolve the parent quote's primary (oldest) MaterialOrder for an add-on quote.
 * Returns null when the parent quote has no MaterialOrder yet.
 */
export function resolveParentMaterialOrder(addOnQuote, materialOrders, qById) {
  if (!addOnQuote?.parent_quote_id) return null;
  const parentQuote = qById?.[addOnQuote.parent_quote_id];
  const matches = materialOrders
    .filter(
      (o) =>
        o.quote_id === addOnQuote.parent_quote_id ||
        (parentQuote && o.order_number === parentQuote.quote_number)
    )
    .sort((a, b) => new Date(a.created_date || 0) - new Date(b.created_date || 0));
  return matches[0] || null;
}

/** { parentQuoteId: [childQuote, ...] } — add-on quotes only (excludes regular quotes). */
export function buildChildQuotesByParent(quotes) {
  const m = {};
  quotes.forEach((q) => {
    if (q.parent_quote_id && getAddOnType(q)) {
      (m[q.parent_quote_id] = m[q.parent_quote_id] || []).push(q);
    }
  });
  return m;
}

/** { parentMaterialOrderId: [childOrder, ...] } — orders explicitly linked to a parent PO. */
export function buildChildOrdersByParent(materialOrders) {
  const m = {};
  materialOrders.forEach((o) => {
    if (o.parent_material_order_id) {
      (m[o.parent_material_order_id] = m[o.parent_material_order_id] || []).push(o);
    }
  });
  return m;
}

/** All MaterialOrder ids that belong to a quote (parent or any of its add-ons). */
export function orderIdsForJobFamily(parentQuoteId, childQuotesByParent, ordersByQuote) {
  const ids = new Set(ordersByQuote[parentQuoteId]?.map((o) => o.id) || []);
  (childQuotesByParent[parentQuoteId] || []).forEach((cq) => {
    (ordersByQuote[cq.id] || []).forEach((o) => ids.add(o.id));
  });
  return ids;
}