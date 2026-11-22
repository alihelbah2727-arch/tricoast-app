// Functions covered: investigateDataIntegrity, decideRelease
// Finding IDs: S10 (caller checks), T2 (release gate is the only test gate)
// Plain English:
//  - investigateDataIntegrity is an admin-only, read-only scan for broken record
//    links (line item -> missing PO, customer -> missing lead, ...). These tests seed
//    each kind of broken link and check it is classified correctly (affects a live
//    job / just history / a likely mis-link), that the summary record is written, and
//    that no business record is touched.
//  - decideRelease is the QA release gate write path: who may open a release, waive a
//    High bug, approve, withdraw. Tests check the refusals and the records written.
import { describe, expect, it } from 'vitest';
import { businessWrites, setup, staff, useHarness } from './_helpers.js';

useHarness();

describe('investigateDataIntegrity', () => {
  const data = () => ({
    Lead: [
      { id: 'L1', customer_name: 'Alpha Test', email: 'alpha@example.test', customer_id: 'C-gone' },
      { id: 'L2', customer_name: 'Beta Test', email: 'beta@example.test', parent_lead_id: 'L-gone' },
    ],
    Customer: [
      // active quote depends on it -> broken_active
      { id: 'C1', lead_id: 'L-missing-1', customer_name: 'Gamma Test', email: 'gamma@example.test' },
      // no active quote, but a lead with the same email exists -> incorrect_mapping
      { id: 'C2', lead_id: 'L-missing-2', customer_name: 'Alpha Test', email: 'ALPHA@example.test' },
      // nothing depends on it, no candidate -> historical
      { id: 'C3', lead_id: 'L-missing-3', customer_name: 'Nobody', email: 'nobody@example.test' },
      { id: 'C4', lead_id: 'L1' },
    ],
    MaterialOrder: [
      { id: 'MO1', quote_id: 'Q2', lead_id: 'L1' },
      { id: 'MO2', lead_id: 'L-dead', po_status: 'Ordered' },
    ],
    Quote: [
      { id: 'Q1', customer_id: 'C1', lead_id: 'L1', status: 'Sold', quote_number: 'TC-1', total: 5000 },
      { id: 'Q2', status: 'Cancelled', quote_number: 'TC-2' },
      { id: 'Q3', status: 'Sent', quote_number: 'TC-3' },
    ],
    MaterialLineItem: [
      { id: 'MLI1', quote_id: 'Q3', material_order_id: 'MO-gone' }, // active quote -> broken_active
      { id: 'MLI2', quote_id: 'Q2', material_order_id: 'MO-gone2' }, // inactive quote, MO1 for same quote -> incorrect_mapping
      { id: 'MLI3', quote_id: 'Q2', material_order_id: 'MO1' }, // fine
    ],
    AICallQueue: [{ id: 'AQ1', lead_id: 'L-x' }, { id: 'AQ2', lead_id: 'L1' }],
  });

  it('refuses non-admins (sales_manager gets 403) and writes nothing', async () => {
    const { env, fn } = await setup('investigateDataIntegrity', { user: staff.salesManager(), data: data() });
    const res = await fn.call({});
    expect(res.status).toBe(403);
    expect(env.writes()).toEqual([]);
  });

  it('classifies every broken reference and only writes its own audit record', async () => {
    const { env, fn } = await setup('investigateDataIntegrity', { user: staff.admin(), data: data() });
    const res = await fn.call({});
    expect(res.status).toBe(200);
    const g = Object.fromEntries(res.json.groups.map((x) => [`${x.from_entity}.${x.field}`, x]));
    expect(g['Customer.lead_id']).toMatchObject({ total_broken: 3, broken_active: 1, incorrect_mapping: 1, historical_deletion: 1 });
    expect(g['MaterialLineItem.material_order_id']).toMatchObject({ total_broken: 2, broken_active: 1, incorrect_mapping: 1 });
    // L1 has a Sold quote, so its missing customer is an active problem.
    expect(g['Lead.customer_id']).toMatchObject({ total_broken: 1, broken_active: 1 });
    expect(g['Lead.parent_lead_id']).toMatchObject({ total_broken: 1 });
    // An ordered PO pointing at a deleted lead is an active problem.
    expect(g['MaterialOrder.lead_id']).toMatchObject({ total_broken: 1, broken_active: 1 });
    expect(g['AICallQueue.lead_id']).toMatchObject({ total_broken: 1, historical_deletion: 1 });
    expect(res.json.totals).toEqual({ brokenTotal: 9, brokenActiveTotal: 4, historicalTotal: 3, incorrectTotal: 2 });
    expect(res.json.status).toBe('completed');

    const writes = env.writes();
    expect(writes.map((w) => `${w.entity}:${w.op}`)).toEqual(['DataIntegrityInvestigation:create']);
    const rec = env.records('DataIntegrityInvestigation')[0];
    expect(rec.investigated_by_email).toBe('admin@example.test');
    const custGroup = rec.groups.find((x) => x.from_entity === 'Customer');
    const c2 = custGroup.affected_sample.find((s) => s.source_id === 'C2');
    expect(c2).toMatchObject({ classification: 'incorrect_mapping', alt_target_id: 'L1' });
    expect(rec.recommendations.some((r) => r.startsWith('Priority 1'))).toBe(true);
    expect(rec.recommendations.some((r) => r.startsWith('Priority 2'))).toBe(true);
  });
});

