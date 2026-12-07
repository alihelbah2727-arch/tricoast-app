// Data-integrity tests: lead intake from the Home Depot APIs and lead numbering.
//
// Functions covered:
//   generateLeadNumber, hdLeadIntake (JSON API), hdLeadCreate (XML API, hdXmlUtils, autoAssignRep)
// Finding IDs: D11 (blank / colliding lead numbers), A9 (intake assigns leads to non-sales staff).
//
// Plain English: a Home Depot lead must be accepted only with the API key, must be
// de-duplicated (booking id, then email/phone at the same store), must respect the
// admin's Lead Type intake switches, must go to an in-region rep with the lightest
// load, and must get a unique lead number. These tests check each of those rules on
// the records written and the e-mails sent.
//
// All data is synthetic (example.test, 555 numbers, made-up stores).
import { describe, expect, it } from 'vitest';
import { setup, staff, useHarness } from './_helpers.js';

useHarness();

const KEY = 'hd-test-key-1234';
const auth = { anonymous: true, headers: { Authorization: `Bearer ${KEY}` } };
const bathroomOn = { lead_type: 'Bathroom', enabled: true };

// ─────────────────────────────────────────────────────────────── generateLeadNumber
describe('generateLeadNumber', () => {
  it('returns the highest numeric lead number + 1, ignoring non-numeric ones', async () => {
    const { fn } = await setup('generateLeadNumber', {
      user: staff.rep(),
      data: { Lead: [{ lead_number: '1007' }, { lead_number: '1012' }, { lead_number: 'ABC' }, { lead_number: '' }, {}] },
    });
    expect((await fn.call({})).json).toEqual({ lead_number: '1013' });
  });

  it('starts at 1001 when no lead has a number yet', async () => {
    const { fn } = await setup('generateLeadNumber', { user: staff.rep() });
    expect((await fn.call({})).json).toEqual({ lead_number: '1001' });
  });

  it('refuses a caller with no login (the webhook/scheduled case)', async () => {
    const { fn } = await setup('generateLeadNumber');
    expect((await fn.call({}, { anonymous: true })).status).toBeGreaterThanOrEqual(400);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D11: two leads numbered at the same moment get different numbers', async () => {
    const { fn } = await setup('generateLeadNumber', { user: staff.rep(), data: { Lead: [{ lead_number: '1500' }] } });
    const [a, b] = await Promise.all([fn.call({}), fn.call({})]);
    expect(a.json.lead_number).not.toBe(b.json.lead_number);
  });
});

