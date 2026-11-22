/**
 * Findings covered: M1 (financing monthly-payment estimate).
 *
 * Plain English: every customer document advertises the Home Depot Project Loan
 * as "$X per month for 60 months at 8.99% APR". The app does not amortise a
 * loan — it multiplies the total by a fixed factor. The quote screens and the
 * quote PDF use total × 0.00899 (that is just "8.99% of 1% of the total"), and
 * the scope-of-work documents use a different factor, total × 0.0233. For a
 * $10,000 job standard amortisation at 8.99%/yr over 60 months is about
 * $207.54/month; the quote says $89.90 and the scope document says $233.00.
 * The figure printed next to the label must match the label's own maths
 * (unambiguous -> KNOWN BUG it.fails). Which APR/term the business actually
 * offers is an owner decision, so the current numbers are pinned as well.
 *
 * Copies not importable (inline in pages / backend entry.ts) — see test.todo.
 */
import { describe, it, expect, test } from 'vitest';
import { calculateQuoteTotals, applyManualTotalOverride } from '@/lib/quoteUtils';
import { buildScopeOfWorkHtml } from '@/lib/scopeOfWorkHtml';
import { buildScopeHtml } from '../../base44/shared/soldQuoteDocuments.ts';

// Standard loan amortisation: P * r / (1 - (1 + r)^-n), r = APR / 12.
function amortisedMonthly(principal, aprPct, months) {
  const r = aprPct / 100 / 12;
  return (principal * r) / (1 - Math.pow(1 + r, -months));
}

const LABEL_APR = 8.99;
const LABEL_MONTHS = 60;

// One service line of $10,000 at 0% tax -> total exactly $10,000.
const tenThousandQuoteTotals = () =>
  calculateQuoteTotals([{ total_price: 10000 }], [], false, 0, 0, false, []);

const scopeQuote = (over = {}) => ({
  quote_number: 'TC-TEST-1',
  customer_name: 'Test Customer',
  renovation_type: '3PC Bathroom',
  region: 'Ontario',
  subtotal: 10000,
  tax_rate: 0,
  tax_amount: 0,
  total: 10000,
  ...over,
});

const financingFigure = (html) => {
  const m = html.match(/Project Loan:\s*<strong>\$([\d,.]+)\s*\/month/);
  return m ? Number(m[1].replace(/,/g, '')) : null;
};

describe('M1 sanity: the reference amortisation', () => {
  it('$10,000 at 8.99% over 60 months is about $207.54/month', () => {
    expect(amortisedMonthly(10000, LABEL_APR, LABEL_MONTHS)).toBeCloseTo(207.54, 2);
  });
});

describe('M1 financing maths vs the "60 months at 8.99% APR" label', () => {
  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M1: calculateQuoteTotals monthlyLoan should equal the 60-month 8.99% amortised payment', () => {
    const t = tenThousandQuoteTotals();
    expect(t.total).toBe(10000);
    expect(t.monthlyLoan).toBeCloseTo(amortisedMonthly(10000, LABEL_APR, LABEL_MONTHS), 1);
  });

  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M1: applyManualTotalOverride monthlyLoan should equal the 60-month 8.99% amortised payment', () => {
    const t = applyManualTotalOverride({ manual_total_override: 10000 }, { subtotal: 9000, total: 1, taxAmount: 0 });
    expect(t.total).toBe(10000);
    expect(t.monthlyLoan).toBeCloseTo(amortisedMonthly(10000, LABEL_APR, LABEL_MONTHS), 1);
  });

  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M1: every importable copy should print the same monthly figure for the same total', () => {
    const quoteFigure = tenThousandQuoteTotals().monthlyLoan;
    const browserScope = financingFigure(buildScopeOfWorkHtml(scopeQuote(), [], []));
    const serverScope = financingFigure(buildScopeHtml(scopeQuote(), [], []));
    expect(browserScope).toBe(serverScope); // these two agree today
    expect(browserScope).toBeCloseTo(quoteFigure, 2); // ...but not with the quote
  });
});

describe('CURRENT BEHAVIOUR — pending owner decision: what APR / term does the Project Loan really use (and should the estimate be amortised)?', () => {
  it('quote totals use total × 0.00899 -> $89.90 on $10,000', () => {
    expect(tenThousandQuoteTotals().monthlyLoan).toBeCloseTo(89.9, 6);
  });

  it('manual override uses the same 0.00899 factor', () => {
    const t = applyManualTotalOverride({ manual_total_override: 10000 }, { subtotal: 9000, total: 1, taxAmount: 0 });
    expect(t.monthlyLoan).toBeCloseTo(89.9, 6);
    expect(applyManualTotalOverride({ manual_total_override: 0 }, { subtotal: 0 }).monthlyLoan).toBe(0);
  });

  it('zero / negative totals give no monthly estimate', () => {
    const t = calculateQuoteTotals([{ total_price: -500 }], [], false, 0, 0, false, []);
    expect(t.total).toBe(-500);
    expect(t.monthlyLoan).toBe(0);
  });

  it('browser scope-of-work document uses total × 0.0233 -> $233.00 on $10,000', () => {
    expect(financingFigure(buildScopeOfWorkHtml(scopeQuote(), [], []))).toBe(233);
  });

  it('server sold-quote scope document uses total × 0.0233 -> $233.00 on $10,000', () => {
    expect(financingFigure(buildScopeHtml(scopeQuote(), [], []))).toBe(233);
  });

  it('neither factor is close to the labelled amortisation (89.90 vs 233.00 vs ~207.54)', () => {
    const ref = amortisedMonthly(10000, LABEL_APR, LABEL_MONTHS);
    expect(Math.abs(89.9 - ref)).toBeGreaterThan(100);
    expect(Math.abs(233 - ref)).toBeGreaterThan(20);
  });
});

test.todo('M1 needs harness: QuoteBuilder.jsx:614 saves monthly_loan_estimate = total × 0.00899 inline');
test.todo('M1 needs harness: QuotePreview.jsx (lines ~626, 855, 865, 1929, 1974) and PublicQuoteView.jsx inline 0.00899 + "60 months at 8.99% APR" label');
test.todo('M1 needs harness: base44/functions/getQuotePdfUrl/entry.ts:83 and trackAndRedirectPdf/entry.ts:51 inline 0.00899');
test.todo('M1 needs harness: src/components/quote/ScopeOfWorkPDF.jsx:75 inline 0.0233');
