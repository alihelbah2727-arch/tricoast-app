import { describe, it, expect } from 'vitest';
import { paymentShares, paymentCommission, canBillPayment, summariseCommission, isPaymentLate, paymentFlag } from '../src/lib/consultantCommission.js';

describe('paymentShares', () => {
  it('uses 40/40/20 when no customer payment amounts are recorded', () => {
    expect(paymentShares({}, 1000)).toEqual([400, 400, 200]);
    expect(paymentShares(undefined, 1000)).toEqual([400, 400, 200]);
  });
  it('follows the recorded payment amounts, like the finance invoice screen', () => {
    const r = { payment_1_amount: 5000, payment_2_amount: 3000, payment_3_amount: 2000 };
    expect(paymentShares(r, 900)).toEqual([450, 270, 180]);
  });
});

describe('paymentCommission', () => {
  it('waiting when the customer has not paid', () => {
    expect(paymentCommission({}, 1, 400)).toMatchObject({ state: 'waiting', waiting: 400 });
  });
  it('ready to bill when verified, not billed, nothing paid out', () => {
    expect(paymentCommission({ payment_1_verified: true }, 1, 400)).toMatchObject({ state: 'ready', ready: 400 });
  });
  it('awaiting payout once billed', () => {
    const r = { payment_1_verified: true, commission_billed_1: true };
    expect(paymentCommission(r, 1, 400)).toMatchObject({ state: 'billed', awaiting: 400 });
  });
  it('paid when finance paid it out, billed or not', () => {
    expect(paymentCommission({ payment_1_verified: true, commission_paid_1: 400 }, 1, 400)).toMatchObject({ state: 'paid', paid: 400, ready: 0 });
    expect(paymentCommission({ payment_1_verified: true, commission_billed_1: true, commission_paid_1: 400 }, 1, 400)).toMatchObject({ state: 'paid', awaiting: 0 });
  });
  it('a payout that differs from the share counts as paid, at the amount finance paid', () => {
    expect(paymentCommission({ payment_2_verified: true, commission_paid_2: 150 }, 2, 400)).toMatchObject({ state: 'paid', paid: 150, awaiting: 0, differs: -250 });
    expect(paymentCommission({ payment_2_verified: true, commission_paid_2: 450 }, 2, 400)).toMatchObject({ state: 'paid', paid: 450, differs: 50 });
  });
  it('a paid-out payment can no longer be billed', () => {
    expect(canBillPayment({ payment_1_verified: true, commission_paid_1: 400 }, 1)).toBe(false);
    expect(canBillPayment({ payment_1_verified: true }, 1)).toBe(true);
    expect(canBillPayment({ payment_1_verified: true, commission_billed_1: true }, 1)).toBe(false);
  });
});

describe('summariseCommission', () => {
  it('the four parts add up to the whole commission', () => {
    const report = { payment_1_verified: true, commission_paid_1: 400, payment_2_verified: true, commission_billed_2: true };
    const s = summariseCommission([{ report, total: 1000 }, { report: { payment_1_verified: true }, total: 500 }]);
    expect(s).toEqual({ paid: 400, awaiting: 400, ready: 200, waiting: 500, total: 1500 });
  });
});

describe('paymentFlag', () => {
  const now = new Date('2026-12-13T12:00:00');
  it('deposit is late more than 14 days after signing', () => {
    expect(paymentFlag({ sold_date: '2026-11-20' }, 1, now)).toBe('late');
    expect(paymentFlag({ sold_date: '2026-12-05' }, 1, now)).toBe(null);
    expect(isPaymentLate({ customer_signature_date: '2026-11-01' }, 1, now)).toBe(true);
  });
  it('start payment is late once the job start date has passed', () => {
    expect(paymentFlag({ job_start_date: '2026-12-10' }, 2, now)).toBe('late');
    expect(paymentFlag({ job_start_date: '2026-12-20' }, 2, now)).toBe(null);
  });
  it('the final payment is never late: the app cannot tell the job is finished', () => {
    expect(paymentFlag({ job_start_date: '2026-11-01' }, 3, now)).toBe(null);
    expect(isPaymentLate({ job_start_date: '2026-10-01' }, 3, now)).toBe(false);
  });
  it('a job started over 3 months ago with payments open is flagged to check', () => {
    expect(paymentFlag({ job_start_date: '2026-09-01' }, 3, now)).toBe('check');
    expect(paymentFlag({ job_start_date: '2026-09-20' }, 3, now)).toBe(null);
  });
  it('with no start date, a job sold over 4 months ago with payments open is flagged to check', () => {
    expect(paymentFlag({ sold_date: '2026-07-01' }, 2, now)).toBe('check');
    expect(paymentFlag({ sold_date: '2026-07-01' }, 3, now)).toBe('check');
    expect(paymentFlag({ sold_date: '2026-10-01' }, 3, now)).toBe(null);
  });
  it('no dates at all: not due yet; add-ons can use the main job start', () => {
    expect(paymentFlag({}, 1, now)).toBe(null);
    expect(paymentFlag({}, 3, now)).toBe(null);
    expect(paymentFlag({}, 2, now, '2026-12-01')).toBe('late');
  });
});
