// Breadth coverage: operations tools around rough materials, purchasing, leave
// coverage, installer links, geocoding and quote archiving.
//
// Functions covered:
//   rmAgentChat, createOutlookDraftWithPO, updateRoughMaterialSheet, linkAddonMaterialOrders,
//   deleteRoughMaterialList, geocodeAddresses, interpretQuoteAttachments, createInstallerScopeLink,
//   revertLeaveCoverage, syncTimeOffToRepCapacity, updateMaterialRequestStatus,
//   bulkFillLeadLocations, archiveQuote
//
// Finding IDs: NEW-OPS-5 (syncTimeOffToRepCapacity always answers 500 after
//   writing, ReferenceError on an undefined variable), NEW-OPS-6 (any signed-in
//   user can mark any employee on/off leave via syncTimeOffToRepCapacity), D8-style
//   $in risk for archiveQuote (characterised).
//
// Plain English: each tool is checked for who may use it, what it writes and
// what it refuses. Highlights: sold quotes cannot be archived (the whole add-on
// tree is checked); a subcontractor may only share a scope link for a trade they
// are assigned to and only with their own installer; leave coverage reverts
// only expired coverage; a purchasing decision on a material request can be
// made once and the PM is told.
import { describe, expect, it } from 'vitest';
import { daysAgo, setup, staff, useHarness } from './_helpers.js';

useHarness();

const today = () => new Date().toISOString().slice(0, 10);
const plusDays = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

describe('rmAgentChat', () => {
  const data = {
    RoughMaterialList: [{ id: 'rl1', quote_id: 'q1', quote_number: 'TC-1', customer_name: 'Test Customer', status: 'final' }],
    RoughMaterialItem: [
      { list_id: 'rl1', description: 'Sand mix', sku: '1000', store_qty: 2, shop_qty: 1, unit_price: 10, confidence: 'high', sort_order: 0 },
      { list_id: 'rl1', description: 'Mystery part', store_qty: 1, unit_price: 5, confidence: 'low', sort_order: 1 },
    ],
    Quote: [{ id: 'q1', quote_number: 'TC-1', renovation_type: '3PC Bathroom', status: 'Sold', region: 'Ontario' }],
  };

  it('a guidance instruction is saved as a standing note, both chat turns are stored, and the list summary is computed', async () => {
    const { env, fn } = await setup('rmAgentChat', { user: staff.pm(), data, integrations: { InvokeLLM: 'Adopted: always add 2 tubes of silicone.' } });
    const res = await fn.call({ list_id: 'rl1', message: 'Always add two tubes of white silicone', scope: 'guidance' });
    expect(res.json).toMatchObject({ guidance_saved: true, reply: 'Adopted: always add 2 tubes of silicone.', context_summary: '2 items · $35.00 · 1 low-confidence' });
    const note = env.records('AgentLearningNote')[0];
    expect(note).toMatchObject({ agent_name: 'rough_materials_advisor', is_active: true, created_by_email: 'pm@example.test' });
    expect(note.note).toMatch(/^PM guidance — TC-1 Test Customer \(\d{4}-\d{2}-\d{2}\): Always add two tubes/);
    const chat = env.records('RoughMaterialAgentChat');
    expect(chat.map((c) => [c.role, c.guidance_note_id])).toEqual([['pm', note.id], ['agent', note.id]]);
    const prompt = env.integrationCalls('InvokeLLM')[0].args.prompt;
    expect(prompt).toContain('1. Sand mix | SKU 1000 | qty 3 | $10.00 each | confidence high');
    expect(prompt).toContain('ONGOING GUIDANCE');
  });

  it('a question in guidance scope is not saved as guidance; current-list scope never saves', async () => {
    const { env, fn } = await setup('rmAgentChat', { user: staff.pm(), data, integrations: { InvokeLLM: '' } });
    const q = await fn.call({ list_id: 'rl1', message: 'What did you use for the curb?', scope: 'guidance' });
    expect(q.json.guidance_saved).toBe(false);
    expect(q.json.reply).toMatch(/could not produce an answer/);
    await fn.call({ list_id: 'rl1', message: 'Use 3 bags here' });
    expect(env.records('AgentLearningNote')).toEqual([]);
  });

  it('sales reps are refused; missing list / message are 400; unknown list 404', async () => {
    const rep = await setup('rmAgentChat', { user: staff.rep(), data });
    expect((await rep.fn.call({ list_id: 'rl1', message: 'x' })).status).toBe(403);
    const { fn } = await setup('rmAgentChat', { user: staff.admin(), data });
    expect((await fn.call({ message: 'x' })).status).toBe(400);
    expect((await fn.call({ list_id: 'rl1', message: '  ' })).status).toBe(400);
    expect((await fn.call({ list_id: 'nope', message: 'x' })).status).toBe(404);
  });
});

