/**
 * Renovation section names for customer-facing documents.
 *
 * The quote preview and every contract print a quote's line items. When a quote
 * holds more than one renovation section (Main Bathroom + Ensuite Bathroom, …),
 * those lines are printed under their section's name so the customer can see
 * which renovation each line is priced for.
 *
 * A single-section quote (every quote built before sections existed included)
 * returns no groups, so those documents keep printing exactly as they always have.
 */
import { sectionOf } from '@/lib/quoteSections';

/**
 * The line items grouped by renovation section, in the order their sections first
 * appear. Returns [] when the rows belong to a single section, which is the signal
 * for the caller to render them flat.
 */
export function sectionGroups(rows = []) {
  const list = (Array.isArray(rows) ? rows : []).filter(Boolean);
  const order = [];
  const byKey = new Map();
  list.forEach((r) => {
    const key = sectionOf(r);
    if (!byKey.has(key)) {
      byKey.set(key, []);
      order.push(key);
    }
    byKey.get(key).push(r);
  });
  if (order.length < 2) return [];
  return order.map((key, i) => {
    const items = byKey.get(key);
    const label = (items.find((r) => String(r.section_name || '').trim())?.section_name || '').trim();
    return { key, label: label || `Renovation ${i + 1}`, items };
  });
}

/** A named section band for a contract's description area (matches the merged-quote bands). */
export function sectionBandHtml(label) {
  return `<div style="font-weight:800;font-size:12px;margin:14px 0 6px 0;padding:6px 10px;background:#f0f0f0;border-left:4px solid #F26522;">${label}</div>`;
}

/** A named section header row for a contract table. */
export function sectionRowHtml(label, colSpan = 4) {
  return `<tr><td colspan="${colSpan}" style="background:#e8eaed;font-weight:800;font-size:11px;border-left:3px solid #F26522;padding:4px 6px;">${label}</td></tr>`;
}

/** Renders table rows section by section, prefixing each section with its own header row. */
export function sectionedRows(rows, renderRow, renderHeader) {
  const list = Array.isArray(rows) ? rows : [];
  const groups = sectionGroups(list);
  if (!groups.length) return list.map(renderRow).join('');
  return groups.map((g) => renderHeader(g.label) + g.items.map(renderRow).join('')).join('');
}