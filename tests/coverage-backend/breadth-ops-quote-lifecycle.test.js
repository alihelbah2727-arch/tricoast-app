// Breadth coverage: quote lifecycle side tools (scheduling step, reactivation,
// VOC survey), scope panel, material-cost flags, HR leave sync and rough-material
// approvals / validation / price checks.
//
// Functions covered:
//   updateSchedulingStep, requestQuoteReactivation, decideQuoteReactivation, reactivateQuote,
//   processVocResponse, requestVocReview, getScopePanelData, getHighMaterialCostQuotes,
//   syncEmployeeLeaveStatus, approveRoughMaterialsManually, saveServiceDescriptionPreferences,
//   suggestAddresses, validateRoughMaterials, checkRoughMaterialPriceChanges
//
// Finding IDs: D12 (scheduling readiness gate — here the server gate is pinned),
//   NEW-OPS-9 (processVocResponse records the decision before the survey is sent,
//   so a failed send can never be retried), rule 12 characterisation (reactivating
//   an archived quote resets its status to New even when it was Sold).
//
// Plain English: scheduling fields can only be written once Payment 1 is verified
// and the contract is signed (admins may override). Archived quotes come back
// only through a request that an admin / sales manager approves; approval puts
// the quote back to New with a pricing review required. The VOC survey goes to
// the customer only when the PM approves. Jobs whose raw material cost is over
// 30% of the pre-markup subtotal are flagged for finance.
import { describe, expect, it } from 'vitest';
import { daysAgo, setup, staff, useHarness } from './_helpers.js';

useHarness();

const today = () => new Date().toISOString().slice(0, 10);
const plusDays = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

describe('updateSchedulingStep', () => {
  const data = (report, quoteOver = {}) => ({
    Quote: [{ id: 'q1', status: 'Sold', customer_signature_date: '2026-10-01', ...quoteOver }, { id: 'a1', parent_quote_id: 'q1', customer_signature_date: '2026-10-05' }],
    QuoteReport: report ? [{ quote_id: 'q1', ...report }] : [],
  });

  it('writes only whitelisted scheduling fields once P1 is verified and the contract is signed', async () => {
    const { env, fn } = await setup('updateSchedulingStep', { user: staff.scheduling(), data: data({ payment_1_verified: true }) });
    const res = await fn.call({ quote_id: 'q1', fields: { job_start_date: '2026-12-01', total: 1, status: 'Draft' } });
    expect(res.status).toBe(200);
    const q = env.records('Quote').find((r) => r.id === 'q1');
    expect(q).toMatchObject({ job_start_date: '2026-12-01', status: 'Sold' });
    expect(q.total).toBeUndefined();
  });

  it('locked until Payment 1 is verified and the contract signed, naming what is missing', async () => {
    const { env, fn } = await setup('updateSchedulingStep', { user: staff.scheduling(), data: data(null, { customer_signature_date: null }) });
    const res = await fn.call({ quote_id: 'q1', fields: { job_start_date: '2026-12-01' } });
    expect(res.status).toBe(403);
    expect(res.json.error).toBe('Scheduling locked — missing: Payment 1 verified, signed contract');
    expect(env.writes()).toEqual([]);
  });

  it('an add-on is unlocked by the parent\'s add-on payment; admin override skips the gate; non-scheduling fields only is 400', async () => {
    const { env, fn } = await setup('updateSchedulingStep', { user: staff.scheduling(), data: data({ addon_payment_verified: true }) });
    expect((await fn.call({ quote_id: 'a1', fields: { job_start_date: '2026-12-02' } })).status).toBe(200);
    expect((await fn.call({ quote_id: 'q1', fields: { job_start_date: '2026-12-02' } })).status).toBe(403);
    expect((await fn.call({ quote_id: 'q1', fields: { total: 5 } })).status).toBe(400);
    const admin = await setup('updateSchedulingStep', { user: staff.admin(), data: data(null) });
    expect((await admin.fn.call({ quote_id: 'q1', fields: { job_start_date: '2026-12-03' }, override: true })).status).toBe(200);
    expect(env.records('Quote').find((r) => r.id === 'a1').job_start_date).toBe('2026-12-02');
  });
});