describe('createOutlookDraftWithPO', () => {
  it('creates a Graph draft with to/cc and attaches the PO rendered to PDF by DocRaptor', async () => {
    const { env, fn } = await setup('createOutlookDraftWithPO', { user: staff.poOrderer(), secrets: { DOCRAPTOR_API_KEY: 'dr_test' } });
    env.onFetch(/graph\.microsoft\.com\/v1\.0\/me\/messages$/, () => ({ json: { id: 'draft-1', webLink: 'https://outlook.example.test/draft-1' } }));
    env.onFetch(/attachments$/, () => ({ json: { id: 'att-1' } }));
    const res = await fn.call({ to: 'vendor@example.test', cc: ['', 'po@example.test'], subject: 'PO TC-1', body: '<p>Please supply</p>', po_html: '<h1>PO</h1>', quote_number: 'TC-1' });
    expect(res.json).toEqual({ success: true, message_id: 'draft-1', web_link: 'https://outlook.example.test/draft-1' });
    const [draft] = env.fetchCalls(/me\/messages$/);
    expect(draft.json.toRecipients).toEqual([{ emailAddress: { address: 'vendor@example.test' } }]);
    expect(draft.json.ccRecipients).toEqual([{ emailAddress: { address: 'po@example.test' } }]);
    expect(draft.json.body.content).toContain('<p>Please supply</p>');
    expect(env.fetchCalls('https://docraptor.com/docs')[0].json).toMatchObject({ user_credentials: 'dr_test', doc: { document_content: '<h1>PO</h1>', type: 'pdf' } });
    const [att] = env.fetchCalls(/attachments$/);
    expect(att.json).toMatchObject({ name: 'PO-TC-1.pdf', contentType: 'application/pdf' });
    expect(att.json.contentBytes).toBe(Buffer.from('%PDF-1.4 fake').toString('base64'));
    // A draft only: nothing is sent.
    expect(env.fetchCalls(/sendMail/)).toEqual([]);
  });

  it('missing fields are 400; Graph errors surface as 500 without an attachment call', async () => {
    const { env, fn } = await setup('createOutlookDraftWithPO', { user: staff.poOrderer() });
    expect((await fn.call({ to: 'a@example.test', subject: 'S' })).status).toBe(400);
    env.onFetch('https://graph.microsoft.com', () => ({ status: 403, body: 'denied' }));
    const res = await fn.call({ to: 'a@example.test', subject: 'S', body: 'B', po_html: '<p/>' });
    expect(res.status).toBe(500);
    expect(res.json.error).toMatch(/Graph API error 403/);
    expect(env.fetchCalls('https://docraptor.com')).toEqual([]);
  });
});

