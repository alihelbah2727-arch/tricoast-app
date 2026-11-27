import * as XLSX from 'xlsx';

// Reads a lead-history workbook and turns it into historical lead rows.
// The workbook is the source of truth for the past: nothing here ever touches
// the live Lead entity. Columns are detected by header name (exact first, then
// a contains-match) so an export with slightly different headings still maps.

const normHeader = (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export const FIELD_ALIASES = {
  lead_number: ['lead number', 'lead no', 'lead id', 'lead', 'number', 'booking id', 'booking number', 'job number'],
  customer_name: ['customer name', 'customer', 'client name', 'client', 'name', 'homeowner', 'home owner'],
  email: ['email', 'email address', 'e mail', 'customer email'],
  phone: ['phone', 'phone number', 'telephone', 'mobile', 'cell', 'customer phone'],
  address: ['address', 'street', 'address line 1', 'full address', 'service address'],
  city: ['city', 'town', 'city contact', 'city opp'],
  postal_code: ['postal code', 'postal', 'post code', 'postalcode', 'zip', 'zip code'],
  region: ['region', 'province', 'state', 'territory'],
  district: ['district'],
  store_number: ['store number', 'store no', 'store', 'store id'],
  store_name: ['store name'],
  lead_type: ['lead type', 'type', 'category', 'lead category'],
  renovation_type: ['renovation type', 'reno type', 'renovation', 'reno', 'project category'],
  project_type: ['project type'],
  source: ['source', 'lead source', 'origin', 'channel', 'lead origin'],
  assigned_to_name: ['assigned to', 'assigned rep', 'rep', 'sales rep', 'salesperson', 'consultant', 'owner', 'agent', 'sales consultant'],
  assigned_to_email: ['assigned email', 'rep email', 'consultant email', 'sales rep email'],
  status: ['status', 'lead status', 'outcome', 'result', 'disposition'],
  closing_reason_category: ['closing reason', 'reason category', 'reason', 'lost reason', 'won reason'],
  closing_reason_notes: ['closing notes', 'reason notes', 'notes', 'comments', 'remarks'],
  date_lead_captured: ['date lead captured', 'date captured', 'lead date', 'lead date captured', 'date', 'created date', 'date created', 'captured', 'received'],
  site_visit_date: ['site visit date', 'site visit', 'appointment date', 'appointment'],
  revenue: ['revenue', 'estimated revenue', 'total revenue', 'sales revenue', 'sale amount', 'sales amount', 'sold amount', 'sale value', 'sold value', 'contract value', 'contract amount', 'contract total', 'job value', 'job amount', 'quote total', 'quote amount', 'quote value', 'invoice total', 'sale price', 'sold price', 'amount', 'value', 'total'],
};

const STATUS_MAP = {
  sold: 'Sold',
  won: 'Sold',
  'closed won': 'Sold',
  complete: 'Sold',
  completed: 'Sold',
  lost: 'Lost',
  'closed lost': 'Lost',
  cancelled: 'Lost',
  canceled: 'Lost',
  dead: 'Lost',
  'no opportunity': 'No Opportunity',
  'no sale': 'No Opportunity',
  'not interested': 'No Opportunity',
  new: 'New',
  pending: 'Pending',
  'in progress': 'In Progress',
  working: 'In Progress',
  contacted: 'In Progress',
  quoted: 'In Progress',
  'on hold': 'On Hold',
  hold: 'On Hold',
  'follow up': 'On Hold',
};

const clean = (v, max = 300) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export function leadNumberKey(value) {
  return clean(value, 60).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function normalizeStatus(value) {
  const raw = clean(value, 60);
  if (!raw) return '';
  const key = raw.toLowerCase().replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
  return STATUS_MAP[key] || raw;
}

export function toDateISO(value) {
  const s = clean(value, 40);
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parts = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
  if (parts) {
    let [, a, b, y] = parts;
    let month = Number(a);
    let day = Number(b);
    if (month > 12 && day <= 12) [month, day] = [day, month];
    const year = y.length === 2 ? Number('20' + y) : Number(y);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && year > 1900) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
    return '';
  }
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const ms = Date.UTC(1899, 11, 30) + Math.round(Number(s)) * 86400000;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return '';
}

// Currency cells arrive as "$12,345.00", "12345" or "(1,200)" for a credit.
export function parseMoney(value) {
  const s = clean(value, 40);
  if (!s) return 0;
  const negative = /^\(.*\)$/.test(s);
  const n = Number(s.replace(/[^0-9.\-]/g, ''));
  if (!Number.isFinite(n)) return 0;
  return Math.round((negative ? -Math.abs(n) : n) * 100) / 100;
}

// Some exports write a range such as "$0.00 - $7,330.20". The upper bound is
// the figure the workbook records for the lead, so that is what revenue keeps.
export function parseMoneyValue(value) {
  const s = clean(value, 80);
  if (!s) return 0;
  const parts = s.split(/\s*[-\u2013\u2014]\s*/).filter((p) => /[0-9]/.test(p));
  if (parts.length > 1) return Math.max(...parts.map((p) => parseMoney(p)));
  return parseMoney(s);
}

const cleanCell = (value, max = 2000) => String(value ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);

// Every workbook column that is not mapped to a core field. These are kept with
// the row as-is (under their own header names) so nothing from the workbook is
// lost when the history is stored.
export function buildExtraColumns(headers, mapping) {
  const used = new Set(Object.values(mapping));
  return (headers || [])
    .map((header, index) => ({ header: clean(header, 80), index }))
    .filter((col) => col.header && !used.has(col.index))
    .slice(0, 80);
}

function pickExtra(cells, extraColumns) {
  const extra = {};
  extraColumns.forEach(({ header, index }) => {
    const value = cleanCell(cells[index]);
    if (value) extra[header] = value;
  });
  return extra;
}

export function detectColumns(headerRow) {
  const headers = (headerRow || []).map((h) => clean(h, 120));
  const normalized = headers.map(normHeader);
  const mapping = {};
  const used = new Set();

  Object.entries(FIELD_ALIASES).forEach(([field, aliases]) => {
    const idx = normalized.findIndex((h, i) => !used.has(i) && h && aliases.includes(h));
    if (idx >= 0) {
      mapping[field] = idx;
      used.add(idx);
    }
  });

  Object.entries(FIELD_ALIASES).forEach(([field, aliases]) => {
    if (mapping[field] !== undefined) return;
    const idx = normalized.findIndex(
      (h, i) => !used.has(i) && h && aliases.some((a) => a.length >= 5 && h.includes(a)),
    );
    if (idx >= 0) {
      mapping[field] = idx;
      used.add(idx);
    }
  });

  const unmapped = headers.filter((h, i) => h && !used.has(i));
  return { headers, mapping, unmapped };
}

// The first row holding two or more filled cells is the header row, so a title
// or export banner above the table does not throw the mapping off.
export function readWorkbookGrid(arrayBuffer) {
  const workbook = XLSX.read(arrayBuffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0] || '';
  const sheet = sheetName ? workbook.Sheets[sheetName] : null;
  if (!sheet) return { sheetName, headers: [], rows: [] };

  const grid = XLSX.utils.sheet_to_json(sheet, { header: 1, blankrows: false, defval: '', raw: false });
  const headerIndex = grid.findIndex((row) => (row || []).filter((c) => clean(c)).length >= 2);
  if (headerIndex < 0) return { sheetName, headers: [], rows: [] };

  const headers = (grid[headerIndex] || []).map((h) => clean(h, 120));
  const rows = grid
    .slice(headerIndex + 1)
    .map((cells, i) => ({ rowNumber: headerIndex + i + 2, cells: cells || [] }))
    .filter((r) => r.cells.some((c) => clean(c)));

  return { sheetName, headers, rows };
}

export function normalizeRow(raw, rowNumber) {
  const statusRaw = clean(raw.status, 60);
  return {
    row_number: rowNumber,
    lead_number: clean(raw.lead_number, 60),
    lead_number_key: leadNumberKey(raw.lead_number),
    customer_name: clean(raw.customer_name, 160),
    email: clean(raw.email, 160).toLowerCase(),
    phone: clean(raw.phone, 40),
    address: clean(raw.address, 240),
    city: clean(raw.city, 120),
    postal_code: clean(raw.postal_code, 20).toUpperCase(),
    region: clean(raw.region, 120),
    district: clean(raw.district, 120),
    store_number: clean(raw.store_number, 30),
    store_name: clean(raw.store_name, 160),
    lead_type: clean(raw.lead_type, 80),
    renovation_type: clean(raw.renovation_type, 80),
    project_type: clean(raw.project_type, 80),
    source: clean(raw.source, 80),
    assigned_to_name: clean(raw.assigned_to_name, 120),
    assigned_to_email: clean(raw.assigned_to_email, 160).toLowerCase(),
    status: normalizeStatus(statusRaw),
    status_raw: statusRaw,
    closing_reason_category: clean(raw.closing_reason_category, 160),
    closing_reason_notes: clean(raw.closing_reason_notes, 2000),
    revenue: parseMoneyValue(raw.revenue),
    lead_date: toDateISO(raw.date_lead_captured),
    site_visit_date: toDateISO(raw.site_visit_date),
  };
}

export function buildPreview({ headers, rows, mapping }) {
  const valid = [];
  const invalid = [];
  const duplicates = [];
  const seen = new Map();
  const extraColumns = buildExtraColumns(headers, mapping);

  rows.forEach(({ rowNumber, cells }) => {
    const raw = {};
    Object.entries(mapping).forEach(([field, idx]) => {
      raw[field] = cells[idx];
    });
    const row = normalizeRow(raw, rowNumber);
    row.extra = pickExtra(cells, extraColumns);

    if (row.lead_number_key) {
      if (seen.has(row.lead_number_key)) {
        duplicates.push({
          rowNumber,
          leadNumber: row.lead_number,
          firstRow: seen.get(row.lead_number_key),
        });
        return;
      }
      seen.set(row.lead_number_key, rowNumber);
    }

    if (!row.customer_name && !row.lead_number) {
      invalid.push({ rowNumber, reason: 'No customer name or lead number' });
      return;
    }

    valid.push(row);
  });

  const dates = valid.map((r) => r.lead_date).filter(Boolean).sort();
  const revenueTotal = Math.round(valid.reduce((sum, r) => sum + (r.revenue || 0), 0) * 100) / 100;

  return {
    headers,
    mapping,
    extraColumns: extraColumns.map((c) => c.header),
    rows: valid,
    invalid,
    duplicates,
    dateFrom: dates[0] || '',
    dateTo: dates[dates.length - 1] || '',
    revenueTotal,
  };
}