describe('quote reactivation (request → decide)', () => {
  const archived = { id: 'q1', quote_number: 'TC-1', customer_name: 'Test Customer', lifecycle_state: 'archived', status: 'Sent', total: 15000, sales_rep_email: 'rep@example.test' };

  it('a rep requests reactivation: one Pending request, admins and sales managers notified; a second request is 409', async () => {
    const { env, fn } = await setup('requestQuoteReactivation', { user: staff.rep(), users: [staff.admin(), staff.salesManager()], data: { Quote: [archived] } });
    const res = await fn.call({ quote_id: 'q1', reason: 'Customer called back' });
    expect(res.json.request).toMatchObject({ quote_id: 'q1', status: 'Pending', requested_by_email: 'rep@example.test', reason: 'Customer called back', quote_total: 15000, lifecycle_state: 'archived' });
    expect(env.emails().map((e) => e.to[0]).sort()).toEqual(['admin@example.test', 'manager@example.test']);
    expect(env.emails()[0].body).toContain('$15,000.00');
    expect(env.records('Notification')).toHaveLength(2);
    expect((await fn.call({ quote_id: 'q1' })).status).toBe(409);
    expect(env.records('QuoteReactivationRequest')).toHaveLength(1);
  });

  it('active quotes cannot be requested (400)', async () => {
    const { fn } = await setup('requestQuoteReactivation', { user: staff.rep(), data: { Quote: [{ ...archived, lifecycle_state: 'active' }] } });
    expect((await fn.call({ quote_id: 'q1' })).status).toBe(400);
  });

  it('approval restores the quote to active/New with a pricing review, logs it, and closes the request; a rep cannot decide', async () => {
    const data = { Quote: [archived], QuoteReactivationRequest: [{ id: 'rr1', quote_id: 'q1', status: 'Pending' }] };
    const rep = await setup('decideQuoteReactivation', { user: staff.rep(), data });
    expect((await rep.fn.call({ request_id: 'rr1', decision: 'approved' })).status).toBe(403);

    const { env, fn } = await setup('decideQuoteReactivation', { user: staff.salesManager(), data });
    const res = await fn.call({ request_id: 'rr1', decision: 'approved', note: 'ok' });
    expect(res.json).toMatchObject({ success: true, status: 'Approved', previous_state: 'archived' });
    expect(env.records('Quote')[0]).toMatchObject({ lifecycle_state: 'active', status: 'New', lifecycle_review_required: true, approval_status: 'pending_approval', lifecycle_reactivated_by: 'manager@example.test' });
    expect(env.records('QuoteReactivationRequest')[0]).toMatchObject({ status: 'Approved', decided_by_email: 'manager@example.test', decision_note: 'ok' });
    expect(env.records('QuoteActivityLog')[0]).toMatchObject({ old_value: 'archived:Sent', new_value: 'active:New' });
    expect((await fn.call({ request_id: 'rr1', decision: 'closed' })).status).toBe(409);
  });

  it('declining closes the request and leaves the quote archived; an invalid decision is 400', async () => {
    const { env, fn } = await setup('decideQuoteReactivation', { user: staff.admin(), data: { Quote: [archived], QuoteReactivationRequest: [{ id: 'rr1', quote_id: 'q1', status: 'Pending' }] } });
    expect((await fn.call({ request_id: 'rr1', decision: 'maybe' })).status).toBe(400);
    expect((await fn.call({ request_id: 'rr1', decision: 'declined' })).json.status).toBe('Closed');
    expect(env.records('Quote')[0].lifecycle_state).toBe('archived');
  });

  it('reactivateQuote (direct): admin/sales manager only; refuses a quote that is not archived', async () => {
    const rep = await setup('reactivateQuote', { user: staff.rep(), data: { Quote: [archived] } });
    expect((await rep.fn.call({ quote_id: 'q1' })).status).toBe(403);
    const { env, fn } = await setup('reactivateQuote', { user: staff.admin(), data: { Quote: [archived, { id: 'q2', lifecycle_state: 'active' }] } });
    expect((await fn.call({ quote_id: 'q2' })).status).toBe(400);
    expect((await fn.call({ quote_id: 'q1' })).json).toMatchObject({ previous_state: 'archived', previous_status: 'Sent' });
    expect(env.records('Quote')[0].status).toBe('New');
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: who may move a job back from Sold? (rule 12)', () => {
    it('reactivating an archived quote that is Sold resets its status to New', async () => {
      const { env, fn } = await setup('reactivateQuote', { user: staff.admin(), data: { Quote: [{ ...archived, status: 'Sold' }] } });
      await fn.call({ quote_id: 'q1' });
      expect(env.records('Quote')[0].status).toBe('New');
    });
  });
});

