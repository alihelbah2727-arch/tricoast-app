/**
 * Per-renovation totals for a multi-renovation quote — server twin of
 * src/lib/quoteSectionTotals.js, so the contract attached to the "sold" and
 * "signed" emails prices each renovation exactly like the contract PDF in the app.
 *
 * Each renovation's own line items are priced the way the quote prices them
 * (service totals plus materials at the 55% markup, or raw cost for a Tile
 * Install). Quote-level additions (condo charge, contingency, permit) are spread
 * across the renovations in proportion to their own value, so the rows always add
 * up to the quote's own subtotal.
 *
 * A single-renovation quote returns no rows, so its contract is unchanged.
 */
import { sectionGroups } from './quoteSectionsDisplay.ts';

const DEFAULT_SECTION_ID = 'default';
const MATERIAL_MARKUP = 1.55;

const sectionOf = (row: any) => (row?.section_id ? String(row.section_id) : DEFAULT_SECTION_ID);

/** One material line's contribution to its renovation, priced like the quote. */
function materialValue(m: any, renoType: string): number {
  const qty = m.quantity || 1;
  const unitPrice = m.unit_price || 0;
  if (unitPrice < 0) return unitPrice * qty;
  const unit = unitPrice > 0 ? unitPrice : (m.material_allowance || 0);
  if (unit < 0) return unit * qty;
  return unit * qty * (renoType === 'Tile Install' ? 1 : MATERIAL_MARKUP);
}

function ownValue(services: any[] = [], materials: any[] = [], renoType = ''): number {
  const serviceValue = services.reduce((sum, s) => sum + (s.total_price || 0), 0);
  const materialTotal = materials.reduce((sum, m) => sum + materialValue(m, renoType), 0);
  return serviceValue + materialTotal;
}

/**
 * The per-renovation totals of a quote, or [] when it covers a single renovation.
 */
export function renovationTotals({ services = [], materials = [], quote = null }: any = {}) {
  const groups = sectionGroups([...(services || []), ...(materials || [])]);
  if (groups.length < 2) return [];

  const priced = groups.map((g: any) => {
    const svc = (services || []).filter((s: any) => sectionOf(s) === g.key);
    const mats = (materials || []).filter((m: any) => sectionOf(m) === g.key);
    const renoType = svc[0]?.source_renovation_type || mats[0]?.source_renovation_type || quote?.renovation_type || '';
    return { key: g.key, label: g.label, own: Math.max(0, ownValue(svc, mats, renoType)) };
  });

  const ownSum = priced.reduce((sum: number, g: any) => sum + g.own, 0);
  const target = Number(quote?.subtotal) || 0;
  const remainder = target - ownSum;

  const totals = priced
    .map((g: any) => (ownSum > 0 ? g.own + remainder * (g.own / ownSum) : target / priced.length))
    .map((v: number) => Math.round(v * 100) / 100);

  // Put the rounding residual on the largest renovation so the rows add up to
  // the quote's TOTAL to the cent.
  if (ownSum > 0) {
    const largest = priced.reduce((best: number, g: any, i: number) => (g.own > priced[best].own ? i : best), 0);
    const drift = Math.round((target - totals.reduce((a: number, b: number) => a + b, 0)) * 100) / 100;
    if (drift) totals[largest] = Math.round((totals[largest] + drift) * 100) / 100;
  }

  return priced.map((g: any, i: number) => ({ key: g.key, label: g.label, total: totals[i] }));
}

/**
 * The same totals as a block of rows for a contract. Returns '' for a
 * single-renovation quote so every existing contract prints exactly as before.
 */
export function renovationTotalsHtml({ services = [], materials = [], quote = null, fontSize = 11, money = null }: any = {}) {
  const rows = renovationTotals({ services, materials, quote });
  if (!rows.length) return '';
  const amount = money || ((n: number) => `$${Number(n || 0).toFixed(2)}`);
  const body = rows
    .map((r: any) => `<div style="display:flex;justify-content:space-between;gap:10px;padding:3px 0;border-bottom:1px solid #f0f0f0;font-size:${fontSize}px;"><span style="color:#555;">${r.label}</span><span style="font-weight:700;">${amount(r.total)}</span></div>`)
    .join('');
  return `<div style="margin-bottom:6px;">${body}</div>`;
}