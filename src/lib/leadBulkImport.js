// CSV bulk lead import: parse → map → validate → match → batch write.
// Matching: email first, phone as fallback. Matched rows update, the rest create.
import { base44 } from '@/api/base44Client';
import { LEAD_TYPES, RENOVATION_TYPES } from '@/lib/leadTypeMap';

export const LEAD_STATUSES = ['New', 'In Progress', 'On Hold', 'Pending', 'Lost', 'Sold', 'No Opportunity'];

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

const FIELD_ALIASES = {
  customer_name: ['customer_name', 'customer name', 'name', 'full name', 'fullname', 'client name', 'customer'],
  email: ['email', 'email address', 'e-mail', 'e mail'],
  phone: ['phone', 'phone number', 'telephone', 'tel', 'mobile', 'cell'],
  address: ['address', 'full address', 'street address', 'street'],
  city: ['city', 'town'],
  postal_code: ['postal_code', 'postal code', 'postal', 'zip', 'zip code'],
  lead_type: ['lead_type', 'lead type', 'category'],
  renovation_type: ['renovation_type', 'renovation type', 'reno type', 'reno', 'type'],
  project_type: ['project_type', 'project type', 'project'],
  region: ['region', 'province', 'territory'],
  district: ['district'],
  store_number: ['store_number', 'store number', 'store #', 'store'],
  store_name: ['store_name', 'store name'],
  status: ['status', 'lead status'],
  date_lead_captured: ['date_lead_captured', 'date lead captured', 'lead date', 'capture date', 'date captured', 'date'],
  source: ['source', 'lead source'],
  notes: ['notes', 'note', 'comments', 'comment'],
};

export const CSV_TEMPLATE = `customer_name,email,phone,address,city,postal_code,lead_type,renovation_type,project_type,region,district,store_number,store_name,status,date_lead_captured,source,notes
John Smith,john@example.com,416-555-1234,123 Main St,Toronto,M5V 3A8,Bathroom,3PC Bathroom,Supply & Install,Ontario,GTA,7001,Home Depot Toronto,New,2026-01-15,Walk-in,Interested in spring start
Jane Doe,jane@example.com,604-555-5678,456 Oak Ave,Vancouver,V6B 1A1,Kitchen,Full Kitchen Renovation,Labour Only,British Columbia,Lower Mainland,7002,Home Depot Vancouver,In Progress,2026-02-01,Online,`;

const digitsOf = (value) => String(value || '').replace(/\D/g, '').slice(-10);

const chunk = (arr, size) =>
  arr.reduce((acc, item, i) => {
    if (i % size === 0) acc.push([]);
    acc[acc.length - 1].push(item);
    return acc;
  }, []);

const canonical = (value, list) => {
  const raw = String(value || '').trim();
  if (!raw) return '';
  return list.find((option) => option.toLowerCase() === raw.toLowerCase()) || '';
};

const detectDelimiter = (headerLine) => {
  const counts = { ',': 0, ';': 0, '\t': 0 };
  Object.keys(counts).forEach((d) => {
    counts[d] = headerLine.split(d).length - 1;
  });
  return Object.keys(counts).reduce((best, d) => (counts[d] > counts[best] ? d : best), ',');
};

// Parses CSV text into { headers, rows } with quoted fields/newlines supported.
export function parseCsv(text) {
  const source = String(text || '').replace(/^\uFEFF/, '');
  const headerLine = source.split(/\r?\n/)[0] || '';
  const delimiter = detectDelimiter(headerLine);

  const records = [];
  let field = '';
  let record = [];
  let inQuotes = false;

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (inQuotes) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === delimiter) {
      record.push(field);
      field = '';
    } else if (char === '\r') {
      // ignore
    } else if (char === '\n') {
      record.push(field);
      records.push(record);
      record = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (field !== '' || record.length) {
    record.push(field);
    records.push(record);
  }

  const clean = records.filter((r) => r.some((v) => String(v).trim() !== ''));
  if (!clean.length) return { headers: [], rows: [] };

  const headers = clean[0].map((h) => String(h).trim().toLowerCase());
  const rows = clean.slice(1).map((cells) => {
    const row = {};
    headers.forEach((header, i) => {
      if (header) row[header] = String(cells[i] ?? '').trim();
    });
    return row;
  });

  return { headers, rows };
}

