// `npm run db:seed` — SYNTHETIC data only (no real customer data, ever):
// "Test ..." names, @example.com emails, 555 phone numbers, "Test Street"
// addresses, X0X 0X0 postal codes.
//
//   node server/seed.js            refuses if the schema already has records
//   node server/seed.js --reset    deletes ALL records in the schema first
//
// Writes go through the platform's create path (schema defaults, created_by,
// created_date), then dates are back-dated so dashboards have history.

import pg from 'pg';
import { pathToFileURL } from 'node:url';
import { createFakeBase44 } from './platform/fakeBase44.js';
import { createPostgresStore } from './store/postgresStore.js';
import { migrate } from './db/migrate.js';
import { entityDefaults } from './schemas.js';
import { getDatabaseUrl, describeDatabaseUrl } from './config.js';

const DAY = 24 * 60 * 60 * 1000;
const iso = (d) => new Date(d).toISOString();
const dateOnly = (d) => iso(d).slice(0, 10);
const round2 = (n) => Math.round(n * 100) / 100;

export const SEED_USERS = [
  { key: 'admin', role: 'admin', full_name: 'Test Admin', email: 'admin@example.com' },
  { key: 'salesManager', role: 'sales_manager', full_name: 'Test Sales Manager', email: 'sales.manager@example.com', managed_regions: ['Ontario', 'British Columbia', 'Calgary'] },
  { key: 'rep1', role: 'user', full_name: 'Test Rep One', email: 'rep1@example.com' },
  { key: 'rep2', role: 'user', full_name: 'Test Rep Two', email: 'rep2@example.com', region: 'British Columbia' },
  { key: 'finance', role: 'finance', full_name: 'Test Finance', email: 'finance@example.com' },
  { key: 'contractAdmin', role: 'contract_admin', full_name: 'Test Contract Admin', email: 'contract.admin@example.com' },
  { key: 'scheduling', role: 'scheduling', full_name: 'Test Scheduler', email: 'scheduling@example.com' },
  { key: 'pm', role: 'project_manager', full_name: 'Test Project Manager', email: 'pm@example.com' },
  { key: 'spm', role: 'senior_project_manager', full_name: 'Test Senior PM', email: 'senior.pm@example.com' },
  { key: 'opsManager', role: 'operations_manager', full_name: 'Test Operations Manager', email: 'ops.manager@example.com' },
  { key: 'dataAdmin', role: 'data_admin', full_name: 'Test Data Admin', email: 'data.admin@example.com' },
  { key: 'poOrderer', role: 'po_orderer', full_name: 'Test PO Orderer', email: 'po.orderer@example.com' },
  { key: 'subcontractor', role: 'subcontractor', full_name: 'Test Subcontractor', email: 'subcontractor@example.com' },
  { key: 'contractor', role: 'contractor', full_name: 'Test Contractor', email: 'contractor@example.com' },
];

const STORES = [
  { store_number: '9001', store_name: 'Test Store North', district: 'Test District A', region: 'Ontario', rep: 'rep1' },
  { store_number: '9002', store_name: 'Test Store South', district: 'Test District A', region: 'Ontario', rep: 'rep1' },
  { store_number: '9101', store_name: 'Test Store West', district: 'Test District B', region: 'British Columbia', rep: 'rep2' },
  { store_number: '9201', store_name: 'Test Store Prairie', district: 'Test District C', region: 'Calgary', rep: 'rep2' },
];

