import { describe, it, expect } from 'vitest';
import {
  buildLockRecord,
  eligibleForLock,
  isContractLocked,
  pricedScopeChanged,
  frozenValuePatch,
  valueDrift,
  summarizeContractChanges,
  applyCorrection,
  lockFlags,
} from '../base44/shared/contractLock.ts';

/**
 * Regression tests for the contract value lock.
 *
 * They assert the one rule that matters: once a quotation is Sold or signed,
 * the agreed value never moves again — a pricing update, an edit, a status
 * change, a signing retry, an add-on, a credit or a payment calculation can
 * only ever read it.
 */

const AT = '2026-10-20T12:00:00.000Z';

const soldQuote = (over = {}) => ({
  id: 'q1',
  quote_number: 'TC-100',
  customer_name: 'Ellen Stewart',
  status: 'Sold',
  service_total: 5000,
  material_total: 2000,
  management_fee: 1250,
  condo_charge: 500,
  subtotal: 8750,
  tax_rate: 13,
  tax_amount: 1137.5,
  total: 9887.5,
  management_fee_enabled: true,
  materials_markup_pct: 55,
  condo_charge_enabled: true,
  ...over,
});

const services = [
  { line_item_name: 'Demolition', service_type: 'Labour', quantity: 1, unit_price: 2000, total_price: 2000 },
  { line_item_name: 'Tile install', service_type: 'Labour', quantity: 1, unit_price: 3000, total_price: 3000 },
];
const materials = [
  { material: 'Vanity', sku: 'VAN-1', quantity: 1, unit_price: 1000, material_allowance: 1000, source: 'Stock' },
];

describe('contract value lock — snapshot', () => {
  it('locks the agreed value, scope and settings at the moment of sale', () => {
    const lock = buildLockRecord({
      quote: soldQuote(),
      services,
      materials,
      lockedBy: 'jave@tricoastrenos.com',
      lockedTrigger: 'sold',
      now: AT,
    });

    expect(lock.original.total).toBe(9887.5);
    expect(lock.original.subtotal).toBe(8750);
    expect(lock.original.tax_amount).toBe(1137.5);
    expect(lock.settings.tax_rate).toBe(13);
    expect(lock.settings.materials_markup_pct).toBe(55);
    expect(lock.scope.service_lines).toHaveLength(2);
    expect(lock.scope.service_lines[1]).toMatchObject({ name: 'Tile install', unit_price: 3000, quantity: 1 });
    expect(lock.scope.material_lines[0]).toMatchObject({ material: 'Vanity', unit_price: 1000, material_allowance: 1000 });
    expect(lock.locked_trigger).toBe('sold');
    expect(lock.correction_count).toBe(0);
  });

  it('is created once — a later Sold/signed event never replaces the snapshot', () => {
    const quote = soldQuote();
    const lock = buildLockRecord({ quote, services, materials, lockedTrigger: 'sold', now: AT });
    const flags = lockFlags('lock1', 'sold', AT);
    const lockedQuote = { ...quote, ...flags };

    // second signature event / status change arrives
    expect(isContractLocked(lockedQuote)).toBe(true);
    expect(eligibleForLock(lockedQuote)).toMatchObject({ eligible: false, already_locked: true });
    // and the frozen block is unchanged
    expect(frozenValuePatch(lock).total).toBe(9887.5);
  });

  it('is not created for a quote that is neither sold nor signed', () => {
    expect(eligibleForLock(soldQuote({ status: 'Sent' })).eligible).toBe(false);
    expect(eligibleForLock(soldQuote({ status: 'Pending', customer_signature: 'data:image/png;base64,abc' })).eligible).toBe(true);
    expect(eligibleForLock(soldQuote({ status: 'New', signed_contract_url: 'https://x/y.pdf' })).trigger).toBe('signed');
  });
});

describe('contract value lock — pricing updates and edits', () => {
  const lock = buildLockRecord({ quote: soldQuote(), services, materials, lockedTrigger: 'sold', now: AT });

  it('flags a price/quantity/SKU change as value-changing', () => {
    const repriced = [{ ...services[0], unit_price: 2500, total_price: 2500 }, services[1]];
    expect(pricedScopeChanged(lock.scope, repriced, materials)).toBe(true);
    expect(pricedScopeChanged(lock.scope, services, [{ ...materials[0], unit_price: 1200, material_allowance: 1200 }])).toBe(true);
    expect(pricedScopeChanged(lock.scope, services.slice(0, 1), materials)).toBe(true);
  });

  it('allows wording edits and non-priced fields', () => {
    const reworded = [{ ...services[0], description: 'Demo of existing tile' }, { ...services[1], notes: '2 day scope' }];
    expect(pricedScopeChanged(lock.scope, reworded, materials)).toBe(false);
  });

  it('restores the locked value when something recalculated it', () => {
    const drifted = { ...soldQuote(), subtotal: 9000, tax_amount: 1170, total: 10170 };
    const drift = valueDrift(drifted, lock);
    expect(drift.drifted).toBe(true);
    expect(drift.changed_fields).toEqual(['subtotal', 'tax_amount', 'total']);
    expect(drift.patch).toEqual({
      service_total: 5000,
      material_total: 2000,
      management_fee: 1250,
      condo_charge: 500,
      subtotal: 8750,
      tax_amount: 1137.5,
      total: 9887.5,
    });
  });

  it('reports no drift for a quote that still carries the locked value', () => {
    expect(valueDrift(soldQuote(), lock).drifted).toBe(false);
  });
});

