// Functions covered: remediateCustomerLeadRefs, investigateMaterialLineItemRefs,
//   getReportingOverview, getQAOverview, getSystemOverview
// Finding IDs: S18 (logged-in users with no role check see too much), M21 (AFS fold)
// Plain English:
//  - remediateCustomerLeadRefs is a DRY RUN unless confirm:true; only Customer.lead_id
//    is ever changed (re-link on exact email, clear when nothing matches, leave
//    name-only matches for a human).
//  - investigateMaterialLineItemRefs classifies line items whose PO was deleted; it
//    writes only its own audit record.
//  - getReportingOverview: company KPIs. Sold AFS add-ons are folded into their parent
//    (one job, revenue includes the add-on); a sales manager only sees their regions.
//    NEW: any logged-in user (a rep, even a subcontractor) gets the whole-company
//    figures, because the scope helper only restricts the sales_manager role.
//  - getQAOverview: QA counters. NEW: open to subcontractor logins although the QA
//    module's own rule says contractor logins never see QA records.
//  - getSystemOverview: admin-only health briefing; backup health is derived from the
//    last successful backup age (<=2 days healthy, <=7 warning, else critical).
import { describe, expect, it } from 'vitest';
import { daysAgo, daysFromNow, setup, staff, useHarness } from './_helpers.js';

useHarness();

describe('remediateCustomerLeadRefs', () => {
  const data = () => ({
    Lead: [
      { id: 'L-live', email: 'match@example.test', customer_name: 'Email Match' },
      { id: 'L-name', email: 'other@example.test', customer_name: 'Name Only' },
    ],
    Customer: [
      { id: 'C-relink', lead_id: 'L-dead1', email: 'MATCH@example.test', customer_name: 'Email Match' },
      { id: 'C-review', lead_id: 'L-dead2', email: 'nobody1@example.test', customer_name: 'name only' },
      { id: 'C-clear', lead_id: 'L-dead3', email: 'nobody2@example.test', customer_name: 'Unique Person' },
      { id: 'C-skip', lead_id: 'L-dead4', email: 'match@example.test' }, // no active quote
      { id: 'C-ok', lead_id: 'L-live' },
    ],
    Quote: [
      { id: 'Q1', customer_id: 'C-relink', status: 'Sold', quote_number: 'TC-1' },
      { id: 'Q2', customer_id: 'C-review', status: 'Sent' },
      { id: 'Q3', customer_id: 'C-clear', status: 'Pending' },
      { id: 'Q4', customer_id: 'C-skip', status: 'Cancelled' },
    ],
  });

  it('non-admin is refused', async () => {
    const { env, fn } = await setup('remediateCustomerLeadRefs', { user: staff.dataAdmin(), data: data() });
    expect((await fn.call({ confirm: true })).status).toBe(403);
    expect(env.writes()).toEqual([]);
  });

  it('dry run (default) plans relink/clear/review and changes no Customer', async () => {
    const { env, fn } = await setup('remediateCustomerLeadRefs', { user: staff.admin(), data: data() });
    const res = await fn.call({ confirm: 'yes' }); // anything but literal true is a dry run
    expect(res.json).toMatchObject({ mode: 'dry_run', total_broken_active: 3, relinked: 1, cleared: 1, review_required: 1, skipped: 1 });
    expect(env.writes('Customer')).toEqual([]);
    const audit = env.records('DataIntegrityRemediation')[0];
    expect(audit).toMatchObject({ mode: 'dry_run', approved: false });
    const byId = Object.fromEntries(audit.changes.map((c) => [c.customer_id, c]));
    expect(byId['C-relink']).toMatchObject({ action: 'relink', new_lead_id: 'L-live', match_type: 'email' });
    expect(byId['C-review']).toMatchObject({ action: 'review', candidate_lead_id: 'L-name' });
    expect(byId['C-clear']).toMatchObject({ action: 'clear', new_lead_id: '' });
  });

  it('confirm:true applies only relink + clear, leaves the review case and the skipped customer untouched', async () => {
    const { env, fn } = await setup('remediateCustomerLeadRefs', { user: staff.admin(), data: data() });
    const res = await fn.call({ confirm: true });
    expect(res.json).toMatchObject({ mode: 'applied', relinked: 1, cleared: 1, review_required: 1 });
    const c = Object.fromEntries(env.records('Customer').map((x) => [x.id, x.lead_id]));
    expect(c).toEqual({ 'C-relink': 'L-live', 'C-review': 'L-dead2', 'C-clear': '', 'C-skip': 'L-dead4', 'C-ok': 'L-live' });
    expect(env.writes('Quote')).toEqual([]);
    expect(env.writes('Lead')).toEqual([]);
    expect(env.records('DataIntegrityRemediation')[0]).toMatchObject({ mode: 'applied', approved: true, relinked: 1, cleared: 1 });
  });
});

