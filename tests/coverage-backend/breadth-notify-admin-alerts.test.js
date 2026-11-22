// Breadth tests: admin / manager alert notifications.
//
// Functions covered: notifyAdminServiceCatalogSuggestion, notifyStaleNewLeads,
//   notifyDataAdminDuplicates, notifyPinLockout, notifyPOApprovalRequest,
//   notifyProjectManagerAssigned, notifyScopeReviewApproved, notifySupportRequest.
// Finding IDs: S10 (no caller check: notifyPinLockout, notifyPOApprovalRequest,
//   notifyScopeReviewApproved, notifySupportRequest, notifyStaleNewLeads,
//   notifyDataAdminDuplicates), NEW-N6 (approval links built from the caller's
//   Origin header — also notifyPOApprovalRequest/entry.ts:49 and
//   notifyScopeReviewApproved/entry.ts:17), S20 (no-op escaper in
//   notifyDataAdminDuplicates/entry.ts:11-15).
//
// Plain English: catalogue suggestions reach admin/finance/contracts; leads stuck
// in "New" 5+ days are summarised to sales managers; possible duplicate clients
// go to data admins only (never reps); PIN lockouts alert admins; PO approval
// requests reach admin/finance/contracts with the amount; a newly assigned project
// manager is emailed the job; the scheduler who asked for a scope review hears it
// was approved; support tickets are saved and routed to the tech-support inbox.
//
// Synthetic data only.
import { describe, expect, it } from 'vitest';
import { setup, staff, recipients, daysAgo, useHarness } from './_helpers.js';

useHarness();

// ---------------------------------------------------------------- notifyAdminServiceCatalogSuggestion
describe('notifyAdminServiceCatalogSuggestion', () => {
  const data = { ServiceCatalogSuggestion: [{ id: 's1', line_item: 'Heated towel bar', description: 'Wall mount', note: 'Customers ask often', submitted_by_name: 'Test Rep', submitted_by_email: 'rep@example.test', quote_id: 'q1', quote_number: 'TC-2600', region: 'Ontario' }] };

  it('reviewers (admin, finance, contract_admin) get bell + email with the suggestion', async () => {
    const { env, fn } = await setup('notifyAdminServiceCatalogSuggestion', { user: staff.rep(), users: [staff.admin(), staff.finance(), staff.contractAdmin(), staff.salesManager()], data });
    const res = await fn.call({ suggestion_id: 's1' });
    expect(res.json).toEqual({ success: true, notified: 3 });
    expect(recipients(env).sort()).toEqual(['admin@example.test', 'contracts@example.test', 'finance@example.test']);
    const mail = env.emails()[0];
    expect(mail.subject).toBe('New Service Catalog Suggestion — "Heated towel bar"');
    expect(mail.body).toContain('Customers ask often');
    expect(mail.body).toContain('TC-2600');
    expect(env.records('Notification')[0].message).toBe('New Service Catalog suggestion from Test Rep: "Heated towel bar".');
  });

  it('400 without id; unknown suggestion is an error and nothing is sent', async () => {
    const { env, fn } = await setup('notifyAdminServiceCatalogSuggestion', { user: staff.rep(), users: [staff.admin()], data });
    expect((await fn.call({})).status).toBe(400);
    expect((await fn.call({ suggestion_id: 'nope' })).status).toBe(500); // get() of a missing id throws
    expect(env.emails()).toEqual([]);
  });
});

// ---------------------------------------------------------------- notifyStaleNewLeads
describe('notifyStaleNewLeads', () => {
  const data = () => ({
    Lead: [
      { id: 'L1', status: 'New', customer_name: 'Cust Old', created_date: daysAgo(8), region: 'GTA' },
      { id: 'L2', status: 'New', customer_name: 'Cust Recent', created_date: daysAgo(2) },
      { id: 'L3', status: 'Contacted', customer_name: 'Cust Worked', created_date: daysAgo(20) },
    ],
  });

  it('summarises leads New for 5+ days to sales managers only', async () => {
    const { env, fn } = await setup('notifyStaleNewLeads', { users: [staff.salesManager(), staff.admin(), staff.rep()], data: data() });
    const res = await fn.call({}, { anonymous: true });
    expect(res.json).toMatchObject({ stale_count: 1, managers_notified: ['manager@example.test'] });
    const [mail] = env.emails();
    expect(mail.subject).toBe('⚠️ 1 Lead Stuck in "New" for 5+ Days');
    expect(mail.body).toContain('Cust Old');
    expect(mail.body).toContain('8 days');
    expect(mail.body).toContain('<em>Unassigned</em>');
    expect(mail.body).not.toContain('Cust Recent');
  });

  it('a notification rule excluding sales managers silences it', async () => {
    const d = data();
    d.NotificationRule = [{ notification_key: 'stale_new_lead', enabled: true, enabled_roles: ['admin'] }];
    const { env, fn } = await setup('notifyStaleNewLeads', { users: [staff.salesManager()], data: d });
    expect((await fn.call({}, { anonymous: true })).json.message).toMatch(/disabled by notification rules/);
    expect(env.emails()).toEqual([]);
  });
});

