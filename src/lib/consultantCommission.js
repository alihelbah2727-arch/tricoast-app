// New UI: where a consultant's commission stands, one customer payment at a time.
//
// Field meanings (QuoteReport), as the backend uses them:
//   payment_N_verified  finance confirmed the customer's payment N
//   commission_billed_N the consultant sent finance an invoice for payment N
//   commission_paid_N   the commission finance has PAID OUT for payment N
//                       (set only by finance's "Mark Paid"; 0 until then)
//
// The commission owed for each payment is the job's commission split the way
// finance's own invoice screen splits it (computeMilestones: in proportion to the
// recorded customer payment amounts). With no payment amounts recorded yet, the
// usual 40/40/20 is assumed.
import { computeMilestones } from '@/lib/commissionPaidStatus';

const SPLIT = { 1: 0.4, 2: 0.4, 3: 0.2 };
const cents = (v) => Math.round(v * 100) / 100;

/** The commission owed on payments 1, 2 and 3 of one document, as [p1, p2, p3]. */
export function paymentShares(report, total) {
  const t = Number(total) || 0;
  const recorded = [1, 2, 3].some((n) => Number(report?.[`payment_${n}_amount`]) > 0);
  if (report && recorded) return computeMilestones(report, t).map((m) => m.commissionShare);
  return [1, 2, 3].map((n) => cents(t * SPLIT[n]));
}

/**
 * Where one payment's commission stands.
 * state: 'paid' | 'billed' | 'ready' | 'waiting'. On 'paid', differs = paid out minus the computed share.
 * Amounts: paid (what finance paid out) / awaiting (billed, not yet paid out) /
 * ready (customer paid, not billed) / waiting (customer has not paid yet).
 */
export function paymentCommission(report, num, share) {
  const s = Number(share) || 0;
  const verified = !!report?.[`payment_${num}_verified`];
  const billed = !!report?.[`commission_billed_${num}`];
  const paidOut = Number(report?.[`commission_paid_${num}`]) || 0;
  const out = { state: 'waiting', share: s, paid: 0, awaiting: 0, ready: 0, waiting: 0 };
  if (paidOut > 0) {
    // The figure finance paid wins (as on finance's own screens). On the live copy a third of
    // payouts differ from the computed share, so the gap is shown, never counted as still owed.
    out.state = 'paid';
    out.paid = paidOut;
    out.differs = cents(paidOut - s);
  } else if (!verified) {
    out.waiting = s;
  } else if (billed) {
    out.state = 'billed';
    out.awaiting = s;
  } else {
    out.state = 'ready';
    out.ready = s;
  }
  return out;
}

/** True when the consultant can bill this payment: customer paid, not billed, nothing paid out. */
export function canBillPayment(report, num) {
  return paymentCommission(report, num, 0).state === 'ready';
}

/** Totals over a list of { report, total } documents. */
export function summariseCommission(docs = []) {
  const sum = { paid: 0, awaiting: 0, ready: 0, waiting: 0 };
  for (const d of docs) {
    const shares = paymentShares(d.report, d.total);
    [1, 2, 3].forEach((n, i) => {
      const p = paymentCommission(d.report, n, shares[i]);
      sum.paid += p.paid; sum.awaiting += p.awaiting; sum.ready += p.ready; sum.waiting += p.waiting;
    });
  }
  Object.keys(sum).forEach((k) => { sum[k] = cents(sum[k]); });
  sum.total = cents(sum.paid + sum.awaiting + sum.ready + sum.waiting);
  return sum;
}

// When an open customer payment needs attention. The app stores no due dates and no completion
// date, so these are rules of thumb (owner, 2026-12-13):
//  - late: the deposit 14 days after signing; the start payment once the job start date has passed.
//  - check: the final payment is never called late (the app can't tell the job is finished), but a
//    job that started more than 3 months ago, or was sold more than 4 months ago with no start date,
//    and still has payments open was probably not closed properly, so it is flagged to check.
// Anything else is not due yet.
export const LATE_RULES = { depositDays: 14, checkDaysAfterStart: 90, checkDaysAfterSaleNoStart: 120 };

const daysSince = (d, now) => {
  if (!d) return null;
  const t = new Date(String(d).length === 10 ? `${d}T12:00:00` : d);
  return Number.isNaN(t.getTime()) ? null : (now - t) / 86400000;
};

/** 'late' | 'check' | null for open customer payment `num` on this job. */
export function paymentFlag(quote, num, now = new Date(), startFallback = null) {
  const sold = quote?.sold_date || quote?.customer_signature_date;
  const start = quote?.job_start_date || startFallback;
  const sinceSold = daysSince(sold, now);
  const sinceStart = daysSince(start, now);
  if (num === 1 && sinceSold != null && sinceSold > LATE_RULES.depositDays) return 'late';
  if (num === 2 && sinceStart != null && sinceStart > 0) return 'late';
  const stale = sinceStart != null ? sinceStart > LATE_RULES.checkDaysAfterStart
    : sinceSold != null && sinceSold > LATE_RULES.checkDaysAfterSaleNoStart;
  return num !== 1 && stale ? 'check' : null;
}

/** True when the payment is late by the rules above (never the final payment). */
export function isPaymentLate(quote, num, now = new Date(), startFallback = null) {
  return paymentFlag(quote, num, now, startFallback) === 'late';
}