describe('investigateMaterialLineItemRefs', () => {
  it('classifies orphaned line items and writes only the audit record', async () => {
    const { env, fn } = await setup('investigateMaterialLineItemRefs', {
      user: staff.admin(),
      data: {
        MaterialOrder: [{ id: 'MO-live', quote_id: 'Q-active2', order_number: 'PO-1' }],
        Quote: [
          { id: 'Q-active', status: 'Sold', quote_number: 'TC-10', contract_value_locked: true, total: 20000 },
          { id: 'Q-active2', status: 'Sent', quote_number: 'TC-11' },
          { id: 'Q-closed', status: 'Cancelled', quote_number: 'TC-12' },
        ],
        MaterialLineItem: [
          { id: 'm-crit', quote_id: 'Q-active', material_order_id: 'gone', material: 'Tile', quantity: 4, unit_price: 12.5, po_sent_date: '2026-10-01', is_required: true },
          { id: 'm-opt', quote_id: 'Q-active', material_order_id: 'gone', is_optional: true },
          { id: 'm-map', quote_id: 'Q-active2', material_order_id: 'gone' },
          { id: 'm-hist', quote_id: 'Q-closed', material_order_id: 'gone' },
          { id: 'm-ok', quote_id: 'Q-active2', material_order_id: 'MO-live' },
          { id: 'm-none', quote_id: 'Q-active' },
        ],
      },
    });
    const res = await fn.call({});
    expect(res.json.totals).toEqual({ total_broken: 4, active_critical: 1, optional: 1, incorrectly_mapped: 1, historical: 1, clear_recommended: 2, review_required: 1, no_action: 1 });
    const crit = res.json.sample.find((f) => f.line_item_id === 'm-crit');
    expect(crit).toMatchObject({ classification: 'active-critical', recommended_action: 'clear', line_total: 50, contract_value_locked: true });
    expect(crit.business_impact).toMatch(/line was sent on a PO; required for job start/);
    expect(res.json.sample.find((f) => f.line_item_id === 'm-map').candidate_po_ids).toEqual(['MO-live']);
    expect(env.writes().map((w) => `${w.entity}:${w.op}`)).toEqual(['MaterialLineItemRefInvestigation:create']);
  });

  it('refuses non-admins', async () => {
    const { fn } = await setup('investigateMaterialLineItemRefs', { user: staff.finance() });
    expect((await fn.call({})).status).toBe(403);
  });
});