// ---------------------------------------------------------------- notifyDataAdminDuplicates
describe('notifyDataAdminDuplicates', () => {
  const data = () => ({
    Lead: [
      { id: 'L1', customer_name: 'Dana Dup', email: 'dana@example.test', phone: '555-0110', lead_number: 'LD-1' },
      { id: 'L2', customer_name: 'Dana D.', email: 'DANA@example.test', phone: '555-0199', lead_number: 'LD-2' },
      { id: 'L3', customer_name: 'Other Person', email: 'other@example.test', phone: '555-0177', lead_number: 'LD-3' },
    ],
  });

  it('emails data admins (never reps) one group with both lead numbers', async () => {
    const { env, fn } = await setup('notifyDataAdminDuplicates', { users: [staff.dataAdmin(), staff.rep(), staff.admin()], data: data() });
    const res = await fn.call({}, { anonymous: true });
    expect(res.json).toMatchObject({ group_count: 1, data_admins_notified: ['dataadmin@example.test'] });
    expect(recipients(env)).toEqual(['dataadmin@example.test']);
    const [mail] = env.emails();
    expect(mail.subject).toBe('🔁 1 Duplicate Client Group Need Review');
    expect(mail.body).toContain('LD-1');
    expect(mail.body).toContain('LD-2');
    expect(mail.body).not.toContain('LD-3');
  });

  it('no duplicates: nothing sent', async () => {
    const d = data();
    d.Lead = [d.Lead[0], d.Lead[2]];
    const { env, fn } = await setup('notifyDataAdminDuplicates', { users: [staff.dataAdmin()], data: d });
    expect((await fn.call({}, { anonymous: true })).json.count).toBe(0);
    expect(env.emails()).toEqual([]);
  });
});

// ---------------------------------------------------------------- notifyPinLockout
describe('notifyPinLockout', () => {
  it('alerts each admin with the locked user, attempts and Toronto-time unlock', async () => {
    const { env, fn } = await setup('notifyPinLockout', { users: [staff.admin(), staff.admin({ id: 'u-a2', email: 'admin2@example.test' }), staff.finance()] });
    const res = await fn.call({ user_email: 'rep@example.test', user_name: 'Test Rep', user_role: 'user', failed_attempts: 5, locked_until: '2026-12-01T20:30:00Z' }, { anonymous: true });
    expect(res.json).toEqual({ success: true, notified: 2 });
    expect(recipients(env).sort()).toEqual(['admin2@example.test', 'admin@example.test']);
    const mail = env.emails()[0];
    expect(mail.subject).toBe('Security Alert: User Locked Out – rep@example.test');
    expect(mail.body).toContain('>5<');
    expect(mail.body).toMatch(/Dec\.? 1, 03:30/);
  });

  it('user_email is required', async () => {
    const { env, fn } = await setup('notifyPinLockout', { users: [staff.admin()] });
    expect((await fn.call({})).status).toBe(400);
    expect(env.emails()).toEqual([]);
  });
});

// ---------------------------------------------------------------- notifyPOApprovalRequest
describe('notifyPOApprovalRequest', () => {
  const data = { MaterialOrder: [{ id: 'po1', order_number: 'PO-77', customer_name: 'Cust PO', total_amount: 1234.5, approval_requested_by: 'po@example.test' }] };

  it('backfills from the PO and notifies admin/finance/contracts with the amount', async () => {
    const { env, fn } = await setup('notifyPOApprovalRequest', { user: staff.poOrderer(), users: [staff.admin(), staff.finance(), staff.contractAdmin(), staff.rep()], data });
    const res = await fn.call({ po_id: 'po1' });
    expect(res.json).toEqual({ success: true, notified: 3 });
    expect(recipients(env).sort()).toEqual(['admin@example.test', 'contracts@example.test', 'finance@example.test']);
    expect(env.emails()[0].subject).toBe('PO Approval Required — PO-77 (Cust PO) · $1,234.50');
    expect(env.records('Notification')[0].message).toBe('PO PO-77 (Cust PO) · $1,234.50 submitted by po@example.test is pending your approval.');
  });

  it('a total of 0 is kept as 0 (?? not ||) when backfilling', async () => {
    const { env, fn } = await setup('notifyPOApprovalRequest', { user: staff.poOrderer(), users: [staff.finance()], data });
    await fn.call({ po_id: 'po1', total_amount: 0 });
    expect(env.emails()[0].subject).toContain('$0.00');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-N6: the "Review & Approve PO" link ignores a caller-supplied Origin', async () => {
    const { env, fn } = await setup('notifyPOApprovalRequest', { users: [staff.finance()], data });
    await fn.call({ po_id: 'po1' }, { anonymous: true, headers: { Origin: 'https://phish.example' } });
    expect(env.emails().length).toBeGreaterThan(0);
    expect(env.emails()[0].body).not.toContain('https://phish.example');
  });
});

