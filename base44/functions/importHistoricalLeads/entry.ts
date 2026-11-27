import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

/**
 * Imports a lead-history workbook into the HistoricalLead dataset.
 *
 * The workbook is parsed in the browser (so a 10k-row file never has to travel
 * as one payload) and sent here in batches. This function is the only writer:
 * it normalises every row, matches lead numbers against the live Lead entity,
 * and stores the result. It never creates, updates or deletes a live Lead — the
 * history is a separate dataset that exists only for reporting.
 *
 * Actions: start (open an import), batch (store a slice of rows), finish (close it).
 */

const IMPORT_ROLES = ['admin', 'data_admin'];
const MAX_BATCH = 600;
const MAX_ROWS = 60000;
const WRITE_CHUNK = 400;
const LOOKUP_CHUNK = 150;

const clean = (value: unknown, max = 300) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const numberKey = (value: unknown) => clean(value, 60).toUpperCase().replace(/[^A-Z0-9]/g, '');
const pageItems = (page: any) => (Array.isArray(page) ? page : Array.isArray(page?.items) ? page.items : []);

const STATUS_MAP: Record<string, string> = {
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

function normalizeStatus(value: unknown) {
  const raw = clean(value, 60);
  if (!raw) return '';
  const k = raw.toLowerCase().replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
  return STATUS_MAP[k] || raw;
}

function toDateISO(value: unknown) {
  const s = clean(value, 40);
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parts = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
  if (parts) {
    let month = Number(parts[1]);
    let day = Number(parts[2]);
    if (month > 12 && day <= 12) [month, day] = [day, month];
    const year = parts[3].length === 2 ? Number('20' + parts[3]) : Number(parts[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && year > 1900) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
    return '';
  }
  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString().slice(0, 10);
}

// "$12,345.00" and "(1,200)" (a credit) both become plain numbers.
function parseMoney(value: unknown) {
  const s = clean(value, 40);
  if (!s) return 0;
  const negative = /^\(.*\)$/.test(s);
  const n = Number(s.replace(/[^0-9.\-]/g, ''));
  if (!Number.isFinite(n)) return 0;
  return Math.round((negative ? -Math.abs(n) : n) * 100) / 100;
}

// A range cell such as "$0.00 - $7,330.20" keeps its upper bound.
function parseMoneyValue(value: unknown) {
  const s = clean(value, 80);
  if (!s) return 0;
  const parts = s.split(/\s*[-\u2013\u2014]\s*/).filter((p) => /[0-9]/.test(p));
  if (parts.length > 1) return Math.max(...parts.map((p) => parseMoney(p)));
  return parseMoney(s);
}

// Every workbook column the import did not map to a core field travels in
// `extra`, under its own header name, so no workbook data is dropped.
function toExtra(value: any) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  let count = 0;
  for (const [key, raw] of Object.entries(value)) {
    if (count >= 80) break;
    const name = clean(key, 80);
    const text = String(raw ?? '').replace(/\r\n/g, '\n').trim().slice(0, 2000);
    if (!name || !text) continue;
    out[name] = text;
    count += 1;
  }
  return out;
}

// Everything stored is rebuilt from an allow-list, so a crafted payload cannot
// smuggle extra fields onto the record.
function toRecord(row: any) {
  const statusRaw = clean(row?.status_raw ?? row?.status, 60);
  return {
    source_row: Number(row?.row_number) || 0,
    lead_number: clean(row?.lead_number, 60),
    lead_number_key: numberKey(row?.lead_number),
    customer_name: clean(row?.customer_name, 160),
    email: clean(row?.email, 160).toLowerCase(),
    phone: clean(row?.phone, 40),
    address: clean(row?.address, 240),
    city: clean(row?.city, 120),
    postal_code: clean(row?.postal_code, 20).toUpperCase(),
    region: clean(row?.region, 120),
    district: clean(row?.district, 120),
    store_number: clean(row?.store_number, 30),
    store_name: clean(row?.store_name, 160),
    lead_type: clean(row?.lead_type, 80),
    renovation_type: clean(row?.renovation_type, 80),
    project_type: clean(row?.project_type, 80),
    source: clean(row?.source, 80),
    assigned_to_name: clean(row?.assigned_to_name, 120),
    assigned_to_email: clean(row?.assigned_to_email, 160).toLowerCase(),
    status: normalizeStatus(statusRaw),
    status_raw: statusRaw,
    closing_reason_category: clean(row?.closing_reason_category, 160),
    closing_reason_notes: clean(row?.closing_reason_notes, 2000),
    revenue: parseMoneyValue(row?.revenue),
    lead_date: toDateISO(row?.lead_date ?? row?.date_lead_captured),
    site_visit_date: toDateISO(row?.site_visit_date),
    extra: toExtra(row?.extra),
  };
}

async function startImport(svc: any, user: any, body: any) {
  const totalRows = Number(body?.total_rows) || 0;
  if (totalRows > MAX_ROWS) {
    return Response.json(
      { error: `That workbook has ${totalRows.toLocaleString()} rows; the limit per import is ${MAX_ROWS.toLocaleString()}. Split the file and import it in parts.` },
      { status: 400 },
    );
  }

  // An import left open by an abandoned run is closed out so the history never
  // shows a permanently "importing" record.
  const stale = pageItems(await svc.entities.HistoricalLeadImport.filter({ status: 'importing' }, { limit: 25 }));
  for (const record of stale) {
    await svc.entities.HistoricalLeadImport.update(record.id, {
      status: 'failed',
      notes: [...(record.notes || []), 'This import was never finished; a newer import was started.'],
    });
  }

  const replaceExisting = body?.replace_existing === true;
  if (replaceExisting) {
    await svc.entities.HistoricalLead.deleteMany({});
    await svc.entities.HistoricalLeadImport.deleteMany({});
  }

  const created = await svc.entities.HistoricalLeadImport.create({
    label: clean(body?.label, 120) || clean(body?.file_name, 120) || 'Historical import',
    file_name: clean(body?.file_name, 200),
    sheet_name: clean(body?.sheet_name, 120),
    status: 'importing',
    total_rows: totalRows,
    imported_rows: 0,
    matched_rows: 0,
    unmatched_rows: 0,
    invalid_rows: 0,
    duplicate_rows: 0,
    date_from: toDateISO(body?.date_from),
    date_to: toDateISO(body?.date_to),
    columns_detected: Array.isArray(body?.columns_detected)
      ? body.columns_detected.slice(0, 80).map((c: unknown) => clean(c, 80))
      : [],
    column_map: body?.column_map && typeof body.column_map === 'object' ? body.column_map : {},
    unmapped_columns: Array.isArray(body?.unmapped_columns)
      ? body.unmapped_columns.slice(0, 80).map((c: unknown) => clean(c, 80))
      : [],
    imported_by_email: user?.email || '',
    imported_by_name: user?.full_name || user?.email || '',
    notes: [],
  });

  return Response.json({ import_id: created.id, replaced: replaceExisting });
}

async function importBatch(svc: any, body: any) {
  const importId = clean(body?.import_id, 60);
  if (!importId) return Response.json({ error: 'Missing import.' }, { status: 400 });

  const rows = Array.isArray(body?.rows) ? body.rows.slice(0, MAX_BATCH) : [];
  if (!rows.length) return Response.json({ created: 0, invalid: 0, duplicates: 0, matched: 0 });

  const imp = await svc.entities.HistoricalLeadImport.get(importId);
  if (!imp) return Response.json({ error: 'That import no longer exists.' }, { status: 404 });
  if (imp.status !== 'importing') {
    return Response.json({ error: 'This import is already finished.' }, { status: 409 });
  }

  const prepared: any[] = [];
  let invalid = 0;
  for (const row of rows) {
    const record = toRecord(row);
    if (!record.customer_name && !record.lead_number) {
      invalid += 1;
      continue;
    }
    prepared.push(record);
  }

  // Match by lead number against the live leads — read only.
  const numbers = [...new Set(prepared.map((r) => r.lead_number).filter(Boolean))];
  const leadByKey = new Map<string, string>();
  for (let i = 0; i < numbers.length; i += LOOKUP_CHUNK) {
    const found = pageItems(
      await svc.entities.Lead.filter(
        { lead_number: { $in: numbers.slice(i, i + LOOKUP_CHUNK) } },
        { limit: 500 },
      ),
    );
    found.forEach((lead: any) => {
      const k = numberKey(lead.lead_number);
      if (k) leadByKey.set(k, lead.id);
    });
  }

  // A lead number may already be stored by an earlier batch of this same import.
  const keys = [...new Set(prepared.map((r) => r.lead_number_key).filter(Boolean))];
  const alreadyImported = new Set<string>();
  for (let i = 0; i < keys.length; i += LOOKUP_CHUNK) {
    const found = pageItems(
      await svc.entities.HistoricalLead.filter(
        { import_id: importId, lead_number_key: { $in: keys.slice(i, i + LOOKUP_CHUNK) } },
        { limit: 500 },
      ),
    );
    found.forEach((row: any) => alreadyImported.add(row.lead_number_key));
  }

  const seen = new Set<string>();
  const records: any[] = [];
  let duplicates = 0;
  let matched = 0;

  prepared.forEach((row) => {
    const k = row.lead_number_key;
    if (k && (alreadyImported.has(k) || seen.has(k))) {
      duplicates += 1;
      return;
    }
    if (k) seen.add(k);
    const matchedLeadId = k ? leadByKey.get(k) || '' : '';
    if (matchedLeadId) matched += 1;
    records.push({
      ...row,
      import_id: importId,
      import_label: imp.label,
      source_file: imp.file_name || '',
      matched: Boolean(matchedLeadId),
      matched_lead_id: matchedLeadId,
    });
  });

  for (let i = 0; i < records.length; i += WRITE_CHUNK) {
    await svc.entities.HistoricalLead.bulkCreate(records.slice(i, i + WRITE_CHUNK));
  }

  await svc.entities.HistoricalLeadImport.update(importId, {
    imported_rows: (imp.imported_rows || 0) + records.length,
    invalid_rows: (imp.invalid_rows || 0) + invalid,
    duplicate_rows: (imp.duplicate_rows || 0) + duplicates,
    matched_rows: (imp.matched_rows || 0) + matched,
    unmatched_rows: (imp.unmatched_rows || 0) + (records.length - matched),
  });

  return Response.json({ created: records.length, invalid, duplicates, matched });
}

async function finishImport(svc: any, body: any) {
  const importId = clean(body?.import_id, 60);
  if (!importId) return Response.json({ error: 'Missing import.' }, { status: 400 });

  const imp = await svc.entities.HistoricalLeadImport.get(importId);
  if (!imp) return Response.json({ error: 'That import no longer exists.' }, { status: 404 });

  await svc.entities.HistoricalLeadImport.update(importId, {
    status: (imp.imported_rows || 0) > 0 ? 'completed' : 'failed',
    imported_at: new Date().toISOString(),
  });

  const updated = await svc.entities.HistoricalLeadImport.get(importId);
  return Response.json({ import: updated });
}

export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!IMPORT_ROLES.includes(user.role)) {
      return Response.json(
        { error: 'Only an admin or data admin can import historical lead data.' },
        { status: 403 },
      );
    }

    const body = await req.json().catch(() => ({}));
    const action = clean(body?.action, 20);
    const svc = base44.asServiceRole;

    if (action === 'start') return await startImport(svc, user, body);
    if (action === 'batch') return await importBatch(svc, body);
    if (action === 'finish') return await finishImport(svc, body);

    return Response.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (error: any) {
    return Response.json({ error: error?.message || 'The import failed.' }, { status: 500 });
  }
}