const normalizeDate = (value) => {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toISOString().slice(0, 10);
};

const resolveField = (row, fieldKey) => {
  const aliases = FIELD_ALIASES[fieldKey] || [fieldKey];
  for (const alias of aliases) {
    const value = row[alias];
    if (value !== undefined && value !== '') return value;
  }
  return '';
};

// Maps one CSV row to lead fields plus any row-level issues.
export function mapRow(row) {
  const issues = [];
  const leadType = canonical(resolveField(row, 'lead_type'), LEAD_TYPES);
  const renovationType = canonical(resolveField(row, 'renovation_type'), RENOVATION_TYPES);
  const statusValue = resolveField(row, 'status');
  const status = canonical(statusValue, LEAD_STATUSES);
  const rawDate = resolveField(row, 'date_lead_captured');
  const captured = normalizeDate(rawDate);

  if (resolveField(row, 'lead_type') && !leadType) {
    issues.push({ level: 'warning', message: `Unknown lead type "${resolveField(row, 'lead_type')}" — ignored` });
  }
  if (resolveField(row, 'renovation_type') && !renovationType) {
    issues.push({ level: 'warning', message: `Unknown renovation type "${resolveField(row, 'renovation_type')}" — ignored` });
  }
  if (statusValue && !status) {
    issues.push({ level: 'warning', message: `Unknown status "${statusValue}" — ignored` });
  }
  if (rawDate && !captured) {
    issues.push({ level: 'warning', message: `Unrecognized capture date "${rawDate}" — ignored` });
  }

  const fields = {
    customer_name: resolveField(row, 'customer_name'),
    email: resolveField(row, 'email').toLowerCase(),
    phone: resolveField(row, 'phone'),
    address: resolveField(row, 'address'),
    city: resolveField(row, 'city'),
    postal_code: resolveField(row, 'postal_code').toUpperCase(),
    lead_type: leadType,
    renovation_type: renovationType,
    project_type: resolveField(row, 'project_type'),
    region: resolveField(row, 'region'),
    district: resolveField(row, 'district'),
    store_number: resolveField(row, 'store_number'),
    store_name: resolveField(row, 'store_name'),
    status,
    date_lead_captured: captured,
    source: resolveField(row, 'source'),
    notes: resolveField(row, 'notes'),
  };

  return { fields, issues };
}

const phoneQueryVariants = (phone) => {
  const d = digitsOf(phone);
  if (d.length < 10) return [];
  const a = d.slice(0, 3);
  const b = d.slice(3, 6);
  const c = d.slice(6);
  return [d, `${a}-${b}-${c}`, `(${a}) ${b}-${c}`, `${a}.${b}.${c}`, `${a} ${b} ${c}`, `1${d}`, `+1${d}`, `+1 (${a}) ${b}-${c}`];
};

// Looks up existing leads for the uploaded rows by email, then by phone.
export async function buildMatchIndex(fieldsList) {
  const byEmail = new Map();
  const byPhone = new Map();

  const emails = [...new Set(fieldsList.map((f) => f.email).filter(Boolean))];
  const phones = [...new Set(fieldsList.flatMap((f) => phoneQueryVariants(f.phone)))];

  for (const group of chunk(emails, 40)) {
    const page = await base44.entities.Lead.filter({ email: { $in: group } }, { limit: 500, sort: 'created_date' });
    (page.items || []).forEach((lead) => {
      const key = String(lead.email || '').trim().toLowerCase();
      if (!key) return;
      const existing = byEmail.get(key);
      // Prefer a root lead over a child lead for the same email address.
      if (!existing || (existing.parent_lead_id && !lead.parent_lead_id)) byEmail.set(key, lead);
    });
  }

  for (const group of chunk(phones, 40)) {
    const page = await base44.entities.Lead.filter({ phone: { $in: group } }, { limit: 500, sort: 'created_date' });
    (page.items || []).forEach((lead) => {
      const key = digitsOf(lead.phone);
      if (key.length < 10 || byPhone.has(key)) return;
      byPhone.set(key, lead);
    });
  }

  return { byEmail, byPhone };
}

