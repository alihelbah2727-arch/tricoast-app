// Breadth coverage: small read/write endpoints used by the quote, lead and
// purchasing screens, plus public quote comments and installer scope links.
//
// Functions covered:
//   getInstallerScope, mergePurchaseOrders, generateEscalationReport, getTradeScopePdfUrl,
//   generatePOPdf, generateQuotePDF, recordQuoteView, autoProgressLead, getLeadActivities,
//   getOutlookCalendarEvents, getPurchasingRoleCCEmails, claimLeadAssignment, getQuoteStats,
//   submitPublicQuoteComment, getPublicQuoteComments, watchRoughMaterialRun,
//   syncLeadStatusOnQuoteSold, recordRoughMaterialGenerationTime, syncCustomerNameToQuotes,
//   lookupHomeDepotUnitPrice, getRoughMaterialCatalog, import-meta-lead
//
// Finding IDs: NEW-OPS-7 (getLeadActivities returns other reps' lead notes when
//   one of the requested leads is the caller's), NEW-OPS-8 (public quote comment
//   is put into the rep's email as raw HTML), S6/S10 (syncLeadStatusOnQuoteSold
//   marks any lead Sold without checking a sold quote), rule 14 characterisation
//   (installer link returns lines hidden from the subcontractor, with prices).
//
// Plain English: checks who may call each endpoint, what each writes, and the
// edge cases that matter (view duration cap, lead auto-progress only from New,
// claim only by the lead's creator, comments visible to customers only when
// customer- or consultant-authored).
import { describe, expect, it } from 'vitest';
import { daysAgo, setup, staff, useHarness } from './_helpers.js';

useHarness();

