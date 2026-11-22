/**
 * Findings covered: M20, M35 (several commission calculators disagree), M21
 * (AFS / add-on commission roll-up and the KPI fold).
 *
 * Plain English: commission is computed in at least four places —
 * quoteUtils.getCommission (whole-quote rule), quoteUtils.getCommissionForQuote
 * (line-item split), base44/shared/commissionCalc.computeQuoteCommission (the
 * backend "single source of truth") and commissionRollup.resolveOwnCommission
 * (commission screens). They give different answers for the same job: a $0
 * Tub-to-Shower job earns $250 from getCommission but $0 from the backend; a
 * Tub-to-Shower job whose line items are not passed earns $250 vs $450.
 * (The review's "Finance-set rate" disagreement (M35) did NOT reproduce in the
 * pure modules: the backend callers pass commission_percent in as the rate and
 * then agree with the rollup — pinned as a passing check.) That the copies should agree is unambiguous (KNOWN BUG); which
 * figure is right is an owner decision (CURRENT BEHAVIOUR).
 *
 * M21: commissionRollup.js's header says an add-on "earns its own commission
 * and is paid on its own row", while tests/commissionRollup.test.js expects the
 * parent row to carry parent + add-on commission. The code does neither: the
 * add-on row reports 0 and the parent reports only its own commission, so the
 * add-on's commission is reported nowhere. Losing money is unambiguous
 * (KNOWN BUG); where it should be shown is an owner decision. The KPI fold
 * (kpiDefinitions.foldAfsAddOnsIntoParents) adds add-on subtotal/total to the
 * parent but drops the add-on's stored commission_amount.
 */
import { describe, it, expect } from 'vitest';
import { getCommission, getCommissionForQuote, tubToShowerFlatAmount, tubToShowerEligibleBase as t2sBaseBrowser, adjustedUnitPrice, TUB_TO_SHOWER_RENO_TYPE } from '@/lib/quoteUtils';
import { computeQuoteCommission, tubToShowerEligibleBase as t2sBaseServer } from '../../base44/shared/commissionCalc.ts';
import { buildCommissionRollup, resolveOwnCommission, resolveAddOnCommission } from '@/lib/commissionRollup';
import { foldAfsAddOnsIntoParents } from '@/lib/kpiDefinitions';

const T2S = TUB_TO_SHOWER_RENO_TYPE;

describe('M20 commission copies agree', () => {
  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M20: a $0 Tub-to-Shower job earns the same commission from getCommission and computeQuoteCommission', () => {
    const quote = { renovation_type: T2S, subtotal: 0, total: 0 };
    const front = getCommission(0, [], null, 0, 0, T2S).amount;
    const back = computeQuoteCommission(quote, [], []).amount;
    expect(front).toBe(back);
  });

  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M20: a $5,000 Tub-to-Shower job earns the same commission whether or not line items are supplied', () => {
    const quote = { renovation_type: T2S, subtotal: 5000, total: 5650 };
    const whole = getCommission(5650, [], null, 5000, 0, T2S).amount;
    const backendNoLines = computeQuoteCommission(quote, [], []).amount;
    expect(backendNoLines).toBe(whole);
  });

  it('M35 checked: a Finance-set commission_percent agrees between rollup and backend when passed the way the backend callers pass it (as salesRepRate)', () => {
    // populateCommissionOnVerification / updateFinancialFields / backfillSoldCommissions
    // pass quote.commission_percent into computeQuoteCommission as salesRepRate.
    const plain = { id: 'j1', renovation_type: '3PC Bathroom', subtotal: 10000, commission_percent: 12 };
    expect(computeQuoteCommission(plain, [{ total_price: 10000 }], [], [], plain.commission_percent).amount).toBe(resolveOwnCommission(plain));
    const t2sSmall = { id: 'j2', renovation_type: T2S, subtotal: 5000, commission_percent: 12 };
    expect(computeQuoteCommission(t2sSmall, [{ total_price: 5000 }], [], [], 12).amount).toBe(resolveOwnCommission(t2sSmall));
    const t2sBig = { id: 'j3', renovation_type: T2S, subtotal: 12000, commission_percent: 12 };
    expect(computeQuoteCommission(t2sBig, [{ total_price: 12000 }], [], [], 12).amount).toBe(resolveOwnCommission(t2sBig));
  });

  it('getCommissionForQuote (browser) and computeQuoteCommission (backend) agree across a matrix (passing check)', () => {
    const slabs = [
      { min_total: 0, max_total: 9999.99, rate: 8 },
      { min_total: 10000, max_total: 1e9, rate: 10 },
    ];
    const cases = [
      [{ renovation_type: T2S, subtotal: 5000 }, [{ total_price: 5000 }], []],
      [{ renovation_type: T2S, subtotal: 12000 }, [{ total_price: 12000 }], []],
      [{ renovation_type: '3PC Bathroom', subtotal: 20000 }, [{ total_price: 15000, source_renovation_type: T2S }, { total_price: 5000 }], []],
      [{ renovation_type: '3PC Bathroom', subtotal: 3000 }, [{ total_price: 1000, source_renovation_type: T2S }, { total_price: 2000 }], [{ material: 'm', unit_price: -100, quantity: 1 }]],
      [{ renovation_type: T2S, subtotal: 0 }, [], []],
      [{ renovation_type: 'Tile Install', total: 4000 }, [], [{ material: 'm', unit_price: 1000, quantity: 2 }]],
    ];
    for (const [q, s, m] of cases) {
      for (const sl of [[], slabs]) {
        for (const rate of [null, 0, 11]) {
          const a = getCommissionForQuote(q, s, m, sl, rate);
          const b = computeQuoteCommission(q, s, m, sl, rate);
          expect(a.amount, JSON.stringify([q, sl.length, rate])).toBeCloseTo(b.amount, 6);
          expect(a.slab).toBe(b.slab);
        }
      }
      expect(t2sBaseBrowser(q, s, m)).toBeCloseTo(t2sBaseServer(q, s, m), 6);
    }
  });
});

