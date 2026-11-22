// Functions covered: getSubcontractorPayables, getSubcontractorInvoicing
//   (+ base44/shared/subcontractorTradeCost.ts through them)
// Finding IDs: M23 (paid-in-full shows "Paid" with no payout), M24 (hidden lines
//   counted), M17 (payables tax), NEW-B1 (invoicing identity by display name),
//   owner rules 11 (subcontractor payment timing / hidden lines / tax) and 14 (access).
//
// Plain English: Finance's "what do we owe each subcontractor" screen and the
// subcontractor's own "my invoices and payouts" screen. These tests check that
// the amount owed per trade is built from the scope prices (quantity, 25%
// management fee, $750 trade minimum), that add-ons and credits roll into the
// main job, that recorded payouts reduce the balance, that a job only becomes
// payable after the 2nd customer payment (or a start date), and that one
// subcontractor never sees another's money.
import { describe, expect, it } from 'vitest';
import { setup, staff, useHarness } from './_helpers.js';

useHarness();

const PIPE = { id: 'sub-pipe', name: 'Pipe Pros', trade: 'Plumbing', email: 'pipe@example.test', phone: '555-0101' };
const SPARK = { id: 'sub-spark', name: 'Spark Co', trade: 'Electrical', email: 'spark@example.test' };

const soldQuote = (o = {}) => ({
  id: 'q1', quote_number: 'TC-5001', customer_name: 'Test Customer', status: 'Sold', region: 'Ontario',
  tax_rate: 13, total: 20000, is_active: true, trade_contractors: { Plumbing: 'Pipe Pros' }, ...o,
});
const p2Verified = (quoteId = 'q1') => ({ quote_id: quoteId, payment_2_verified: true });
const line = (o = {}) => ({ quote_id: 'q1', line_item_name: 'Rough-in', quantity: 1, scope_labour_prices: {}, ...o });

const payables = async (data, user = staff.finance()) => {
  const { env, fn } = await setup('getSubcontractorPayables', { user, data });
  const res = await fn.call({});
  return { env, res, rows: res.json?.rows };
};

describe('getSubcontractorPayables — access', () => {
  it('refuses anonymous callers (401) and roles outside finance (403)', async () => {
    const { fn } = await setup('getSubcontractorPayables', { user: staff.subcontractor(), data: {} });
    expect((await fn.call({}, { anonymous: true })).status).toBe(401);
    expect((await fn.call({})).status).toBe(403);
    const sched = await setup('getSubcontractorPayables', { user: staff.scheduling(), data: {} });
    expect((await sched.fn.call({})).status).toBe(403);
  });

  it('only reads, never writes', async () => {
    const { env, res } = await payables({ Subcontractor: [PIPE], Quote: [soldQuote()], QuoteReport: [p2Verified()] });
    expect(res.status).toBe(200);
    expect(env.writes()).toEqual([]);
  });
});

