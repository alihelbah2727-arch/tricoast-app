/**
 * Findings covered: M24, M17 (subcontractor payables include lines hidden from
 * the subcontractor).
 *
 * Plain English: a quote line can be marked "hidden from subcontractor" — it is
 * left off the trade scope document the subcontractor receives
 * (buildTradeScopeHtml filters it out) and out of the quote's own trade-cost
 * breakdown (quoteUtils.computeTradeCosts says it excludes hidden lines "so the
 * trade cost matches the printed/sent scope document"). The Finance payables
 * and subcontractor invoicing functions instead feed every line through the
 * shared addLineCost helper, which never looks at the hidden flag, and their
 * own comment says the amount due should "match the scope document". So a job
 * with $1,000 of visible Labour and a $400 hidden Labour line shows $1,400 owed
 * to the subcontractor while the scope they were sent totals $1,000. The two
 * calculations claim to match each other -> KNOWN BUG (it.fails).
 */
import { describe, it, expect, test } from 'vitest';
import {
  addLineCost, applyTradeMinimums, emptyTradeTotals, taxInfoForQuote, effectiveTotal,
  resolveRootJobId, normalizeName, nameKey, TRADE_MINIMUM,
} from '../../base44/shared/subcontractorTradeCost.ts';
import { computeTradeCosts } from '@/lib/quoteUtils';
import { buildTradeScopeHtml } from '@/lib/buildTradeScopeHtml';

const visible = { line_item_name: 'Test framing', quantity: 1, scope_labour_prices: { Labour: 1000 }, assigned_scopes: ['Labour'] };
const hidden = { line_item_name: 'Test hidden extra', quantity: 1, scope_labour_prices: { Labour: 400 }, assigned_scopes: ['Labour'], is_hidden_from_subcontractor: true };

// Same loop getSubcontractorPayables / getSubcontractorInvoicing run over a job's lines.
function payablesTradeTotals(lines) {
  const totals = {};
  lines.forEach((line) => addLineCost(totals, 'job1', line));
  applyTradeMinimums(totals);
  return totals.job1;
}

describe('M24/M17 hidden lines in subcontractor payables', () => {
  it('the quote trade-cost breakdown excludes the hidden line (passing check)', () => {
    expect(computeTradeCosts([visible, hidden], [], false).breakdown.Labour).toBe(1000);
  });

  it('the scope document sent to the subcontractor leaves the hidden line out (passing check)', () => {
    const html = buildTradeScopeHtml({ quote_number: 'TC-TEST-1', customer_name: 'Test Customer' }, [visible, hidden], 'Labour');
    expect(html).toContain('Test framing');
    expect(html).not.toContain('Test hidden extra');
  });

  // When this is fixed, change it.fails to it
  // (If the fix lands in the payables/invoicing entry.ts callers rather than in
  // addLineCost, update this test to call the fixed caller via the harness.)
  it.fails('KNOWN BUG M24: payables trade cost equals the quote trade cost / scope document (hidden line excluded)', () => {
    expect(payablesTradeTotals([visible, hidden]).Labour).toBe(computeTradeCosts([visible, hidden], [], false).breakdown.Labour);
  });

  it('pins today: payables count the hidden line — $1,000 visible + $400 hidden = $1,400', () => {
    expect(payablesTradeTotals([visible, hidden]).Labour).toBe(1400);
  });
});

describe('subcontractorTradeCost helpers (passing checks)', () => {
  it('addLineCost multiplies by quantity and adds the 25% management fee, tracking the fee separately', () => {
    const totals = {};
    const fees = {};
    addLineCost(totals, 'j', { quantity: 2, include_management_fee: true, scope_labour_prices: { Plumbing: 300, HVAC: -5, Labour: '100' } }, fees);
    expect(totals.j).toEqual({ Labour: 250, Plumbing: 750, Electrical: 0, HVAC: 0 });
    expect(fees.j).toEqual({ Labour: 50, Plumbing: 150, Electrical: 0, HVAC: 0 });
    addLineCost(totals, 'j', null);
    expect(totals.j.Labour).toBe(250);
  });

  it('trade minimum: $750 floor on Plumbing/Electrical/HVAC only, never on Labour or zero trades', () => {
    const t = { j: { Labour: 100, Plumbing: 200, Electrical: 0, HVAC: 900 } };
    applyTradeMinimums(t);
    expect(t.j).toEqual({ Labour: 100, Plumbing: TRADE_MINIMUM, Electrical: 0, HVAC: 900 });
    applyTradeMinimums(null);
    expect(emptyTradeTotals()).toEqual({ Labour: 0, Plumbing: 0, Electrical: 0, HVAC: 0 });
  });

  it('payables and quote breakdown agree when nothing is hidden (minimum + fee included)', () => {
    const lines = [
      { line_item_name: 'a', quantity: 1, scope_labour_prices: { Plumbing: 200 }, assigned_scopes: ['Plumbing'] },
      { line_item_name: 'b', quantity: 3, include_management_fee: true, scope_labour_prices: { Labour: 100 }, assigned_scopes: ['Labour'] },
    ];
    const pay = payablesTradeTotals(lines);
    const q = computeTradeCosts(lines, [], false).breakdown;
    expect(pay.Plumbing).toBe(q.Plumbing);
    expect(pay.Labour).toBe(q.Labour);
  });

  it('effectiveTotal: non-zero override wins, 0 override is ignored', () => {
    expect(effectiveTotal({ total: 100, manual_total_override: 80 })).toBe(80);
    expect(effectiveTotal({ total: 100, manual_total_override: 0 })).toBe(100);
    expect(effectiveTotal({ total: 100, manual_total_override: null })).toBe(100);
    expect(effectiveTotal(null)).toBe(0);
  });

  it('resolveRootJobId walks nested add-ons and survives cycles', () => {
    const p = { id: 'p' };
    const a = { id: 'a', parent_quote_id: 'p' };
    const b = { id: 'b', parent_quote_id: 'a' };
    const map = new Map([['p', p], ['a', a], ['b', b]]);
    expect(resolveRootJobId(b, map)).toBe('p');
    expect(resolveRootJobId({ id: 'o', parent_quote_id: 'missing' }, map)).toBe('o');
    const x = { id: 'x', parent_quote_id: 'y' };
    const y = { id: 'y', parent_quote_id: 'x' };
    expect(resolveRootJobId(x, new Map([['x', x], ['y', y]]))).toBe('y');
  });

  it('name normalisation', () => {
    expect(normalizeName('  Test   Sub  Co ')).toBe('Test Sub Co');
    expect(nameKey('Test SUB')).toBe('test sub');
    expect(normalizeName(null)).toBe('');
  });

  it('taxInfoForQuote basics (rates themselves are an owner decision — see taxRegions-M2-M3)', () => {
    expect(taxInfoForQuote({ region: 'Ontario', tax_rate: 13 })).toEqual({ rate: 13, label: 'HST' });
  });
});

test.todo('M24 needs harness: getSubcontractorPayables / getSubcontractorInvoicing entry.ts run addLineCost over every service + scope line without the hidden filter');
