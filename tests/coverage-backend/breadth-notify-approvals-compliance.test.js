// Breadth tests: quote approval request, permits, documentation flags, custom
// line approvals, rough-materials approved, finance non-compliance.
//
// Functions covered: notifyQuoteApprovalRequest, notifyPermitRequired,
//   notifyDocumentationFlagged, notifyOnCustomLineItemChange,
//   notifyPurchasingRoughMaterialsApproved, notifyFinanceOfNonCompliance.
// Finding IDs: A5 (notifyPermitRequired sends from Resend's sandbox
//   onboarding@resend.dev, review A5 notifyPermitRequired:37), S10 (forged
//   automation events), NEW-N4 (Resend v4 result not checked — also at
//   notifyPermitRequired/entry.ts:36-61), plus:
//   NEW-N6 notifyQuoteApprovalRequest/entry.ts:53 — the "Review & Approve Quote"
//          button link is built from the caller's Origin header, and the function
//          has no caller check: anyone can make the system email every admin and
//          sales manager an internal-looking approval request whose button points
//          to any website.
//
// Plain English: approval requests go to admins and to sales managers who manage
// that region; a documentation flag emails only the rep (managers get the bell)
// and says commission is on hold; a custom price approval tells the person who
// created the line; purchasing hears when a rough materials list is approved;
// finance is told to stop paying a non-compliant vendor or installer.
//
// Synthetic data only.
import { describe, expect, it } from 'vitest';
import { setup, staff, recipients, useHarness } from './_helpers.js';

useHarness();

const RESEND = { RESEND_API_KEY: 're_test_key' };

