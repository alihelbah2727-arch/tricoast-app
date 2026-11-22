// Breadth tests: consultant payment-verified, new-lead / sold-quote, materials
// complete, and meeting-rescheduled notifications.
//
// Functions covered: notifyConsultantPaymentVerified, notifyNewLeadOrSoldQuote,
//   notifyMaterialsCompletion, notifyMeetingRescheduled.
// Finding IDs: A5 (notifyNewLeadOrSoldQuote sends from tricoastrenovations.com,
//   review A5), S6-class trust of posted event data, plus:
//   NEW-N5 notifyNewLeadOrSoldQuote/entry.ts:7-129 — no caller check and the email is
//          built from the POSTED `data`, not a re-read record: an anonymous fake
//          "Lead create" event with assigned_to_email set to any address makes
//          noreply@tricoast-os.com send that address a branded "New Lead Assigned"
//          email whose content the caller controls (open relay), and writes an EmailLog.
//
// Plain English: a rep is told (once per payment) that a customer payment was
// verified so they can bill commission; new leads and sold quotes alert the office
// and the assigned rep; purchasing is only told "materials complete" when every
// material has a name, SKU and price and there is a drawing or photo; meeting
// invitees get a "meeting moved" email that keeps their RSVP link.
//
// Synthetic data only.
import { describe, expect, it } from 'vitest';
import { setup, staff, recipients, useHarness } from './_helpers.js';

useHarness();

const RESEND = { RESEND_API_KEY: 're_test_key' };

// ---------------------------------------------------------------- notifyConsultantPaymentVerified
describe('notifyConsultantPaymentVerified', () => {
  const data = (report = {}) => ({
    Quote: [{ id: 'q1', quote_number: 'TC-1600', customer_name: 'Cust Bill', sales_rep_email: 'rep@example.test', sales_rep_name: 'Test Rep' }],
    QuoteReport: [{ id: 'r1', quote_id: 'q1', payment_1_amount: 4000, payment_1_verified: true, payment_2_amount: 4000, payment_2_verified: true, payment_3_amount: 2000, payment_3_verified: false, ...report }],
  });

  it('only payments that were just verified (changed_fields) are announced, with amounts', async () => {
    const { env, fn } = await setup('notifyConsultantPaymentVerified', { data: data() });
    const res = await fn.call({ event: { entity_id: 'r1', changed_fields: ['payment_2_verified', 'payment_3_verified', 'notes'] } }, { anonymous: true });
    expect(res.json).toEqual({ success: true, notified: 1, sales_rep: 'rep@example.test' });
    const [mail] = env.emails();
    expect(mail.to).toEqual(['rep@example.test']);
    expect(mail.subject).toBe('Payment 2 Verified — Quote TC-1600 — Cust Bill');
    expect(mail.body).toContain('Payment 2 (40% at start) ($4,000.00)');
    expect(env.records('Notification')[0].message).toContain('You can now bill for the job.');
    expect(env.records('EmailLog')[0]).toMatchObject({ type: 'payment_verification', quote_id: 'q1' });
  });

  it('no newly verified payment, or no rep email: nothing sent', async () => {
    const { env, fn } = await setup('notifyConsultantPaymentVerified', { data: data() });
    expect((await fn.call({ event: { entity_id: 'r1', changed_fields: ['notes'] } })).json.message).toBe('No newly verified payments');
    const env2 = await setup('notifyConsultantPaymentVerified', { data: { ...data(), Quote: [{ id: 'q1', quote_number: 'TC-1600' }] } });
    expect((await env2.fn.call({ event: { entity_id: 'r1', changed_fields: ['payment_1_verified'] } })).json.message).toBe('No sales rep email on quote');
    expect(env.emails()).toEqual([]);
    expect(env2.env.emails()).toEqual([]);
  });

  it('missing id is 400', async () => {
    const { fn } = await setup('notifyConsultantPaymentVerified', { data: data() });
    expect((await fn.call({ event: {} })).status).toBe(400);
  });
});