describe('getReportingOverview', () => {
  const data = () => ({
    Quote: [
      { id: 'P1', status: 'Sold', region: 'Ontario', subtotal: 10000, total: 11300, sold_date: '2026-10-05', quote_number: 'TC-1', job_start_date: daysFromNow(3).slice(0, 10) },
      { id: 'A1', status: 'Sold', region: 'Ontario', parent_quote_id: 'P1', renovation_type: 'AFS Add-on', subtotal: 2000, sold_date: '2026-10-20' },
      { id: 'P2', status: 'Sold Paid in Full', region: 'BC', subtotal: 5000, sold_date: '2026-10-10', scheduling_ready: false, consultant_paid: true },
      { id: 'A-orphan', status: 'Sold', region: 'BC', parent_quote_id: 'gone', renovation_type: 'AFS Add-on', subtotal: 700, sold_date: '2026-10-11' },
      { id: 'S1', status: 'Sent', region: 'Ontario', quote_date: '2026-10-02' },
      { id: 'D1', status: 'Sold', region: 'Ontario', subtotal: 99999, is_deleted: true, sold_date: '2026-10-05' },
    ],
    QuoteReport: [{ quote_id: 'P1', payment_1_verified: true, payment_2_verified: true }],
    Lead: [
      { id: 'L1', status: 'Sold', region: 'Ontario' },
      { id: 'L2', status: 'New', region: 'BC' },
      { id: 'L3', status: 'Lost', region: 'Ontario' },
      { id: 'L4', status: 'New', region: 'Ontario' },
    ],
    MaterialOrder: [{ id: 'MO1', quote_id: 'P1' }, { id: 'MO2', quote_id: 'P2', po_email_sent_date: '2026-10-01' }],
    MaterialLineItem: [
      { id: 'i1', material_order_id: 'MO1', material: 'Tile', po_sent_date: '2026-10-01' },
      { id: 'i2', material_order_id: 'MO1', material: 'Grout' },
      { id: 'i3', material_order_id: 'MO1', material: 'Opt', is_optional: true },
    ],
  });

  it('admin: AFS add-on folds into its parent job; orphan add-on kept; deleted quotes excluded', async () => {
    const { fn } = await setup('getReportingOverview', { user: staff.admin(), data: data() });
    const r = (await fn.call({})).json;
    expect(r.sales).toMatchObject({ sold_count: 3, sold_revenue: 17700, avg_ticket: 5900, sent_count: 1, pipeline_count: 1, pipeline_value: 12000 });
    expect(r.drill.sold_jobs.find((j) => j.id === 'P1').amount).toBe(12000);
    expect(r.drill.sold_jobs.map((j) => j.id)).not.toContain('A1');
    expect(r.leads).toMatchObject({ total: 4, new: 2, sold: 1, lost: 1, conversion_pct: 25 });
    expect(r.finance).toMatchObject({ outstanding: 1, paid_in_full: 1 });
    expect(r.operations).toMatchObject({ active_jobs: 2, not_ready: 1, starting_next_7_days: 1 });
    // MO1 has an unsent required item; MO2 was emailed
    expect(r.purchasing).toMatchObject({ po_total: 2, po_complete: 1, po_incomplete: 1 });
  });

  it('date window uses the sold date: the add-on sold later still counts with its parent', async () => {
    const { fn } = await setup('getReportingOverview', { user: staff.admin(), data: data() });
    const r = (await fn.call({ date_from: '2026-10-01', date_to: '2026-10-06' })).json;
    expect(r.sales.sold_count).toBe(1);
    expect(r.sales.sold_revenue).toBe(12000);
  });

  it('sales manager sees only managed regions; with no regions sees nothing', async () => {
    const sm = staff.salesManager({ managed_regions: ['BC'] });
    const { fn } = await setup('getReportingOverview', { user: sm, data: data() });
    const r = (await fn.call({ region: 'Ontario' })).json; // asking for another region is ignored
    expect(r.scope).toEqual({ restricted: true, regions: ['BC'] });
    expect(r.leads.total).toBe(1);
    expect(r.finance).toMatchObject({ outstanding: 0, paid_in_full: 1 });
    expect(r.purchasing.po_total).toBe(1);

    const none = await setup('getReportingOverview', { user: staff.salesManager(), data: data() });
    const e = (await none.fn.call({})).json;
    expect(e.warnings).toEqual(['no_managed_regions']);
    expect(e.sales.sold_revenue).toBe(0);
  });

  // When fixed, change it.fails to it
  // getReportingOverview/entry.ts:177-184: the AFS add-on query has no region/rep/store
  // filter, so an Ontario job's add-on (parent not in the BC set) is counted as a BC
  // "orphan" sold job: the BC manager sees 3 jobs / $7,700 instead of 2 / $5,700.
  it.fails('KNOWN BUG NEW-ADM-4: a BC-only manager is not shown an Ontario add-on as a BC sold job', async () => {
    const { fn } = await setup('getReportingOverview', { user: staff.salesManager({ managed_regions: ['BC'] }), data: data() });
    const r = (await fn.call({})).json;
    expect(r.drill.sold_jobs.map((j) => j.id).sort()).toEqual(['A-orphan', 'P2']);
    expect(r.sales).toMatchObject({ sold_count: 2, sold_revenue: 5700 });
  });

  it('refuses anonymous', async () => {
    const { fn } = await setup('getReportingOverview', { data: data() });
    expect((await fn.call({}, { anonymous: true })).status).toBe(401);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-ADM-3 (S18 family): a subcontractor login cannot read company revenue figures', async () => {
    const { fn } = await setup('getReportingOverview', { user: staff.subcontractor(), data: data() });
    const res = await fn.call({});
    expect(res.json?.sales?.sold_revenue ?? 0).toBe(0);
    expect([401, 403]).toContain(res.status);
  });
});