describe('VOC survey (requestVocReview → processVocResponse)', () => {
  const quote = { id: 'q1', quote_number: 'TC-1', customer_name: 'Test Customer', customer_email: 'cust@example.test', project_manager_email: 'pm@example.test', project_manager_name: 'Test PM', sales_rep_email: 'rep@example.test' };

  it('requestVocReview emails the PM approve/decline links and marks the quote requested', async () => {
    const { env, fn } = await setup('requestVocReview', { user: staff.scheduling(), data: { Quote: [quote] }, secrets: { RESEND_API_KEY: 're_test' } });
    const res = await fn.call({ quote_id: 'q1' }, { headers: { origin: 'https://app.example.test' } });
    expect(res.json.success).toBe(true);
    const [mail] = env.emails();
    expect(mail.to).toEqual(['pm@example.test']);
    expect(mail.body).toContain('https://app.example.test/voc-response/q1?response=approved');
    expect(mail.raw.reply_to).toBe('scheduling@example.test');
    expect(env.records('Quote')[0].voc_review_status).toBe('requested');
  });

  it('requestVocReview refuses a job with no PM and does not mark it', async () => {
    const { env, fn } = await setup('requestVocReview', { user: staff.scheduling(), data: { Quote: [{ ...quote, project_manager_email: '' }] }, secrets: { RESEND_API_KEY: 're_test' } });
    expect((await fn.call({ quote_id: 'q1' })).status).toBe(400);
    expect(env.writes()).toEqual([]);
  });

  it('approval sends the survey to the customer (PM cc, reply-to PM), stamps the quote and logs the email; answers once only', async () => {
    const { env, fn } = await setup('processVocResponse', { data: { Quote: [quote] }, secrets: { RESEND_API_KEY: 're_test' } });
    const res = await fn.call({ quote_id: 'q1', response: 'approved' }, { anonymous: true });
    expect(res.json).toMatchObject({ success: true, customer_email_sent: true });
    const [mail] = env.emails();
    expect(mail).toMatchObject({ to: ['cust@example.test'], cc: ['pm@example.test'], subject: 'How did we do? – Your Tri Coast Renovation' });
    expect(mail.raw.reply_to).toBe('pm@example.test');
    expect(env.records('Quote')[0]).toMatchObject({ voc_review_status: 'approved', voc_customer_email_sent: true });
    expect(env.records('EmailLog')[0]).toMatchObject({ recipient_email: 'cust@example.test', status: 'success' });
    const again = await fn.call({ quote_id: 'q1', response: 'declined' }, { anonymous: true });
    expect(again.json.error).toBe('already_responded');
    expect(env.emails()).toHaveLength(1);
  });

  it('declining sends nothing to the customer; bad responses are 400', async () => {
    const { env, fn } = await setup('processVocResponse', { data: { Quote: [quote] }, secrets: { RESEND_API_KEY: 're_test' } });
    expect((await fn.call({ quote_id: 'q1', response: 'yes' }, { anonymous: true })).status).toBe(400);
    expect((await fn.call({ quote_id: 'q1', response: 'declined' }, { anonymous: true })).json.customer_email_sent).toBe(false);
    expect(env.emails()).toEqual([]);
    expect(env.records('Quote')[0].voc_review_status).toBe('declined');
  });

  // The quote is marked "approved" (processVocResponse/entry.ts:24-27) before the
  // survey is sent; if Resend fails, the retry hits "already_responded" and the
  // customer never gets the survey. When fixed, change it.fails to it.
  it.fails('KNOWN BUG NEW-OPS-9: after a failed survey send, approving again sends the survey', async () => {
    const { env, fn } = await setup('processVocResponse', { data: { Quote: [quote] }, secrets: { RESEND_API_KEY: 're_test' } });
    env.onFetch('https://api.resend.com', () => ({ status: 500, json: { message: 'down' } }));
    expect((await fn.call({ quote_id: 'q1', response: 'approved' }, { anonymous: true })).status).toBe(500);
    env.onFetch('https://api.resend.com', () => ({ json: { id: 'ok' } }));
    const retry = await fn.call({ quote_id: 'q1', response: 'approved' }, { anonymous: true });
    expect(retry.json.customer_email_sent).toBe(true);
  });
});