// ---------------------------------------------------------------- notifyNewLeadOrSoldQuote
describe('notifyNewLeadOrSoldQuote', () => {
  const leadEvent = (o = {}) => ({
    event: { type: 'create', entity_name: 'Lead' },
    data: { id: 'L1', customer_name: 'Cust New', renovation_type: 'Kitchen', phone: '555-0103', source: 'Manual', assigned_to_email: 'rep@example.test', assigned_to_name: 'Test Rep', store_number: '7002', ...o },
  });

  it('new UI lead: office alert + a direct "assigned to you" email to the rep, logged', async () => {
    const { env, fn } = await setup('notifyNewLeadOrSoldQuote', {
      secrets: RESEND,
      data: { AppSettings: [{ key: 'notification_cc_emails', value: JSON.stringify(['cc@example.test', 'rep@example.test']) }] },
    });
    const res = await fn.call(leadEvent(), { anonymous: true });
    expect(res.json).toEqual({ success: true });
    const emails = env.emails();
    expect(emails).toHaveLength(2);
    const office = emails.find((e) => e.subject === 'New Lead Added: Cust New');
    expect(office.to).toContain('cc@example.test');
    expect(office.body).toContain('555-0103');
    const rep = emails.find((e) => e.subject === 'New Lead Assigned: Cust New');
    expect(rep.to).toEqual(['rep@example.test']);
    expect(rep.cc).toContain('cc@example.test');
    expect(rep.cc).not.toContain('rep@example.test');
    expect(rep.body).toContain('#7002');
    expect(env.records('EmailLog')[0]).toMatchObject({ recipient_email: 'rep@example.test', status: 'success', details: 'lead_assignment_email|lead_create|source=Manual' });
  });

  it('Home Depot / Outlook intake leads do not get a second rep email', async () => {
    const { env, fn } = await setup('notifyNewLeadOrSoldQuote', { secrets: RESEND });
    await fn.call(leadEvent({ source: 'Home Depot API' }));
    expect(env.emails().map((e) => e.subject)).toEqual(['New Lead Added: Cust New']);
    expect(env.records('EmailLog')).toEqual([]);
  });

  it('sold quote: admins + finance get the total and sold date', async () => {
    const { env, fn } = await setup('notifyNewLeadOrSoldQuote', { secrets: RESEND, users: [staff.admin(), staff.finance(), staff.rep()] });
    await fn.call({
      event: { type: 'update', entity_name: 'Quote' },
      data: { quote_number: 'TC-1700', customer_name: 'Cust Sold', status: 'Sold', total: 22600.456, sold_date: '2026-11-20T15:00:00Z', renovation_type: 'Bathroom' },
    });
    const [mail] = env.emails();
    expect(mail.to.sort()).toEqual(['admin@example.test', 'finance@example.test']);
    expect(mail.subject).toBe('Quote Sold: TC-1700');
    expect(mail.body).toContain('$22600.46');
    expect(mail.body).toContain('November 20, 2026');
  });

  it('a non-sold quote update sends nothing', async () => {
    const { env, fn } = await setup('notifyNewLeadOrSoldQuote', { secrets: RESEND, users: [staff.admin()] });
    await fn.call({ event: { type: 'update', entity_name: 'Quote' }, data: { status: 'Sent' } });
    expect(env.emails()).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-N5: a forged anonymous "Lead create" event cannot make the system email an arbitrary address', async () => {
    const { env, fn } = await setup('notifyNewLeadOrSoldQuote', { secrets: RESEND });
    await fn.call(leadEvent({ assigned_to_email: 'victim@example.test', customer_name: '<a href="https://phish.example">Your card was declined</a>' }), { anonymous: true });
    expect(recipients(env)).not.toContain('victim@example.test');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A5: office alerts come from the verified tricoast-os.com domain (uses tricoastrenovations.com)', async () => {
    const { env, fn } = await setup('notifyNewLeadOrSoldQuote', { secrets: RESEND });
    await fn.call(leadEvent({ assigned_to_email: '' }));
    expect(env.emails().length).toBeGreaterThan(0);
    for (const e of env.emails()) expect(e.raw.from).toMatch(/@tricoast-os\.com>?$/);
  });
});

// ---------------------------------------------------------------- notifyMaterialsCompletion
describe('notifyMaterialsCompletion', () => {
  const data = (materials, attachments = [{ quote_id: 'q1', attachment_type: 'Drawing' }]) => ({
    Quote: [{ id: 'q1', quote_number: 'TC-1800', customer_name: 'Cust MC', renovation_type: 'Bathroom' }],
    MaterialLineItem: materials,
    QuoteAttachment: attachments,
  });
  const good = [
    { quote_id: 'q1', material: 'Tile', sku: 'SKU-1', unit_price: 3 },
    { quote_id: 'q1', material: 'Vanity', sku: 'SKU-2', unit_price: 0, material_allowance: 500 },
  ];

  it('refuses when a material lacks a SKU or price', async () => {
    const { env, fn } = await setup('notifyMaterialsCompletion', { user: staff.pm(), users: [staff.poOrderer()], data: data([...good, { quote_id: 'q1', material: 'Grout', sku: '', unit_price: 5 }]) });
    const res = await fn.call({ quote_id: 'q1' });
    expect(res.status).toBe(400);
    expect(res.json.error).toMatch(/name, SKU, and price/);
    expect(env.emails()).toEqual([]);
    expect(env.writes('Quote')).toEqual([]);
  });

  it('refuses when there is no drawing or photo', async () => {
    const { env, fn } = await setup('notifyMaterialsCompletion', { user: staff.pm(), users: [staff.poOrderer()], data: data(good, [{ quote_id: 'q1', attachment_type: 'Contract' }]) });
    expect((await fn.call({ quote_id: 'q1' })).status).toBe(400);
    expect(env.emails()).toEqual([]);
  });

  it('complete: PO orderers emailed + bell, quote flagged as notified', async () => {
    const { env, fn } = await setup('notifyMaterialsCompletion', { user: staff.pm(), users: [staff.poOrderer()], data: data(good) });
    const res = await fn.call({ quote_id: 'q1' });
    expect(res.json).toEqual({ success: true, notified: 1 });
    const [mail] = env.emails();
    expect(mail.to).toEqual(['po@example.test']);
    expect(mail.subject).toBe('Materials Complete – Quote TC-1800 (Cust MC)');
    expect(mail.body).toContain('2 line item(s)');
    expect(mail.body).toContain('Test PM');
    expect(env.records('Notification')[0]).toMatchObject({ type: 'materials_complete', quote_id: 'q1' });
    expect(env.records('Quote')[0].materials_completion_notified).toBe(true);
  });

  it('no materials at all is not "complete"', async () => {
    const { fn } = await setup('notifyMaterialsCompletion', { user: staff.pm(), data: data([]) });
    expect((await fn.call({ quote_id: 'q1' })).status).toBe(400);
  });
});

