import { describe, it, expect } from 'vitest';
import { reconcile, CONTRACT_VALUE_FIELDS } from '../base44/shared/contractLock.ts';

/**
 * Contract value lock — reconciliation (Phase 2 area 3, incremental).
 *
 * tests/contractLock.test.js covers the snapshot, drift, change-order and
 * correction paths. This file covers `reconcile` — the check that runs when a
 * contract is locked (and when existing sold/signed contracts are backfilled):
 * it compares the recorded sale values against the line items and the
 * subtotal+tax chain, flagging a mismatch for review instead of silently
 * replacing the agreed total with a recalculated one.
 *
 * recalculated_total is the pre-tax reconstruction (service lines + material +
 * management + condo + contingency + permit); mismatch_amount is
 * total - recalculated_total (i.e. the tax, when everything agrees).
 */

const baseQuote = {
  service_total: 5000,
  material_total: 2000,
  management_fee: 1250,
  condo_charge: 500,
  subtotal: 8750,
  tax_rate: 13,
  tax_amount: 1137.5,
  total: 9887.5,
};

const matchedServices = [
  { line_item_name: 'Demo', unit_price: 2000, quantity: 1, total_price: 2000, is_optional: false },
  { line_item_name: 'Tile', unit_price: 3000, quantity: 1, total_price: 3000, is_optional: false },
];

describe('reconcile — status', () => {
  it('reports matched when the line items and the subtotal+tax chain agree', () => {
    const r = reconcile(baseQuote, matchedServices, []);
    expect(r.status).toBe('matched');
    expect(r.recalculated_total).toBe(8750); // pre-tax reconstruction
    expect(r.mismatch_amount).toBe(1137.5); // total - recalculated = tax
  });

  it('reports not_checked when no scope is supplied and the chain is consistent', () => {
    const r = reconcile(baseQuote, [], []);
    expect(r.status).toBe('not_checked');
  });

  it('reports mismatch_review when the total does not equal subtotal + tax', () => {
    const drifted = { ...baseQuote, total: 10170, subtotal: 9000, tax_amount: 1000 }; // chain 10000 != 10170
    const r = reconcile(drifted, [], []);
    expect(r.status).toBe('mismatch_review');
    expect(r.notes).toContain('does not match subtotal + tax');
  });

  it('reports mismatch_review when the service lines now total differently from the recorded service total', () => {
    const services = [
      { line_item_name: 'Demo', unit_price: 2500, quantity: 1, total_price: 2500, is_optional: false },
      { line_item_name: 'Tile', unit_price: 3000, quantity: 1, total_price: 3000, is_optional: false },
    ];
    const r = reconcile(baseQuote, services, []);
    expect(r.status).toBe('mismatch_review');
    expect(r.notes).toContain('Service line items now total');
  });

  it('excludes optional service lines from the service sum', () => {
    const services = [
      ...matchedServices,
      { line_item_name: 'Optional sealant', unit_price: 500, quantity: 1, total_price: 500, is_optional: true },
    ];
    expect(reconcile(baseQuote, services, []).status).toBe('matched');
  });
});

describe('reconcile — recalculated total', () => {
  it('sums service + material + management + condo + contingency + permit', () => {
    const q = { ...baseQuote, contingency_amount: 200, permit_amount: 100 };
    const r = reconcile(q, matchedServices, []);
    expect(r.recalculated_total).toBe(5000 + 2000 + 1250 + 500 + 200 + 100);
  });
  it('uses a chain tolerance so rounding noise is not a mismatch', () => {
    const noisy = { ...baseQuote, total: 9887.49, tax_amount: 1137.49 }; // chain 9887.49 == total
    expect(reconcile(noisy, [], []).status).toBe('not_checked');
  });
});

describe('CONTRACT_VALUE_FIELDS', () => {
  it('lists exactly the agreed-value fields that are frozen', () => {
    expect(CONTRACT_VALUE_FIELDS).toEqual([
      'service_total', 'material_total', 'management_fee', 'condo_charge',
      'subtotal', 'tax_amount', 'total',
    ]);
  });
});