describe('getScopePanelData', () => {
  it('returns the quote with services, AFS add-on service lines (tagged with the add-on number) and related records', async () => {
    const { fn } = await setup('getScopePanelData', {
      user: staff.scheduling(),
      data: {
        Quote: [{ id: 'q1', quote_number: 'TC-1' }, { id: 'a1', parent_quote_id: 'q1', renovation_type: 'AFS Add-on', quote_number: 'TC-1-A1' }, { id: 'c1', parent_quote_id: 'q1', renovation_type: 'Kitchen' }],
        ServiceLineItem: [{ quote_id: 'q1', line_item_name: 'Demo' }, { quote_id: 'a1', line_item_name: 'Extra niche' }, { quote_id: 'c1', line_item_name: 'Not AFS' }],
        QuoteReport: [{ quote_id: 'q1' }],
        Subcontractor: [{ name: 'Active Sub', is_active: true }, { name: 'Old Sub', is_active: false }],
      },
    });
    const res = await fn.call({ quoteId: 'q1' });
    expect(res.json.services.map((s) => s.line_item_name)).toEqual(['Demo']);
    expect(res.json.afsServices).toEqual([expect.objectContaining({ line_item_name: 'Extra niche', afs_quote_number: 'TC-1-A1' })]);
    expect(res.json.subcontractors.map((s) => s.name)).toEqual(['Active Sub']);
    expect(res.json.quoteReports).toHaveLength(1);
    expect((await fn.call({ quoteId: 'missing' })).status).toBe(404);
    expect((await fn.call({})).status).toBe(400);
  });
});

describe('getHighMaterialCostQuotes', () => {
  it('flags active sold jobs whose net raw material cost exceeds 30% of the pre-markup subtotal, highest first', async () => {
    const { fn } = await setup('getHighMaterialCostQuotes', {
      user: staff.finance(),
      data: {
        Quote: [
          { id: 'hi', quote_number: 'TC-HI', status: 'Sold', subtotal: 11550, materials_markup: 1550, material_total: 6200 },
          { id: 'ok', status: 'Sold Paid in Full', subtotal: 10000, materials_markup: 0 },
          { id: 'inactive', status: 'Sold', subtotal: 1000, is_active: false },
          { id: 'draft', status: 'Draft', subtotal: 1000 },
        ],
        MaterialLineItem: [
          { quote_id: 'hi', unit_price: 100, quantity: 40 }, // 4000
          { quote_id: 'hi', unit_price: 0, material_allowance: 50, quantity: 1 }, // allowance used: 50
          { quote_id: 'hi', unit_price: -500, quantity: 1 }, // credit
          { quote_id: 'ok', unit_price: 3000, quantity: 1 },
          { quote_id: 'inactive', unit_price: 999, quantity: 1 },
          { quote_id: 'draft', unit_price: 999, quantity: 1 },
        ],
      },
    });
    const res = await fn.call({});
    expect(res.json.threshold_pct).toBe(30);
    expect(res.json.flagged).toEqual([expect.objectContaining({ quote_id: 'hi', subtotal_before_markup: 10000, net_material_cost: 3550, material_pct: 35.5, retail_material_total: 6200 })]);
  });

  it('only finance, contract admin and admin may see it', async () => {
    const { fn } = await setup('getHighMaterialCostQuotes', { user: staff.salesManager() });
    expect((await fn.call({})).status).toBe(403);
  });
});