describe('updateRoughMaterialSheet', () => {
  it('copies the template, writes header and material rows, and stores the sheet URL on the quote', async () => {
    const { env, fn } = await setup('updateRoughMaterialSheet', {
      user: staff.pm(), env: { ROUGH_MATERIAL_TEMPLATE_SHEET_ID: 'https://docs.google.com/spreadsheets/d/TEMPLATE_123/edit' }, data: { Quote: [{ id: 'q1' }] },
    });
    env.onFetch('https://www.googleapis.com/drive/v3/files/TEMPLATE_123/copy', () => ({ json: { id: 'NEW_SHEET' } }));
    const res = await fn.call({ customer_name: 'Test Customer', quote_id: 'q1', quote_number: 'TC-1', materials: [{ description: 'Sand mix', sku: '1', store_qty: 2, shop_qty: 0, unit_price: 9.5 }] });
    expect(res.json).toMatchObject({ success: true, spreadsheet_id: 'NEW_SHEET', rows_written: 1 });
    expect(env.fetchCalls(/copy$/)[0].json.name).toBe('Test Customer - Rough Materials List - TC-1');
    const rows = env.fetchCalls(/A2:H2/)[0];
    expect(rows.json.values).toEqual([['Sand mix', '1', 2, 0, '', '', 9.5, '']]);
    expect(env.records('Quote')[0].rough_material_sheet_url).toBe('https://docs.google.com/spreadsheets/d/NEW_SHEET/edit');
  });

  it('without a template it creates a new spreadsheet; missing fields 400; template copy failure 500 and no quote update', async () => {
    const { env, fn } = await setup('updateRoughMaterialSheet', { user: staff.pm(), data: { Quote: [{ id: 'q1' }] } });
    env.onFetch('https://sheets.googleapis.com/v4/spreadsheets', (req) => (req.method === 'POST' ? { json: { spreadsheetId: 'CREATED' } } : { json: {} }));
    expect((await fn.call({ customer_name: 'X', materials: [] })).json.spreadsheet_id).toBe('CREATED');
    expect((await fn.call({ materials: [] })).status).toBe(400);

    const t = await setup('updateRoughMaterialSheet', { user: staff.pm(), env: { ROUGH_MATERIAL_TEMPLATE_SHEET_ID: 'TPL' }, data: { Quote: [{ id: 'q1' }] } });
    t.env.onFetch(/copy$/, () => ({ status: 404, body: 'no template' }));
    expect((await t.fn.call({ customer_name: 'X', quote_id: 'q1', materials: [] })).status).toBe(500);
    expect(t.env.writes('Quote')).toEqual([]);
  });
});

describe('linkAddonMaterialOrders', () => {
  it('admin only; links add-on POs to the parent\'s earliest PO and is safe to re-run', async () => {
    const data = {
      Quote: [{ id: 'p1' }, { id: 'a1', parent_quote_id: 'p1' }, { id: 'a2', parent_quote_id: 'p-none' }],
      MaterialOrder: [
        { id: 'mo-p-old', quote_id: 'p1', created_date: daysAgo(20) },
        { id: 'mo-p-new', quote_id: 'p1', created_date: daysAgo(5) },
        { id: 'mo-a1', quote_id: 'a1', created_date: daysAgo(2) },
        { id: 'mo-a2', quote_id: 'a2', created_date: daysAgo(2) },
      ],
    };
    const rep = await setup('linkAddonMaterialOrders', { user: staff.pm(), data });
    expect((await rep.fn.call({})).status).toBe(403);

    const { env, fn } = await setup('linkAddonMaterialOrders', { user: staff.admin(), data });
    const first = await fn.call({});
    expect(first.json).toMatchObject({ linked: 1, alreadyLinked: 0, noParentOrder: 1, totalOrders: 4 });
    expect(env.records('MaterialOrder').find((o) => o.id === 'mo-a1').parent_material_order_id).toBe('mo-p-old');
    const second = await fn.call({});
    expect(second.json).toMatchObject({ linked: 0, alreadyLinked: 1 });
  });
});

