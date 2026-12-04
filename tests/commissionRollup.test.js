import { describe, it, expect } from 'vitest';
import { buildCommissionRollup, isAddOnQuote, resolveOwnCommission } from '@/lib/commissionRollup';

/**
 * Commission on AFS / add-on contracts.
 *
 * Commission is paid on the sold contract only, so an add-on never adds to the
 * job's commission: the add-on is paid on its own row in Commissions Payable.
 * The roll-up still reports every add-on beside its job (count and amount) and
 * gives the add-on row no commission here, so a change order's money is neither
 * double-counted on the job nor dropped from the totals.
 */

const job = (over = {}) => ({ id: 'p1', status: 'Sold', subtotal: 1000, ...over });
const addon = (over = {}) => ({ id: 'a1', parent_quote_id: 'p1', renovation_type: 'AFS Add-on', subtotal: 500, ...over });

describe('a job’s own commission', () => {
  it('uses the amount Finance stored when there is one', () => {
    expect(resolveOwnCommission(job({ commission_amount: 123.45 }))).toBe(123.45);
  });

  it('falls back to the commission rate on the pre-tax subtotal', () => {
    expect(resolveOwnCommission(job({ subtotal: 1000 }))).toBe(90); // default 9%
    expect(resolveOwnCommission(job({ subtotal: 1000, commission_percent: 10 }))).toBe(100);
  });

  it('uses the total when the subtotal is missing', () => {
    expect(resolveOwnCommission({ id: 'x', total: 2000 })).toBe(180);
  });

  it('applies the Tub-to-Shower flat floor under $9,000', () => {
    expect(resolveOwnCommission({ id: 't', renovation_type: 'Tub to Shower Conversion', subtotal: 8000 })).toBe(250);
    expect(resolveOwnCommission({ id: 't', renovation_type: 'Tub to Shower Conversion', subtotal: 12000 })).toBe(1080);
  });

  it('is zero for a job with no money and for a missing record', () => {
    expect(resolveOwnCommission({ id: 'z', subtotal: 0 })).toBe(0);
    expect(resolveOwnCommission(null)).toBe(0);
  });
});

describe('reporting add-on commission beside the parent job', () => {
  it('leaves the job’s own commission alone and reports the change order beside it', () => {
    const rollup = buildCommissionRollup([job(), addon()]);
    // The job is paid on its sold contract; the change order is paid on its own row.
    expect(rollup.amountFor(job())).toBe(90);
    expect(rollup.amountFor(addon())).toBe(0);
    expect(rollup.isRolledChild('a1')).toBe(true);
    expect(rollup.isRolledChild('p1')).toBe(false);
    expect(rollup.parentIdOf.a1).toBe('p1');
    expect(rollup.addOnCountFor('p1')).toBe(1);
    expect(rollup.addOnAmountFor('p1')).toBe(45);
  });

  it('uses an add-on’s own rate or stored amount when Finance set one', () => {
    const withRate = buildCommissionRollup([job(), addon({ commission_percent: 20 })]);
    expect(withRate.addOnAmountFor('p1')).toBe(100); // 500 at the add-on's own 20%
    expect(withRate.amountFor(job())).toBe(90);

    const withStored = buildCommissionRollup([job(), addon({ commission_amount: 75 })]);
    expect(withStored.addOnAmountFor('p1')).toBe(75);
    expect(withStored.amountFor(job())).toBe(90);
  });

  it('resolves a nested add-on up to the root job', () => {
    const nested = { id: 'a2', parent_quote_id: 'a1', renovation_type: 'AFS Add-on', subtotal: 200 };
    const rollup = buildCommissionRollup([job(), addon(), nested]);
    expect(rollup.parentIdOf.a2).toBe('p1');
    expect(rollup.addOnCountFor('p1')).toBe(2);
    expect(rollup.addOnAmountFor('p1')).toBe(63); // 45 + 18, paid on the add-on rows
    expect(rollup.amountFor(job())).toBe(90);
    expect(rollup.amountFor(nested)).toBe(0);
  });

  it('leaves an add-on standing when its parent is not loaded', () => {
    const orphan = addon({ id: 'o1', parent_quote_id: 'missing', subtotal: 300 });
    const rollup = buildCommissionRollup([orphan]);
    expect(rollup.isRolledChild('o1')).toBe(false);
    expect(rollup.amountFor(orphan)).toBe(27);
  });

  it('never treats a plain job as an add-on', () => {
    expect(isAddOnQuote(job())).toBe(false);
    expect(isAddOnQuote(addon())).toBe(true);
    expect(isAddOnQuote({ id: 'c1', parent_quote_id: 'p1', service_total: -100 })).toBe(true);
    expect(isAddOnQuote(null)).toBe(false);
  });

  it('handles an empty set without throwing', () => {
    const rollup = buildCommissionRollup([]);
    expect(rollup.amountFor(job())).toBe(90);
    expect(rollup.addOnCountFor('p1')).toBe(0);
    expect(buildCommissionRollup().addOnCountFor('p1')).toBe(0);
  });
});