describe('syncEmployeeLeaveStatus', () => {
  it('re-stamps leave records and flips employees on/off leave, leaving onboarding rows alone', async () => {
    const { env, fn } = await setup('syncEmployeeLeaveStatus', {
      data: {
        TimeOffRecord: [
          { id: 'now', employee_email: 'A@example.test', status: 'Scheduled', start_date: plusDays(-1), end_date: plusDays(1) },
          { id: 'past', employee_email: 'b@example.test', status: 'Active', start_date: plusDays(-10), end_date: plusDays(-2) },
          { id: 'future', employee_email: 'c@example.test', status: 'Scheduled', start_date: plusDays(5), end_date: plusDays(6) },
          { id: 'cancel', employee_email: 'd@example.test', status: 'Cancelled', start_date: plusDays(-1), end_date: plusDays(1) },
          { id: 'onb', employee_email: 'e@example.test', status: 'Active', start_date: today(), end_date: today() },
        ],
        Employee: [
          { id: 'ea', email: 'a@example.test', status: 'Active' },
          { id: 'eb', email: 'b@example.test', status: 'On Leave' },
          { id: 'ed', email: 'd@example.test', status: 'Active' },
          { id: 'ee', email: 'e@example.test', status: 'Pending Onboarding' },
        ],
      },
    });
    const res = await fn.call({}, { anonymous: true });
    expect(res.json).toEqual({ activated: 1, deactivated: 1, records_updated: 2 });
    const emp = Object.fromEntries(env.records('Employee').map((e) => [e.id, e.status]));
    expect(emp).toEqual({ ea: 'On Leave', eb: 'Active', ed: 'Active', ee: 'Pending Onboarding' });
    const rec = Object.fromEntries(env.records('TimeOffRecord').map((r) => [r.id, r.status]));
    expect(rec).toMatchObject({ now: 'Active', past: 'Completed', future: 'Scheduled', cancel: 'Cancelled' });
  });
});

describe('approveRoughMaterialsManually', () => {
  it('PM approval stamps the latest list as a manual approval with note; idempotent once approved', async () => {
    const { env, fn } = await setup('approveRoughMaterialsManually', {
      user: staff.pm(),
      data: { Quote: [{ id: 'q1', quote_number: 'TC-1' }], RoughMaterialList: [{ id: 'old', quote_id: 'q1', created_date: daysAgo(5) }, { id: 'new', quote_id: 'q1', created_date: daysAgo(1) }] },
    });
    expect((await fn.call({ quote_id: 'q1', note: ' Ordered by phone ' })).json).toMatchObject({ list_id: 'new', created: false });
    expect(env.records('RoughMaterialList').find((l) => l.id === 'new')).toMatchObject({ status: 'approved', manual_approval: true, manual_approval_note: 'Ordered by phone', approved_by: 'Test PM' });
    expect((await fn.call({ quote_id: 'q1' })).json.already_approved).toBe(true);
    expect(env.writes('RoughMaterialList')).toHaveLength(1);
  });

  it('creates an empty approved list when none exists; PO orderers are refused', async () => {
    const { env, fn } = await setup('approveRoughMaterialsManually', { user: staff.admin(), data: { Quote: [{ id: 'q1', quote_number: 'TC-1', customer_name: 'Test Customer' }] } });
    expect((await fn.call({ quote_id: 'q1' })).json.created).toBe(true);
    expect(env.records('RoughMaterialList')[0]).toMatchObject({ quote_id: 'q1', status: 'approved', item_count: 0 });
    const po = await setup('approveRoughMaterialsManually', { user: staff.poOrderer(), data: { Quote: [{ id: 'q1' }] } });
    expect((await po.fn.call({ quote_id: 'q1' })).status).toBe(403);
  });
});

describe('saveServiceDescriptionPreferences', () => {
  it('upserts one preference per service key for the caller only', async () => {
    const { env, fn } = await setup('saveServiceDescriptionPreferences', {
      user: staff.rep(),
      data: { ServiceDescriptionPreference: [{ id: 'p1', user_email: 'rep@example.test', service_key: 'demo', description: 'old' }, { id: 'p2', user_email: 'rep2@example.test', service_key: 'demo', description: 'theirs' }] },
    });
    const res = await fn.call({ preferences: [{ service_key: 'demo', description: 'new text', region: 'Ontario' }, { service_key: 'tile', description: 'tile text' }, { service_key: ' ' }] });
    expect(res.json.saved).toBe(2);
    const prefs = env.records('ServiceDescriptionPreference');
    expect(prefs.find((p) => p.id === 'p1')).toMatchObject({ description: 'new text', region: 'Ontario' });
    expect(prefs.find((p) => p.id === 'p2').description).toBe('theirs');
    expect(prefs.find((p) => p.service_key === 'tile')).toMatchObject({ user_email: 'rep@example.test' });
  });
});