// ─────────────────────────────────────────────────────────────────── hdLeadIntake
describe('hdLeadIntake', () => {
  const payload = (o = {}) => ({
    booking_id: 'BK-1001', customer_name: 'Pat Example', email: 'Pat@Example.test', phone: '555-0100',
    address: '1 Test St', city: 'Testville', postal_code: 'A1A 1A1', province: 'ON',
    store_number: '7001', store_name: 'Test Store', lead_type: '3PC Bathroom',
    notes: 'Side door', preferred_appointment_date: '2026-12-01', preferred_appointment_time: '10:00',
    ...o,
  });
  const rep = staff.rep({ region: 'Ontario', assigned_stores: ['7001'] });
  const env0 = (o = {}) => ({
    secrets: { HD_API_KEY: KEY },
    users: [rep, staff.admin()],
    functions: { generateLeadNumber: () => ({ lead_number: '2001' }) },
    data: { LeadTypeIntakeControl: [bathroomOn] },
    ...o,
  });

  it('accepts POST only, and only with the configured API key', async () => {
    const { env, fn } = await setup('hdLeadIntake', env0());
    expect((await fn.call(undefined, { ...auth, method: 'GET' })).status).toBe(405);
    expect((await fn.call(payload(), { anonymous: true, headers: { Authorization: 'Bearer wrong' } })).status).toBe(401);
    expect((await fn.call(payload(), { anonymous: true })).status).toBe(401);
    expect(env.writes()).toEqual([]);

    const noKey = await setup('hdLeadIntake', { data: {} });
    expect((await noKey.fn.call(payload(), { anonymous: true, headers: { Authorization: 'Bearer anything' } })).status).toBe(401);
    expect(noKey.env.writes()).toEqual([]);
  });

  it('creates the lead, customer, log and notifications for a valid lead, assigned to the store rep', async () => {
    const { env, fn } = await setup('hdLeadIntake', env0());
    const res = await fn.call(payload(), { ...auth, headers: { ...auth.headers, 'x-forwarded-for': '203.0.113.9' } });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ status: 'success', assigned_to: 'rep@example.test', assignment_failed: false });
    const [lead] = env.records('Lead');
    expect(lead).toMatchObject({
      booking_id: 'BK-1001', customer_name: 'Pat Example', email: 'pat@example.test', phone: '555-0100',
      address: '1 Test St, Testville, Ontario, A1A 1A1', region: 'Ontario', store_number: '7001',
      renovation_type: '3PC Bathroom', project_type: 'Supply & Install', status: 'New', source: 'Home Depot API',
      assigned_to_email: 'rep@example.test', assigned_to_name: 'Test Rep',
    });
    expect(lead.notes).toBe('Side door\nPreferred appointment: 2026-12-01 at 10:00');
    const [customer] = env.records('Customer');
    expect(customer).toMatchObject({ name: 'Pat Example', email: 'pat@example.test', region: 'Ontario', assigned_to_email: 'rep@example.test' });
    expect(lead.customer_id).toBe(customer.id);
    const [log] = env.records('HDLeadIntakeLog');
    expect(log).toMatchObject({ intake_status: 'Assigned', lead_id: lead.id, api_key_used: '1234', source_ip: '203.0.113.9', region: 'Ontario' });
    expect(env.records('AppSettings')).toEqual([expect.objectContaining({ key: 'last_lead_rep_store_7001', value: 'rep@example.test' })]);
    const [mail] = env.emails();
    expect(mail.to).toEqual(['rep@example.test']);
    expect(mail.subject).toBe('New Lead Assigned: Pat Example — 3PC Bathroom');
    expect(mail.body).toContain('Booking ID: BK-1001');
    expect(mail.body).toContain('Preferred Appointment: 2026-12-01 at 10:00');
    expect(env.records('Notification')).toEqual([expect.objectContaining({ user_email: 'rep@example.test', type: 'lead_assigned' })]);
  });

  it('rejects a payload missing customer name, booking id or store (400, log marked Failed, no lead)', async () => {
    const { env, fn } = await setup('hdLeadIntake', env0());
    const res = await fn.call({ email: 'x@example.test' }, auth);
    expect(res.status).toBe(400);
    expect(res.json.missing).toEqual(['customer_name', 'booking_id', 'store_number']);
    expect(env.records('HDLeadIntakeLog')[0]).toMatchObject({ intake_status: 'Failed' });
    expect(env.records('Lead')).toEqual([]);
  });

  it('treats a repeat booking id as a duplicate: no second lead, log points at the original', async () => {
    const { env, fn } = await setup('hdLeadIntake', env0({ data: { LeadTypeIntakeControl: [bathroomOn], Lead: [{ id: 'orig', booking_id: 'BK-1001' }] } }));
    const res = await fn.call(payload(), auth);
    expect(res.json).toMatchObject({ status: 'duplicate', existing_lead_id: 'orig' });
    expect(env.records('Lead')).toHaveLength(1);
    expect(env.records('HDLeadIntakeLog')[0]).toMatchObject({ intake_status: 'Duplicate', duplicate_of_lead_id: 'orig' });
    expect(env.emails()).toEqual([]);
  });

  it('treats the same phone at the same store as a duplicate even with a new booking id', async () => {
    const { env, fn } = await setup('hdLeadIntake', env0({ data: { LeadTypeIntakeControl: [bathroomOn], Lead: [{ id: 'orig', booking_id: 'OLD', phone: '555-0100', store_number: '7001' }] } }));
    expect((await fn.call(payload({ email: '' }), auth)).json.existing_lead_id).toBe('orig');
    expect(env.records('Lead')).toHaveLength(1);
  });

  it('does not use a generic inbox (info@homedepot.com) to match: a different customer gets a new lead', async () => {
    const { env, fn } = await setup('hdLeadIntake', env0({ data: { LeadTypeIntakeControl: [bathroomOn], Lead: [{ id: 'other', booking_id: 'OLD', email: 'info@homedepot.com', phone: '555-0999', store_number: '7001' }] } }));
    const res = await fn.call(payload({ email: 'info@homedepot.com' }), auth);
    expect(res.json.status).toBe('success');
    expect(env.records('Lead')).toHaveLength(2);
  });

  it('holds out an unrecognized lead type and a lead type the admin has not enabled', async () => {
    const { env, fn } = await setup('hdLeadIntake', env0({
      data: { LeadTypeIntakeControl: [bathroomOn, { lead_type: 'Kitchen', enabled: true }, { lead_type: 'Kitchen', store_number: '7001', enabled: false }] },
    }));
    const unknown = await fn.call(payload({ lead_type: 'Roofing', booking_id: 'BK-2' }), auth);
    expect(unknown.json).toMatchObject({ status: 'unrecognized', lead_type: 'Roofing' });
    // Kitchen is enabled globally but switched off for store 7001.
    const paused = await fn.call(payload({ lead_type: 'KITCHEN', booking_id: 'BK-3', phone: '555-0300', email: '' }), auth);
    expect(paused.json).toMatchObject({ status: 'paused', lead_type: 'Kitchen' });
    expect(env.records('Lead')).toEqual([]);
    expect(env.records('HDLeadIntakeLog').map((l) => l.intake_status)).toEqual(['Unrecognized', 'Paused']);
  });

  it('with no Lead Type controls configured at all, every lead is held out (allow-list default)', async () => {
    const { env, fn } = await setup('hdLeadIntake', env0({ data: {} }));
    expect((await fn.call(payload(), auth)).json.status).toBe('paused');
    expect(env.records('Lead')).toEqual([]);
  });

  it('gives the lead to the store rep with fewer New leads', async () => {
    const busy = staff.rep({ id: 'busy', email: 'busy@example.test', full_name: 'Busy Rep', region: 'Ontario', assigned_stores: ['7001'] });
    const free = staff.rep2({ region: 'Ontario', assigned_stores: ['7001'] });
    const { env, fn } = await setup('hdLeadIntake', env0({
      users: [busy, free],
      data: { LeadTypeIntakeControl: [bathroomOn], Lead: [{ status: 'New', assigned_to_email: 'busy@example.test', booking_id: 'x1' }, { status: 'New', assigned_to_email: 'busy@example.test', booking_id: 'x2' }] },
    }));
    expect((await fn.call(payload(), auth)).json.assigned_to).toBe('rep2@example.test');
    expect(env.records('AppSettings')).toHaveLength(1);
  });

  it('routes an Alberta lead to a Calgary/Edmonton rep when no store rep exists', async () => {
    const ab = staff.rep({ region: 'Calgary', assigned_stores: [] });
    const on = staff.rep2({ region: 'Ontario', assigned_stores: [] });
    const { fn } = await setup('hdLeadIntake', env0({ users: [ab, on] }));
    expect((await fn.call(payload({ province: 'AB', store_number: '7248' }), auth)).json.assigned_to).toBe('rep@example.test');
  });

  it('with no in-region rep, flags the lead for manual assignment and alerts the admin mailbox', async () => {
    const bc = staff.rep({ region: 'British Columbia', assigned_stores: [] });
    const { env, fn } = await setup('hdLeadIntake', env0({ users: [bc] }));
    const res = await fn.call(payload(), auth);
    expect(res.json).toMatchObject({ status: 'success', assigned_to: null, assignment_failed: true });
    const [lead] = env.records('Lead');
    expect(lead.assigned_to_email).toBe('');
    expect(lead.notes).toContain('AUTO-ASSIGNMENT FAILED — Needs manual assignment.');
    expect(env.records('HDLeadIntakeLog')[0]).toMatchObject({ intake_status: 'Validated', assignment_failed: true });
    const [mail] = env.emails();
    expect(mail.subject).toBe('[Action Required] New HD Lead Needs Assignment — Pat Example');
    expect(mail.to).toEqual(['admin@tricoastrenos.com']);
    expect(env.records('Notification')).toEqual([]);
  });

  it('updates an existing customer (matched by email) instead of creating a second one', async () => {
    const { env, fn } = await setup('hdLeadIntake', env0({
      data: { LeadTypeIntakeControl: [bathroomOn], Customer: [{ id: 'c1', name: 'Pat Example', email: 'pat@example.test', phone: '555-0000', region: 'Ontario' }] },
    }));
    await fn.call(payload({ phone: '555-0100', store_number: '7001' }), auth);
    expect(env.records('Customer')).toHaveLength(1);
    expect(env.records('Customer')[0]).toMatchObject({ id: 'c1', phone: '555-0100', assigned_to_email: 'rep@example.test' });
    expect(env.records('Lead')[0].customer_id).toBe('c1');
  });

  // Fixed on lab-fix-trial (L19 / D11): the intake numbers the lead itself (shared/leadNumber.ts):
  // highest lead number on record + 1, with no login needed.
  it('FIXED D11: an HD API lead gets the next lead number (not blank)', async () => {
    const { env, fn } = await setup('hdLeadIntake', env0({ data: { ...env0().data, Lead: [{ id: 'old', lead_number: '2000' }] } }));
    const res = await fn.call(payload(), auth);
    const lead = env.records('Lead').find((l) => l.id !== 'old');
    expect(lead.lead_number).toBe('2001');
    expect(res.json.lead_number).toBe('2001');
  });

  // Fixed on lab-fix-trial: the intake no longer depends on generateLeadNumber's login check
  it('FIXED D11: with the real generateLeadNumber (needs a login), an HD lead still gets a number', async () => {
    const { env, fn } = await setup('hdLeadIntake', env0({ functions: { generateLeadNumber: 'real' } }));
    await fn.call(payload(), auth);
    expect(env.records('Lead')[0].lead_number).toMatch(/^\d+$/);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A9: a lead is never auto-assigned to a non-sales user (finance) just because they are in-region', async () => {
    const { env, fn } = await setup('hdLeadIntake', env0({ users: [staff.finance({ region: 'Ontario' })] }));
    await fn.call(payload(), auth);
    expect(env.records('Lead')[0].assigned_to_email).not.toBe('finance@example.test');
  });
});

