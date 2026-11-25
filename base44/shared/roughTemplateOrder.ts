// Orders generated rough materials to follow the approved reference table:
// sections (DEMO, BUILD, PREP, PAINT, TILE, ...) in table order, rows in table
// order within a section. Items not found in the table are placed after all
// matched items, keeping their original order.
//
// The live table is the RoughMaterialReference entity — imported once from the
// approved workbook and then edited in Tri Coast OS. It is the only reference
// read at runtime: the workbook and the old Google Sheet are import sources only.

const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

type TemplateRow = { sku: string; name: string; rank: number; label: string };

// Rows of the live reference table, in table order.
export async function loadReferenceRows(base44: any): Promise<TemplateRow[]> {
  const rows = await base44.asServiceRole.entities.RoughMaterialReference
    .filter({ is_active: true }, 'sort_order', 500)
    .catch(() => []);
  const list: any[] = Array.isArray(rows) ? rows : [];
  return list
    .filter((r) => String(r.name || '').trim())
    .map((r, i) => ({
      sku: String(r.sku || '').trim(),
      name: norm(r.name),
      label: String(r.name || '').trim(),
      rank: Number.isFinite(Number(r.sort_order)) ? Number(r.sort_order) : i,
    }));
}

// Full catalog (display name + SKU) in table order, for the Add Item dropdown.
export async function loadTemplateCatalog(base44: any): Promise<{ name: string; sku: string }[]> {
  const rows = await loadTemplateRows(base44);
  const seen = new Set<string>();
  const out: { name: string; sku: string }[] = [];
  for (const r of rows) {
    const key = `${r.label.toLowerCase()}|${r.sku}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name: r.label, sku: r.sku });
  }
  return out;
}

// The live table is the only source of ordering — no spreadsheet is read at runtime.
async function loadTemplateRows(base44: any): Promise<TemplateRow[]> {
  return loadReferenceRows(base44);
}

export async function sortByTemplateOrder<T extends { sku?: string; description?: string }>(
  base44: any,
  materials: T[],
): Promise<T[]> {
  try {
    const tpl = await loadTemplateRows(base44);
    if (!tpl.length) return materials;

    const bySku = new Map<string, number>();
    const byName = new Map<string, number>();
    for (const t of tpl) {
      if (t.sku && !bySku.has(t.sku)) bySku.set(t.sku, t.rank);
      if (t.name && !byName.has(t.name)) byName.set(t.name, t.rank);
    }

    const rankOf = (m: T): number => {
      const sku = String(m.sku ?? '').trim();
      if (sku && bySku.has(sku)) return bySku.get(sku)!;
      const n = norm(m.description);
      if (n && byName.has(n)) return byName.get(n)!;
      // loose match: template name contained in description or vice versa
      if (n) {
        for (const t of tpl) {
          if (t.name.length >= 6 && (n.includes(t.name) || t.name.includes(n))) return t.rank;
        }
      }
      return Number.MAX_SAFE_INTEGER;
    };

    return materials
      .map((m, i) => ({ m, i, r: rankOf(m) }))
      .sort((a, b) => a.r - b.r || a.i - b.i)
      .map(x => x.m);
  } catch (e) {
    console.warn('sortByTemplateOrder skipped:', (e as Error).message);
    return materials;
  }
}