describe('getSubcontractorPayables — amount owed per trade', () => {
  it('prices the trade from scope prices × quantity plus the 25% management fee, minus payouts', async () => {
    const { rows } = await payables({
      Subcontractor: [PIPE],
      Quote: [soldQuote()],
      QuoteReport: [p2Verified()],
      ServiceLineItem: [line({ quantity: 2, scope_labour_prices: { Plumbing: 600 }, include_management_fee: true })],
      SubcontractorPayout: [{ subcontractor_id: 'sub-pipe', quote_id: 'q1', trade: 'Plumbing', payout_amount: 500, extras_amount: 100 }],
    });
    expect(rows).toHaveLength(1);
    const [row] = rows;
    expect(row).toMatchObject({ subcontractorId: 'sub-pipe', name: 'Pipe Pros', isActive: true, totalOwed: 900, totalPaid: 600, totalExtras: 100, status: 'Pending', jobCount: 1 });
    const [job] = row.jobs;
    // 600 × 2 = 1,200 base + 25% fee 300 = 1,500
    expect(job).toMatchObject({ quoteId: 'q1', trade: 'Plumbing', amount: 1500, paid: 600, balance: 900, recordedPayout: 500, recordedExtras: 100, payoutCount: 1, status: 'Pending' });
    const plumbing = job.tradeBreakdown.find((t) => t.trade === 'Plumbing');
    expect(plumbing).toMatchObject({ preTax: 1500, taxRate: 13, taxLabel: 'HST', mgmtFee: 300, mgmtFeePaid: false, balance: 900 });
    expect(plumbing.taxAmount).toBeCloseTo(195, 6);
    expect(plumbing.withTax).toBeCloseTo(1695, 6);
  });

  it('marks the management fee covered once payouts reach the base cost', async () => {
    const { rows } = await payables({
      Subcontractor: [PIPE], Quote: [soldQuote()], QuoteReport: [p2Verified()],
      ServiceLineItem: [line({ scope_labour_prices: { Plumbing: 1000 }, include_management_fee: true })],
      SubcontractorPayout: [{ subcontractor_id: 'sub-pipe', quote_id: 'q1', trade: 'Plumbing', payout_amount: 1000 }],
    });
    const bd = rows[0].jobs[0].tradeBreakdown.find((t) => t.trade === 'Plumbing');
    expect(bd).toMatchObject({ amount: 1250, paid: 1000, balance: 250, mgmtFee: 250, mgmtFeePaid: true });
  });

  it('applies the $750 minimum to Plumbing/Electrical/HVAC but not to Labour', async () => {
    const { rows } = await payables({
      Subcontractor: [PIPE, { id: 'sub-lab', name: 'Labour Crew' }],
      Quote: [soldQuote({ trade_contractors: { Plumbing: 'Pipe Pros', Labour: 'Labour Crew' } })],
      QuoteReport: [p2Verified()],
      ServiceLineItem: [line({ scope_labour_prices: { Plumbing: 300, Labour: 300 } })],
    });
    const byName = Object.fromEntries(rows.map((r) => [r.name, r]));
    expect(byName['Pipe Pros'].jobs[0].amount).toBe(750);
    expect(byName['Labour Crew'].jobs[0].amount).toBe(300);
    // Rows sorted by amount still owed, largest first.
    expect(rows.map((r) => r.name)).toEqual(['Pipe Pros', 'Labour Crew']);
  });

  it('caps the paid amount at the trade cost (an overpayment does not create a negative balance)', async () => {
    const { rows } = await payables({
      Subcontractor: [PIPE], Quote: [soldQuote()], QuoteReport: [p2Verified()],
      ServiceLineItem: [line({ scope_labour_prices: { Plumbing: 1000 } })],
      SubcontractorPayout: [{ subcontractor_id: 'sub-pipe', quote_id: 'q1', trade: 'Plumbing', payout_amount: 1400 }],
    });
    expect(rows[0].jobs[0]).toMatchObject({ amount: 1000, paid: 1000, balance: 0, status: 'Paid' });
    expect(rows[0].status).toBe('Paid');
  });

  it('falls back to the contractor assigned on the line items when the quote has no trade assignment', async () => {
    const { rows } = await payables({
      Subcontractor: [SPARK], Quote: [soldQuote({ trade_contractors: {} })], QuoteReport: [p2Verified()],
      ServiceLineItem: [line({ scope_labour_prices: { Electrical: 900 }, assigned_contractor_trade: 'Electrical', assigned_contractor_name: '  spark   co ' })],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: 'Spark Co', totalOwed: 900 });
  });

  it('skips trades assigned to a name that is not in the subcontractor directory', async () => {
    const { rows } = await payables({
      Subcontractor: [PIPE], Quote: [soldQuote({ trade_contractors: { Plumbing: 'Unknown Plumber' } })], QuoteReport: [p2Verified()],
      ServiceLineItem: [line({ scope_labour_prices: { Plumbing: 900 } })],
    });
    expect(rows).toEqual([]);
  });
});

