/**
 * Findings covered: M30 (stored tax 0 replaced by computed tax), M29 / M6
 * (optional materials leak into contract totals and per-renovation section
 * totals), M12 (40/40/20 payment split rounding), and the `tax_rate || 13`
 * fallbacks in importable document builders.
 *
 * Plain English: the standard contract reads `quote.tax_amount || computedTax`,
 * so a quote whose stored tax is genuinely $0 prints a computed 13% tax line
 * while still printing the stored total — "SUB TOTAL $10,000 + HST $1,300 =
 * TOTAL $10,000". When stored totals are missing it rebuilds the subtotal from
 * the lines, but includes optional materials and skips the 55% material markup
 * the real quote maths applies. The per-renovation totals block is fed every
 * material, optional ones included, which skews how the subtotal is split
 * between renovations. Each 40/40/20 payment is rounded separately, so the
 * three printed payments can add to a cent more than the printed total. The
 * scope-of-work documents always say "HST" (even for Alberta, which has only
 * GST) and print 13% when the stored rate is 0. All of these are
 * maths/label consistency bugs -> KNOWN BUG it.fails.
 */
import { describe, it, expect, test } from 'vitest';
import { buildContractHTML, buildAlbertaContractHTML, buildBCContractHTML } from '@/lib/contractUtils';
import { buildContractHTML as buildContractServer } from '../../base44/shared/contractBuilders.ts';
import { buildQuebecContractHTML } from '@/lib/quebecContract';
import { buildTileInstallContractHTML } from '@/lib/tileInstallContract';
import { calculateQuoteTotals } from '@/lib/quoteUtils';
import { renovationTotals } from '@/lib/quoteSectionTotals';
import { buildScopeOfWorkHtml } from '@/lib/scopeOfWorkHtml';
import { buildScopeHtml, buildSummaryHtml } from '../../base44/shared/soldQuoteDocuments.ts';
import {
  testQuote, testService, testMaterial, scrapeStandardContract, scrapeAlbertaPayments,
  scrapeQuebecPayments, round2,
} from './fixtures.js';

const sum = (a) => round2(a.reduce((x, y) => x + y, 0));

describe('M30 stored tax of 0 is replaced by a computed tax', () => {
  const zeroTaxQuote = () => testQuote({ subtotal: 10000, tax_rate: 13, tax_amount: 0, total: 10000 });

  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M30: printed SUB TOTAL + tax equals printed TOTAL (browser)', () => {
    const c = scrapeStandardContract(buildContractHTML(zeroTaxQuote(), [testService()], []));
    expect(round2(c.subtotal + c.tax)).toBe(c.total);
  });

  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M30: printed SUB TOTAL + tax equals printed TOTAL (server)', () => {
    const c = scrapeStandardContract(buildContractServer(zeroTaxQuote(), [testService()], []));
    expect(round2(c.subtotal + c.tax)).toBe(c.total);
  });

  it('pins today: SUB TOTAL 10,000 / HST 1,300 / TOTAL 10,000', () => {
    const c = scrapeStandardContract(buildContractHTML(zeroTaxQuote(), [testService()], []));
    expect(c).toMatchObject({ subtotal: 10000, taxLabel: 'HST', tax: 1300, total: 10000 });
  });

  it('a consistent stored quote prints its own figures (passing check)', () => {
    const c = scrapeStandardContract(buildContractHTML(testQuote(), [testService()], []));
    expect(c).toMatchObject({ subtotal: 10000, tax: 1300, total: 11300 });
  });

  it('`tax_rate ?? 13` in the contract fallback: null rate -> 13%, explicit 0 -> 0%', () => {
    const noStored = { subtotal: 0, tax_amount: 0, total: 0 };
    const nullRate = scrapeStandardContract(buildContractHTML(testQuote({ ...noStored, tax_rate: null }), [testService({ total_price: 1000 })], []));
    expect(nullRate).toMatchObject({ subtotal: 1000, tax: 130, total: 1130 });
    const zeroRate = scrapeStandardContract(buildContractHTML(testQuote({ ...noStored, tax_rate: 0 }), [testService({ total_price: 1000 })], []));
    expect(zeroRate).toMatchObject({ subtotal: 1000, tax: 0, total: 1000 });
  });

  it('fallback condo charge: stored condo_charge wins, else 10% of services', () => {
    const noStored = { subtotal: 0, tax_amount: 0, total: 0, tax_rate: 0, condo_charge_enabled: true };
    expect(scrapeStandardContract(buildContractHTML(testQuote(noStored), [testService({ total_price: 1000 })], [])).subtotal).toBe(1100);
    expect(scrapeStandardContract(buildContractHTML(testQuote({ ...noStored, condo_charge: 50 }), [testService({ total_price: 1000 })], [])).subtotal).toBe(1050);
  });
});