// ---------------------------------------------------------------- notifyQuoteApprovalRequest
describe('notifyQuoteApprovalRequest', () => {
  const users = () => [
    staff.admin(),
    staff.salesManager({ managed_regions: ['Ontario'] }),
    staff.salesManager({ id: 'u-sm2', email: 'bcmanager@example.test', managed_regions: ['British Columbia'] }),
    staff.salesManager({ id: 'u-sm3', email: 'allmanager@example.test', managed_regions: [] }),
    staff.rep(),
  ];
  const data = { Quote: [{ id: 'q1', quote_number: 'TC-2100', customer_name: 'Cust Appr', sales_rep_name: 'Test Rep', sales_rep_email: 'rep@example.test', region: 'Ontario' }] };

  it('hydrates from the quote and notifies admins + managers of that region (or all regions)', async () => {
    const { env, fn } = await setup('notifyQuoteApprovalRequest', { users: users(), data });
    const res = await fn.call({ quote_id: 'q1', quote_number: 'IGNORED', customer_name: 'IGNORED' }, { user: staff.rep() });
    expect(res.json).toEqual({ success: true, notified: 3 });
    expect(recipients(env).sort()).toEqual(['admin@example.test', 'allmanager@example.test', 'manager@example.test']);
    const mail = env.emails()[0];
    expect(mail.subject).toBe('Quote Approval Request — TC-2100 (Cust Appr)');
    expect(mail.body).toContain('Test Rep</strong> (rep@example.test)');
    expect(env.records('Notification')[0].message).toBe('Test Rep requested approval to send quote TC-2100 to Cust Appr.');
  });

  it('refuses to send an email full of "undefined" when the quote cannot be found', async () => {
    const { env, fn } = await setup('notifyQuoteApprovalRequest', { users: users(), data });
    const res = await fn.call({ quote_id: 'missing' });
    expect(res.status).toBe(400);
    expect(env.emails()).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-N6: the approval link always points at the app, not at the caller-supplied Origin', async () => {
    const { env, fn } = await setup('notifyQuoteApprovalRequest', { users: users(), data });
    await fn.call({ quote_id: 'q1' }, { anonymous: true, headers: { Origin: 'https://phish.example' } });
    for (const e of env.emails()) expect(e.body).not.toContain('https://phish.example');
    expect(env.emails().length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------- notifyPermitRequired
describe('notifyPermitRequired', () => {
  it('emails each admin the permit details; refuses anonymous', async () => {
    const { env, fn } = await setup('notifyPermitRequired', { secrets: RESEND, user: staff.rep(), users: [staff.admin(), staff.finance()] });
    expect((await fn.call({}, { anonymous: true })).status).toBe(500); // auth.me rejects
    const res = await fn.call({ quote_id: 'q1', quote_number: 'TC-2200', customer_name: 'Cust Permit', sales_rep_name: 'Test Rep', region: 'Ottawa' });
    expect(res.json).toMatchObject({ success_count: 1, failure_count: 0, admin_count: 1 });
    const [mail] = env.emails();
    expect(mail.to).toEqual(['admin@example.test']);
    expect(mail.subject).toBe('Building Permit Required - Cust Permit');
    expect(mail.body).toContain('TC-2200');
    expect(mail.body).toContain('Ottawa');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A5: permit alerts are sent from the verified domain, not Resend\'s sandbox sender', async () => {
    const { env, fn } = await setup('notifyPermitRequired', { secrets: RESEND, user: staff.rep(), users: [staff.admin()] });
    await fn.call({ customer_name: 'Cust Permit' });
    expect(env.emails()[0].raw.from).toMatch(/@tricoast-os\.com>?$/);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-N4: a Resend rejection is counted as a failure', async () => {
    const { env, fn } = await setup('notifyPermitRequired', { secrets: RESEND, user: staff.rep(), users: [staff.admin()] });
    env.onFetch('https://api.resend.com', () => ({ status: 403, json: { message: 'sandbox sender can only email the owner' } }));
    const res = await fn.call({ customer_name: 'Cust Permit' });
    expect(res.json.failure_count).toBe(1);
  });
});

// ---------------------------------------------------------------- notifyDocumentationFlagged
describe('notifyDocumentationFlagged', () => {
  const data = { Quote: [{ id: 'q1', quote_number: 'TC-2300', customer_name: 'Cust Doc', sales_rep_name: 'Test Rep', sales_rep_email: 'rep@example.test' }] };

  it('emails only the rep, bells rep + managers/finance/contracts, with friendly reasons and the commission hold', async () => {
    const { env, fn } = await setup('notifyDocumentationFlagged', { secrets: RESEND, users: [staff.salesManager(), staff.finance(), staff.contractAdmin(), staff.admin()], data });
    const res = await fn.call({ event: { entity_id: 'q1' }, data: { documentation_status: 'flagged', documentation_notes: 'Documentation incomplete: missing Drawing/Photo attachment; material line item missing SKU.' } });
    expect(res.json.emailed).toEqual(['rep@example.test']);
    expect(res.json.notified.sort()).toEqual(['contracts@example.test', 'finance@example.test', 'manager@example.test', 'rep@example.test']);
    expect(recipients(env)).toEqual(['rep@example.test']);
    const msg = env.records('Notification')[0].message;
    expect(msg).toContain('Missing: Missing a Drawing/Photo attachment; One or more finished material line items missing a SKU.');
    expect(msg).toContain('Commission will NOT be paid until resolved');
  });

  it('not flagged: skipped', async () => {
    const { env, fn } = await setup('notifyDocumentationFlagged', { secrets: RESEND, data });
    expect((await fn.call({ quote_id: 'q1', documentation_status: 'complete' })).json.skipped).toBe(true);
    expect(env.records('Notification')).toEqual([]);
  });
});

// ---------------------------------------------------------------- notifyOnCustomLineItemChange
describe('notifyOnCustomLineItemChange', () => {
  const ev = (type, data, old) => ({ event: { entity_name: 'ServiceLineItem', type }, data: { is_custom: true, quote_id: 'q1', line_item_name: 'Niche', ...data }, old_data: old });

  it('Pending on create: every admin gets an approval bell', async () => {
    const { env, fn } = await setup('notifyOnCustomLineItemChange', { users: [staff.admin(), staff.admin({ id: 'u-a2', email: 'admin2@example.test' }), staff.rep()] });
    await fn.call(ev('create', { approval_status: 'Pending' }));
    const bells = env.records('Notification');
    expect(bells.map((n) => n.user_email).sort()).toEqual(['admin2@example.test', 'admin@example.test']);
    expect(bells[0]).toMatchObject({ type: 'pending_approval', quote_id: 'q1' });
  });

  it('Approved: the line creator is told, with the quote number', async () => {
    const { env, fn } = await setup('notifyOnCustomLineItemChange', { users: [staff.rep()], data: { Quote: [{ id: 'q1', quote_number: 'TC-2400' }] } });
    await fn.call(ev('update', { approval_status: 'Approved', created_by: 'rep@example.test' }, { approval_status: 'Pending' }));
    expect(env.records('Notification')).toEqual([expect.objectContaining({ user_email: 'rep@example.test', type: 'approved', message: 'Your custom line item "Niche" has been approved for quote TC-2400.' })]);
  });

  it('no status change, non-custom lines, and non-Pending creates do nothing', async () => {
    const { env, fn } = await setup('notifyOnCustomLineItemChange', { users: [staff.admin()] });
    await fn.call(ev('update', { approval_status: 'Pending' }, { approval_status: 'Pending' }));
    await fn.call(ev('create', { approval_status: 'Approved' }));
    await fn.call(ev('create', { approval_status: 'Pending', is_custom: false }));
    expect(env.records('Notification')).toEqual([]);
  });
});

// ---------------------------------------------------------------- notifyPurchasingRoughMaterialsApproved
describe('notifyPurchasingRoughMaterialsApproved', () => {
  const ev = (data = {}, old = { status: 'pending_review' }) => ({
    event: { type: 'update', entity_name: 'RoughMaterialList', entity_id: 'rml1' },
    data: { id: 'rml1', status: 'approved', quote_number: 'TC-2500', customer_name: 'Cust Rough', approved_by: 'Test PM', is_delta: true, item_count: 14, ...data },
    old_data: old,
  });

  it('on the transition to approved: PO orderers get bell + email (quote id resolved from number), CC copy', async () => {
    const { env, fn } = await setup('notifyPurchasingRoughMaterialsApproved', {
      users: [staff.poOrderer(), staff.pm()],
      data: { Quote: [{ id: 'q-25', quote_number: 'TC-2500' }], AppSettings: [{ key: 'notification_cc_emails', value: JSON.stringify(['cc@example.test']) }] },
    });
    const res = await fn.call(ev());
    expect(res.json).toEqual({ success: true, list_id: 'rml1', notified: 1 });
    expect(env.records('Notification')[0]).toMatchObject({
      user_email: 'po@example.test', quote_id: 'q-25',
      message: 'Rough materials (scope-change delta) approved for Cust Rough (TC-2500) by Test PM — ready to order',
    });
    expect(recipients(env).sort()).toEqual(['cc@example.test', 'po@example.test']);
    expect(env.emails().find((e) => e.to.includes('po@example.test')).body).toContain('>14<');
  });

  it('already approved before, or not approved: skipped', async () => {
    const { env, fn } = await setup('notifyPurchasingRoughMaterialsApproved', { users: [staff.poOrderer()] });
    expect((await fn.call(ev({}, { status: 'approved' }))).json.skipped).toBe('Not a new approval');
    expect((await fn.call(ev({ status: 'pending_review' }))).json.skipped).toBe('Not a new approval');
    expect(env.emails()).toEqual([]);
  });
});

// ---------------------------------------------------------------- notifyFinanceOfNonCompliance
describe('notifyFinanceOfNonCompliance', () => {
  const ev = (o = {}) => ({ event: { type: 'update' }, data: { owner_type: 'installer', owner_id: 'i1', credential_type: 'WSIB', status: 'Expired', expiry_date: '2026-11-01T12:00:00Z', restriction_reason: 'Clearance lapsed', ...o } });
  const data = { Installer: [{ id: 'i1', name: 'Ivan Installer', email: 'ivan@example.test', trade: 'Tile' }], Vendor: [{ id: 'v1', name: 'Vendor One' }] };

  it('tells finance to hold payments to the named installer, with credential and reason', async () => {
    const { env, fn } = await setup('notifyFinanceOfNonCompliance', { secrets: RESEND, users: [staff.finance(), staff.admin()], data });
    const res = await fn.call(ev());
    expect(res.json.success).toBe(true);
    const [mail] = env.emails();
    expect(mail.to).toEqual(['finance@example.test']);
    expect(mail.subject).toBe('⚠️ Payment Hold: Ivan Installer - WSIB Expired');
    expect(mail.body).toContain('Stop all pending payments to Ivan Installer');
    expect(mail.body).toContain('Clearance lapsed');
  });

  it('vendor credential, deleted owner, no finance users', async () => {
    const { env, fn } = await setup('notifyFinanceOfNonCompliance', { secrets: RESEND, users: [staff.finance()], data });
    await fn.call(ev({ owner_type: 'vendor', owner_id: 'v1' }));
    expect(env.emails()[0].subject).toContain('Vendor One');
    expect((await fn.call(ev({ owner_id: 'gone' }))).json.skipped).toBe(true);
    const lone = await setup('notifyFinanceOfNonCompliance', { secrets: RESEND, data });
    expect((await lone.fn.call(ev())).json.message).toBe('No finance users to notify');
  });

  it('a Resend failure is a 500', async () => {
    const { env, fn } = await setup('notifyFinanceOfNonCompliance', { secrets: RESEND, users: [staff.finance()], data });
    env.onFetch('https://api.resend.com', () => ({ status: 500, body: 'down' }));
    expect((await fn.call(ev())).status).toBe(500);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S10: a forged anonymous credential event cannot tell finance to stop paying a contractor', async () => {
    const { env, fn } = await setup('notifyFinanceOfNonCompliance', { secrets: RESEND, users: [staff.finance()], data });
    const res = await fn.call(ev(), { anonymous: true });
    expect(env.emails()).toEqual([]);
    expect([401, 403]).toContain(res.status);
  });
});