describe('deleteRoughMaterialList', () => {
  const data = () => ({
    RoughMaterialList: [{ id: 'rl1', quote_id: 'q1', is_delta: false }],
    RoughMaterialItem: [{ list_id: 'rl1', description: 'a' }, { list_id: 'other', description: 'keep' }],
    MaterialOrder: [{ id: 'mo1', quote_id: 'q1' }],
    MaterialLineItem: [
      { id: 'tagged', rough_material_list_id: 'rl1', material_order_id: 'mo1', material_type: 'Rough' },
      { id: 'legacy', material_order_id: 'mo1', material_type: 'Rough' },
      { id: 'finish', material_order_id: 'mo1', material_type: 'Finish' },
      { id: 'other-list', rough_material_list_id: 'rl2', material_order_id: 'mo1', material_type: 'Rough' },
    ],
  });

  it('PM deletes the list, its items, its tagged PO lines and legacy untagged rough lines; finish lines and other lists survive', async () => {
    const { env, fn } = await setup('deleteRoughMaterialList', { user: staff.pm(), data: data() });
    const res = await fn.call({ list_id: 'rl1' });
    expect(res.json).toMatchObject({ success: true, rough_items_deleted: 1, material_line_items_deleted: 2 });
    expect(env.records('RoughMaterialList')).toEqual([]);
    expect(env.records('RoughMaterialItem').map((i) => i.description)).toEqual(['keep']);
    expect(env.records('MaterialLineItem').map((l) => l.id).sort()).toEqual(['finish', 'other-list']);
  });

  it('a delta list only removes its own lines, never the baseline\'s legacy rough lines', async () => {
    const d = data();
    d.RoughMaterialList[0].is_delta = true;
    const { env, fn } = await setup('deleteRoughMaterialList', { user: staff.admin(), data: d });
    await fn.call({ list_id: 'rl1' });
    expect(env.records('MaterialLineItem').map((l) => l.id).sort()).toEqual(['finish', 'legacy', 'other-list']);
  });

  it('other roles are refused with nothing deleted', async () => {
    const { env, fn } = await setup('deleteRoughMaterialList', { user: staff.poOrderer(), data: data() });
    expect((await fn.call({ list_id: 'rl1' })).status).toBe(403);
    expect(env.writes()).toEqual([]);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: hard delete of PO lines that may already be ordered (ground rule 6)', () => {
    it('a rough line already sent on a PO is hard-deleted with the list', async () => {
      const d = data();
      d.MaterialLineItem[0].po_sent = true;
      const { env, fn } = await setup('deleteRoughMaterialList', { user: staff.pm(), data: d });
      await fn.call({ list_id: 'rl1' });
      expect(env.records('MaterialLineItem').find((l) => l.id === 'tagged')).toBeUndefined();
      expect(env.writes('MaterialLineItem').map((w) => w.op)).toEqual(['deleteMany', 'delete']);
    });
  });
});

describe('geocodeAddresses', () => {
  it('deduplicates addresses, serves cached coordinates, geocodes the rest once and caches them', async () => {
    const { env, fn } = await setup('geocodeAddresses', { user: staff.rep(), data: { GeocodeCache: [{ address_key: '1 cached st, toronto', lat: 43.1, lng: -79.1 }] } });
    env.onFetch('https://nominatim.openstreetmap.org', () => ({ json: [{ lat: '45.5', lon: '-73.6' }] }));
    const res = await fn.call({ addresses: ['1 Cached St,  Toronto', '1 cached st, toronto', '2 New Ave, Ottawa', '', 7] });
    expect(res.json.results).toEqual([
      { address: '1 Cached St,  Toronto', key: '1 cached st, toronto', lat: 43.1, lng: -79.1 },
      { address: '2 New Ave, Ottawa', key: '2 new ave, ottawa', lat: 45.5, lng: -73.6 },
    ]);
    expect(env.fetchCalls('https://nominatim.openstreetmap.org')).toHaveLength(1);
    expect(env.records('GeocodeCache').find((c) => c.address_key === '2 new ave, ottawa')).toMatchObject({ lat: 45.5, lng: -73.6, source: 'nominatim' });
  });

  it('requires login; empty input returns no results without network calls', async () => {
    const { env, fn } = await setup('geocodeAddresses', { user: staff.rep() });
    expect((await fn.call({ addresses: [] })).json).toEqual({ results: [] });
    expect((await fn.call({ addresses: ['x'] }, { anonymous: true })).status).toBeGreaterThanOrEqual(401);
    expect(env.fetchCalls()).toEqual([]);
  });
});