// [service_type (title), line_item, unit_price, labour, plumbing, electrical, hvac]
const BATH = [
  ['Demolition (3PC)', 'Test demo - full 3 piece bathroom', 1200, 1200, 0, 0, 0],
  ['Demolition (3PC)', 'Test debris disposal bin', 450, 450, 0, 0, 0],
  ['Plumbing', 'Test rough-in plumbing for tub/shower', 1600, 0, 1600, 0, 0],
  ['Plumbing', 'Test install toilet', 280, 0, 280, 0, 0],
  ['Electrical', 'Test add GFCI outlet', 220, 0, 0, 220, 0],
  ['Electrical', 'Test install exhaust fan', 380, 0, 0, 280, 100],
  ['Tub / Shower Area', 'Test install acrylic tub', 900, 900, 0, 0, 0],
  ['Tub / Shower Area', 'Test tile shower walls (per sq ft)', 18, 18, 0, 0, 0],
  ['Floor and Wall Install', 'Test floor tile install (per sq ft)', 14, 14, 0, 0, 0],
  ['Drywall / Tape', 'Test patch and tape drywall', 650, 650, 0, 0, 0],
  ['Painting', 'Test paint bathroom walls and ceiling', 520, 520, 0, 0, 0],
  ['Add ons / custom finishes', 'Test install niche', 300, 300, 0, 0, 0],
];
const KITCHEN = [
  ['Demolition', 'Test remove existing kitchen cabinets', 1400, 1400, 0, 0, 0],
  ['Plumbing', 'Test connect sink and dishwasher', 700, 0, 700, 0, 0],
  ['Electrical', 'Test install under-cabinet lights', 600, 0, 0, 600, 0],
  ['Kitchen Installation ', 'Test install base cabinets (each)', 140, 140, 0, 0, 0],
  ['Kitchen Installation ', 'Test install wall cabinets (each)', 120, 120, 0, 0, 0],
  ['Backsplash', 'Test backsplash tile install (per sq ft)', 22, 22, 0, 0, 0],
  ['Flooring', 'Test vinyl plank flooring (per sq ft)', 6, 6, 0, 0, 0],
  ['Painting', 'Test paint kitchen walls', 800, 800, 0, 0, 0],
];
const TUB2SHOWER = [
  ['Tub-To-Shower', 'Test tub to shower conversion package', 6500, 4500, 2000, 0, 0],
  ['Shower Glass Options', 'Test frameless glass door', 1400, 1400, 0, 0, 0],
];

function catalogRows() {
  const rows = [];
  let n = 1;
  const add = (list, renovation_type, regions) => {
    for (const region of regions) {
      for (const [title, line_item, unit_price, labour, plumbing, electrical, hvac] of list) {
        rows.push({
          service_number: `T${String(n++).padStart(4, '0')}`,
          renovation_type,
          title,
          line_item,
          description: `${line_item} (synthetic catalog item for local testing)`,
          unit_price: region === 'Ontario' ? unit_price : round2(unit_price * 1.08),
          region,
          labour, plumbing, electrical, hvac,
          labour_description: labour ? `Labour: ${line_item}` : '',
          plumbing_description: plumbing ? `Plumbing: ${line_item}` : '',
          electrical_description: electrical ? `Electrical: ${line_item}` : '',
          hvac_description: hvac ? `HVAC: ${line_item}` : '',
        });
      }
    }
  };
  add(BATH, '3PC Bathroom', ['Ontario', 'British Columbia', 'Calgary']);
  add(KITCHEN, 'Full Kitchen Renovation', ['Ontario', 'British Columbia']);
  add(TUB2SHOWER, 'Tub to Shower Conversion', ['Ontario']);
  return rows;
}

const MATERIALS = [
  ['Test acrylic bathtub 60in', 'TEST-SKU-1001', 'Each', 1, 420],
  ['Test porcelain floor tile 12x24', 'TEST-SKU-1002', 'SQFT', 55, 3.2],
  ['Test wall tile 3x6 white', 'TEST-SKU-1003', 'SQFT', 80, 2.1],
  ['Test single-handle shower valve', 'TEST-SKU-1004', 'Each', 1, 189],
  ['Test vanity 30in with top', 'TEST-SKU-1005', 'Each', 1, 549],
  ['Test cement board 3x5', 'TEST-SKU-1006', 'Each', 8, 16.5],
];

const TAX = { Ontario: 13, 'British Columbia': 5, Calgary: 5 };

/**
 * Seed `store`. Returns a summary of what was written (ids by key) for tests.
 * @param {object} store  any store implementing the memoryStore interface
 * @param {{ now?: Date }} [o]
 */