describe('CURRENT BEHAVIOUR — pending owner decision: which commission is right for Tub-to-Shower / Finance-set rates?', () => {
  it('$0 Tub-to-Shower job: getCommission $250, getCommissionForQuote $0, backend $0, rollup $0', () => {
    expect(getCommission(0, [], null, 0, 0, T2S)).toEqual({ slab: 'Flat $250', amount: 250 });
    expect(getCommissionForQuote({ renovation_type: T2S, subtotal: 0 }, [], []).amount).toBe(0);
    expect(computeQuoteCommission({ renovation_type: T2S, subtotal: 0 }, [], [])).toEqual({ slab: '', amount: 0, percent: null });
    expect(resolveOwnCommission({ id: 't', renovation_type: T2S, subtotal: 0 })).toBe(0);
  });

  it('$5,000 Tub-to-Shower job with no line items: whole-quote $250, backend 9% = $450', () => {
    expect(getCommission(5650, [], null, 5000, 0, T2S).amount).toBe(250);
    expect(computeQuoteCommission({ renovation_type: T2S, subtotal: 5000 }, [], []).amount).toBe(450);
    expect(resolveOwnCommission({ id: 't', renovation_type: T2S, subtotal: 5000 })).toBe(250);
  });

  it('Tub-to-Shower under $9,000 ignores the rep custom rate everywhere', () => {
    expect(getCommission(5000, [], 15, 5000, 0, T2S).amount).toBe(250);
    expect(computeQuoteCommission({ renovation_type: T2S, subtotal: 5000 }, [{ total_price: 5000 }], [], [], 15).amount).toBe(250);
  });

  it('computeQuoteCommission reads no rate off the quote: commission_percent only counts if the caller passes it', () => {
    const quote = { id: 'j1', renovation_type: '3PC Bathroom', subtotal: 10000, commission_percent: 12 };
    expect(resolveOwnCommission(quote)).toBe(1200);
    expect(computeQuoteCommission(quote, [{ total_price: 10000 }], []).amount).toBe(900);
  });

  it('slab gap: amount falls back to hard-coded 9% but backend percent is null', () => {
    const gap = [{ min_total: 0, max_total: 5000, rate: 8 }, { min_total: 10000, max_total: 1e9, rate: 10 }];
    expect(getCommission(7000, gap, null, 7000).amount).toBeCloseTo(630, 6);
    const r = computeQuoteCommission({ renovation_type: 'Powder Room', subtotal: 7000 }, [{ total_price: 7000 }], [], gap);
    expect(r.amount).toBe(630);
    expect(r.slab).toBe('9%');
    expect(r.percent).toBeNull();
  });

  it('hard-coded fallback slabs by pre-tax base', () => {
    expect(getCommission(0, [], null, 1100001).slab).toBe('10%');
    expect(getCommission(0, [], null, 1500001).slab).toBe('10.5%');
    expect(getCommission(0, [], null, 2000001).slab).toBe('11%');
    expect(getCommission(1000).amount).toBeCloseTo(90, 6); // no subtotal -> total
    expect(getCommission(0, [], null, -500).amount).toBe(0);
  });

  it('tubToShowerFlatAmount / adjustedUnitPrice helpers', () => {
    expect(tubToShowerFlatAmount(10000, 8999, T2S)).toBe(250);
    expect(tubToShowerFlatAmount(10000, 9000, T2S)).toBeNull();
    expect(tubToShowerFlatAmount(8000, null, T2S)).toBe(250);
    expect(tubToShowerFlatAmount(100, 100, 'Powder Room')).toBeNull();
    expect(adjustedUnitPrice(100, 10, 'Powder Room')).toBeCloseTo(110, 6);
    expect(adjustedUnitPrice(100, 10, T2S)).toBe(100);
    expect(adjustedUnitPrice(100, 0, 'Powder Room')).toBe(100);
  });
});