describe('bulkFillLeadLocations', () => {
  it('fills only the missing city/postal code, normalises the postal code, and reports leads with no address', async () => {
    const { env, fn } = await setup('bulkFillLeadLocations', { user: staff.dataAdmin() });
    env.onFetch('https://nominatim.openstreetmap.org', () => ({ json: [{ address: { city: 'Testville', postcode: 'm5v3l9', state: 'Ontario' } }] }));
    const res = await fn.call({ leads: [{ id: 'L1', address: '1 Test St', city: 'Keep City' }, { id: 'L2', address: '' }, { id: 'L3', address: '9 Done Rd', city: 'C', postal_code: 'P' }] });
    expect(res.json.results).toEqual([
      { leadId: 'L1', city: '', postal_code: 'M5V 3L9', status: 'found', confidence: 'high' },
      { leadId: 'L2', city: '', postal_code: '', status: 'no_address', confidence: 'low' },
      { leadId: 'L3', city: '', postal_code: '', status: 'not_found', confidence: 'low' },
    ]);
    // Read-only: it suggests values, it never writes the leads itself.
    expect(env.writes()).toEqual([]);
  });
});

describe('interpretQuoteAttachments', () => {
  it('describes only visual attachments through the vision model and returns one interpretation each', async () => {
    const { env, fn } = await setup('interpretQuoteAttachments', {
      user: staff.pm(),
      integrations: { InvokeLLM: (args) => `seen ${args.file_urls[0]}` },
      data: { QuoteAttachment: [
        { quote_id: 'q1', attachment_type: 'Drawing', file_url: 'https://fake-files.test/plan.pdf', file_type: 'application/pdf', room_type: 'Bathroom' },
        { quote_id: 'q1', attachment_type: 'Photo' },
        { quote_id: 'q1', attachment_type: 'Contract', file_url: 'https://fake-files.test/contract.docx', file_type: 'application/msword' },
      ] },
    });
    const res = await fn.call({ quote_id: 'q1' });
    expect(res.json.count).toBe(2);
    const byType = Object.fromEntries(res.json.interpretations.map((i) => [i.attachment_type, i.interpretation]));
    expect(byType).toEqual({ Drawing: 'seen https://fake-files.test/plan.pdf', Photo: 'No file URL available.' });
    expect(env.integrationCalls('InvokeLLM')).toHaveLength(1);
    expect(env.integrationCalls('InvokeLLM')[0].args.prompt).toContain('Drawing / Bathroom');
  });

  it('no visual attachments: count 0 and no AI call; login and quote_id required', async () => {
    const { env, fn } = await setup('interpretQuoteAttachments', { user: staff.pm() });
    expect((await fn.call({ quote_id: 'q1' })).json).toMatchObject({ count: 0, interpretations: [] });
    expect((await fn.call({})).status).toBe(400);
    expect((await fn.call({ quote_id: 'q1' }, { anonymous: true })).status).toBeGreaterThanOrEqual(401);
    expect(env.integrationCalls('InvokeLLM')).toEqual([]);
  });
});