describe('M29 contract fallback subtotal vs the real quote maths', () => {
  const noStored = { subtotal: 0, tax_rate: 0, tax_amount: 0, total: 0 };

  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M29: optional materials are excluded from the contract fallback subtotal', () => {
    const services = [testService({ total_price: 1000 })];
    const materials = [testMaterial({ material: 'Optional Test Vanity', unit_price: 500, is_optional: true })];
    const expected = calculateQuoteTotals(services, materials, false, 0, 0, false, []).subtotal;
    expect(expected).toBe(1000);
    expect(scrapeStandardContract(buildContractHTML(testQuote(noStored), services, materials)).subtotal).toBe(expected);
  });

  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M29: contract fallback subtotal applies the same 55% material markup as calculateQuoteTotals', () => {
    const services = [testService({ total_price: 1000 })];
    const materials = [testMaterial({ unit_price: 1000 })];
    const expected = calculateQuoteTotals(services, materials, false, 0, 0, false, []).subtotal;
    expect(expected).toBe(2550);
    expect(scrapeStandardContract(buildContractHTML(testQuote(noStored), services, materials)).subtotal).toBe(expected);
  });

  it('pins today: optional $500 material is added, no markup -> 1,500 / 2,000', () => {
    const services = [testService({ total_price: 1000 })];
    expect(scrapeStandardContract(buildContractHTML(testQuote(noStored), services,
      [testMaterial({ unit_price: 500, is_optional: true })])).subtotal).toBe(1500);
    expect(scrapeStandardContract(buildContractHTML(testQuote(noStored), services,
      [testMaterial({ unit_price: 1000 })])).subtotal).toBe(2000);
  });
});

describe('M6 per-renovation section totals and optional materials', () => {
  // Two renovations, $1,000 of services each; the second also has an OPTIONAL
  // $2,000 material. The quote's real subtotal is $2,000, split 1,000 / 1,000.
  const services = [
    testService({ line_item_name: 'Bath demo', total_price: 1000, section_id: 's1', section_name: 'Main Bath' }),
    testService({ line_item_name: 'Kitchen demo', total_price: 1000, section_id: 's2', section_name: 'Kitchen' }),
  ];
  const materials = [
    testMaterial({ material: 'Optional Test Island', unit_price: 2000, is_optional: true, section_id: 's2', section_name: 'Kitchen' }),
  ];
  const quote = testQuote({ subtotal: 2000, tax_amount: 260, total: 2260 });

  const sectionRows = (html) => [...html.matchAll(/<span style="color:#555;">([^<]+)<\/span><span style="font-weight:700;">([^<]+)<\/span>/g)]
    .map((m) => [m[1], Number(m[2].replace(/[^\d.-]/g, ''))]);

  it('renovationTotals itself splits correctly when given only billable lines (passing check)', () => {
    const rows = renovationTotals({ services, materials: [], quote });
    expect(rows.map((r) => [r.label, r.total])).toEqual([['Main Bath', 1000], ['Kitchen', 1000]]);
  });

  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M6: an optional material does not shift the contract section totals (browser)', () => {
    expect(sectionRows(buildContractHTML(quote, services, materials))).toEqual([['Main Bath', 1000], ['Kitchen', 1000]]);
  });

  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M6: an optional material does not shift the contract section totals (server)', () => {
    expect(sectionRows(buildContractServer(quote, services, materials))).toEqual([['Main Bath', 1000], ['Kitchen', 1000]]);
  });

  it('pins today: the optional $2,000 (x1.55) pulls the split to 392.16 / 1,607.84 — still summing to the subtotal', () => {
    const rows = sectionRows(buildContractHTML(quote, services, materials));
    expect(rows).toEqual([['Main Bath', 392.16], ['Kitchen', 1607.84]]);
    expect(sum(rows.map((r) => r[1]))).toBe(2000);
  });

  it('tile contract feeds optional materials into the section split too', () => {
    const html = buildTileInstallContractHTML(testQuote({ ...quote, renovation_type: 'Tile Install' }), services, materials);
    // Same leak on the tile contract: the optional material still moves the split away from 1,000 / 1,000.
    const rows = sectionRows(html);
    expect(rows.map((r) => r[0])).toEqual(['Main Bath', 'Kitchen']);
    expect(rows[0][1]).not.toBe(1000);
  });
});