// ─────────────────────────────────────────────────────────────────── hdLeadCreate
describe('hdLeadCreate (XML)', () => {
  const xml = (o = {}) => {
    const f = {
      HDLeadID: 'HD-5001', CustomerFirstName: 'Sam', CustomerLastName: 'Sample', CustomerEmail: 'sam@example.test',
      CustomerPhone: '555-0110', Address: '2 Test Ave', City: 'Testburg', Province: 'ON', PostalCode: 'B2B 2B2',
      StoreNumber: '7001', StoreName: 'Test Store', LeadType: '3PC BATHROOM', Notes: 'Gate code on file',
      PreferredDate: '2026-12-05', PreferredTime: '09:00', DistrictID: 'D12', ...o,
    };
    const inner = Object.entries(f).filter(([, v]) => v !== null).map(([k, v]) => `<${k}>${v}</${k}>`).join('');
    // Shaped to get past NEW-OPS-2 (shared parseXml wraps the root twice): a sibling
    // next to <Body> so the function still finds Body.Lead. normalXml is what HD sends.
    return `<?xml version="1.0"?><MI_LeadCreateSAM_oa_OB>x</MI_LeadCreateSAM_oa_OB><Body><Lead>${inner}</Lead></Body>`;
  };
  const normalXml = () => xml().replace('<MI_LeadCreateSAM_oa_OB>x</MI_LeadCreateSAM_oa_OB><Body>', '<MI_LeadCreateSAM_oa_OB><Header><Sender>HD</Sender></Header><Body>') + '</MI_LeadCreateSAM_oa_OB>';
  const env0 = (o = {}) => ({
    secrets: { HD_API_KEY: KEY },
    users: [staff.rep({ region: 'Ontario' })],
    functions: { generateLeadNumber: () => ({ lead_number: '3001' }) },
    data: {
      LeadTypeIntakeControl: [bathroomOn],
      StoreCatalog: [{ store_number: '7001', status: 'Active', representative_emails: ['rep@example.test'] }],
    },
    ...o,
  });
  const send = (fn, body, headers = {}) => fn.call(undefined, { anonymous: true, rawBody: body, headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/xml', ...headers } });

  it('refuses non-POST, missing server key and a wrong key with an XML error ack', async () => {
    const { env, fn } = await setup('hdLeadCreate', env0());
    expect((await fn.call(undefined, { anonymous: true, method: 'GET' })).status).toBe(405);
    const bad = await send(fn, xml(), { Authorization: 'Bearer nope' });
    expect(bad.status).toBe(401);
    expect(bad.headers.get('content-type')).toBe('application/xml');
    expect(bad.text).toContain('invalid API key');
    const noKey = await setup('hdLeadCreate', { data: {} });
    const r = await send(noKey.fn, xml());
    expect(r.status).toBe(401);
    expect(r.text).toContain('API key not set');
    expect(env.writes()).toEqual([]);
  });

  it('creates a lead from valid XML, assigned via the store catalog, and ACKs with the new lead id', async () => {
    const { env, fn } = await setup('hdLeadCreate', env0());
    const res = await send(fn, xml(), { 'x-forwarded-for': '198.51.100.7, 10.0.0.1' });
    expect(res.status).toBe(200);
    const [lead] = env.records('Lead');
    expect(lead).toMatchObject({
      booking_id: 'HD-5001', customer_name: 'Sam Sample', email: 'sam@example.test', phone: '555-0110',
      address: '2 Test Ave, Testburg, Ontario, B2B 2B2', region: 'Ontario', district: 'D12', store_number: '7001',
      renovation_type: '3PC Bathroom', project_type: 'Supply & Install', status: 'New', source: 'Home Depot API',
      assigned_to_email: 'rep@example.test', assigned_to_name: 'Test Rep',
    });
    expect(lead.notes).toBe('Gate code on file\nPreferred: 2026-12-05 at 09:00');
    expect(res.text).toContain('<Status>Success</Status>');
    expect(res.text).toContain(lead.id);
    const [log] = env.records('HDIntegrationLog');
    expect(log).toMatchObject({ processing_status: 'Processed', http_status: 200, internal_lead_id: lead.id, hd_lead_id: 'HD-5001', source_ip: '198.51.100.7', direction: 'Inbound' });
  });

  it('is idempotent: a resend with the same Idempotency-Key is acknowledged without a second lead', async () => {
    const { env, fn } = await setup('hdLeadCreate', env0());
    await send(fn, xml(), { 'Idempotency-Key': 'idem-1' });
    const again = await send(fn, xml({ HDLeadID: 'HD-5002', CustomerEmail: 'other@example.test' }), { 'Idempotency-Key': 'idem-1' });
    expect(again.status).toBe(200);
    expect(again.text).toContain('Duplicate — lead already processed');
    expect(env.records('Lead')).toHaveLength(1);
    expect(env.records('HDIntegrationLog').map((l) => l.processing_status)).toEqual(['Processed', 'Duplicate']);
  });

  it('acks an existing HD lead id or same email at the same store as "already exists"', async () => {
    const { env, fn } = await setup('hdLeadCreate', env0({
      data: { ...env0().data, Lead: [{ id: 'e1', booking_id: 'HD-5001' }, { id: 'e2', email: 'repeat@example.test', store_number: '7001', booking_id: 'zzz' }] },
    }));
    expect((await send(fn, xml())).text).toContain('e1');
    const byEmail = await send(fn, xml({ HDLeadID: 'HD-9', CustomerEmail: 'repeat@example.test' }));
    expect(byEmail.text).toContain('Lead already exists');
    expect(byEmail.text).toContain('e2');
    expect(env.records('Lead')).toHaveLength(2);
  });

  it('answers 400 with a Failure ack for missing required fields and for non-XML input', async () => {
    const { env, fn } = await setup('hdLeadCreate', env0());
    const missing = await send(fn, xml({ HDLeadID: null, CustomerFirstName: null, CustomerLastName: null, StoreNumber: null }));
    expect(missing.status).toBe(400);
    expect(missing.text).toContain('Missing required fields: HDLeadID, CustomerName, StoreNumber');
    expect(env.records('HDIntegrationLog')[0]).toMatchObject({ processing_status: 'Failed', http_status: 400 });
    const junk = await send(fn, 'this is not xml');
    expect(junk.status).toBe(400);
    expect(junk.text).toContain('Invalid XML');
    expect(env.records('Lead')).toEqual([]);
  });

  it('holds out unrecognized and disabled lead types but still ACKs success (so HD does not retry)', async () => {
    const { env, fn } = await setup('hdLeadCreate', env0());
    const unknown = await send(fn, xml({ LeadType: 'Roofing' }));
    expect(unknown.status).toBe(200);
    expect(unknown.text).toContain('Lead Type not recognized');
    const disabled = await send(fn, xml({ HDLeadID: 'HD-6', LeadType: 'KITCHEN', CustomerEmail: 'k@example.test' }));
    expect(disabled.text).toMatch(/Lead held out — Lead Type ("|&quot;)Kitchen("|&quot;) not enabled/);
    expect(env.records('Lead')).toEqual([]);
    expect(env.records('HDIntegrationLog').map((l) => l.processing_status)).toEqual(['Unrecognized', 'Paused']);
  });

  it('rate-limits one source IP to 60 requests a minute', async () => {
    const { fn } = await setup('hdLeadCreate', env0());
    const statuses = [];
    for (let i = 0; i < 61; i++) statuses.push((await send(fn, '', { 'x-real-ip': '192.0.2.50' })).status);
    expect(statuses.slice(0, 60).every((s) => s !== 429)).toBe(true);
    expect(statuses[60]).toBe(429);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-OPS-2: a normally shaped HD lead (<Root><Header/><Body><Lead>…) is accepted and creates a lead', async () => {
    const { env, fn } = await setup('hdLeadCreate', env0());
    const res = await send(fn, normalXml());
    expect(res.status).toBe(200);
    expect(env.records('Lead')).toHaveLength(1);
  });

  // Fixed on lab-fix-trial (L19 / D11): the intake numbers the lead itself (shared/leadNumber.ts)
  it('FIXED D11: an XML HD lead gets the next lead number (not blank)', async () => {
    const { env, fn } = await setup('hdLeadCreate', env0({ data: { ...env0().data, Lead: [{ id: 'old', lead_number: '3000' }] } }));
    await send(fn, xml());
    expect(env.records('Lead').find((l) => l.id !== 'old').lead_number).toBe('3001');
  });
});