describe('createInstallerScopeLink', () => {
  const data = {
    Quote: [{ id: 'q1', quote_number: 'TC-1', customer_name: 'Test Customer', trade_contractors: { Plumbing: 'Acme Plumbing', Electrical: 'Volt Co' } }],
    Subcontractor: [{ id: 's1', name: 'Acme Plumbing', email: 'sub@example.test', is_active: true, installers: [{ name: 'Ivan Installer', email: 'ivan@example.test' }] }],
  };

  it('the assigned subcontractor issues a token link for an installer on their roster', async () => {
    const { env, fn } = await setup('createInstallerScopeLink', { user: staff.subcontractor(), data });
    const res = await fn.call({ quoteId: 'q1', trade: 'Plumbing', installerName: 'ivan installer', lineItemIds: ['a', 'a', '', 'b'] });
    expect(res.json.success).toBe(true);
    expect(res.json.token).toMatch(/^[0-9a-f]{64}$/);
    expect(res.json.path).toBe(`/installer-scope/${res.json.token}`);
    expect(env.records('InstallerScopeLink')[0]).toMatchObject({
      quote_id: 'q1', trade: 'Plumbing', subcontractor_id: 's1', installer_email: 'ivan@example.test', line_item_ids: ['a', 'b'], revoked: false, view_count: 0, token: res.json.token,
    });
  });

  it('refuses: another trade\'s sub, an installer not on the roster, an unassigned trade, and non-subcontractor roles', async () => {
    const { env, fn } = await setup('createInstallerScopeLink', { user: staff.subcontractor(), data });
    expect((await fn.call({ quoteId: 'q1', trade: 'Electrical', installerName: 'Ivan Installer' })).status).toBe(403);
    expect((await fn.call({ quoteId: 'q1', trade: 'Plumbing', installerName: 'Stranger' })).status).toBe(400);
    expect((await fn.call({ quoteId: 'q1', trade: 'HVAC', installerName: 'Ivan Installer' })).status).toBe(400);
    const rep = await setup('createInstallerScopeLink', { user: staff.rep(), data });
    expect((await rep.fn.call({ quoteId: 'q1', trade: 'Plumbing', installerName: 'Ivan Installer' })).status).toBe(403);
    expect(env.records('InstallerScopeLink')).toEqual([]);
  });
});

describe('revertLeaveCoverage', () => {
  it('returns leads whose coverage has ended to the original rep and drops expired temporary reps from stores', async () => {
    const { env, fn } = await setup('revertLeaveCoverage', {
      data: {
        Lead: [
          { id: 'L-ended', assigned_to_email: 'cover@example.test', coverage_rep_email: 'cover@example.test', original_assigned_to_email: 'rep@example.test', original_assigned_to_name: 'Test Rep', coverage_end_date: plusDays(-1) },
          { id: 'L-active', assigned_to_email: 'cover@example.test', coverage_rep_email: 'cover@example.test', original_assigned_to_email: 'rep@example.test', coverage_end_date: plusDays(3) },
        ],
        StoreCatalog: [{
          id: 'st1', representative_emails: ['rep@example.test', 'cover@example.test', 'cover2@example.test'], rep_names: ['Rep', 'Cover', 'Cover2'],
          leave_coverage_added_reps: [{ covering_rep_email: 'cover@example.test', leave_end_date: today() }, { covering_rep_email: 'cover2@example.test', leave_end_date: plusDays(5) }],
        }],
      },
    });
    const res = await fn.call({}, { anonymous: true });
    expect(res.json).toMatchObject({ reverted_count: 1, stores_reverted: 1 });
    const leads = Object.fromEntries(env.records('Lead').map((l) => [l.id, l]));
    expect(leads['L-ended']).toMatchObject({ assigned_to_email: 'rep@example.test', assigned_to_name: 'Test Rep', coverage_rep_email: null, original_assigned_to_email: null });
    expect(leads['L-active'].assigned_to_email).toBe('cover@example.test');
    expect(env.records('StoreCatalog')[0]).toMatchObject({ representative_emails: ['rep@example.test', 'cover2@example.test'], rep_names: ['Rep', 'Cover2'] });
    expect(env.records('StoreCatalog')[0].leave_coverage_added_reps).toHaveLength(1);
  });
});