export async function seedStore(store, { now = new Date() } = {}) {
  const t0 = now.getTime();
  const env = createFakeBase44({ store, entityDefaults, appId: 'local' });
  const backdate = async (entity, row, daysAgo) => {
    const at = iso(t0 - daysAgo * DAY);
    return store.patch(entity, row.id, { created_date: at, updated_date: at });
  };

  // Users go straight into the store (on the platform they come from invites).
  const users = {};
  for (const [i, u] of SEED_USERS.entries()) {
    const { key, ...fields } = u;
    users[key] = await store.insert('User', {
      region: 'Ontario',
      language: 'en',
      available_roles: [],
      managed_regions: [],
      passcode_verified: false,
      phone: `555-010-${String(100 + i).padStart(4, '0')}`,
      ...fields,
      created_date: iso(t0 - 120 * DAY),
      updated_date: iso(t0 - 120 * DAY),
      created_by: null,
    });
  }
  const as = (key) => env.clientFor(users[key]).entities;
  const admin = as('admin');

  for (const s of STORES) {
    const rep = users[s.rep];
    await admin.StoreCatalog.create({
      store_number: s.store_number, store_name: s.store_name, district: s.district,
      address: `${s.store_number} Test Plaza, Testville`, status: 'Active',
      store_hours_open: '07:00', store_hours_close: '21:00',
      lead_types: ['Bathroom', 'INSTALL'],
      representative_emails: [rep.email], rep_names: [rep.full_name], rep_percentages: [100],
    });
    await admin.StoreAssignment.create({ store_number: s.store_number, store_name: s.store_name, region: s.region, rep_email: rep.email, rep_name: rep.full_name });
  }

  const services = [];
  for (const row of catalogRows()) services.push(await admin.Services.create(row));

  // ---- leads
  const leadStatuses = ['New', 'New', 'In Progress', 'In Progress', 'Pending', 'Sold', 'Sold', 'On Hold', 'Lost', 'No Opportunity'];
  const renos = ['3PC Bathroom', '3PC Bathroom', 'Full Kitchen Renovation', 'Tub to Shower Conversion', '3PC Bathroom'];
  const leads = [];
  for (let i = 1; i <= 10; i += 1) {
    const store = STORES[(i - 1) % STORES.length];
    const rep = users[store.rep];
    const lead = await as(store.rep).Lead.create({
      lead_number: `TEST-L-${String(i).padStart(4, '0')}`,
      customer_name: `Test Customer ${i}`,
      email: `test.customer${i}@example.com`,
      phone: `555-020-${String(1000 + i)}`,
      address: `${i} Test Street`,
      city: 'Testville',
      postal_code: 'X0X 0X0',
      lead_type: 'Bathroom',
      renovation_type: renos[(i - 1) % renos.length],
      region: store.region,
      district: store.district,
      store_number: store.store_number,
      store_name: store.store_name,
      assigned_to_email: rep.email,
      assigned_to_name: rep.full_name,
      assigned_at: iso(t0 - (40 - i * 3) * DAY),
      status: leadStatuses[i - 1],
      date_lead_captured: dateOnly(t0 - (40 - i * 3) * DAY),
      site_visit_date: i <= 6 ? dateOnly(t0 + (i - 3) * DAY) : undefined,
      site_visit_time_window: i <= 6 ? 'morning' : undefined,
      source: i % 3 === 0 ? 'Staff Entry' : 'Home Depot',
      notes: 'Synthetic test lead.',
    });
    leads.push(await backdate('Lead', lead, 40 - i * 3));
    await admin.Customer.create({
      name: lead.customer_name, email: lead.email, phone: lead.phone, address: `${lead.address}, Testville`,
      region: ['Ontario', 'British Columbia', 'Calgary'].includes(store.region) ? store.region : 'Ontario',
      lead_id: lead.id, assigned_to_email: rep.email, assigned_to_name: rep.full_name,
    });
  }

  // ---- quotes with service + material lines
  const quoteSpecs = [
    { lead: 0, status: 'New', daysAgo: 2 },
    { lead: 2, status: 'Pending', daysAgo: 6 },
    { lead: 3, status: 'Sent', daysAgo: 10 },
    { lead: 5, status: 'Sold', daysAgo: 20, sold: true },
    { lead: 6, status: 'Sold Paid in Full', daysAgo: 45, sold: true, paid: true },
    { lead: 8, status: 'Cancelled', daysAgo: 30 },
  ];
  const quotes = [];
  for (const [qi, spec] of quoteSpecs.entries()) {
    const lead = leads[spec.lead];
    const repKey = STORES.find((s) => s.store_number === lead.store_number).rep;
    const rep = users[repKey];
    const reno = lead.renovation_type;
    const region = lead.region;
    const catalog = services.filter((s) => s.renovation_type === reno && s.region === region);
    const picked = (catalog.length ? catalog : services.filter((s) => s.region === 'Ontario')).slice(0, 4);
    const taxRate = TAX[region] ?? 13;
    const lines = picked.map((s, i) => {
      const quantity = s.unit_price < 50 ? 40 : 1;
      return { s, quantity, total: round2(quantity * s.unit_price), i };
    });
    const mats = MATERIALS.slice(0, 3 + (qi % 3));
    const serviceTotal = round2(lines.reduce((a, l) => a + l.total, 0));
    const materialTotal = round2(mats.reduce((a, [, , , q, p]) => a + q * p * 1.55, 0));
    const subtotal = round2(serviceTotal + materialTotal);
    const taxAmount = round2(subtotal * taxRate / 100);
    const total = round2(subtotal + taxAmount);

    const quoteDate = t0 - spec.daysAgo * DAY;
    let quote = await as(repKey).Quote.create({
      quote_number: `TEST-Q-${String(qi + 1).padStart(4, '0')}`,
      lead_id: lead.id,
      customer_name: lead.customer_name,
      customer_email: lead.email,
      customer_phone: lead.phone,
      customer_address: lead.address,
      customer_city: lead.city,
      customer_postal_code: lead.postal_code,
      store_number: lead.store_number,
      store_name: lead.store_name,
      district: lead.district,
      region,
      renovation_type: reno,
      sales_rep_name: rep.full_name,
      sales_rep_email: rep.email,
      sales_rep_phone: rep.phone,
      quote_date: dateOnly(quoteDate),
      site_visit_date: lead.site_visit_date || dateOnly(quoteDate - DAY),
      status: spec.status,
      service_total: serviceTotal,
      material_total: materialTotal,
      subtotal,
      tax_rate: taxRate,
      tax_amount: taxAmount,
      total,
      notes: 'Synthetic test quote.',
      ...(spec.status === 'Sent' ? { last_sent_at: iso(quoteDate + DAY) } : {}),
      ...(spec.sold ? {
        sold_date: dateOnly(quoteDate + 2 * DAY),
        last_sent_at: iso(quoteDate + DAY),
        job_start_date: dateOnly(t0 + 14 * DAY),
        project_manager_name: users.pm.full_name,
        project_manager_email: users.pm.email,
        commission_percent: 9,
        commission_amount: round2(subtotal * 0.09),
      } : {}),
      ...(spec.status === 'Cancelled' ? { cancellation_reason_category: 'Budget / Financing', cancellation_reason: 'Synthetic cancellation', cancelled_at: iso(quoteDate + 3 * DAY), cancelled_by: rep.email } : {}),
    });
    quote = await backdate('Quote', quote, spec.daysAgo);
    quotes.push(quote);

    for (const l of lines) {
      await as(repKey).ServiceLineItem.create({
        quote_id: quote.id,
        client_row_id: `seed-s-${qi}-${l.i}`,
        service_type: l.s.title,
        category: l.s.title,
        service_number: l.s.service_number,
        line_item_name: l.s.line_item,
        description: l.s.description,
        labour_description: l.s.labour_description,
        plumbing_description: l.s.plumbing_description,
        electrical_description: l.s.electrical_description,
        hvac_description: l.s.hvac_description,
        quantity: l.quantity,
        unit_price: l.s.unit_price,
        total_price: l.total,
        is_custom: false,
        is_optional: false,
        approval_status: 'N/A',
        sort_order: l.i,
        source_renovation_type: reno,
      });
    }
    for (const [mi, [material, sku, unit, quantity, price]] of mats.entries()) {
      await as(repKey).MaterialLineItem.create({
        quote_id: quote.id,
        client_row_id: `seed-m-${qi}-${mi}`,
        material,
        sku,
        store: lead.store_name,
        source: 'Stock',
        online_order_status: 'N/A',
        quantity,
        qty_unit: unit,
        unit_price: price,
        retail: price,
        price_per_unit_sold: round2(price * 1.55),
        total_allowance: round2(price * quantity * 1.55),
        description: `${material} (synthetic)`,
        material_type: 'Finished',
        is_optional: false,
        is_required: true,
      });
    }

    // Every quote has a QuoteReport: the editor keeps the site visit (required to
    // save) there; sold quotes also carry the 40/40/20 payment schedule.
    const visit = {
      site_visit_date: quote.site_visit_date,
      site_visit_time_window: 'morning',
    };
    if (!spec.sold) {
      await as(repKey).QuoteReport.create({ quote_id: quote.id, lead_id: lead.id, ...visit });
    } else {
      const p1 = round2(total * 0.4);
      const p2 = round2(total * 0.4);
      const p3 = round2(total - p1 - p2);
      await as('finance').QuoteReport.create({
        quote_id: quote.id,
        lead_id: lead.id,
        ...visit,
        labour_cost: round2(lines.reduce((a, l) => a + (l.s.labour || 0) * l.quantity, 0)),
        plumbing_cost: round2(lines.reduce((a, l) => a + (l.s.plumbing || 0) * l.quantity, 0)),
        electrical_cost: round2(lines.reduce((a, l) => a + (l.s.electrical || 0) * l.quantity, 0)),
        hvac_cost: round2(lines.reduce((a, l) => a + (l.s.hvac || 0) * l.quantity, 0)),
        hd_fee_pct: 12.5,
        payment_1_amount: p1,
        payment_1_date: dateOnly(quoteDate + 3 * DAY),
        payment_1_verified: true,
        payment_1_status: 'Processed',
        payment_2_amount: p2,
        payment_2_date: spec.paid ? dateOnly(quoteDate + 20 * DAY) : dateOnly(t0 + 20 * DAY),
        payment_2_verified: Boolean(spec.paid),
        payment_2_status: spec.paid ? 'Processed' : '',
        payment_3_amount: p3,
        payment_3_date: spec.paid ? dateOnly(quoteDate + 40 * DAY) : dateOnly(t0 + 40 * DAY),
        payment_3_verified: Boolean(spec.paid),
        payment_3_status: spec.paid ? 'Processed' : '',
        comments: 'Synthetic 40/40/20 payment schedule.',
      });
    }
  }

  return {
    users: Object.fromEntries(Object.entries(users).map(([k, u]) => [k, { id: u.id, email: u.email, role: u.role }])),
    leads: leads.map((l) => l.id),
    quotes: quotes.map((q) => ({ id: q.id, status: q.status, quote_number: q.quote_number })),
    services: services.length,
  };
}

