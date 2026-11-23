// Screens and duplicated-data review (Nov 23, 2026): the parts that can be proven in code.
//
// Covered: src/lib/quoteUtils.js (calculateQuoteTotals), src/lib/contractorScopePricing.js,
//   src/lib/buildGeneralLabourScope.js, updateFinancialFields, cancelQuote.
// Finding IDs: NEW-SCR-4 (rejected custom items stay in the total), NEW-SCR-9 (a new
//   subcontractor inherits the previous one's custom price), NEW-SCR-10 (General Labour scope
//   shows lines hidden from subcontractors), NEW-DUP-4 ("Mark Complete" verifies the final
//   payment), NEW-DUP-8 (cancelling an add-on marks the whole lead lost).
//
// Most screen findings can't be shown by a backend test; these are the ones whose logic lives
// in shared code or a backend function. Synthetic data only.
import { describe, expect, it } from 'vitest';
import { setup, staff, useHarness } from './_helpers.js';
import { calculateQuoteTotals } from '../../src/lib/quoteUtils.js';
import { buildScopePriceIndex, contractorScopePricePatch } from '../../src/lib/contractorScopePricing.js';
import { buildGeneralLabourScopeHtml } from '../../src/lib/buildGeneralLabourScope.js';

useHarness();

describe('calculateQuoteTotals and rejected custom items', () => {
  const lines = [
    { line_item_name: 'Bathroom renovation', total_price: 20000 },
    { line_item_name: 'Custom heated towel bar', is_custom: true, approval_status: 'Rejected', total_price: 1500 },
  ];
  it('CURRENT: a custom item the approver rejected is still added to the subtotal', () => {
    expect(calculateQuoteTotals(lines, [], false, 0, 13, false).subtotal).toBe(21500);
  });
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-SCR-4: a rejected custom item is left out of the quote total', () => {
    expect(calculateQuoteTotals(lines, [], false, 0, 13, false).subtotal).toBe(20000);
  });
});

describe('contractorScopePricePatch when a trade is reassigned', () => {
  const index = buildScopePriceIndex([{ subcontractor_name: 'Sub A Plumbing', trade: 'Plumbing', service_number: 'S-100', custom_price: 900 }]);
  // The line already carries Sub A's custom $900 from the earlier assignment.
  const line = { service_number: 'S-100', line_item_name: 'Shower valve', scope_labour_prices: { Plumbing: 900 } };

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-SCR-9: reassigning to a subcontractor with no custom rate resets the line to the standard price', () => {
    const patch = contractorScopePricePatch(index, 'Sub B Plumbing', line, 'Plumbing');
    const after = { ...line, ...patch };
    expect(after.scope_labour_prices.Plumbing).not.toBe(900);
  });
});

describe('buildGeneralLabourScopeHtml and lines hidden from subcontractors', () => {
  const quote = { quote_number: 'TC-800', customer_name: 'Pat Example', address: '1 Example St' };
  const services = [
    { line_item_name: 'Demolition', category: 'Labour', service_type: 'Labour', quantity: 1 },
    { line_item_name: 'Owner margin adjustment', category: 'Labour', service_type: 'Labour', quantity: 1, is_hidden_from_subcontractor: true },
  ];
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-SCR-10: a line marked hidden from subcontractors is left out of the General Labour scope', () => {
    const html = buildGeneralLabourScopeHtml(quote, services);
    expect(html).toContain('Demolition');
    expect(html).not.toContain('Owner margin adjustment');
  });
});

describe('updateFinancialFields: "Mark Complete" from the scheduling grid', () => {
  const data = () => ({
    Quote: [{ id: 'q1', status: 'Sold', total: 20000 }],
    QuoteReport: [{ id: 'r1', quote_id: 'q1', payment_1_verified: true, payment_2_verified: false, payment_2_amount: 8000 }],
  });
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-DUP-4: scheduling cannot mark the final payment verified while payment 2 is unpaid', async () => {
    const { env, fn } = await setup('updateFinancialFields', { user: staff.scheduling(), data: data() });
    await fn.call({ quote_id: 'q1', quote_fields: { status: 'Sold Paid in Full' }, report_id: 'r1', report_fields: { payment_3_verified: true } });
    expect(env.records('QuoteReport')[0].payment_3_verified).not.toBe(true);
  });
});

describe('cancelQuote on a change-order (add-on) quote', () => {
  const data = () => ({
    Quote: [
      { id: 'job', quote_number: 'TC-900', status: 'Sold', lead_id: 'L1', total: 25000 },
      { id: 'afs', quote_number: 'TC-900-A1', status: 'Sent', is_active: true, parent_quote_id: 'job', renovation_type: 'AFS Add-on', lead_id: 'L1', total: 400 },
    ],
    Lead: [{ id: 'L1', status: 'Sold' }],
  });
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-DUP-8: cancelling a $400 add-on does not mark the sold customer as lost', async () => {
    const { env, fn } = await setup('cancelQuote', { user: staff.contractAdmin(), data: data() });
    await fn.call({ quote_id: 'afs', cancellation_reason: 'Customer changed mind', cancellation_reason_category: 'Customer' });
    expect(env.records('Lead')[0].status).toBe('Sold');
  });
});