describe('suggestAddresses', () => {
  it('returns de-duplicated Nominatim suggestions with coordinates; short queries do no lookup', async () => {
    const { env, fn } = await setup('suggestAddresses', { user: staff.rep() });
    env.onFetch('https://nominatim.openstreetmap.org', () => ({ json: [
      { lat: '43.6', lon: '-79.4', address: { house_number: '1', road: 'Test St', city: 'Toronto', state: 'Ontario', postcode: 'M5V 1A1' } },
      { lat: '43.6', lon: '-79.4', address: { house_number: '1', road: 'Test St', city: 'Toronto', state: 'Ontario', postcode: 'M5V 1A1' } },
      { lat: 'x', lon: 'y', address: { road: 'Bad' } },
    ] }));
    const res = await fn.call({ query: '1 Test St' });
    expect(res.json.suggestions).toEqual([{ label: '1 Test St, Toronto, ON M5V 1A1', city: 'Toronto', postcode: 'M5V 1A1', province: 'ON', lat: 43.6, lng: -79.4 }]);
    expect(env.fetchCalls()[0].url).toContain('countrycodes=ca');
    expect((await fn.call({ query: 'ab' })).json.suggestions).toEqual([]);
    expect(env.fetchCalls()).toHaveLength(1);
  });
});

describe('validateRoughMaterials', () => {
  it('runs the rule checklist against a saved list, using the quote\'s renovation type', async () => {
    const { fn } = await setup('validateRoughMaterials', {
      user: staff.pm(),
      data: {
        RoughMaterialList: [{ id: 'rl1', quote_id: 'q1' }],
        Quote: [{ id: 'q1', renovation_type: '3PC Bathroom' }],
        RoughMaterialItem: [
          { list_id: 'rl1', description: 'DensShield sheet', sku: 'D1', unit_price: 30, store_qty: 2 },
          { list_id: 'rl1', description: 'Sanded grout', sku: 'G1', unit_price: 20, store_qty: 1 },
          { list_id: 'rl1', description: 'Porcelain tile', sku: 'T1', unit_price: 0, store_qty: 10 },
        ],
      },
    });
    const res = await fn.call({ list_id: 'rl1' });
    const byId = Object.fromEntries(res.json.rules.map((r) => [r.id, r]));
    expect(byId.bathroom_systems).toMatchObject({ status: 'fail', detail: 'Missing: plumbing, electrical' });
    expect(byId.densshield_fasteners.status).toBe('fail');
    expect(byId.grout_vs_surface.status).toBe('warn');
    expect(byId.missing_pricing).toMatchObject({ status: 'warn', detail: '1 item(s) missing unit price.' });
    expect(res.json.overall).toBe('fail');
    expect(res.json).toMatchObject({ highConfidenceCount: 2, mediumConfidenceCount: 1, lowConfidenceCount: 0 });
  });

  it('an empty list is a 400', async () => {
    const { fn } = await setup('validateRoughMaterials', { user: staff.pm() });
    expect((await fn.call({ materials: [] })).status).toBe(400);
  });
});

describe('checkRoughMaterialPriceChanges', () => {
  it('reports priced SKUs whose cached Home Depot price moved more than 5%, largest move first', async () => {
    const fresh = new Date().toISOString();
    const { fn } = await setup('checkRoughMaterialPriceChanges', {
      user: staff.pm(),
      data: {
        RoughMaterialItem: [
          { id: 'i1', list_id: 'rl1', description: 'Grout', sku: 'S1', unit_price: 10 },
          { id: 'i2', list_id: 'rl1', description: 'Tape', sku: 'S2', unit_price: 10 },
          { id: 'i3', list_id: 'rl1', description: 'Screws', sku: 'S3', unit_price: 20 },
          { id: 'i4', list_id: 'rl1', description: 'No sku', sku: '', unit_price: 5 },
        ],
        MaterialPriceCache: [
          { sku: 'S1', unit_price: 12, fetched_at: fresh },
          { sku: 'S2', unit_price: 10.3, fetched_at: fresh },
          { sku: 'S3', unit_price: 15, fetched_at: fresh },
        ],
      },
    });
    const res = await fn.call({ list_id: 'rl1' });
    expect(res.json.checked_count).toBe(3);
    expect(res.json.changes).toEqual([
      { item_id: 'i3', description: 'Screws', sku: 'S3', original_price: 20, current_price: 15, pct_change: -25, direction: 'down' },
      { item_id: 'i1', description: 'Grout', sku: 'S1', original_price: 10, current_price: 12, pct_change: 20, direction: 'up' },
    ]);
  });
});