describe('decideRelease', () => {
  const bugs = [
    { id: 'B-crit', bug_id: 'BUG-1', title: 'Crash', severity: 'Critical', status: 'Open' },
    { id: 'B-high', bug_id: 'BUG-2', title: 'Wrong total', severity: 'High', status: 'Open' },
    { id: 'B-closed', bug_id: 'BUG-3', title: 'Old', severity: 'High', status: 'Closed' },
  ];
  const release = { id: 'R1', version: '1.0.0', branch: 'main', repo: 'tritech647/Tricoast-Os', exceptions: [], activity: [], affected_workflows: [{ name: 'Signing', retested: false }] };

  it('refuses contractor logins and anonymous callers', async () => {
    const { env, fn } = await setup('decideRelease', { user: staff.subcontractor() });
    expect((await fn.call({ action: 'save_release', version: '9' })).status).toBe(403);
    expect((await fn.call({ action: 'save_release', version: '9' }, { anonymous: true })).status).toBe(500);
    expect(env.writes()).toEqual([]);
  });

  it('a sales rep (QA staff, not IT manager) cannot open or approve a release', async () => {
    const { env, fn } = await setup('decideRelease', { user: staff.rep(), users: [staff.admin()], data: { QARelease: [release] } });
    expect((await fn.call({ action: 'save_release', version: '2.0.0' })).status).toBe(403);
    expect((await fn.call({ action: 'approve', release_id: 'R1' })).status).toBe(403);
    expect((await fn.call({ action: 'waive_bug', release_id: 'R1', bug_id: 'B-high', reason: 'long enough reason' })).status).toBe(403);
    expect(env.writes('QARelease')).toEqual([]);
  });

  it('an IT manager named in QASettings may open a release; it starts Blocked on main; duplicates are refused', async () => {
    const itm = staff.pm({ email: 'itm@example.test' });
    const { env, fn } = await setup('decideRelease', { user: itm, data: { QASettings: [{ it_manager_emails: ['ITM@example.test'] }] } });
    expect((await fn.call({ action: 'save_release' })).status).toBe(400);
    const res = await fn.call({ action: 'save_release', version: ' 2.0.0 ', notes: 'n' });
    expect(res.status).toBe(200);
    const [r] = env.records('QARelease');
    expect(r).toMatchObject({ version: '2.0.0', branch: 'main', created_by_email: 'itm@example.test', status: 'Blocked' });
    expect(r.approved).toBeUndefined();
    expect(r.activity[0].action).toBe('Release opened for gating');
    expect((await fn.call({ action: 'save_release', version: '2.0.0' })).status).toBe(409);
    expect(env.records('QARelease')).toHaveLength(1);
  });

  it('editing an existing release cannot change the version it is gated against', async () => {
    const { env, fn } = await setup('decideRelease', { user: staff.admin(), data: { QARelease: [release] } });
    const res = await fn.call({ action: 'save_release', release_id: 'R1', version: '9.9.9', notes: 'updated' });
    expect(res.status).toBe(200);
    expect(env.records('QARelease')[0]).toMatchObject({ version: '1.0.0', notes: 'updated' });
  });

  it('waivers: Critical can never be waived, reason must be documented, closed bugs need none, High open bug is recorded', async () => {
    const { env, fn } = await setup('decideRelease', { user: staff.admin(), data: { QARelease: [release], QABug: bugs } });
    const base = { action: 'waive_bug', release_id: 'R1' };
    expect((await fn.call({ ...base, bug_id: 'B-high', reason: 'short' })).status).toBe(400);
    const crit = await fn.call({ ...base, bug_id: 'B-crit', reason: 'we really need to ship' });
    expect(crit.status).toBe(400);
    expect(crit.json.error).toMatch(/Critical/);
    expect((await fn.call({ ...base, bug_id: 'B-closed', reason: 'we really need to ship' })).status).toBe(400);
    expect((await fn.call({ ...base, bug_id: 'nope', reason: 'we really need to ship' })).status).toBe(404);
    const ok = await fn.call({ ...base, bug_id: 'B-high', reason: 'Rounding only, fix next week' });
    expect(ok.status).toBe(200);
    const r = env.records('QARelease')[0];
    expect(r.exceptions).toEqual([expect.objectContaining({ bug_id: 'B-high', bug_ref: 'BUG-2', severity: 'High', waived_by: 'admin@example.test', reason: 'Rounding only, fix next week' })]);
    // Withdraw it again
    expect((await fn.call({ action: 'remove_waiver', release_id: 'R1', bug_id: 'B-high' })).status).toBe(200);
    expect(env.records('QARelease')[0].exceptions).toEqual([]);
    expect((await fn.call({ action: 'remove_waiver', release_id: 'R1', bug_id: 'B-high' })).status).toBe(404);
  });

  it('approval is refused while blocking criteria fail (no GitHub commit, no regression results)', async () => {
    const { env, fn } = await setup('decideRelease', { user: staff.admin(), data: { QARelease: [release] } });
    const res = await fn.call({ action: 'approve', release_id: 'R1' });
    expect(res.status).toBe(409);
    expect(env.records('QARelease')[0].approved).toBeUndefined();
    expect((await fn.call({ action: 'approve', release_id: 'missing' })).status).toBe(404);
  });

  it('revoke records who withdrew and why', async () => {
    const { env, fn } = await setup('decideRelease', { user: staff.admin(), data: { QARelease: [{ ...release, approved: true }] } });
    const res = await fn.call({ action: 'revoke', release_id: 'R1', reason: 'found a bug' });
    expect(res.status).toBe(200);
    const r = env.records('QARelease')[0];
    expect(r.approved).toBe(false);
    expect(r.approval_invalidated_reason).toBe('Approval withdrawn — found a bug');
    expect(r.activity).toContainEqual(expect.objectContaining({ by: 'admin@example.test', action: 'Approval withdrawn', detail: 'found a bug' }));
  });

  it('workflow retests: mark existing, unknown is 404, set_workflows dedupes case-insensitively', async () => {
    const { env, fn } = await setup('decideRelease', { user: staff.rep(), data: { QARelease: [release] } });
    expect((await fn.call({ action: 'mark_workflow', release_id: 'R1', name: 'Payments' })).status).toBe(404);
    expect((await fn.call({ action: 'mark_workflow', release_id: 'R1', name: 'signing', note: 'ok' })).status).toBe(200);
    expect(env.records('QARelease')[0].affected_workflows[0]).toMatchObject({ name: 'Signing', retested: true, retested_by: 'rep@example.test', note: 'ok' });
    expect((await fn.call({ action: 'set_workflows', release_id: 'R1', workflows: ['Signing', 'SIGNING', 'Quotes', ''] })).status).toBe(200);
    const wf = env.records('QARelease')[0].affected_workflows;
    expect(wf.map((w) => w.name)).toEqual(['Signing', 'Quotes']);
    expect(wf[0].retested).toBe(true); // previous retest kept
    expect((await fn.call({ action: 'bogus', release_id: 'R1' })).status).toBe(400);
    expect(businessWrites(env).every((w) => w.entity === 'QARelease')).toBe(true);
  });
});