describe('M12 40/40/20 split: each payment rounded separately', () => {
  const total = 10000.04; // 4000.016 / 4000.016 / 2000.008
  const q = () => testQuote({ subtotal: 8849.59, tax_amount: 1150.45, total });

  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M12: standard contract payments add up to TOTAL PAYABLE', () => {
    const c = scrapeStandardContract(buildContractHTML(q(), [testService()], []));
    expect(sum(c.payments)).toBe(c.totalPayable);
  });

  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M12: Alberta contract payments add up to the total', () => {
    expect(sum(scrapeAlbertaPayments(buildAlbertaContractHTML(q(), [testService()], [])))).toBe(total);
  });

  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M12: Quebec contract payments add up to the total', () => {
    expect(sum(scrapeQuebecPayments(buildQuebecContractHTML(q(), [testService()], [])))).toBe(total);
  });

  it('pins today: 4,000.02 + 4,000.02 + 2,000.01 = 10,000.05 against a 10,000.04 total', () => {
    const c = scrapeStandardContract(buildContractHTML(q(), [testService()], []));
    expect(c.payments).toEqual([4000.02, 4000.02, 2000.01]);
    expect(c.totalPayable).toBe(10000.04);
  });

  it('a total that splits evenly adds up (passing check)', () => {
    const c = scrapeStandardContract(buildContractHTML(testQuote(), [testService()], []));
    expect(sum(c.payments)).toBe(c.totalPayable);
  });

  it('BC contract: derives PST so GST + PST equals the stored tax', () => {
    const html = buildBCContractHTML(testQuote({ region: 'British Columbia', subtotal: 10000, tax_amount: 1200, total: 11200 }), [testService()], []);
    expect(html).toContain('<td class="lbl">GST</td><td>500.00</td><td class="lbl">PST</td><td>700.00</td>');
  });
});

describe('`tax_rate || 13` fallbacks and the hard-coded "HST" label in scope documents', () => {
  const builders = [
    ['browser scope of work', (q) => buildScopeOfWorkHtml(q, [], [])],
    ['server sold scope', (q) => buildScopeHtml(q, [], [])],
    ['server sold summary', (q) => buildSummaryHtml(q)],
  ];

  builders.forEach(([name, build]) => {
    // When this is fixed, change it.fails to it
    it.fails(`KNOWN BUG tax_rate||13: ${name} prints the stored 0% rate, not 13%, when tax is $0`, () => {
      const html = build(testQuote({ tax_rate: 0, tax_amount: 0, total: 10000 }));
      expect(html).not.toMatch(/\(13%\)/);
    });

    // When this is fixed, change it.fails to it
    it.fails(`KNOWN BUG tax label: ${name} does not call Alberta tax "HST"`, () => {
      const html = build(testQuote({ region: 'Calgary', tax_rate: 5, tax_amount: 500, total: 10500 }));
      expect(html).not.toMatch(/HST \(5%\)/);
    });

    it(`${name}: pins today's label "HST (rate%)" with a real rate`, () => {
      expect(build(testQuote({ tax_rate: 13 }))).toMatch(/HST \(13%\)/);
      expect(build(testQuote({ tax_rate: 0, tax_amount: 0 }))).toMatch(/HST \(13%\)/);
    });
  });
});

test.todo('M12 needs harness: base44/functions/autoPopulatePayments/entry.ts:38-40 round2s each part (10,000.04 -> 4000.02 + 4000.02 + 2000.01 = 10,000.05) and stores them as payment_1..3_amount');
test.todo('M12 needs harness: src/pages/SignContract.jsx:252-254 and 421-423 inline 40/40/20; SecondPaymentReminders.jsx:50/72 fallback total*0.40');
test.todo('tax_rate||13 needs harness: QuotePreview.jsx:843/1901, SignContract.jsx:337/420, ScopePanel.jsx:1094, JobDetailDrawer.jsx:547, AfsConfiguratorPanel.jsx:874/995, createAfsAddon, mergeQuotes, notifyQuoteSold entry.ts');
