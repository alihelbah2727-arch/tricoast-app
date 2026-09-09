/**
 * Groups merged-quote line items by their SOURCE QUOTE so that quotes sharing
 * the same renovation type still get separate headers (labelled with a "#N"
 * suffix for duplicates).
 *
 * Falls back to grouping by `source_renovation_type` for legacy merges whose
 * items were not tagged with `source_quote_id`.
 *
 * @param {Array}  lineItems    service or material line items (each may carry
 *                              `source_quote_id` and `source_renovation_type`)
 * @param {Array}  sourceQuotes the Quote records referenced by merged_from_quote_ids (ordered)
 * @param {Object} quote        the merged quote (used for renovation_type fallback)
 * @returns {Array<{key:string,label:string,items:Array}>} ordered groups
 */
export function buildMergedGroups(lineItems, sourceQuotes, quote) {
  const items = lineItems || [];
  const sources = (sourceQuotes || []).filter(Boolean);
  const fallbackReno = quote?.renovation_type || 'Other';

  if (items.some(it => it.source_quote_id)) {
    const byId = {};
    items.forEach(it => {
      const k = it.source_quote_id || '__none__';
      (byId[k] = byId[k] || []).push(it);
    });

    // Detect duplicate renovation types across source quotes for "#N" labels
    const typeCounts = sources.reduce((acc, sq) => {
      const rt = sq.renovation_type || fallbackReno;
      acc[rt] = (acc[rt] || 0) + 1;
      return acc;
    }, {});
    const typeIdx = {};
    const groups = [];
    sources.forEach(sq => {
      const rt = sq.renovation_type || fallbackReno;
      typeIdx[rt] = (typeIdx[rt] || 0) + 1;
      const label = typeCounts[rt] > 1 ? `${rt} #${typeIdx[rt]}` : rt;
      const groupItems = byId[sq.id] || [];
      if (groupItems.length) groups.push({ key: sq.id, label, items: groupItems });
    });
    // Any items not tied to a known source quote
    if (byId['__none__'] && byId['__none__'].length) {
      groups.push({ key: '__none__', label: fallbackReno, items: byId['__none__'] });
    }
    return groups;
  }

  // Legacy: no source_quote_id — group by renovation type
  const byReno = {};
  const order = [];
  items.forEach(it => {
    const k = it.source_renovation_type || fallbackReno;
    if (!byReno[k]) { byReno[k] = []; order.push(k); }
    byReno[k].push(it);
  });
  return order.map(k => ({ key: k, label: k, items: byReno[k] }));
}