describe('M21 add-on commission roll-up', () => {
  const job = (over = {}) => ({ id: 'p1', status: 'Sold', subtotal: 1000, ...over });
  const addon = (over = {}) => ({ id: 'a1', parent_quote_id: 'p1', renovation_type: 'AFS Add-on', subtotal: 500, ...over });

  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M21: the add-on commission is reported on some row (rows sum to 90 + 45 = 135)', () => {
    const rows = [job(), addon()];
    const rollup = buildCommissionRollup(rows);
    expect(rows.reduce((s, q) => s + rollup.amountFor(q), 0)).toBe(135);
  });

  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M21: folding an AFS add-on into its parent keeps the add-on stored commission', () => {
    const parent = job({ total: 1130, commission_amount: 90 });
    const child = addon({ status: 'Sold', total: 565, commission_amount: 45 });
    const [folded] = foldAfsAddOnsIntoParents([parent, child]);
    expect(resolveOwnCommission(folded)).toBe(135);
  });

  it('fold without stored commission: fallback rate on the summed subtotal includes the add-on (passing check)', () => {
    const [folded] = foldAfsAddOnsIntoParents([job({ total: 1130 }), addon({ total: 565 })]);
    expect(folded).toMatchObject({ id: 'p1', subtotal: 1500, total: 1695, afs_addon_count: 1 });
    expect(resolveOwnCommission(folded)).toBe(135);
  });
});

describe('CURRENT BEHAVIOUR — pending owner decision: is add-on commission paid on the parent row or on its own row?', () => {
  const job = (over = {}) => ({ id: 'p1', status: 'Sold', subtotal: 1000, ...over });
  const addon = (over = {}) => ({ id: 'a1', parent_quote_id: 'p1', renovation_type: 'AFS Add-on', subtotal: 500, ...over });

  it('parent row reports only its own 90; add-on row reports 0; the 45 is only visible via addOnAmountFor', () => {
    const rollup = buildCommissionRollup([job(), addon()]);
    expect(rollup.amountFor(job())).toBe(90);
    expect(rollup.amountFor(addon())).toBe(0);
    expect(rollup.addOnAmountFor('p1')).toBe(45);
    expect(rollup.addOnCountFor('p1')).toBe(1);
    expect(rollup.isRolledChild('a1')).toBe(true);
  });

  it('add-on uses its own rate / stored amount, else the parent rate, else 9%', () => {
    expect(resolveAddOnCommission(addon({ commission_amount: 75 }), job())).toBe(75);
    expect(resolveAddOnCommission(addon({ commission_percent: 20 }), job())).toBe(100);
    expect(resolveAddOnCommission(addon(), job({ commission_percent: 10 }))).toBe(50);
    expect(resolveAddOnCommission(addon({ subtotal: 0 }), job())).toBe(0);
  });

  it('fold drops the add-on stored commission: parent keeps its own 90', () => {
    const [folded] = foldAfsAddOnsIntoParents([job({ commission_amount: 90 }), addon({ commission_amount: 45 })]);
    expect(folded.commission_amount).toBe(90);
    expect(folded.subtotal).toBe(1500);
  });

  it('nested add-on resolves to the root job; orphan add-on keeps its own commission', () => {
    const nested = { id: 'a2', parent_quote_id: 'a1', renovation_type: 'AFS Add-on', subtotal: 200 };
    const r = buildCommissionRollup([job(), addon(), nested]);
    expect(r.parentIdOf.a2).toBe('p1');
    expect(r.addOnAmountFor('p1')).toBe(63);
    const orphan = addon({ id: 'o1', parent_quote_id: 'missing', subtotal: 300 });
    expect(buildCommissionRollup([orphan]).amountFor(orphan)).toBe(27);
  });
});