describe('getSubcontractorPayables — which jobs count', () => {
  const base = () => ({ Subcontractor: [PIPE], ServiceLineItem: [line({ scope_labour_prices: { Plumbing: 1000 } })] });

  it('a sold job is not payable until P2 is verified or it has a start date', async () => {
    expect((await payables({ ...base(), Quote: [soldQuote()], QuoteReport: [{ quote_id: 'q1', payment_1_verified: true }] })).rows).toEqual([]);
    expect((await payables({ ...base(), Quote: [soldQuote({ job_start_date: '2026-12-01' })] })).rows).toHaveLength(1);
    expect((await payables({ ...base(), Quote: [soldQuote()], QuoteReport: [p2Verified()] })).rows).toHaveLength(1);
  });

  it('ignores unsold, inactive and deleted quotes', async () => {
    for (const q of [soldQuote({ status: 'Sent' }), soldQuote({ is_active: false }), soldQuote({ is_deleted: true })]) {
      const { rows, res } = await payables({ ...base(), Quote: [q], QuoteReport: [p2Verified()] });
      expect(rows).toEqual([]);
      expect(res.json.readCounts.quotes).toBe(0);
    }
  });

  it('keeps inactive subcontractors in the ledger (badged) but drops archived ones', async () => {
    const inactive = await payables({ ...base(), Subcontractor: [{ ...PIPE, is_active: false }], Quote: [soldQuote()], QuoteReport: [p2Verified()] });
    expect(inactive.rows[0]).toMatchObject({ name: 'Pipe Pros', isActive: false, totalOwed: 1000 });
    const archived = await payables({ ...base(), Subcontractor: [{ ...PIPE, archived: true }], Quote: [soldQuote()], QuoteReport: [p2Verified()] });
    expect(archived.rows).toEqual([]);
  });
});

describe('getSubcontractorPayables — add-ons and credits roll into the main job', () => {
  it('adds AFS / add-on trade cost to the parent job and nets credit-backs out of the job value', async () => {
    const { rows } = await payables({
      Subcontractor: [PIPE],
      Quote: [
        soldQuote({ total: 20000 }),
        { id: 'q1-afs', status: 'Sold', parent_quote_id: 'q1', renovation_type: 'AFS Add-on', total: 1130, quote_number: 'TC-5001-A' },
        // nested: an add-on raised against the AFS add-on walks up to the main job
        { id: 'q1-afs2', status: 'Sold Paid in Full', parent_quote_id: 'q1-afs', total: 565, quote_number: 'TC-5001-B' },
        { id: 'q1-credit', status: 'Sold', parent_quote_id: 'q1', service_total: -500, total: -565, quote_number: 'TC-5001-C' },
      ],
      QuoteReport: [p2Verified('q1')],
      ServiceLineItem: [
        line({ scope_labour_prices: { Plumbing: 1500 } }),
        line({ quote_id: 'q1-afs', scope_labour_prices: { Plumbing: 400 } }),
        line({ quote_id: 'q1-afs2', scope_labour_prices: { Plumbing: 100 } }),
      ],
    });
    expect(rows).toHaveLength(1);
    const job = rows[0].jobs[0];
    expect(job).toMatchObject({
      quoteId: 'q1', amount: 2000, addOnAmount: 500, mainAmount: 1500,
      mainTotal: 20000, addOnTotal: 1695, creditTotal: 565, jobTotal: 21130, addOnCount: 3,
    });
    expect(job.addOnLabels.sort()).toEqual(['AFS', 'Add-on', 'Credit']);
    expect(job.addOnQuotes.map((q) => q.quoteId).sort()).toEqual(['q1-afs', 'q1-afs2', 'q1-credit']);
  });

  it('uses the manual total override as the job value when one is set', async () => {
    const { rows } = await payables({
      Subcontractor: [PIPE], Quote: [soldQuote({ total: 20000, manual_total_override: 18000 })], QuoteReport: [p2Verified()],
      ServiceLineItem: [line({ scope_labour_prices: { Plumbing: 1000 } })],
    });
    expect(rows[0].jobs[0].jobTotal).toBe(18000);
  });
});