// Decides create / update / skip for every parsed row.
export function planRows(rows, index) {
  const seen = new Set();

  return rows.map((row) => {
    const { fields, issues } = row;
    const errors = issues.filter((i) => i.level === 'error').map((i) => i.message);
    const warnings = issues.filter((i) => i.level === 'warning').map((i) => i.message);

    if (!fields.customer_name) errors.push('Customer name is required');

    const emailKey = fields.email;
    const phoneKey = digitsOf(fields.phone);
    const duplicateKey = emailKey || (phoneKey.length >= 10 ? phoneKey : '');

    const emailMatch = emailKey ? index.byEmail.get(emailKey) : null;
    const phoneMatch = phoneKey.length >= 10 ? index.byPhone.get(phoneKey) : null;
    const match = emailMatch || phoneMatch || null;

    if (duplicateKey && seen.has(duplicateKey)) {
      errors.push('Duplicate of an earlier row in this file');
    }
    if (duplicateKey) seen.add(duplicateKey);

    return {
      ...row,
      errors,
      warnings,
      match,
      matchedOn: emailMatch ? 'email' : phoneMatch ? 'phone' : null,
      action: errors.length ? 'skip' : match ? 'update' : 'create',
    };
  });
}

const nonEmptyFields = (fields) =>
  Object.entries(fields).reduce((payload, [key, value]) => {
    if (value !== '' && value !== undefined && value !== null) payload[key] = value;
    return payload;
  }, {});

// Writes the plan in batches. Blank CSV cells never overwrite existing values.
export async function executePlan(plan, onProgress) {
  const createRows = plan.filter((p) => p.action === 'create');
  const updateRows = plan.filter((p) => p.action === 'update');
  const skipped = plan.filter((p) => p.action === 'skip').length;

  let created = 0;
  let updated = 0;
  const failures = [];
  const total = createRows.length + updateRows.length;

  let nextNumber = 0;
  if (createRows.length) {
    try {
      const res = await base44.functions.invoke('generateLeadNumber');
      nextNumber = parseInt(res?.data?.lead_number, 10) || 0;
    } catch {
      nextNumber = 0;
    }
  }

  const createPayloads = createRows.map((row, i) => ({
    rowNumber: row.rowNumber,
    customerName: row.fields.customer_name,
    payload: {
      status: 'New',
      ...nonEmptyFields(row.fields),
      ...(nextNumber ? { lead_number: String(nextNumber + i) } : {}),
    },
  }));

  const updatePayloads = updateRows.map((row) => ({
    rowNumber: row.rowNumber,
    customerName: row.fields.customer_name,
    payload: { id: row.match.id, ...nonEmptyFields(row.fields) },
  }));

  const runBatch = async (items, action, bulkFn) => {
    for (const group of chunk(items, 50)) {
      try {
        await bulkFn(group.map((item) => item.payload));
        if (action === 'create') created += group.length;
        else updated += group.length;
      } catch {
        // Surface which specific rows failed instead of losing the whole batch.
        for (const item of group) {
          try {
            if (action === 'create') {
              await base44.entities.Lead.create(item.payload);
              created += 1;
            } else {
              const { id, ...changes } = item.payload;
              await base44.entities.Lead.update(id, changes);
              updated += 1;
            }
          } catch (err) {
            failures.push({
              rowNumber: item.rowNumber,
              customerName: item.customerName,
              action,
              message: err?.message || 'Save failed',
            });
          }
        }
      }
      onProgress?.(created + updated, total);
    }
  };

  await runBatch(createPayloads, 'create', (payloads) => base44.entities.Lead.bulkCreate(payloads));
  await runBatch(updatePayloads, 'update', (payloads) => base44.entities.Lead.bulkUpdate(payloads));

  const failedRowNumbers = new Set(failures.map((f) => f.rowNumber));
  return { created, updated, skipped: skipped + failedRowNumbers.size, failures };
}