describe('getQAOverview', () => {
  const data = {
    QATestCase: [{ status: 'Passed' }, { status: 'Passed' }, { status: 'Failed' }, { status: 'Passed', archived: true }],
    QABug: [
      { id: 'b1', status: 'Open', severity: 'Critical', environment: 'Production', reported_by_email: 'qa@example.test', created_date: daysAgo(1) },
      { id: 'b2', status: 'Closed', severity: 'High', reopened_count: 2 },
      { id: 'b3', status: 'Reopened', severity: 'High', environment: 'Staging' },
      { id: 'b4', status: 'Open', severity: 'Low', is_deleted: true },
    ],
    QATestRun: [{ result: 'Passed', executed_by_email: 'qa@example.test' }, { result: 'Failed', executed_by_email: 'qa@example.test' }],
    QARegressionResult: [
      { source: 'Vitest', batch_id: 'v1', status: 'passed', run_at: '2026-11-01' },
      { source: 'Vitest', batch_id: 'v1', status: 'failed', run_at: '2026-11-01' },
      { source: 'Vitest', batch_id: 'v1', status: 'passed', run_at: '2026-11-01' },
    ],
  };

  it('counts tests, open bugs by severity, regression pass rate and tester activity', async () => {
    const { fn } = await setup('getQAOverview', { user: staff.rep(), data });
    const r = (await fn.call({})).json;
    expect(r.tests).toMatchObject({ total: 3, passed: 2, failed: 1, pass_rate: 66.7 });
    expect(r.bugs).toMatchObject({ total: 3, open: 2, critical: 1, high: 1, low: 0, reopened_ever: 1, production: 1, staging: 1 });
    expect(r.regression.vitest).toMatchObject({ total: 3, passed: 2, failed: 1, pass_rate: 66.7 });
    expect(r.regression.playwright.total).toBe(0);
    expect(r.manual).toMatchObject({ total: 2, passed: 1, failed: 1, pass_rate: 50 });
    const qa = r.tester_activity.find((t) => t.email === 'qa@example.test');
    expect(qa).toMatchObject({ test_runs: 2, bugs_reported: 1 });
    expect(r.bug_trend).toHaveLength(30);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-ADM-2: a subcontractor login is refused (qaAccess.isQaStaff: contractor logins never see QA)', async () => {
    const { fn } = await setup('getQAOverview', { user: staff.subcontractor(), data });
    expect((await fn.call({})).status).toBe(403);
  });
});

describe('getSystemOverview', () => {
  const run = async (lastSuccessDaysAgo) => {
    const { fn } = await setup('getSystemOverview', {
      user: staff.admin(),
      data: {
        BackupPolicy: lastSuccessDaysAgo == null ? [] : [{ last_success_at: daysAgo(lastSuccessDaysAgo) }],
        BackupRun: [{ status: 'failed' }, { status: 'partial' }, { status: 'complete', started_at: '2026-11-20', verified: true }],
        Quote: [{ status: 'Sold' }, { status: 'Sold', job_start_date: '2026-12-01' }, { status: 'Merged' }],
        Lead: [{ status: 'New' }, { status: 'On Hold' }],
        EmailLog: [{ status: 'failed', recipient_email: 'x@example.test', type: 'quote' }],
      },
    });
    return (await fn.call({})).json;
  };

  it('backup health thresholds', async () => {
    expect((await run(1)).areas.backups_recovery.health).toBe('healthy');
    expect((await run(5)).areas.backups_recovery.health).toBe('warning');
    expect((await run(8)).areas.backups_recovery.health).toBe('critical');
    expect((await run(null)).areas.backups_recovery.health).toBe('unknown');
  });

  it('counts per area', async () => {
    const r = await run(1);
    expect(r.areas.backups_recovery).toMatchObject({ runs_total: 3, runs_failed: 1, runs_partial: 1 });
    expect(r.areas.quotes_contracts).toMatchObject({ total: 3, sold: 2, merged: 1 });
    expect(r.areas.scheduling.missing_start_date).toBe(1);
    expect(r.areas.sales_leads).toMatchObject({ total: 2, new: 1, on_hold: 1 });
    expect(r.areas.automations_alerts.recent_failed_emails[0]).toMatchObject({ recipient: 'x@example.test' });
  });

  it('refuses non-admins', async () => {
    const { fn } = await setup('getSystemOverview', { user: staff.salesManager() });
    expect((await fn.call({})).status).toBe(403);
  });
});