// M23: the review's example — a $2,000 plumbing line on a Sold Paid in Full job
// with no payout recorded shows balance $0 / "Paid".
describe('M23 getSubcontractorPayables paid-in-full', () => {
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG M23: a paid-in-full job with no payout recorded still shows the full $2,000 owing', async () => {
    const { rows } = await payables({
      Subcontractor: [PIPE], Quote: [soldQuote({ status: 'Sold Paid in Full' })], QuoteReport: [p2Verified()],
      ServiceLineItem: [line({ scope_labour_prices: { Plumbing: 2000 } })],
    });
    expect(rows[0].jobs[0]).toMatchObject({ amount: 2000, paid: 0, balance: 2000, status: 'Pending' });
  });

  it('M23 contrast: the subcontractor invoicing screen shows the same job as $2,000 owing', async () => {
    const { fn } = await setup('getSubcontractorInvoicing', {
      user: staff.subcontractor({ full_name: 'Pipe Pros', email: 'pipe@example.test' }),
      data: { Subcontractor: [PIPE], Quote: [soldQuote({ status: 'Sold Paid in Full' })], ServiceLineItem: [line({ scope_labour_prices: { Plumbing: 2000 } })] },
    });
    const res = await fn.call({});
    expect(res.json.totals).toMatchObject({ position: 2000, paid: 0, balance: 2000 });
  });
});

describe('CURRENT BEHAVIOUR — pending owner decision: subcontractor payables rules (owner rules 11, 14)', () => {
  it('M24: lines hidden from the subcontractor still count toward what they are owed ($1,000 visible + $400 hidden = $1,400)', async () => {
    const { rows } = await payables({
      Subcontractor: [PIPE], Quote: [soldQuote()], QuoteReport: [p2Verified()],
      ServiceLineItem: [
        line({ scope_labour_prices: { Plumbing: 1000 } }),
        line({ scope_labour_prices: { Plumbing: 400 }, is_hidden_from_subcontractor: true }),
      ],
    });
    expect(rows[0].totalOwed).toBe(1400);
  });

  it('optional service lines are counted too (the scope PDF excludes is_optional lines)', async () => {
    const { rows } = await payables({
      Subcontractor: [PIPE], Quote: [soldQuote()], QuoteReport: [p2Verified()],
      ServiceLineItem: [line({ scope_labour_prices: { Plumbing: 1000 } }), line({ scope_labour_prices: { Plumbing: 500 }, is_optional: true })],
    });
    expect(rows[0].totalOwed).toBe(1500);
  });

  it('tax on payables: Alberta 5% GST, British Columbia 12% PST+GST, Ontario uses the quote rate; a 0 rate becomes 13%', async () => {
    const taxOf = async (q) => {
      const { rows } = await payables({
        Subcontractor: [PIPE], Quote: [soldQuote(q)], QuoteReport: [p2Verified()],
        ServiceLineItem: [line({ scope_labour_prices: { Plumbing: 1000 } })],
      });
      const t = rows[0].jobs[0].tradeBreakdown[0];
      return `${t.taxRate} ${t.taxLabel}`;
    };
    expect(await taxOf({ region: 'Calgary' })).toBe('5 GST');
    expect(await taxOf({ region: 'British Columbia', tax_rate: 5 })).toBe('12 PST+GST');
    expect(await taxOf({ region: 'Ontario', tax_rate: 13 })).toBe('13 HST');
    expect(await taxOf({ region: 'Ontario', tax_rate: 0 })).toBe('13 HST');
    // "Alberta" itself (and Red Deer) is not recognised as Alberta here either (cf. M4).
    expect(await taxOf({ region: 'Alberta', tax_rate: 5 })).toBe('5 GST');
    expect(await taxOf({ region: 'Red Deer', tax_rate: 5 })).toBe('5 HST');
  });

  it('a sales rep (role "user") can read every subcontractor\'s payables, contact details included', async () => {
    const { res, rows } = await payables({
      Subcontractor: [PIPE], Quote: [soldQuote({ sales_rep_email: 'someone-else@example.test' })], QuoteReport: [p2Verified()],
      ServiceLineItem: [line({ scope_labour_prices: { Plumbing: 1000 } })],
    }, staff.rep());
    expect(res.status).toBe(200);
    expect(rows[0]).toMatchObject({ name: 'Pipe Pros', email: 'pipe@example.test', phone: '555-0101', totalOwed: 1000 });
  });
});