describe('contract value lock — status changes and signing retries', () => {
  it('keeps the snapshot through a reopen, a repeat sign and a payment status change', () => {
    const quote = soldQuote();
    const lock = buildLockRecord({ quote, services, materials, lockedTrigger: 'sold', now: AT });
    const flags = lockFlags('lock1', 'sold', AT);

    for (const status of ['Pending', 'Sent', 'Sold', 'Sold Paid in Full']) {
      const updated = { ...quote, ...flags, status };
      expect(eligibleForLock(updated).eligible).toBe(false);
      expect(valueDrift(updated, lock).drifted).toBe(false);
      expect(frozenValuePatch(lock).total).toBe(9887.5);
    }
  });
});

describe('contract value lock — change orders, add-ons and credits', () => {
  const original = 9887.5;

  it('adds sold add-ons as approved changes without touching the original', () => {
    const changes = summarizeContractChanges([
      { id: 'a1', quote_number: 'TC-100-AFS', status: 'Sold', total: 1200, renovation_type: 'AFS Add-on' },
      { id: 'a2', quote_number: 'TC-100-CR', status: 'Sold', total: -300, renovation_type: 'AFS Add-on' },
      { id: 'a3', quote_number: 'TC-100-DRAFT', status: 'Pending', total: 5000 },
    ], original);

    expect(changes.approved_changes_amount).toBe(1200);
    expect(changes.credits_amount).toBe(300);
    expect(changes.revised_value).toBe(original + 1200 - 300);
    expect(changes.change_orders).toHaveLength(2); // the pending draft is not approved
    expect(frozenValuePatch({ original: { total: original } }).total).toBe(original);
  });

  it('ignores cancelled/merged/deleted child contracts', () => {
    const changes = summarizeContractChanges([
      { id: 'b1', status: 'Cancelled', total: 900 },
      { id: 'b2', status: 'Merged', total: 900 },
      { id: 'b3', status: 'Sold', total: 400, is_deleted: true },
    ], original);
    expect(changes.approved_changes_amount).toBe(0);
    expect(changes.revised_value).toBe(original);
  });
});

describe('contract value lock — payment calculations', () => {
  it('payment milestones keep reading the frozen total', () => {
    const quote = soldQuote();
    const lock = buildLockRecord({ quote, services, materials, lockedTrigger: 'sold', now: AT });

    // Someone rewrites the quote's stored totals from today's line items.
    const rewritten = { ...quote, total: 12000, subtotal: 11000, tax_amount: 1000 };
    const { patch } = valueDrift(rewritten, lock);
    const effective = { ...rewritten, ...patch }; // what enforcement restores

    const milestones = [0.4, 0.4, 0.2].map((p) => Math.round(effective.total * p * 100) / 100);
    expect(milestones).toEqual([3955, 3955, 1977.5]);
    expect(milestones.reduce((a, b) => a + b, 0)).toBeCloseTo(effective.total, 2);
  });
});

describe('contract value lock — authorized correction', () => {
  it('records old/new values, the user, the timestamp and the reason', () => {
    const lock = buildLockRecord({ quote: soldQuote(), services, materials, lockedTrigger: 'sold', now: AT });
    const corrected = applyCorrection(lock, {
      by: 'jave@tricoastrenos.com',
      byName: 'Jave',
      reason: 'Signed document shows the condo credit was applied post-signature',
      values: { total: 9387.5, tax_amount: 637.5, subtotal: 8750 },
      now: '2026-10-21T09:30:00.000Z',
    });

    expect(corrected.original.total).toBe(9387.5);
    expect(corrected.correction_count).toBe(1);
    const entry = corrected.corrections[0];
    expect(entry.by).toBe('jave@tricoastrenos.com');
    expect(entry.at).toBe('2026-10-21T09:30:00.000Z');
    expect(entry.reason).toContain('condo credit');
    expect(entry.old_values.total).toBe(9887.5);
    expect(entry.new_values.total).toBe(9387.5);
  });

  it('clears a review flag once an admin has confirmed the value', () => {
    const lock = { ...buildLockRecord({ quote: soldQuote(), services, materials, lockedTrigger: 'sold', now: AT }), reconciliation_status: 'mismatch_review' };
    const corrected = applyCorrection(lock, { by: 'admin@x.com', reason: 'Verified against the signed contract', values: { total: 9887.5 }, now: AT });
    expect(corrected.reconciliation_status).toBe('matched');
  });
});