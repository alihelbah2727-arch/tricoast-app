/**
 * Findings covered: M31 (contract-lock reconciliation compares pre-tax to
 * tax-included).
 *
 * Plain English: when a sold contract is locked, reconcile() rebuilds the
 * value from the line items and reports `mismatch_amount = total -
 * recalculated_total`. But recalculated_total is PRE-tax while total INCLUDES
 * tax, so a contract where every figure agrees still reports a "mismatch" equal
 * to the tax ($1,137.50 on the example below). The existing test
 * (tests/contractLockReconciliation.test.js) enshrines this. A matched lock
 * reporting a non-zero mismatch is unambiguously wrong -> KNOWN BUG. The
 * reconstruction also adds management_fee, which calculateQuoteTotals does NOT
 * put in the subtotal, so a quote saved by the app itself carries a management
 * fee that reconcile adds on top — pinned below.
 */
import { describe, it, expect } from 'vitest';
import { reconcile, money } from '../../base44/shared/contractLock.ts';
import { calculateQuoteTotals } from '@/lib/quoteUtils';

const baseQuote = {
  service_total: 5000, material_total: 2000, management_fee: 1250, condo_charge: 500,
  subtotal: 8750, tax_rate: 13, tax_amount: 1137.5, total: 9887.5,
};
const services = [
  { line_item_name: 'Test Demo', total_price: 2000, quantity: 1, is_optional: false },
  { line_item_name: 'Test Tile', total_price: 3000, quantity: 1, is_optional: false },
];

describe('M31 reconcile mismatch_amount', () => {
  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M31: a matched lock reports mismatch_amount 0', () => {
    const r = reconcile(baseQuote, services, []);
    expect(r.status).toBe('matched');
    expect(r.mismatch_amount).toBe(0);
  });

  it('pins today: matched, but mismatch_amount equals the tax (1,137.50)', () => {
    const r = reconcile(baseQuote, services, []);
    expect(r).toMatchObject({ status: 'matched', recalculated_total: 8750, mismatch_amount: 1137.5 });
  });

  it('falls back to unit_price × quantity when total_price is missing; money() rounds to the cent', () => {
    const r = reconcile({ ...baseQuote, service_total: 5000 }, [{ unit_price: 2500, quantity: 2 }], []);
    expect(r.status).toBe('matched');
    expect(money(1234.567)).toBe(1234.57);
    expect(money(null)).toBe(0);
  });
});

describe('M31 reconcile vs the app’s own quote maths', () => {
  // A quote saved by the app: calculateQuoteTotals reports a management fee
  // but does NOT include it in the subtotal.
  const scope = [{ include_management_fee: true, scope_labour_prices: { Labour: 1000 } }];
  const t = calculateQuoteTotals([{ total_price: 5000 }], [], false, 0, 13, false, scope);

  it('calculateQuoteTotals: management fee 250 is reported but not in the 5,000 subtotal', () => {
    expect(t.managementFee).toBe(250);
    expect(t.subtotal).toBe(5000);
  });

  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M31: reconcile rebuilds the same pre-tax subtotal the app saved', () => {
    const saved = { service_total: t.serviceTotal, material_total: t.materialTotal, management_fee: t.managementFee, subtotal: t.subtotal, tax_amount: t.taxAmount, total: t.total };
    expect(reconcile(saved, [{ total_price: 5000 }], []).recalculated_total).toBe(saved.subtotal);
  });

  it('pins today: reconcile adds the management fee -> 5,250', () => {
    const saved = { service_total: t.serviceTotal, material_total: t.materialTotal, management_fee: t.managementFee, subtotal: t.subtotal, tax_amount: t.taxAmount, total: t.total };
    expect(reconcile(saved, [{ total_price: 5000 }], []).recalculated_total).toBe(5250);
  });
});