describe('syncTimeOffToRepCapacity', () => {
  const data = (over = {}) => ({
    TimeOffRecord: [
      { employee_email: 'rep@example.test', status: 'Approved', start_date: plusDays(-2), end_date: plusDays(2) },
      { employee_email: 'rep@example.test', status: 'Cancelled', start_date: plusDays(-10), end_date: plusDays(10) },
    ],
    RepCapacityConfig: [{ id: 'cap1', rep_email: 'Rep@Example.test', on_leave: false }],
    Employee: [{ email: 'rep@example.test', department: 'Sales', full_name: 'Test Rep' }],
    ...over,
  });

  it('marks the rep on leave in their capacity config from the current non-cancelled leave', async () => {
    const { env, fn } = await setup('syncTimeOffToRepCapacity', { user: staff.admin(), data: data() });
    await fn.call({ employee_email: ' REP@example.test ' });
    expect(env.records('RepCapacityConfig')[0]).toMatchObject({ on_leave: true, leave_start_date: plusDays(-2), leave_end_date: plusDays(2), updated_by_email: 'admin@example.test' });
  });

  it('creates a zero-capacity on-leave config for a sales employee without one', async () => {
    const { env, fn } = await setup('syncTimeOffToRepCapacity', { user: staff.admin(), data: data({ RepCapacityConfig: [] }) });
    await fn.call({ employee_email: 'rep@example.test' });
    expect(env.records('RepCapacityConfig')[0]).toMatchObject({ rep_email: 'rep@example.test', on_leave: true, max_open_leads: 0, is_active: true });
  });

  // The response references `activeOrUpcoming`, which is never declared
  // (syncTimeOffToRepCapacity/entry.ts:98). The write has already happened, then
  // the call throws and the HR panel is told it failed. When fixed, change it.fails to it.
  it.fails('KNOWN BUG NEW-OPS-5: a successful sync answers 200 with the new leave state', async () => {
    const { fn } = await setup('syncTimeOffToRepCapacity', { user: staff.admin(), data: data() });
    const res = await fn.call({ employee_email: 'rep@example.test' });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ on_leave: true, action: 'marked_on_leave' });
  });

  // Any signed-in user (e.g. a sales rep) can take a colleague out of lead
  // assignment by marking them on leave. When fixed, change it.fails to it.
  it.fails('KNOWN BUG NEW-OPS-6: a sales rep cannot change another employee\'s leave state', async () => {
    const { env, fn } = await setup('syncTimeOffToRepCapacity', { user: staff.rep2(), data: data() });
    const res = await fn.call({ employee_email: 'rep@example.test' });
    expect(res.status).toBe(403);
    expect(env.writes('RepCapacityConfig')).toEqual([]);
  });
});

