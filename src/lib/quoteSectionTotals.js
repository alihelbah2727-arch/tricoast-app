/**
 * A price per renovation on a quote that holds more than one renovation.
 *
 * Each renovation's own line items are priced the same way the quote prices
 * them (service totals plus materials at the 55% markup, or raw cost for a Tile
 * Install). The quote-level additions (condo charge, contingency, permit) are
 * spread across the renovations in proportion to their own value, so the
 * renovation totals always add up to exactly the quote's own subtotal instead of
 * leaving the customer with a figure that does not reconcile.
 */
import { sectionGroups } from '@/lib/quoteSectionsDisplay';
import { sectionOf } from '@/lib/quoteSections';
import { buildMergedGroups } from '@/lib/mergedQuoteGroups';

const MATERIAL_MARKUP = 1.55;

/** One material line's contribution to its renovation, priced like the quote. */
function materialValue(m, renoType) {
  const qty = m.quantity || 1;
  const unitPrice = m.unit_price || 0;
  if (unitPrice < 0) return unitPrice * qty;
  const unit = unitPrice > 0 ? unitPrice : (m.material_allowance || 0);
  if (unit < 0) return unit * qty;
  return unit * qty * (renoType === 'Tile Install' ? 1 : MATERIAL_MARKUP);
}

function ownValue(services = [], materials = [], renoType = '') {
  const serviceValue = services.reduce((sum, s) => sum + (s.total_price || 0), 0);
  const materialTotal = materials.reduce((sum, m) => sum + materialValue(m, renoType), 0);
  return serviceValue + materialTotal;
}

/** The quote's renovations in document order, each with its own line items. */
function buildGroups(services, materials, sourceQuotes, quote) {
  const isMerged = ((quote?.merged_from_quote_ids) || []).length > 0;
  const order = [];
  const byKey = new Map();
  const add = (key, label, bucket = null, items = []) => {
    if (!byKey.has(key)) {
      byKey.set(key, { key, label, services: [], materials: [] });
      order.push(key);
    }
    if (bucket && items.length) byKey.get(key)[bucket].push(...items);
  };

  if (isMerged && (sourceQuotes || []).filter(Boolean).length) {
    // A merged contract groups by its source quote (or, on legacy merges, by
    // renovation type), which is the same grouping the document prints.
    buildMergedGroups(services, sourceQuotes, quote).forEach(g => add(g.key, g.label, 'services', g.items));
    buildMergedGroups(materials, sourceQuotes, quote).forEach(g => add(g.key, g.label, 'materials', g.items));
  } else {
    sectionGroups([...services, ...materials]).forEach(g => add(g.key, g.label));
    // sectionGroups only supplies order and labels; fill each section from its
    // own service and material lines.
    order.forEach(key => {
      const group = byKey.get(key);
      group.services = services.filter(s => sectionOf(s) === key);
      group.materials = materials.filter(m => sectionOf(m) === key);
    });
  }

  return order.map(key => byKey.get(key));
}

/**
 * The per-renovation totals of a quote, or [] when it covers a single renovation
 * (or its figures cannot be split meaningfully).
 *
 * @returns {Array<{key:string, label:string, total:number}>}
 */
export function renovationTotals({ services = [], materials = [], sourceQuotes = [], quote = null } = {}) {
  const groups = buildGroups(services || [], materials || [], sourceQuotes || [], quote);
  if (groups.length < 2) return [];

  const priced = groups.map(g => {
    const renoType = g.services[0]?.source_renovation_type
      || g.materials[0]?.source_renovation_type
      || quote?.renovation_type
      || '';
    return { key: g.key, label: g.label, own: Math.max(0, ownValue(g.services, g.materials, renoType)) };
  });

  const ownSum = priced.reduce((sum, g) => sum + g.own, 0);
  const target = Number(quote?.subtotal) || 0;
  const remainder = target - ownSum;

  const totals = priced.map(g => {
    if (ownSum > 0) return g.own + remainder * (g.own / ownSum);
    return target / priced.length;
  }).map(v => Math.round(v * 100) / 100);

  // Put the rounding residual on the largest renovation so the rows add up to
  // the quote's TOTAL to the cent.
  if (ownSum > 0) {
    const largest = priced.reduce((best, g, i) => (g.own > priced[best].own ? i : best), 0);
    const drift = Math.round((target - totals.reduce((a, b) => a + b, 0)) * 100) / 100;
    if (drift) totals[largest] = Math.round((totals[largest] + drift) * 100) / 100;
  }

  return priced.map((g, i) => ({ key: g.key, label: g.label, total: totals[i] }));
}

/**
 * The same per-renovation totals as a small block of rows, ready to drop into a
 * contract or a printed scope. Returns '' when the quote covers one renovation,
 * so every existing document keeps printing exactly as it did.
 */
export function renovationTotalsHtml({ services = [], materials = [], sourceQuotes = [], quote = null, fontSize = 11, money = null } = {}) {
  const rows = renovationTotals({ services, materials, sourceQuotes, quote });
  if (!rows.length) return '';
  const amount = money || ((n) => `$${Number(n || 0).toFixed(2)}`);
  const body = rows
    .map((r) => `<div style="display:flex;justify-content:space-between;gap:10px;padding:3px 0;border-bottom:1px solid #f0f0f0;font-size:${fontSize}px;"><span style="color:#555;">${r.label}</span><span style="font-weight:700;">${amount(r.total)}</span></div>`)
    .join('');
  return `<div style="margin-bottom:6px;">${body}</div>`;
}