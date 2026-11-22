/**
 * Renovation section names for customer-facing documents — server twin of
 * src/lib/quoteSectionsDisplay.js, so the contract attached to the "sold" and
 * "signed" emails prints the same section headers as the Contract PDF in the app.
 *
 * A quote holding more than one renovation section prints its lines under each
 * section's name. A single-section quote returns no groups, so nothing about an
 * existing contract changes.
 */

const DEFAULT_SECTION_ID = 'default';

const sectionOf = (row: any) => (row?.section_id ? String(row.section_id) : DEFAULT_SECTION_ID);

export function sectionGroups(rows: any[] = []) {
  const list = (Array.isArray(rows) ? rows : []).filter(Boolean);
  const order: string[] = [];
  const byKey = new Map<string, any[]>();
  list.forEach((r) => {
    const key = sectionOf(r);
    if (!byKey.has(key)) {
      byKey.set(key, []);
      order.push(key);
    }
    byKey.get(key)!.push(r);
  });
  if (order.length < 2) return [];
  return order.map((key, i) => {
    const items = byKey.get(key)!;
    const label = (items.find((r) => String(r.section_name || '').trim())?.section_name || '').trim();
    return { key, label: label || `Renovation ${i + 1}`, items };
  });
}

/** A named section band for a contract's description area (matches the merged-quote bands). */
export function sectionBandHtml(label: string) {
  return `<div style="font-weight:800;font-size:12px;margin:14px 0 6px 0;padding:6px 10px;background:#f0f0f0;border-left:4px solid #F26522;">${label}</div>`;
}

/** A named section header row for a contract table. */
export function sectionRowHtml(label: string, colSpan = 4) {
  return `<tr><td colspan="${colSpan}" style="background:#e8eaed;font-weight:800;font-size:11px;border-left:3px solid #F26522;padding:4px 6px;">${label}</td></tr>`;
}

/** Renders table rows section by section, prefixing each section with its own header row. */
export function sectionedRows(rows: any[], renderRow: (row: any) => string, renderHeader: (label: string) => string) {
  const list = Array.isArray(rows) ? rows : [];
  const groups = sectionGroups(list);
  if (!groups.length) return list.map(renderRow).join('');
  return groups.map((g) => renderHeader(g.label) + g.items.map(renderRow).join('')).join('');
}

/** Renders free-text description lines section by section, for contracts without a table. */
export function sectionedLines(rows: any[], renderLine: (row: any) => string) {
  const list = (Array.isArray(rows) ? rows : []).filter(Boolean);
  const groups = sectionGroups(list);
  if (!groups.length) return list.map(renderLine);
  return groups.flatMap((g) => [`${g.label}`, ...g.items.map(renderLine)]);
}