// ---------------------------------------------------------------- notifyMeetingRescheduled
describe('notifyMeetingRescheduled', () => {
  const meeting = (o = {}) => ({ id: 'm1', title: 'Weekly sales', meeting_date: '2026-12-08', organizer_email: 'manager@example.test', invitee_emails: ['Rep@Example.test', 'rep2@example.test', 'manager@example.test', 'bad'], ...o });

  it('date unchanged: nothing sent', async () => {
    const { env, fn } = await setup('notifyMeetingRescheduled', { secrets: RESEND, user: staff.salesManager(), data: { CalendarMeeting: [meeting()] } });
    const res = await fn.call({ meeting_id: 'm1', previous_date: '2026-12-08' });
    expect(res.json.skipped).toBe('date unchanged');
    expect(env.emails()).toEqual([]);
  });

  it('emails each invitee (not the organizer), reuses existing RSVP tokens, and records Sent', async () => {
    const { env, fn } = await setup('notifyMeetingRescheduled', {
      secrets: RESEND,
      user: staff.salesManager(),
      data: { CalendarMeeting: [meeting()], MeetingRsvp: [{ meeting_id: 'm1', invitee_email: 'rep@example.test', token: 'tok-existing', status: 'Accepted' }] },
    });
    const res = await fn.call({ meeting_id: 'm1', previous_date: '2026-12-01' });
    expect(res.json).toMatchObject({ sent: 2, failed: 0 });
    expect(recipients(env).sort()).toEqual(['rep2@example.test', 'rep@example.test']);
    const toRep = env.emails().find((e) => e.to.includes('rep@example.test'));
    expect(toRep.subject).toBe('Meeting moved: Weekly sales — now Tuesday, December 8, 2026');
    expect(toRep.body).toContain('/rsvp/tok-existing');
    expect(toRep.raw.reply_to).toBe('manager@example.test');
    const rsvps = env.records('MeetingRsvp');
    // Current behaviour: the malformed invitee 'bad' is not emailed but still gets an RSVP row.
    expect(rsvps.map((r) => r.invitee_email).sort()).toEqual(['bad', 'rep2@example.test', 'rep@example.test']);
    expect(rsvps.find((r) => r.invitee_email === 'rep@example.test')).toMatchObject({ token: 'tok-existing', status: 'Accepted' });
    expect(env.records('CalendarMeeting')[0].invite_status).toBe('Sent');
    expect(env.records('EmailLog')[0].details).toBe('virtual_meeting_rescheduled|meeting_id=m1|sent=2|failed=0');
  });

  it('partial delivery is recorded as Partial with the error', async () => {
    const { env, fn } = await setup('notifyMeetingRescheduled', { secrets: RESEND, user: staff.salesManager(), data: { CalendarMeeting: [meeting()] } });
    env.onFetch((req) => req.url.includes('api.resend.com') && req.json?.to === 'rep2@example.test', () => ({ status: 422, body: 'invalid' }));
    const res = await fn.call({ meeting_id: 'm1', previous_date: '2026-12-01' });
    expect(res.json).toMatchObject({ sent: 1, failed: 1 });
    expect(env.records('CalendarMeeting')[0]).toMatchObject({ invite_status: 'Partial', invite_error: 'rep2@example.test: invalid' });
  });

  it('anonymous is 401; unknown meeting 404; no Resend key is a 500', async () => {
    const { env, fn } = await setup('notifyMeetingRescheduled', { user: staff.salesManager(), data: { CalendarMeeting: [meeting()] } });
    expect((await fn.call({ meeting_id: 'm1', previous_date: '2026-12-01' }, { anonymous: true })).status).toBe(401);
    expect((await fn.call({ meeting_id: 'nope', previous_date: '2026-12-01' })).status).toBe(404);
    expect((await fn.call({ meeting_id: 'm1', previous_date: '2026-12-01' })).status).toBe(500);
    expect(env.emails()).toEqual([]);
  });
});
