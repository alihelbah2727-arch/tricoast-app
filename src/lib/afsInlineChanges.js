// Inline AFS change comparison for the final PO list.
// Joins each AFS change row (from useAfsChanges) back to the original material
// line it adjusts on the sold contract, and lists every field that actually
// changed — material name, SKU, description, quantity and unit price.
// Only real differences are reported, so an unchanged field never shows up.

const num = (v) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};
const str = (v) => (v == null ? '' : String(v).trim());
const low = (v) => str(v).toLowerCase();
const money = (v) => `$${num(v).toFixed(2)}`;

const TYPE_LABEL = {
  added: 'Added after signing',
  removed: 'Removed after signing',
  adjusted: 'AFS price / scope adjustment',
};

const SHORT_LABEL = { Quantity: 'Qty', 'Unit price': 'Price' };

/**
 * One-line, plain-language summary of what an AFS changed on a material line,
 * e.g. "Qty 20 → 24 · Price $2.98 → $3.49". Shown inline on the PO row so the
 * change is readable without expanding anything.
 */
export function summarizeAfsChanges(changes) {
  return (changes || [])
    .map((c) => `${SHORT_LABEL[c.label] || c.label} ${c.from} → ${c.to}`)
    .join(' · ');
}

/**
 * @param {array} afsRows        rows from useAfsChanges (archive-backed)
 * @param {array} parentMaterials the job's own MaterialLineItems
 * @returns {Map<string, {label: string, changes: Array<{key,label,from,to}>}>} keyed by parent material id
 */
export function buildAfsChangeMap(afsRows, parentMaterials) {
  const map = new Map();
  const parents = parentMaterials || [];
  if (!afsRows?.length || !parents.length) return map;

  const matchParent = (name, sku) => {
    const nm = low(name);
    const sk = low(sku);
    if (!nm && !sk) return null;
    return (nm && sk ? parents.find((m) => low(m.material) === nm && low(m.sku) === sk) : null)
      || (nm ? parents.find((m) => low(m.material) === nm) : null)
      || (sk ? parents.find((m) => low(m.sku) === sk) : null)
      || null;
  };

  afsRows.forEach((row) => {
    const parent = (row.origMaterial || row.origSku ? matchParent(row.origMaterial, row.origSku) : null)
      || matchParent(row.material, row.sku);
    if (!parent?.id) return;

    const origQty = num(row.origQty) || num(parent.quantity) || 1;
    const origUnit = num(row.origQty) > 0 && num(row.original) > 0
      ? num(row.original) / num(row.origQty)
      : num(parent.unit_price);
    const newQty = num(row.qty) || origQty;
    const newUnit = num(row.newUnitPrice) || (num(row.qty) > 0 ? num(row.amount) / num(row.qty) : 0);

    const changes = [];
    const add = (key, label, from, to, format) => {
      if (format === 'money') {
        // A zero on either side means the AFS row carries no comparable price
        // (no archive price recorded, or a removed line) — not a price change.
        if (num(from) <= 0 || num(to) <= 0) return;
        if (Math.abs(num(to) - num(from)) < 0.005) return;
        changes.push({ key, label, from: money(from), to: money(to) });
        return;
      }
      if (format === 'qty') {
        if (num(to) === num(from)) return;
        changes.push({ key, label, from: String(num(from)), to: String(num(to)) });
        return;
      }
      const fa = str(from);
      const fb = str(to);
      if (!fb || fa === fb) return;
      changes.push({ key, label, from: fa || '—', to: fb });
    };

    add('material', 'Material', row.origMaterial || parent.material, row.material || parent.material);
    add('sku', 'SKU', row.origSku || parent.sku, row.sku || parent.sku);
    add('description', 'Description', row.origDescription || parent.description, row.description || parent.description);
    add('quantity', 'Quantity', origQty, newQty, 'qty');
    add('unit_price', 'Unit price', origUnit, newUnit, 'money');

    if (changes.length === 0) return;

    const label = `${TYPE_LABEL[row.type] || TYPE_LABEL.adjusted}${row.addonNumber ? ` · ${row.addonNumber}` : ''}`;
    const existing = map.get(parent.id);
    if (!existing) {
      map.set(parent.id, { label, changes });
      return;
    }
    const seen = new Set(existing.changes.map((c) => `${c.key}|${c.to}`));
    changes.forEach((c) => {
      if (seen.has(`${c.key}|${c.to}`)) return;
      seen.add(`${c.key}|${c.to}`);
      existing.changes.push(c);
    });
    if (!existing.label.includes(label)) existing.label = `${existing.label} + ${label}`;
  });

  return map;
}