describe('updateMaterialRequestStatus', () => {
  const data = { MaterialRequest: [{ id: 'mr1', status: 'pending', material_name: 'Grout', quantity: 2, qty_unit: 'Each', quote_id: 'q1', quote_number: 'TC-1', customer_name: 'Test Customer', requested_by_email: 'pm@example.test', requested_by_name: 'Test PM' }] };

  it('purchasing marks a request fulfilled once: stamps who/when, tells the PM in-app and by email; a second decision is 409', async () => {
    const { env, fn } = await setup('updateMaterialRequestStatus', { user: staff.poOrderer(), data });
    expect((await fn.call({ request_id: 'mr1', status: 'fulfilled' })).json.new_status).toBe('fulfilled');
    expect(env.records('MaterialRequest')[0]).toMatchObject({ status: 'fulfilled', fulfilled_by_email: 'po@example.test', fulfilled_at: expect.any(String) });
    expect(env.records('Notification')[0]).toMatchObject({ user_email: 'pm@example.test', type: 'po_message' });
    expect(env.emails()).toEqual([expect.objectContaining({ to: ['pm@example.test'], subject: '[Material Request Fulfilled] Grout — Job TC-1' })]);
    expect((await fn.call({ request_id: 'mr1', status: 'cancelled' })).status).toBe(409);
    expect(env.records('MaterialRequest')[0].status).toBe('fulfilled');
  });

  it('PMs cannot decide; invalid statuses are 400', async () => {
    const { env, fn } = await setup('updateMaterialRequestStatus', { user: staff.pm(), data });
    expect((await fn.call({ request_id: 'mr1', status: 'fulfilled' })).status).toBe(403);
    const po = await setup('updateMaterialRequestStatus', { user: staff.poOrderer(), data });
    expect((await po.fn.call({ request_id: 'mr1', status: 'approved' })).status).toBe(400);
    expect(env.writes()).toEqual([]);
  });
});

describe('archiveQuote', () => {
  const data = () => ({
    Quote: [
      { id: 'q-draft', quote_number: 'TC-D', status: 'Draft' },
      { id: 'q-draft-addon', parent_quote_id: 'q-draft', status: 'Draft' },
      { id: 'q-parent', quote_number: 'TC-P', status: 'Sent' },
      { id: 'q-sold-addon', parent_quote_id: 'q-parent', quote_number: 'TC-P-A', status: 'Sold' },
      { id: 'q-other', status: 'Draft' },
    ],
  });

  it('soft-deletes the quote and its add-ons (is_deleted, who, when) and logs the activity; nothing is hard-deleted', async () => {
    const { env, fn } = await setup('archiveQuote', { user: staff.rep(), data: data() });
    const res = await fn.call({ quote_id: 'q-draft' });
    expect(res.json).toMatchObject({ success: true, archived: 2 });
    const byId = Object.fromEntries(env.records('Quote').map((q) => [q.id, q]));
    expect(byId['q-draft']).toMatchObject({ is_deleted: true, deleted_by: 'rep@example.test' });
    expect(byId['q-draft-addon'].is_deleted).toBe(true);
    expect(byId['q-other'].is_deleted).toBeUndefined();
    expect(env.writes().some((w) => w.op === 'delete' || w.op === 'deleteMany')).toBe(false);
    expect(env.records('QuoteActivityLog')[0].description).toMatch(/moved to Deleted Archive/);
  });

  it('refuses when any quote in the add-on tree is sold, archiving nothing', async () => {
    const { env, fn } = await setup('archiveQuote', { user: staff.rep(), data: data() });
    const res = await fn.call({ quote_ids: ['q-parent'] });
    expect(res.status).toBe(400);
    expect(res.json.sold_quotes).toEqual(['TC-P-A']);
    expect(env.writes('Quote')).toEqual([]);
  });

  it('unknown ids are refused (403) and empty requests are 400', async () => {
    const { env, fn } = await setup('archiveQuote', { user: staff.rep(), data: data() });
    expect((await fn.call({ quote_ids: ['q-draft', 'nope'] })).status).toBe(403);
    expect((await fn.call({})).status).toBe(400);
    expect(env.writes()).toEqual([]);
  });

  // Same live-test item as D8: the add-on tree is collected with $in. If the
  // runtime ignored $in, one delete would soft-delete every unsold quote.
  it('D8-style risk (needs live test): if $in were ignored, archiving one draft would archive every quote', async () => {
    const d = data();
    d.Quote = d.Quote.filter((q) => q.status !== 'Sold');
    const { env, fn } = await setup('archiveQuote', { user: staff.rep(), data: d, quirks: { ignoreOperators: ['$in'] } });
    await fn.call({ quote_id: 'q-draft' });
    expect(env.records('Quote').every((q) => q.is_deleted === true)).toBe(true);
  });
});