async function cli() {
  const url = getDatabaseUrl();
  if (!url) { console.error('[db:seed] DATABASE_URL is not set (repo/.env.local).'); process.exit(1); }
  const schema = process.env.DB_SCHEMA || 'public';
  const reset = process.argv.includes('--reset');
  const pool = new pg.Pool({ connectionString: url });
  try {
    await migrate({ pool, schema });
    const store = createPostgresStore({ pool, schema });
    const existing = (await pool.query(`SELECT count(*)::int AS n FROM "${schema}".records`)).rows[0].n;
    if (existing && !reset) {
      console.error(`[db:seed] ${describeDatabaseUrl(url)} schema ${schema} already has ${existing} records. Re-run with --reset (npm run db:seed -- --reset) to delete them and seed again.`);
      process.exitCode = 1;
      return;
    }
    if (existing) await store.clear();
    const summary = await seedStore(store);
    console.log(`[db:seed] ${describeDatabaseUrl(url)} schema ${schema}: ${Object.keys(summary.users).length} users, ${summary.leads.length} leads, ${summary.quotes.length} quotes, ${summary.services} catalog services.`);
    console.log('[db:seed] Users (log in with DEV_LOGIN_PASSWORD from repo/.env.local):');
    for (const u of Object.values(summary.users)) console.log(`  ${u.role.padEnd(24)} ${u.email}`);
    console.log('[db:seed] Quotes:');
    for (const q of summary.quotes) console.log(`  ${q.quote_number}  ${q.status.padEnd(18)} /quote/${q.id}`);
  } finally {
    await pool.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  cli().catch((err) => { console.error(`[db:seed] ${err?.stack || err}`); process.exit(1); });
}
