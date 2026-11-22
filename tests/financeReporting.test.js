import { describe, it, expect } from 'vitest';
import {
  PAYMENT_REPORT_HEADERS,
  buildPaymentFilterSummary,
  buildPaymentsReport,
} from '@/lib/paymentsReport';

/**
 * Payments report (Contract Admin export).
 *
 * The downloaded sheet must always match what is on screen: same rows, same
 * money, and a totals line that adds up. These tests pin the row mapping, the
 * rounding and the self-describing filter summary so a contract admin never
 * sends a report that disagrees with the Payments view.
 */

const row = (over = {}) => ({
  quoteNumber: 'Q-1001',
  customerName: 'Ada Lovelace',
  customerEmail: 'ada@example.com',
  salesRepName: 'Sam Rep',
  renovationType: 'Full Kitchen Renovation',
  status: 'Sold',
  quoteDateSold: '2026-10-03',
  jobStartDate: '2026-11-02',
  confirmedStartBooked: true,
  total: 11300,
  subtotal: 10000,
  p1: 5000,
  p1Date: '2026-10-05',
  p1Verified: true,
  p1Status: 'Processed',
  p2: 3000,
  p3: 0,
  addonTotal: 500,
  creditTotal: 0,
  totalDefined: 8000,
  collected: 5000,
  pending: 3000,
  outstanding: 3000,
  paymentStatus: 'partial',
  agingBucket: '31-60',
  consultantPaid: true,
  consultantPaidDate: '2026-10-20',
  commissionAmount: 900,
  commissionPaid1: 300,
  commissionPaid2: 150.5,
  commissionPaid3: 0,
  ...over,
});

describe('report columns', () => {
  it('keeps the payment columns the contract admin exports', () => {
    expect(PAYMENT_REPORT_HEADERS).toContain('Quote #');
    expect(PAYMENT_REPORT_HEADERS).toContain('Payments Defined');
    expect(PAYMENT_REPORT_HEADERS).toContain('Outstanding');
    expect(PAYMENT_REPORT_HEADERS).toContain('Commission Paid');
  });
});

describe('buildPaymentsReport', () => {
  it('maps a payment row into readable values', () => {
    const { rows } = buildPaymentsReport([row()]);
    const [line] = rows;
    expect(line['Quote #']).toBe('Q-1001');
    expect(line['Sold Date']).toBe('2026-10-03');
    expect(line['Start Confirmed']).toBe('Yes');
    expect(line['Payment 1 Verified']).toBe('Yes');
    expect(line['Payment Status']).toBe('Partial');
    expect(line.Aging).toBe('61-90 days');
    expect(line['Consultant Paid']).toBe('Yes');
    expect(line.Commission).toBe(900);
    expect(line['Commission Paid']).toBe(450.5); // 300 + 150.5 + 0
  });

  it('adds a totals line that sums every money column', () => {
    const { rows } = buildPaymentsReport([
      row({ quoteNumber: 'Q-1' }),
      row({ quoteNumber: 'Q-2', total: 22600, subtotal: 20000, p1: 10000, collected: 10000, commissionAmount: 1800, commissionPaid1: 900 }),
    ]);
    const totals = rows[rows.length - 1];
    expect(rows).toHaveLength(3);
    expect(totals['Quote #']).toBe('TOTAL');
    expect(totals['Contract Total']).toBe(33900);
    expect(totals.Subtotal).toBe(30000);
    expect(totals['Payment 1']).toBe(15000);
    expect(totals.Collected).toBe(15000);
    expect(totals.Commission).toBe(2700);
    expect(totals['Commission Paid']).toBe(1501); // 450.5 + 1050.5
  });

  it('rounds money to cents instead of carrying float drift', () => {
    const { rows } = buildPaymentsReport([row({ p1: 1000.005, p2: 0.1, p3: 0.2 })]);
    expect(rows[0]['Payment 1']).toBe(1000.01);
    expect(rows[0]['Payment 2']).toBe(0.1);
    expect(rows[0]['Payment 3']).toBe(0.2);
  });

  it('falls back to the raw label when a status is not mapped', () => {
    const { rows } = buildPaymentsReport([row({ paymentStatus: 'on_hold', agingBucket: '90+' })]);
    expect(rows[0]['Payment Status']).toBe('on_hold');
    expect(rows[0].Aging).toBe('90+');
  });

  it('blanks the placeholder dashes used for an unassigned rep or type', () => {
    const { rows } = buildPaymentsReport([row({ salesRepName: '—', renovationType: '—' })]);
    expect(rows[0]['Sales Rep']).toBe('');
    expect(rows[0]['Renovation Type']).toBe('');
  });

  it('tolerates a missing payment row fields', () => {
    const { rows } = buildPaymentsReport([{ quoteNumber: 'Q-9' }]);
    expect(rows[0].Collected).toBe(0);
    expect(rows[0]['Sold Date']).toBe('');
    expect(rows[0]['Start Confirmed']).toBe('No');
  });

  it('writes no totals line when there is nothing to report', () => {
    expect(buildPaymentsReport([]).rows).toEqual([]);
    expect(buildPaymentsReport().rows).toEqual([]);
  });
});

describe('buildPaymentFilterSummary', () => {
  it('describes the default filters in plain language', () => {
    const summary = Object.fromEntries(buildPaymentFilterSummary({ rowCount: 0 }));
    expect(summary.Report).toBe('Payments report');
    expect(summary['Payments in report']).toBe('0');
    expect(summary['Payment status']).toBe('All statuses');
    expect(summary['Sales rep']).toBe('All reps');
    expect(summary['Renovation type']).toBe('All renovation types');
    expect(summary.Aging).toBe('All aging buckets');
    expect(summary['Scope']).toBe('Active payments (Paid in Full jobs are excluded)');
  });

  it('records the filters that produced the file', () => {
    const summary = Object.fromEntries(
      buildPaymentFilterSummary({
        status: 'p1_verified',
        rep: 'sam@x.com',
        renovationType: 'Tiles',
        aging: '60+',
        consultantPaid: 'unpaid',
        confirmedStart: 'confirmed',
        dateFrom: '2026-10-01',
        dateTo: '2026-10-31',
        search: 'Ada',
        rowCount: 12,
      })
    );
    expect(summary['Payments in report']).toBe('12');
    expect(summary['Payment status']).toBe('P1 Verified');
    expect(summary['Sales rep']).toBe('sam@x.com');
    expect(summary['Renovation type']).toBe('Tiles');
    expect(summary.Aging).toBe('90+ days');
    expect(summary['Consultant payout']).toBe('Consultant unpaid');
    expect(summary['Start status']).toBe('Confirmed start');
    expect(summary['Sold from']).toBe('2026-10-01');
    expect(summary['Sold to']).toBe('2026-10-31');
    expect(summary.Search).toBe('Ada');
  });
});