// Data-integrity tests: Outlook lead intake (AI e-mail parser and the 5-minute poll).
//
// Functions covered:
//   parseOutlookLeadEmail (Graph + InvokeLLM + ExtractDataFromUploadedFile stubbed,
//     autoAssignRep, duplicateClientMatch, leadTypeMapper, leadTypeIntake),
//   pollOutlookInboxForLeads (Graph list stubbed, kill switch)
// Finding IDs: D10 (every inbox e-mail processed ~12 times), A5 (sender domains),
//   NEW-INT-1 (order number never stored, so the "one lead per measure" match on it
//   cannot work), NEW-INT-2 (repeat-customer routing is unreachable for a recent
//   prior lead — duplicate-client wins), NEW-INT-3 (Graph validation handshake with
//   an empty body answers 500).
//
// Plain English: a lead e-mail is read by AI, held out unless its Lead Type is
// switched on, de-duplicated by booking / measure number (then e-mail), linked to an
// existing client when it is the same household, assigned to a rep and announced by
// e-mail. The poll feeds every message of the last hour to the parser, so the parser
// must be safe to run on the same e-mail many times — the D10 tests show it is not.
//
// All data is synthetic (example.test, 555 numbers, made-up stores and people).
import { describe, expect, it } from 'vitest';
import { daysAgo, setup, staff, useHarness } from './_helpers.js';

useHarness();

const note = (id) => ({ data: { value: [{ changeType: 'created', resourceData: { id } }] } });

/** Stub the Graph mailbox: messages by id, attachments by message id, raw bytes by attachment id. */
function mailbox(env, messages, { attachments = {}, raw = {} } = {}) {
  env.onFetch(/graph\.microsoft\.com/, (req) => {
    const u = new URL(req.url);
    const p = decodeURIComponent(u.pathname);
    let m;
    if ((m = p.match(/\/me\/messages\/([^/]+)\/attachments\/([^/]+)\/\$value$/))) {
      return raw[m[2]] ? { body: raw[m[2]], headers: { 'content-type': 'application/octet-stream' } } : { status: 404, body: 'nope' };
    }
    if ((m = p.match(/\/me\/messages\/([^/]+)\/attachments$/))) return { json: { value: attachments[m[1]] || [] } };
    if ((m = p.match(/\/me\/messages\/([^/]+)$/))) {
      const msg = messages.find((x) => x.id === m[1]);
      return msg ? { json: msg } : { status: 404, body: 'not found' };
    }
    if (/mailFolders\/inbox\/messages$/.test(p)) {
      return { json: { value: messages.map(({ id, subject, from, receivedDateTime }) => ({ id, subject, from, receivedDateTime })) } };
    }
    return { status: 400, body: `unexpected ${p}` };
  });
}

const msg = (o = {}) => ({
  id: 'm1',
  subject: 'New Home Depot lead',
  body: { content: '<p>Customer lead</p>' },
  from: { emailAddress: { name: 'HD Leads', address: 'leads@hd-sender.example.test' } },
  receivedDateTime: new Date().toISOString(),
  hasAttachments: false,
  ...o,
});

const llmLead = (o = {}) => ({
  is_lead: true, customer_name: 'Pat Example', email: 'Pat@Example.test', phone: '555-0100',
  address: '1 Test St', city: 'Testville', postal_code: 'A1A 1A1', region: 'Ontario',
  service_name: 'Bathroom Renovation Services', renovation_type: 'null', booking_id: ' 701747282 ',
  order_number: null, store_number: '7001', notes: 'Prefers mornings', source: 'Home Depot', ...o,
});