// ------------------------------------------------------------------ invoicing
const invoicing = async (user, data) => {
  const { env, fn } = await setup('getSubcontractorInvoicing', { user, data });
  const res = await fn.call({});
  return { env, res, body: res.json };
};

describe('getSubcontractorInvoicing — the subcontractor\'s own reconciliation', () => {
  const pipeUser = () => staff.subcontractor({ full_name: 'Someone At Pipe', email: 'office@pipe.example.test' });
  const data = () => ({
    Subcontractor: [{ ...PIPE, contacts: [{ email: 'office@pipe.example.test' }] }, SPARK],
    Quote: [
      soldQuote({ trade_contractors: { Plumbing: 'Pipe Pros', Electrical: 'Spark Co' }, customer_address: '1 Test Street' }),
      { id: 'q1-afs', status: 'Sold', parent_quote_id: 'q1', renovation_type: 'AFS Add-on', total: 1130 },
      soldQuote({ id: 'q2', quote_number: 'TC-5002', trade_contractors: { Electrical: 'Spark Co' } }),
    ],
    ServiceLineItem: [
      line({ scope_labour_prices: { Plumbing: 1000, Electrical: 2000 } }),
      line({ quote_id: 'q1-afs', scope_labour_prices: { Plumbing: 200 } }),
      line({ quote_id: 'q2', scope_labour_prices: { Electrical: 3000 } }),
    ],
    ContractorInvoice: [
      { id: 'inv1', contractor_email: 'office@pipe.example.test', contractor_name: 'Pipe Pros', quote_id: 'q1', trade: 'Plumbing', total_amount: 700, status: 'approved', invoice_date: '2026-10-01', invoice_number: 'PP-1' },
      // found by name only; invoiced against the add-on, so it rolls to the main job
      { id: 'inv2', contractor_name: 'Pipe Pros', quote_id: 'q1-afs', trade: 'Plumbing', total_amount: 200, status: 'pending', invoice_date: '2026-10-05' },
      { id: 'inv-spark', contractor_email: 'spark@example.test', contractor_name: 'Spark Co', quote_id: 'q2', trade: 'Electrical', total_amount: 3000 },
    ],
    SubcontractorPayout: [
      { id: 'po1', subcontractor_id: 'sub-pipe', quote_id: 'q1', trade: 'Plumbing', payout_amount: 600, extras_amount: 50, charge_type: 'material', payout_date: '2026-10-10' },
      { id: 'po-spark', subcontractor_id: 'sub-spark', quote_id: 'q2', trade: 'Electrical', payout_amount: 3000 },
    ],
  });

  it('refuses anonymous callers', async () => {
    const { res } = await invoicing(null, {});
    expect(res.status).toBe(401);
  });

  it('with no subcontractors on file the ledger is empty', async () => {
    const { body } = await invoicing(staff.subcontractor({ full_name: 'Nobody', email: 'nobody@example.test' }), { Quote: [soldQuote()] });
    expect(body).toMatchObject({ subcontractor: null, rows: [], jobs: [], invoices: [], payouts: [] });
    expect(body.totals.position).toBe(0);
  });

  // NEW-B2: emailsForSub() (getSubcontractorInvoicing/entry.ts:36) adds the
  // CALLER's own email to every subcontractor's email list, so the email match
  // at :63 always succeeds on the first subcontractor (sorted by name). Any
  // logged-in account that matches no company by name gets the alphabetically
  // first subcontractor's jobs, invoices and payouts.
  // When fixed, change it.fails to it
  it.fails("KNOWN BUG NEW-B2: a user that matches no subcontractor gets an empty ledger, not the first company's", async () => {
    const { body } = await invoicing(staff.subcontractor({ full_name: 'Nobody', email: 'nobody@example.test' }), data());
    expect(body).toMatchObject({ subcontractor: null, rows: [], jobs: [], invoices: [], payouts: [] });
  });

  it("NEW-B2 blast radius (current behaviour): an unrelated user sees Pipe Pros' payouts", async () => {
    const { body } = await invoicing(staff.rep({ full_name: 'Unrelated Person', email: 'unrelated@example.test' }), data());
    expect(body.subcontractor.name).toBe('Pipe Pros');
    expect(body.payouts.map((p) => p.id)).toEqual(['po1']);
  });

  it('builds position / invoiced / approved / paid / balance per job and trade from the sub\'s own records only', async () => {
    const { body, env } = await invoicing(pipeUser(), data());
    expect(body.subcontractor).toMatchObject({ id: 'sub-pipe', name: 'Pipe Pros' });
    expect(body.rows).toHaveLength(1);
    expect(body.rows[0]).toMatchObject({
      jobId: 'q1', quoteNumber: 'TC-5001', trade: 'Plumbing',
      position: 1200, invoiced: 900, approved: 700, paid: 650, extras: 50,
      balance: 550, uninvoiced: 300, variance: -300, invoiceCount: 2, payoutCount: 1,
    });
    expect(body.totals).toMatchObject({ position: 1200, invoiced: 900, approved: 700, paid: 650, balance: 550 });
    expect(body.jobs).toEqual([{ id: 'q1', quoteNumber: 'TC-5001', customerName: 'Test Customer', address: '1 Test Street', trades: ['Plumbing'] }]);
    expect(body.invoices.map((i) => i.id)).toEqual(['inv2', 'inv1']); // newest first
    expect(body.payouts).toEqual([expect.objectContaining({ id: 'po1', amount: 600, extras: 50, chargeType: 'material', jobId: 'q1' })]);
    // Nothing about Spark Co's job, invoice or payout leaks into Pipe Pros' view.
    const text = JSON.stringify(body);
    expect(text).not.toContain('inv-spark');
    expect(text).not.toContain('po-spark');
    expect(text).not.toContain('TC-5002');
    expect(env.writes()).toEqual([]);
  });

  it('pulls in an unsold parent so an add-on assigned to the sub rolls up to the main job', async () => {
    const byName = await invoicing(staff.subcontractor({ full_name: 'Pipe Pros', email: 'x@example.test' }), {
      Subcontractor: [PIPE],
      Quote: [
        { id: 'parent', status: 'Archived', quote_number: 'TC-6000', customer_name: 'Parent Customer' },
        { id: 'child', status: 'Sold', parent_quote_id: 'parent', quote_number: 'TC-6000-A', trade_contractors: { Plumbing: 'Pipe Pros' } },
      ],
      ServiceLineItem: [line({ quote_id: 'child', scope_labour_prices: { Plumbing: 400 } })],
    });
    expect(byName.body.rows).toEqual([expect.objectContaining({ jobId: 'parent', quoteNumber: 'TC-6000', trade: 'Plumbing', position: 750 })]);
  });

  // NEW-B1: the ledger is chosen by matching the caller's display name to a
  // subcontractor company name, before email, with no role check. Any staff
  // account (here a sales rep) named like a subcontractor sees that company's
  // jobs, invoices and payouts.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-B1: a non-subcontractor account whose name matches a subcontractor does not get its payout ledger', async () => {
    const { body, res } = await invoicing(staff.rep({ full_name: 'Pipe Pros', email: 'rep@example.test' }), data());
    expect(res.status === 403 || body.subcontractor === null).toBe(true);
    expect(JSON.stringify(body)).not.toContain('po1');
  });
});
