import * as XLSX from 'xlsx';

// Reads the approved rough material workbook (XLS / XLSX) into reference-table
// rows: one row per material, with the section header above it carried down onto
// every row so the table keeps the workbook's section and sheet order.

const normHeader = (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const COLUMN_ALIASES = {
  name: ['item', 'item description', 'description', 'material', 'material name', 'product', 'name'],
  sku: ['sku', 'sku number', 'sku no', 'sku #', 'model', 'model number', 'model #'],
  unit: ['unit', 'uom', 'unit of measure'],
  section: ['section', 'category', 'trade'],
  colour: ['colour', 'color'],
  unit_price: ['unit price', 'price', 'unit cost', 'cost'],
  notes: ['notes', 'note', 'comments', 'calculation'],
};

const columnIndex = (header, field) => {
  const aliases = COLUMN_ALIASES[field];
  return (header || []).findIndex(h => aliases.includes(normHeader(h)));
};

const toPrice = (value) => Number(String(value ?? '').replace(/[^0-9.-]/g, '')) || 0;

export function parseRoughMaterialWorkbook(arrayBuffer) {
  const workbook = XLSX.read(arrayBuffer, { type: 'array' });
  const sheetName = workbook.SheetNames.find(n => normHeader(n) === 'rough material list') || workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) return { rows: [], sheetName: '' };

  const grid = XLSX.utils.sheet_to_json(sheet, { header: 1, blankrows: false, defval: '' });
  if (!grid.length) return { rows: [], sheetName };

  const rows = [];
  let section = '';
  let order = 0;

  const push = (name, sku, unit, colour, price, notes, rowSection) => {
    const cleanName = String(name ?? '').trim();
    if (!cleanName || cleanName.toUpperCase() === 'ITEM') return;
    rows.push({
      name: cleanName,
      sku: String(sku ?? '').trim(),
      section: String(rowSection || section || '').trim(),
      unit: String(unit ?? '').trim(),
      unit_price: toPrice(price),
      colour: String(colour ?? '').trim(),
      notes: String(notes ?? '').trim(),
      sort_order: order++,
      is_active: true,
      source: 'Import',
    });
  };

  // The header row is the first row that names both an item and a SKU column.
  let headerIdx = -1;
  for (let i = 0; i < Math.min(grid.length, 20); i++) {
    const row = grid[i] || [];
    if (columnIndex(row, 'name') >= 0 && columnIndex(row, 'sku') >= 0) { headerIdx = i; break; }
  }

  if (headerIdx >= 0) {
    const header = grid[headerIdx];
    const idx = {
      name: columnIndex(header, 'name'),
      sku: columnIndex(header, 'sku'),
      unit: columnIndex(header, 'unit'),
      section: columnIndex(header, 'section'),
      colour: columnIndex(header, 'colour'),
      unit_price: columnIndex(header, 'unit_price'),
      notes: columnIndex(header, 'notes'),
    };
    const cell = (row, key) => (idx[key] >= 0 ? row[idx[key]] : '');

    for (let i = headerIdx + 1; i < grid.length; i++) {
      const row = grid[i] || [];
      const name = String(cell(row, 'name') ?? '').trim();
      const rawSku = String(cell(row, 'sku') ?? '').trim();
      // Section rows repeat the column header ("SKU") in the SKU cell — not a SKU.
      const sku = /^sku$/i.test(rawSku) ? '' : rawSku;
      const unit = String(cell(row, 'unit') ?? '').trim();
      // A section header carries an item name but no unit and no SKU.
      if (name && !unit && !sku) { section = name; continue; }
      push(name, sku, unit, cell(row, 'colour'), cell(row, 'unit_price'), cell(row, 'notes'), cell(row, 'section'));
    }
    return { rows, sheetName };
  }

  // No recognisable header row: fall back to the workbook's fixed layout
  // (column C unit, column D item, column F SKU).
  for (const row of grid) {
    const unit = String(row[2] ?? '').trim();
    const name = String(row[3] ?? '').trim();
    const rawSku = String(row[5] ?? '').trim();
    const sku = /^sku$/i.test(rawSku) ? '' : rawSku;
    if (!name || name.toUpperCase() === 'ITEM') continue;
    if (!unit && !sku) { section = name; continue; }
    push(name, sku, unit, '', '', '', '');
  }
  return { rows, sheetName };
}