const baseOpts = (o = {}) => ({
  secrets: { RESEND_API_KEY: 're_test_key' },
  users: [staff.rep({ region: 'Ontario' }), staff.rep2({ region: 'Ontario' }), staff.salesManager({ region: 'Ontario' })],
  functions: { generateLeadNumber: () => ({ lead_number: '4001' }) },
  ...o,
  data: {
    LeadTypeIntakeControl: ['Bathroom', 'Measure', 'INSTALL', 'Kitchen'].map((lead_type) => ({ lead_type, enabled: true })),
    StoreCatalog: [{ store_number: '7001', status: 'Active', representative_emails: ['rep@example.test'] }],
    ...(o.data || {}),
  },
});

async function parser(opts, messages, mbox = {}, llm = llmLead()) {
  const { env, fn } = await setup('parseOutlookLeadEmail', {
    ...opts,
    integrations: { InvokeLLM: typeof llm === 'function' ? llm : () => llm, ...(opts.integrations || {}) },
  });
  mailbox(env, messages, mbox);
  return { env, fn };
}

// ─────────────────────────────────────────────────────────── parseOutlookLeadEmail
describe('parseOutlookLeadEmail', () => {
  it('creates a typed, numbered, assigned lead and e-mails the rep from the verified domain', async () => {
    const html = '<p>Lead</p><a href="https://cdn.example.test/p/kitchen.jpg">photo</a>'
      + '<a href="https://cdn.example.test/d/Floor%20Plan.pdf">plan</a>'
      + '<a href="https://maps.example.test/place?q=1">map</a><a href="https://hd.example.test/unsubscribe">u</a>';
    const { env, fn } = await parser(baseOpts(), [msg({ body: { content: html } })]);
    const res = await fn.call(note('m1'), { anonymous: true });
    expect(res.status).toBe(200);
    expect(res.json.results).toEqual([expect.objectContaining({ messageId: 'm1', created: true, customer_name: 'Pat Example' })]);
    const [lead] = env.records('Lead');
    expect(lead).toMatchObject({
      lead_number: '1001', // numbered by shared/leadNumber.ts (no leads yet: 1001), not the mocked generateLeadNumber
      customer_name: 'Pat Example', email: 'pat@example.test', phone: '555-0100',
      booking_id: '701747282', store_number: '7001', region: 'Ontario',
      lead_type: 'Bathroom', renovation_type: '3PC Bathroom', project_type: 'Bathroom Renovation Services',
      status: 'New', source: 'Home Depot', assigned_to_email: 'rep@example.test', assigned_to_name: 'Test Rep',
      parent_lead_id: null, project_photo_urls: ['https://cdn.example.test/p/kitchen.jpg'],
      lead_documents: [{ name: 'Floor Plan.pdf', url: 'https://cdn.example.test/d/Floor%20Plan.pdf', type: 'file' }],
    });
    expect(lead.notes).toContain('Prefers mornings');
    expect(lead.notes).toContain('- https://maps.example.test/place?q=1');
    expect(lead.notes).not.toContain('unsubscribe');
    expect(lead.assignment_email_sent_at).toEqual(expect.any(String));
    const [mail] = env.emails();
    expect(mail).toMatchObject({ via: 'resend', to: ['rep@example.test'], subject: 'New Lead Assigned: Pat Example' });
    expect(mail.raw.from).toBe('Tri Coast OS <noreply@tricoast-os.com>');
    expect(mail.body).toContain('701747282');
    expect(mail.body).toContain(`leads?leadId=${lead.id}`);
    expect(env.records('EmailLog')[0]).toMatchObject({ status: 'success', recipient_email: 'rep@example.test' });
    // The LLM prompt carries the plain-text body, not the HTML.
    const [llm] = env.integrationCalls('InvokeLLM');
    expect(llm.args.prompt).toContain('Email Subject: New Home Depot lead');
    expect(llm.args.prompt).not.toContain('<a href');
  });

  it('skips e-mails that are not leads, have no recognisable lead type, or a lead type that is switched off', async () => {
    const messages = [msg({ id: 'spam' }), msg({ id: 'vague' }), msg({ id: 'tile' })];
    const answers = { spam: { is_lead: false }, vague: llmLead({ service_name: 'General enquiry' }), tile: llmLead({ service_name: 'Tile Installation' }) };
    let current = null;
    const { env, fn } = await parser(baseOpts(), messages, {}, () => answers[current]);
    const reasons = [];
    for (const id of ['spam', 'vague', 'tile']) {
      current = id;
      reasons.push((await fn.call(note(id), { anonymous: true })).json.results[0].reason);
    }
    expect(reasons).toEqual(['not_a_lead', 'lead_type_unrecognized', 'lead_type_not_allowed']);
    expect(env.records('Lead')).toEqual([]);
    expect(env.emails()).toEqual([]);
  });

  it('ignores non-"created" notifications and notifications without a message id', async () => {
    const { env, fn } = await parser(baseOpts(), [msg()]);
    const res = await fn.call({ data: { value: [{ changeType: 'updated', resourceData: { id: 'm1' } }, { changeType: 'created', resourceData: {} }] } }, { anonymous: true });
    expect(res.json).toEqual({ success: true, processed: 0, results: [] });
    expect(env.integrationCalls('InvokeLLM')).toEqual([]);
  });

  it('answers the Graph webhook validation handshake with the token', async () => {
    const { fn } = await parser(baseOpts(), []);
    const res = await fn.call({}, { anonymous: true, url: 'https://fake-base44.test/functions/parseOutlookLeadEmail?validationToken=tok-123' });
    expect(res.status).toBe(200);
    expect(res.text).toBe('tok-123');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-INT-3: the validation handshake works with the empty body Graph actually sends', async () => {
    const { fn } = await parser(baseOpts(), []);
    const res = await fn.call(undefined, { anonymous: true, rawBody: '', url: 'https://fake-base44.test/functions/parseOutlookLeadEmail?validationToken=tok-123' });
    expect(res.status).toBe(200);
    expect(res.text).toBe('tok-123');
  });

  it('fails clearly when the shared Outlook connector has no token', async () => {
    const { env, fn } = await parser(baseOpts({ connectors: { outlook: { accessToken: '' } } }), [msg()]);
    const res = await fn.call(note('m1'), { anonymous: true });
    expect(res.status).toBe(500);
    expect(res.json.error).toMatch(/not authorized/);
    expect(env.records('Lead')).toEqual([]);
  });

  it('pins the measure number as the booking id when the e-mail shows both measure and order numbers', async () => {
    const { env, fn } = await parser(baseOpts(), [msg({ subject: 'ON 7001 TEST CUSTOMER 618368810  Measure po 539806113' })], {},
      llmLead({ booking_id: '618368810', service_name: 'Measure' }));
    await fn.call(note('m1'), { anonymous: true });
    expect(env.records('Lead')[0]).toMatchObject({ booking_id: '539806113', lead_type: 'Measure' });
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-INT-1: a later e-mail quoting only the order number of the same measure creates no second lead', async () => {
    const messages = [
      msg({ id: 'first', subject: 'ON 7001 TEST CUSTOMER 618368810  Measure po 539806113' }),
      msg({ id: 'later', subject: 'Re: order 618368810 update' }),
    ];
    let id = 'first';
    const { env, fn } = await parser(baseOpts(), messages, {}, () => llmLead({ booking_id: '618368810', service_name: 'Measure', email: null }));
    await fn.call(note('first'), { anonymous: true });
    id = 'later';
    await fn.call(note(id), { anonymous: true });
    expect(env.records('Lead')).toHaveLength(1);
  });

  it('a repeat booking id is a duplicate: no new lead, the e-mail attachments are linked to the existing lead', async () => {
    const { env, fn } = await parser(
      baseOpts({ data: { Lead: [{ id: 'orig', booking_id: '701747282', email_attachments: [], project_photos: [] }] } }),
      [msg({ hasAttachments: true })],
      { attachments: { m1: [{ id: 'a1', name: 'photo.jpg', contentType: 'image/jpeg', size: 8, contentBytes: 'aGVsbG8=' }] } },
    );
    const res = await fn.call(note('m1'), { anonymous: true });
    expect(res.json.results[0]).toMatchObject({ skipped: true, reason: 'duplicate_email_attachments_linked', existing_lead_id: 'orig', attachments_linked: 1 });
    expect(env.records('Lead')).toHaveLength(1);
    const orig = env.records('Lead')[0];
    expect(orig.email_attachments).toEqual([expect.objectContaining({ name: 'photo.jpg', content_type: 'image/jpeg' })]);
    expect(orig.project_photos).toHaveLength(1);
    expect(env.emails()).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D10: processing the same e-mail twice (the poll overlap) keeps one copy of its attachment', async () => {
    const { env, fn } = await parser(baseOpts(), [msg({ hasAttachments: true })],
      { attachments: { m1: [{ id: 'a1', name: 'plan.pdf', contentType: 'application/pdf', size: 8, contentBytes: 'JVBERi0=' }] } });
    await fn.call(note('m1'), { anonymous: true });
    await fn.call(note('m1'), { anonymous: true });
    expect(env.records('Lead')).toHaveLength(1);
    expect(env.records('Lead')[0].email_attachments).toHaveLength(1);
  });

  it('a customer reply without a booking id is matched to their recent lead by e-mail (no new lead)', async () => {
    const { env, fn } = await parser(
      baseOpts({ data: { Lead: [{ id: 'recent', email: 'pat@example.test', created_date: daysAgo(10) }] } }),
      [msg()], {}, llmLead({ booking_id: null, store_number: null }),
    );
    expect((await fn.call(note('m1'), { anonymous: true })).json.results[0].existing_lead_id).toBe('recent');
    expect(env.records('Lead')).toHaveLength(1);
  });

  it('the same household from a new booking is created as a linked child lead and kept with the original rep', async () => {
    const { env, fn } = await parser(
      baseOpts({ data: { Lead: [{ id: 'family', lead_number: '1200', customer_name: 'Pat Example', phone: '555-0100', booking_id: 'OLD-1', assigned_to_email: 'rep2@example.test', assigned_to_name: 'Other Rep', created_date: daysAgo(100) }] } }),
      [msg()], {}, llmLead({ email: null }),
    );
    await fn.call(note('m1'), { anonymous: true });
    const child = env.records('Lead').find((l) => l.id !== 'family');
    expect(child).toMatchObject({ parent_lead_id: 'family', booking_id: '701747282', assigned_to_email: 'rep2@example.test' });
    expect(child.notes).toMatch(/DUPLICATE CLIENT — matched existing lead #1200/);
    const [mail] = env.emails();
    expect(mail.to).toEqual(['rep2@example.test']);
    expect(mail.subject).toBe('🔁 Duplicate Client Lead: Pat Example');
  });

  it('a Home Depot MEASURE purchase-order PDF becomes a Measure lead without asking the LLM', async () => {
    const extract = () => ({
      status: 'success',
      output: {
        po_number: '539806113', sales_order_number: '618368810', store_number: '7001', order_date: '2026-11-01',
        customer_name: 'SAMPLE ,SAM', address: '3 Test Rd', city: 'Testton', province: 'ON', postal_code: 'C3C 3C3',
        phone: '555-0130', service_or_project_type: 'MEASURE SERVICE', line_items: ['MEASURE - BATH'],
      },
    });
    const { env, fn } = await parser(
      baseOpts({ integrations: { ExtractDataFromUploadedFile: extract } }),
      [msg({ subject: 'Revised Purchase Order #539806113', hasAttachments: true })],
      { attachments: { m1: [{ id: 'po1', name: 'PO.pdf', contentType: 'application/pdf', size: 20 }] }, raw: { po1: '%PDF-1.4 fake' } },
    );
    await fn.call(note('m1'), { anonymous: true });
    expect(env.integrationCalls('InvokeLLM')).toEqual([]);
    const [lead] = env.records('Lead');
    expect(lead).toMatchObject({ lead_type: 'Measure', booking_id: '539806113', customer_name: 'SAMPLE, SAM', region: 'Ontario', phone: '555-0130', email: 'leads@hd-sender.example.test' });
    expect(lead.notes).toContain('Home Depot REVISED MEASURE purchase order #539806113 (store 7001).');
    expect(lead.notes).toContain('Sales order: 618368810.');
    expect(lead.notes).toContain('- MEASURE - BATH');
    // The PDF (fetched as raw bytes because Graph did not inline it) is attached to the lead.
    expect(lead.email_attachments).toEqual([expect.objectContaining({ name: 'PO.pdf', content_type: 'application/pdf' })]);
  });

  it('a materials purchase order is not a lead source: it falls back to the LLM, which can reject it', async () => {
    const { env, fn } = await parser(
      baseOpts({ integrations: { ExtractDataFromUploadedFile: () => ({ status: 'success', output: { service_or_project_type: 'MATERIALS' } }) } }),
      [msg({ subject: 'Purchase Order #777', hasAttachments: true })],
      { attachments: { m1: [{ id: 'po1', name: 'PO.pdf', contentType: 'application/pdf', size: 8, contentBytes: 'JVBERi0=' }] } },
      { is_lead: false },
    );
    expect((await fn.call(note('m1'), { anonymous: true })).json.results[0].reason).toBe('not_a_lead');
    expect(env.integrationCalls('InvokeLLM')).toHaveLength(1);
    expect(env.records('Lead')).toEqual([]);
  });

  it('a failed assignment e-mail is logged as failed and the lead is still created', async () => {
    const { env, fn } = await parser(baseOpts(), [msg()]);
    env.onFetch('https://api.resend.com', () => ({ status: 500, json: { message: 'down' } }));
    await fn.call(note('m1'), { anonymous: true });
    expect(env.records('Lead')).toHaveLength(1);
    expect(env.records('Lead')[0].assignment_email_sent_at).toBeUndefined();
    expect(env.records('EmailLog')[0]).toMatchObject({ status: 'failed', recipient_email: 'rep@example.test' });
  });

  it('copies the global CC list onto the assignment e-mail', async () => {
    const { env, fn } = await parser(
      baseOpts({ data: { AppSettings: [{ key: 'notification_cc_emails', value: JSON.stringify(['ops@example.test', 'rep@example.test']) }] } }),
      [msg()],
    );
    await fn.call(note('m1'), { anonymous: true });
    expect(env.emails()[0].cc).toEqual(['ops@example.test']);
  });

  it('a returning customer (prior lead outside the recent window) is routed to the least-loaded sales manager', async () => {
    const fillers = Array.from({ length: 500 }, (_, i) => ({ id: `f${i}`, status: 'Lost', created_date: daysAgo(1) }));
    const { env, fn } = await parser(
      baseOpts({ data: { Lead: [{ id: 'prior', email: 'pat@example.test', renovation_type: 'Full Kitchen Renovation', created_date: daysAgo(400) }, ...fillers] } }),
      [msg()],
    );
    await fn.call(note('m1'), { anonymous: true });
    const lead = env.records('Lead').find((l) => l.booking_id === '701747282');
    expect(lead).toMatchObject({ source: 'Repeat Customer', assigned_to_email: 'manager@example.test' });
    expect(lead.notes).toMatch(/HIGH-VALUE REPEAT CUSTOMER — previously completed Full Kitchen Renovation/);
    expect(env.emails()[0].subject).toBe('🔥 HIGH-VALUE REPEAT CUSTOMER Lead: Pat Example');
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: routing rules for special leads', () => {
    it('INSTALL ("Supply & Install") leads always go to one hard-coded mailbox, overriding store routing', async () => {
      const { env, fn } = await parser(baseOpts(), [msg()], {}, llmLead({ service_name: 'Supply & Install' }));
      await fn.call(note('m1'), { anonymous: true });
      expect(env.records('Lead')[0]).toMatchObject({ lead_type: 'INSTALL', assigned_to_email: 'tamara@tricoastrenos.com' });
    });

    it('NEW-INT-2: a returning customer whose prior lead is among the latest 500 is treated as a duplicate client, not a repeat customer', async () => {
      const { env, fn } = await parser(
        baseOpts({ data: { Lead: [{ id: 'prior', email: 'pat@example.test', renovation_type: 'Full Kitchen Renovation', assigned_to_email: 'rep2@example.test', created_date: daysAgo(400) }] } }),
        [msg()],
      );
      await fn.call(note('m1'), { anonymous: true });
      const lead = env.records('Lead').find((l) => l.id !== 'prior');
      expect(lead).toMatchObject({ parent_lead_id: 'prior', assigned_to_email: 'rep2@example.test', source: 'Home Depot' });
      expect(lead.notes).not.toMatch(/REPEAT CUSTOMER/);
    });

    it('when the AI finds no customer e-mail, the sender address (e.g. the HD forwarding mailbox) is stored as the customer e-mail', async () => {
      const { env, fn } = await parser(baseOpts(), [msg()], {}, llmLead({ email: null }));
      await fn.call(note('m1'), { anonymous: true });
      expect(env.records('Lead')[0].email).toBe('leads@hd-sender.example.test');
    });
  });
});

// ────────────────────────────────────────────────────────── pollOutlookInboxForLeads
describe('pollOutlookInboxForLeads', () => {
  const poll = async (opts = {}, messages = [msg({ id: 'p1' }), msg({ id: 'p2', subject: 'Second' })]) => {
    const { env, fn } = await setup('pollOutlookInboxForLeads', opts);
    mailbox(env, messages);
    return { env, fn };
  };

  it('feeds every message of the last hour to the parser in the webhook notification shape', async () => {
    const seen = [];
    const { env, fn } = await poll({ functions: { parseOutlookLeadEmail: (payload) => { seen.push(payload); return { success: true, processed: 1 }; } } });
    const res = await fn.call({}, { anonymous: true });
    expect(res.json).toMatchObject({ success: true, polled: 2 });
    expect(res.json.results.map((r) => [r.id, r.from])).toEqual([['p1', 'leads@hd-sender.example.test'], ['p2', 'leads@hd-sender.example.test']]);
    expect(seen).toEqual([note('p1'), note('p2')]);
    const [list] = env.fetchCalls(/mailFolders\/inbox\/messages/);
    const filter = decodeURIComponent(new URL(list.url).searchParams.get('$filter'));
    const since = Date.parse(filter.match(/ge (\S+)/)[1]);
    // D10: a 60-minute window polled every 5 minutes means each e-mail is seen ~12 times.
    expect(Math.abs(since - (Date.now() - 3_600_000))).toBeLessThan(60_000);
    expect(filter).toContain('isDraft eq false');
  });

  it('honours lookback_hours and an exact since/until backfill window', async () => {
    const { env, fn } = await poll({ functions: { parseOutlookLeadEmail: () => ({}) } }, []);
    await fn.call({ lookback_hours: 24 }, { anonymous: true });
    await fn.call({ since_iso: '2026-11-01T00:00:00Z', until_iso: '2026-11-02T00:00:00Z' }, { anonymous: true });
    const [a, b] = env.fetchCalls(/mailFolders/).map((c) => decodeURIComponent(new URL(c.url).searchParams.get('$filter')));
    expect(Math.abs(Date.parse(a.match(/ge (\S+)/)[1]) - (Date.now() - 24 * 3_600_000))).toBeLessThan(60_000);
    expect(b).toBe('receivedDateTime ge 2026-11-01T00:00:00Z and isDraft eq false and receivedDateTime le 2026-11-02T00:00:00Z');
  });

  it('does nothing while the emergency kill switch is armed', async () => {
    const { env, fn } = await poll({
      data: { SecuritySettings: [{ setting_key: 'emergency_kill_switch', setting_value: JSON.stringify({ armed: true }) }] },
      functions: { parseOutlookLeadEmail: () => ({}) },
    });
    expect((await fn.call({}, { anonymous: true })).json).toEqual({ skipped: 'kill_switch_active' });
    expect(env.fetchCalls()).toEqual([]);
    expect(env.functionCalls()).toEqual([]);
  });

  it('retries a transient Graph 503 and then processes the inbox', async () => {
    const { env, fn } = await poll({ functions: { parseOutlookLeadEmail: () => ({ ok: 1 }) } });
    let n = 0;
    env.onFetch(/mailFolders/, () => (++n === 1 ? { status: 503, body: 'busy', headers: { 'retry-after': '0' } } : { json: { value: [{ id: 'p1' }] } }));
    const res = await fn.call({}, { anonymous: true });
    expect(n).toBe(2);
    expect(res.json).toMatchObject({ success: true, polled: 1 });
  });

  it('a Graph outage that outlasts the retries is reported without failing the run', async () => {
    const { env, fn } = await poll({ functions: { parseOutlookLeadEmail: () => ({}) } });
    env.onFetch(/mailFolders/, () => ({ status: 503, body: 'busy', headers: { 'retry-after': '0' } }));
    const res = await fn.call({}, { anonymous: true });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ success: false, skipped: 'graph_unavailable', graph_status: 503 });
    expect(env.fetchCalls(/mailFolders/)).toHaveLength(4);
    expect(env.functionCalls()).toEqual([]);
  });

  it('a non-transient Graph error (401) fails the run with 502 and the Graph details', async () => {
    const { env, fn } = await poll({ functions: { parseOutlookLeadEmail: () => ({}) } });
    env.onFetch(/mailFolders/, () => ({ status: 401, body: 'token expired' }));
    const res = await fn.call({}, { anonymous: true });
    expect(res.status).toBe(502);
    expect(res.json).toEqual({ error: 'Graph list failed: 401', details: 'token expired' });
    expect(env.fetchCalls(/mailFolders/)).toHaveLength(1);
  });

  it('one message failing in the parser does not stop the others', async () => {
    const { fn } = await poll({ functions: { parseOutlookLeadEmail: (p) => { if (p.data.value[0].resourceData.id === 'p1') throw new Error('LLM timeout'); return { ok: true }; } } });
    const res = await fn.call({}, { anonymous: true });
    expect(res.json.results).toEqual([{ id: 'p1', error: 'LLM timeout' }, expect.objectContaining({ id: 'p2', parse: { ok: true } })]);
  });

  it('fails clearly when the shared Outlook connector has no token', async () => {
    const { fn } = await poll({ connectors: { outlook: { accessToken: null } } });
    const res = await fn.call({}, { anonymous: true });
    expect(res.status).toBe(500);
    expect(res.json.error).toMatch(/not authorized/);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D10: two overlapping polls of the same e-mail (no booking id, no customer e-mail) create one lead, not two', async () => {
    const { env, fn } = await setup('pollOutlookInboxForLeads', baseOpts({
      functions: { generateLeadNumber: () => ({ lead_number: '4001' }), parseOutlookLeadEmail: 'real' },
      integrations: { InvokeLLM: () => llmLead({ booking_id: null, email: null }) },
    }));
    mailbox(env, [msg({ id: 'p1' })]);
    await fn.call({}, { anonymous: true });
    await fn.call({}, { anonymous: true });
    expect(env.records('Lead')).toHaveLength(1);
  });
});
