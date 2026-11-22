// Orders generated rough materials to follow the Excel template ("Rough Material List" tab):
// sections (DEMO, BUILD, PREP, PAINT, TILE, ...) in sheet order, rows in sheet order within a section.
// Items not found in the template are placed after all matched items, keeping their original order.

const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

type TemplateRow = { sku: string; name: string; rank: number; label: string };

// Full catalog (display name + SKU) in sheet order, for the Add Item dropdown.
export async function loadTemplateCatalog(base44: any): Promise<{ name: string; sku: string }[]> {
  const { accessToken } = await base44.asServiceRole.connectors.getConnection('googlesheets');
  const rows = await loadTemplateRows(accessToken);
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

async function loadTemplateRows(accessToken: string): Promise<TemplateRow[]> {
  const raw = Deno.env.get('ROUGH_MATERIAL_TEMPLATE_SHEET_ID') || '';
  const urlMatch = raw.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  const id = urlMatch ? urlMatch[1] : raw;
  if (!id) return [];
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${encodeURIComponent('Rough Material List')}!A1:H500`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (!res.ok) return [];
  const data = await res.json();
  const rows: string[][] = data.values || [];
  const out: TemplateRow[] = [];
  let rank = 0;
  // Data starts after the "QUANTITY" header row. Section headers have an ITEM name but no unit and no qty.
  for (const r of rows) {
    const unit = (r[2] || '').trim();
    const name = (r[3] || '').trim();
    const sku = (r[5] || '').trim();
    if (!name || name.toUpperCase() === 'ITEM') continue;
    if (!unit && (!sku || sku.toUpperCase() === 'SKU')) { rank++; continue; } // section header still occupies a rank
    out.push({ sku, name: norm(name), label: name, rank: rank++ });
  }
  return out;
}

export async function sortByTemplateOrder<T extends { sku?: string; description?: string }>(
  base44: any,
  materials: T[],
): Promise<T[]> {
  try {
    const { accessToken } = await base44.asServiceRole.connectors.getConnection('googlesheets');
    const tpl = await loadTemplateRows(accessToken);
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