describe('getInstallerScope (public, token link)', () => {
  const data = (link = {}) => ({
    InstallerScopeLink: [{ id: 'link1', token: 'tok-abc', quote_id: 'q1', trade: 'Plumbing', line_item_ids: [], pricing_mode: 'totals_only', installer_name: 'Ivan', subcontractor_name: 'Acme', view_count: 2, ...link }],
    Quote: [{ id: 'q1', quote_number: 'TC-1', customer_name: 'Test Customer', customer_address: '1 Test St', total: 30000, commission_amount: 2700, lockbox_code: '9999', notes: 'internal' }],
    ServiceLineItem: [
      { id: 's1', quote_id: 'q1', line_item_name: 'Rough-in', unit_price: 1200, internal_cost: 600 },
      { id: 's2', quote_id: 'q1', line_item_name: 'Hidden extra', unit_price: 400, is_hidden_from_subcontractor: true },
    ],
  });

  it('returns only whitelisted quote fields (no total, commission, lockbox or notes) and counts the view', async () => {
    const { env, fn } = await setup('getInstallerScope', { data: data() });
    const res = await fn.call({ token: 'tok-abc' }, { anonymous: true });
    expect(res.json.quote).toEqual({ quote_number: 'TC-1', customer_name: 'Test Customer', customer_address: '1 Test St' });
    expect(res.json.services[0]).not.toHaveProperty('internal_cost');
    expect(res.json).toMatchObject({ trade: 'Plumbing', installer_name: 'Ivan', pricing_mode: 'totals_only' });
    expect(env.records('InstallerScopeLink')[0]).toMatchObject({ view_count: 3, last_viewed_at: expect.any(String) });
  });

  it('a scoped link returns only its line items; revoked or unknown tokens are 404; missing token 400', async () => {
    const { fn } = await setup('getInstallerScope', { data: data({ line_item_ids: ['s1'] }) });
    expect((await fn.call({ token: 'tok-abc' }, { anonymous: true })).json.services.map((s) => s.line_item_name)).toEqual(['Rough-in']);
    expect((await fn.call({ token: 'nope' }, { anonymous: true })).status).toBe(404);
    expect((await fn.call({}, { anonymous: true })).status).toBe(400);
    const revoked = await setup('getInstallerScope', { data: data({ revoked: true }) });
    expect((await revoked.fn.call({ token: 'tok-abc' }, { anonymous: true })).status).toBe(404);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: what may a subcontractor\'s installer see? (rule 14, M24)', () => {
    it('an unscoped link returns lines hidden from the subcontractor, with their unit prices', async () => {
      const { fn } = await setup('getInstallerScope', { data: data() });
      const res = await fn.call({ token: 'tok-abc' }, { anonymous: true });
      expect(res.json.services).toContainEqual(expect.objectContaining({ line_item_name: 'Hidden extra', unit_price: 400, is_hidden_from_subcontractor: true }));
    });
  });
});

describe('mergePurchaseOrders', () => {
  const data = { MaterialOrder: [{ id: 'po1', order_number: 'PO-1', customer_name: 'Test Customer' }, { id: 'po2', customer_name: ' test customer ' }, { id: 'po3', customer_name: 'Someone Else' }] };

  it('links the other POs under the first one (no deletes)', async () => {
    const { env, fn } = await setup('mergePurchaseOrders', { user: staff.poOrderer(), data });
    const res = await fn.call({ poIds: ['po1', 'po2'] });
    expect(res.json).toEqual({ success: true, mergedPOId: 'po1', mergedPONumber: 'PO-1', childCount: 1 });
    expect(env.records('MaterialOrder').find((o) => o.id === 'po2').parent_material_order_id).toBe('po1');
    expect(env.writes().map((w) => w.op)).toEqual(['update']);
  });

  it('refuses different customers, a single PO and unknown POs', async () => {
    const { env, fn } = await setup('mergePurchaseOrders', { user: staff.poOrderer(), data });
    expect((await fn.call({ poIds: ['po1', 'po3'] })).status).toBe(400);
    expect((await fn.call({ poIds: ['po1'] })).status).toBe(400);
    expect((await fn.call({ poIds: ['po1', 'nope'] })).status).toBe(404);
    expect(env.writes()).toEqual([]);
  });
});

describe('PDF / file endpoints (DocRaptor stubbed)', () => {
  it('generatePOPdf renders the PO HTML and uploads a PDF with a sanitised file name', async () => {
    const { env, fn } = await setup('generatePOPdf', { user: staff.poOrderer(), secrets: { DOCRAPTOR_API_KEY: 'dr_test' } });
    const res = await fn.call({ po_html: '<h1>PO</h1>', po_filename: 'PO #12/34.pdf' });
    expect(res.json.file_url).toMatch(/^https:\/\/fake-files\.test\/.+\/PO__12_34\.pdf$/);
    expect(env.fetchCalls('https://docraptor.com/docs')[0].json).toMatchObject({ user_credentials: 'dr_test', doc: { document_content: '<h1>PO</h1>', type: 'pdf', test: false } });
  });

  it('generatePOPdf: missing key 500, DocRaptor failure 502 with nothing uploaded', async () => {
    const nokey = await setup('generatePOPdf', { user: staff.poOrderer() });
    expect((await nokey.fn.call({ po_html: '<p/>' })).status).toBe(500);
    const { env, fn } = await setup('generatePOPdf', { user: staff.poOrderer(), secrets: { DOCRAPTOR_API_KEY: 'dr_test' } });
    env.onFetch('https://docraptor.com', () => ({ status: 422, body: 'bad html' }));
    expect((await fn.call({ po_html: '<p/>' })).status).toBe(502);
    expect(env.integrationCalls('UploadFile')).toEqual([]);
  });

  it('getTradeScopePdfUrl names the file by trade and quote number', async () => {
    const { env, fn } = await setup('getTradeScopePdfUrl', { user: staff.scheduling(), secrets: { DOCRAPTOR_API_KEY: 'dr_test' } });
    const res = await fn.call({ html_content: '<p>scope</p>', quote_number: 'TC-1', trade: 'Plumbing' });
    expect(res.json.file_url).toMatch(/scope-Plumbing-TC_1\.pdf$/);
    expect(env.integrationCalls('UploadFile')[0].role).toBe('service');
    expect((await fn.call({ quote_number: 'TC-1' })).status).toBe(400);
  });

  it('generateQuotePDF stores the quote HTML as a file', async () => {
    const { env, fn } = await setup('generateQuotePDF', { user: staff.rep() });
    const res = await fn.call({ html_content: '<p>quote</p>', quote_number: 'TC-9' });
    expect(res.json.file_url).toMatch(/quote-TC-9\.html$/);
    expect(env.integrationCalls('UploadFile')).toHaveLength(1);
    expect((await fn.call({ html_content: 'x' }, { anonymous: true })).status).toBeGreaterThanOrEqual(401);
  });

  it('generateEscalationReport builds the report from the caller\'s escalations into a private, 15-minute signed URL', async () => {
    const { env, fn } = await setup('generateEscalationReport', {
      user: staff.salesManager(), secrets: { DOCRAPTOR_API_KEY: 'dr_test' },
      data: { Escalation: [{ title: 'Late install', status: 'Open', created_date: daysAgo(2) }] },
    });
    const res = await fn.call({ period_days: 7 });
    expect(res.json.total).toBe(1);
    expect(res.json.file_url).toMatch(/^https:\/\/fake-files\.test\/signed\//);
    expect(env.integrationCalls('CreateFileSignedUrl')[0].args.expires_in).toBe(900);
    expect(env.integrationCalls('UploadFile')).toEqual([]);
    expect(env.integrationCalls('UploadPrivateFile')).toHaveLength(1);
  });
});

describe('recordQuoteView', () => {
  it('records a view (anonymous viewers are "Customer"), and an end/heartbeat updates duration capped at 30 minutes', async () => {
    const { env, fn } = await setup('recordQuoteView', { data: {} });
    await fn.call({ quote_id: 'q1', quote_number: 'TC-1', session_id: 's1', view_start: '2026-11-01T10:00:00.000Z', view_type: 'contract' }, { anonymous: true });
    expect(env.records('QuoteView')[0]).toMatchObject({ quote_id: 'q1', viewer_email: 'anonymous', viewer_name: 'Customer', view_type: 'contract' });
    await fn.call({ quote_id: 'q1', action: 'heartbeat', session_id: 's1', view_end: '2026-11-01T10:05:00.000Z' }, { anonymous: true });
    expect(env.records('QuoteView')[0].duration_seconds).toBe(300);
    await fn.call({ quote_id: 'q1', action: 'end', session_id: 's1', view_end: '2026-11-01T13:00:00.000Z' }, { anonymous: true });
    expect(env.records('QuoteView')[0].duration_seconds).toBe(1800);
    expect(env.records('QuoteView')).toHaveLength(1);
  });

  it('a logged-in staff viewer is recorded by email; quote_id is required', async () => {
    const { env, fn } = await setup('recordQuoteView', { user: staff.rep() });
    await fn.call({ quote_id: 'q1', view_type: 'weird' });
    expect(env.records('QuoteView')[0]).toMatchObject({ viewer_email: 'rep@example.test', viewer_name: 'Test Rep', view_type: 'quote' });
    expect((await fn.call({})).status).toBe(400);
  });
});

describe('autoProgressLead', () => {
  it('moves a New lead to In Progress on a phone call; ignores other activity types and non-New leads', async () => {
    const { env, fn } = await setup('autoProgressLead', { data: { Lead: [{ id: 'L1', status: 'New' }, { id: 'L2', status: 'Sold' }] } });
    expect((await fn.call({ lead_id: 'L1', type: 'note' }, { anonymous: true })).json.skipped).toBe(true);
    expect(env.records('Lead')[0].status).toBe('New');
    expect((await fn.call({ lead_id: 'L1', type: 'phone_call' }, { anonymous: true })).json.new_status).toBe('In Progress');
    expect((await fn.call({ lead_id: 'L2', type: 'email' }, { anonymous: true })).json.reason).toMatch(/already "Sold"/);
    expect(env.records('Lead').map((l) => l.status)).toEqual(['In Progress', 'Sold']);
  });
});

describe('getLeadActivities', () => {
  const data = {
    Lead: [{ id: 'L-mine', assigned_to_email: 'rep@example.test' }, { id: 'L-theirs', assigned_to_email: 'rep2@example.test' }],
    LeadActivity: [{ lead_id: 'L-mine', note: 'my note' }, { lead_id: 'L-theirs', note: 'colleague private note' }],
  };

  it('the assigned rep gets every note on their lead; a rep with no assigned lead is refused', async () => {
    const { fn } = await setup('getLeadActivities', { user: staff.rep(), data });
    expect((await fn.call({ lead_id: 'L-mine' })).json.items.map((i) => i.note)).toEqual(['my note']);
    const other = await setup('getLeadActivities', { user: staff.rep(), data });
    expect((await other.fn.call({ lead_ids: ['L-theirs'] })).status).toBe(403);
  });

  // Authorisation is "assigned to at least one requested lead", but the read
  // covers every requested lead (getLeadActivities/entry.ts:35-41).
  // When fixed, change it.fails to it.
  it.fails('KNOWN BUG NEW-OPS-7: adding one of your own leads to the request does not reveal another rep\'s lead notes', async () => {
    const { fn } = await setup('getLeadActivities', { user: staff.rep(), data });
    const res = await fn.call({ lead_ids: ['L-mine', 'L-theirs'] });
    expect((res.json.items || []).map((i) => i.note)).not.toContain('colleague private note');
  });
});

describe('getOutlookCalendarEvents', () => {
  it('maps the caller\'s Graph calendar view into app events', async () => {
    const { env, fn } = await setup('getOutlookCalendarEvents', { user: staff.rep() });
    env.onFetch(/calendarView/, () => ({ json: { value: [{ id: 'e1', subject: 'Site visit', start: { dateTime: '2026-12-01T15:00:00' }, end: { dateTime: '2026-12-01T16:00:00' }, isAllDay: false, organizer: { emailAddress: { address: 'rep@example.test' } } }] } }));
    const res = await fn.call({});
    expect(res.json.events).toEqual([{ id: 'e1', title: 'Site visit', start: '2026-12-01T15:00:00', end: '2026-12-01T16:00:00', isAllDay: false, isOnlineMeeting: undefined, organizer: 'rep@example.test', type: 'outlook_event' }]);
    expect(env.fetchCalls(/calendarView/)[0].headers.authorization).toMatch(/^Bearer fake-/);
    env.onFetch(/calendarView/, () => ({ status: 401, body: 'expired' }));
    expect((await fn.call({})).status).toBe(500);
  });
});

describe('getPurchasingRoleCCEmails', () => {
  it('returns every PO orderer (lower-cased), the fixed always-include address and the sender, without duplicates', async () => {
    const { fn } = await setup('getPurchasingRoleCCEmails', { user: staff.pm(), users: [staff.poOrderer({ email: 'PO@example.test' })] });
    const res = await fn.call({});
    expect(res.json.emails).toContain('po@example.test');
    expect(res.json.emails).toContain('pm@example.test');
    expect(new Set(res.json.emails).size).toBe(res.json.emails.length);
    expect(res.json.emails).toHaveLength(3);
  });
});

describe('claimLeadAssignment', () => {
  it('the creator claims their own lead; anyone else is refused', async () => {
    const data = { Lead: [{ id: 'L1', created_by: 'Rep@Example.test' }, { id: 'L2', created_by: 'rep2@example.test' }] };
    const { env, fn } = await setup('claimLeadAssignment', { user: staff.rep(), data });
    expect((await fn.call({ lead_id: 'L1' })).json).toEqual({ assigned_to_email: 'rep@example.test', assigned_to_name: 'Test Rep' });
    expect((await fn.call({ lead_id: 'L2' })).status).toBe(403);
    expect(env.records('Lead').find((l) => l.id === 'L2').assigned_to_email).toBeUndefined();
    expect((await fn.call({ lead_id: 'nope' })).status).toBe(404);
  });
});

describe('getQuoteStats', () => {
  it('counts active quotes by status, excluding is_active=false', async () => {
    const { fn } = await setup('getQuoteStats', {
      user: staff.salesManager(),
      data: { Quote: [{ status: 'Sold' }, { status: 'Sold Paid in Full' }, { status: 'Cancelled' }, { status: 'Merged' }, { status: 'Draft' }, { status: 'Sold', is_active: false }, {}] },
    });
    expect((await fn.call({})).json).toEqual({
      total: 6, total_active: 4, sold_total: 2, sold_paid_in_full: 1,
      by_status: { Sold: 1, 'Sold Paid in Full': 1, Cancelled: 1, Merged: 1, Draft: 1, Unknown: 1 },
    });
  });
});

describe('public quote comments', () => {
  it('a customer comment is stored as role "customer" and emailed to the rep', async () => {
    const { env, fn } = await setup('submitPublicQuoteComment', { data: { Quote: [{ id: 'q1', quote_number: 'TC-1', sales_rep_email: 'rep@example.test', sales_rep_name: 'Test Rep' }] } });
    const res = await fn.call({ quote_id: 'q1', author_name: 'Test Customer', author_email: 'cust@example.test', message: 'Can we start in May?' }, { anonymous: true });
    expect(res.json.comment).toMatchObject({ quote_id: 'q1', author_role: 'customer', message: 'Can we start in May?' });
    expect(env.emails()).toEqual([expect.objectContaining({ to: ['rep@example.test'], subject: 'New comment on Quote TC-1 from Test Customer' })]);
    expect((await fn.call({ quote_id: 'nope', author_name: 'a', author_email: 'b', message: 'c' }, { anonymous: true })).status).toBe(404);
    expect((await fn.call({ quote_id: 'q1', author_name: 'a' }, { anonymous: true })).status).toBe(400);
  });

  // Anyone with a quote link can put arbitrary HTML (links, forms, fake
  // "log in here" buttons) into an email sent to staff from the company
  // address. When fixed, change it.fails to it.
  it.fails('KNOWN BUG NEW-OPS-8: comment text is HTML-escaped in the email to the rep', async () => {
    const { env, fn } = await setup('submitPublicQuoteComment', { data: { Quote: [{ id: 'q1', quote_number: 'TC-1', sales_rep_email: 'rep@example.test' }] } });
    await fn.call({ quote_id: 'q1', author_name: 'x', author_email: 'x@example.test', message: '<a href="https://phish.example.test">Log in</a>' }, { anonymous: true });
    expect(env.emails()[0].body).not.toContain('<a href="https://phish.example.test">');
  });

  it('getPublicQuoteComments shows customer and consultant comments only, oldest first', async () => {
    const { fn } = await setup('getPublicQuoteComments', {
      data: { QuoteComment: [
        { quote_id: 'q1', author_role: 'consultant', message: 'second', created_date: daysAgo(1) },
        { quote_id: 'q1', author_role: 'internal', message: 'staff only', created_date: daysAgo(3) },
        { quote_id: 'q1', author_role: 'customer', message: 'first', created_date: daysAgo(2) },
      ] },
    });
    expect((await fn.call({ quote_id: 'q1' }, { anonymous: true })).json.comments.map((c) => c.message)).toEqual(['first', 'second']);
  });
});

describe('watchRoughMaterialRun', () => {
  it('only admins may sweep all runs; a caller must be able to see the run they tick', async () => {
    const rep = await setup('watchRoughMaterialRun', { user: staff.rep() });
    expect((await rep.fn.call({})).status).toBe(403);
    expect((await rep.fn.call({ run_id: 'missing' })).status).toBe(403);
  });

  it('a run whose list has been saved is completed with the list and duration', async () => {
    const started = daysAgo(1);
    const { env, fn } = await setup('watchRoughMaterialRun', {
      user: staff.admin(),
      data: {
        RoughMaterialRun: [{ id: 'run1', quote_id: 'q1', status: 'running', started_at: started, conversation_id: 'c1' }],
        RoughMaterialList: [{ id: 'rl1', quote_id: 'q1', item_count: 12, created_date: new Date(Date.parse(started) + 120_000).toISOString() }],
      },
    });
    const res = await fn.call({});
    expect(res.json).toMatchObject({ success: true, swept: 1, results: [{ run_id: 'run1', state: 'completed', list_id: 'rl1' }] });
    expect(env.records('RoughMaterialRun')[0]).toMatchObject({ status: 'completed', progress_pct: 100, list_id: 'rl1', list_item_count: 12, duration_seconds: 120 });
    expect(env.records('RoughMaterialList')[0].generation_duration_seconds).toBe(120);
  });

  it('a run driven by the app panel (conversation unreadable) records the panel\'s progress, capped at 95%', async () => {
    const { env, fn } = await setup('watchRoughMaterialRun', { user: staff.pm(), data: { RoughMaterialRun: [{ id: 'run1', quote_id: 'q1', status: 'running', started_at: daysAgo(0), progress_pct: 10 }] } });
    const res = await fn.call({ run_id: 'run1', progress: { stage: 'pricing', progress_pct: 140, tools_completed: 4 } });
    expect(res.json).toMatchObject({ state: 'client_driven', reported: true });
    expect(env.records('RoughMaterialRun')[0]).toMatchObject({ stage: 'pricing', progress_pct: 95, tools_completed: 4, status: 'running' });
  });
});

describe('syncLeadStatusOnQuoteSold', () => {
  it('marks the lead Sold once; already-Sold leads are skipped', async () => {
    const { env, fn } = await setup('syncLeadStatusOnQuoteSold', { data: { Lead: [{ id: 'L1', status: 'In Progress' }], Quote: [{ id: 'q1', lead_id: 'L1', status: 'Sold' }] } });
    expect((await fn.call({ lead_id: 'L1', quote_id: 'q1' }, { anonymous: true })).json).toMatchObject({ previous_status: 'In Progress', new_status: 'Sold' });
    expect((await fn.call({ lead_id: 'L1', quote_id: 'q1' }, { anonymous: true })).json.skipped).toBe('Lead already Sold');
    expect(env.writes('Lead')).toHaveLength(1);
  });

  // Same class as S6: a forged "sold" event, no caller check and no check that
  // any quote of the lead is actually sold. When fixed, change it.fails to it.
  it.fails('KNOWN BUG S6/S10: an anonymous call cannot mark a lead Sold when none of its quotes is sold', async () => {
    const { env, fn } = await setup('syncLeadStatusOnQuoteSold', { data: { Lead: [{ id: 'L1', status: 'New' }], Quote: [{ id: 'q1', lead_id: 'L1', status: 'Draft' }] } });
    await fn.call({ lead_id: 'L1', quote_id: 'q1' }, { anonymous: true });
    expect(env.records('Lead')[0].status).toBe('New');
  });
});

describe('recordRoughMaterialGenerationTime', () => {
  it('stores a whole, non-negative number of seconds on the list', async () => {
    const { env, fn } = await setup('recordRoughMaterialGenerationTime', { user: staff.pm(), data: { RoughMaterialList: [{ id: 'rl1' }] } });
    await fn.call({ list_id: 'rl1', duration_seconds: 92.6 });
    expect(env.records('RoughMaterialList')[0].generation_duration_seconds).toBe(93);
    await fn.call({ list_id: 'rl1', duration_seconds: -5 });
    expect(env.records('RoughMaterialList')[0].generation_duration_seconds).toBe(0);
    expect((await fn.call({})).status).toBe(400);
  });
});

describe('syncCustomerNameToQuotes', () => {
  it('copies a renamed customer onto every quote of that customer only', async () => {
    const { env, fn } = await setup('syncCustomerNameToQuotes', { data: { Quote: [{ id: 'q1', customer_id: 'c1', customer_name: 'Old' }, { id: 'q2', customer_id: 'c2', customer_name: 'Other' }] } });
    expect((await fn.call({ event: { entity_id: 'c1' }, data: { name: 'New Name' } }, { anonymous: true })).json.updatedQuotes).toBe(1);
    expect(env.records('Quote').map((q) => q.customer_name)).toEqual(['New Name', 'Other']);
    expect((await fn.call({ event: { entity_id: 'c1' }, data: {} }, { anonymous: true })).status).toBe(400);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: may a customer rename change a signed contract? (rule 12, M7)', () => {
    it('the customer name on a Sold, signed quote is overwritten too', async () => {
      const { env, fn } = await setup('syncCustomerNameToQuotes', { data: { Quote: [{ id: 'q1', customer_id: 'c1', customer_name: 'Signed Name', status: 'Sold', customer_signature_date: '2026-10-01' }] } });
      await fn.call({ event: { entity_id: 'c1' }, data: { name: 'Renamed' } }, { anonymous: true });
      expect(env.records('Quote')[0].customer_name).toBe('Renamed');
    });
  });
});

describe('lookupHomeDepotUnitPrice / getRoughMaterialCatalog / import-meta-lead', () => {
  it('lookupHomeDepotUnitPrice answers from a fresh price cache without going to the network', async () => {
    const { env, fn } = await setup('lookupHomeDepotUnitPrice', { user: staff.pm(), data: { MaterialPriceCache: [{ sku: 'ABC-1', unit_price: 7.25, product_name: 'Widget', fetched_at: new Date().toISOString() }] } });
    const res = await fn.call({ sku: ' abc-1 ' });
    expect(res.json).toMatchObject({ success: true, sku: 'ABC-1', unit_price: 7.25, price: '$7.25', product_name: 'Widget', not_found: false });
    expect(env.fetchCalls()).toEqual([]);
    expect((await fn.call({})).status).toBe(400);
  });

  it('getRoughMaterialCatalog lists unique template rows (name + SKU), skipping headers and section rows', async () => {
    const { env, fn } = await setup('getRoughMaterialCatalog', { user: staff.pm(), env: { ROUGH_MATERIAL_TEMPLATE_SHEET_ID: 'TPL' } });
    env.onFetch('https://sheets.googleapis.com/v4/spreadsheets/TPL', () => ({ json: { values: [
      ['', '', 'UNIT', 'ITEM', '', 'SKU'],
      ['', '', '', 'PLUMBING', '', ''],
      ['', '', 'ea', 'PEX elbow', '', '111'],
      ['', '', 'ea', 'PEX elbow', '', '111'],
      ['', '', 'bag', 'Sand mix', '', '222'],
    ] } }));
    expect((await fn.call({})).json.items).toEqual([{ name: 'PEX elbow', sku: '111' }, { name: 'Sand mix', sku: '222' }]);
  });

  it('import-meta-lead fails closed: 503 without a configured key, and creates no lead', async () => {
    const { env, fn } = await setup('import-meta-lead');
    const res = await fn.call({ full_name: 'Test Lead' }, { anonymous: true });
    expect(res.status).toBe(503);
    expect(env.writes()).toEqual([]);
  });
});