// ---------------------------------------------------------------- notifyProjectManagerAssigned
describe('notifyProjectManagerAssigned', () => {
  it('emails and bells the PM on the quote with the job details', async () => {
    const { env, fn } = await setup('notifyProjectManagerAssigned', {
      user: staff.scheduling(),
      data: { Quote: [{ id: 'q1', quote_number: 'TC-2700', customer_name: 'Cust PM', customer_address: '4 Test Ln', project_manager_email: 'pm@example.test', project_manager_name: 'Test PM', job_start_date: '2027-01-11' }] },
    });
    const res = await fn.call({ quoteId: 'q1' });
    expect(res.json.notified).toBe(1);
    const [mail] = env.emails();
    expect(mail.to).toEqual(['pm@example.test']);
    expect(mail.subject).toBe('🏗️ New Job Assigned — Cust PM (TC-2700)');
    expect(mail.body).toContain('4 Test Ln');
    expect(mail.body).toContain('2027-01-11');
    expect(env.records('Notification')[0]).toMatchObject({ user_email: 'pm@example.test', quote_id: 'q1' });
  });

  it('no PM on the quote: nothing sent; anonymous refused', async () => {
    const { env, fn } = await setup('notifyProjectManagerAssigned', { user: staff.scheduling(), data: { Quote: [{ id: 'q1' }] } });
    expect((await fn.call({ quoteId: 'q1' })).json.notified).toBe(0);
    expect((await fn.call({ quoteId: 'q1' }, { anonymous: true })).status).toBe(500); // auth.me rejects
    expect(env.emails()).toEqual([]);
  });
});

// ---------------------------------------------------------------- notifyScopeReviewApproved
describe('notifyScopeReviewApproved', () => {
  it('only the staff user who requested the review is told', async () => {
    const { env, fn } = await setup('notifyScopeReviewApproved', { users: [staff.scheduling(), staff.admin()] });
    const res = await fn.call({ quote_id: 'q1', quote_number: 'TC-2800', customer_name: 'Cust Scope', trade: 'Plumbing', requested_by_email: 'SCHEDULING@example.test', reviewed_by_email: 'admin@example.test' });
    expect(res.json).toEqual({ success: true, notified: 1 });
    expect(recipients(env)).toEqual(['scheduling@example.test']);
    expect(env.emails()[0].subject).toBe('Scope Approved — Plumbing | TC-2800 Cust Scope');
    expect(env.records('Notification')[0]).toMatchObject({ type: 'scope_approved', message: 'Scope review approved for Plumbing — TC-2800 (Cust Scope)' });
  });

  it('an outside requester address gets nothing (must be a staff user)', async () => {
    const { env, fn } = await setup('notifyScopeReviewApproved', { users: [staff.scheduling()] });
    const res = await fn.call({ trade: 'Tile', requested_by_email: 'outsider@example.test' });
    expect(res.json.notified).toBe(0);
    expect(env.emails()).toEqual([]);
    expect((await fn.call({ trade: 'Tile' })).json.skipped).toBe('No requester email provided');
  });
});

// ---------------------------------------------------------------- notifySupportRequest
describe('notifySupportRequest', () => {
  it('saves an open ticket and emails one tech-support inbox with a link to it', async () => {
    const { env, fn } = await setup('notifySupportRequest', { user: staff.rep() });
    const res = await fn.call({ message: 'Quote won\'t save\nafter edit', user_name: 'Test Rep', user_email: 'rep@example.test', type: 'bug', conversation_id: 'c1' });
    expect(res.json).toEqual({ success: true, notified: 1 });
    const [ticket] = env.records('SupportTicket');
    expect(ticket).toMatchObject({ reporter_email: 'rep@example.test', category: 'bug', status: 'open', conversation_id: 'c1' });
    const emails = env.emails();
    expect(emails).toHaveLength(1);
    expect(emails[0].to).toHaveLength(1);
    expect(emails[0].subject).toBe('[📬 General Support] Support Ticket from Test Rep'); // category label comes from `category`, not `type`
    expect(emails[0].body).toContain('Quote won\'t save<br/>after edit');
    expect(emails[0].body).toContain(`support-tickets?ticket=${ticket.id}`);
  });

  it('a message is required', async () => {
    const { env, fn } = await setup('notifySupportRequest', { user: staff.rep() });
    expect((await fn.call({ user_email: 'rep@example.test' })).status).toBe(400);
    expect(env.records('SupportTicket')).toEqual([]);
  });
});
