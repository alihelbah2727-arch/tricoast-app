/**
 * Commission payout lock — single definition of "this commission is frozen".
 *
 * Once Finance records any consultant commission payout against a job
 * (commission_paid_1/2/3 > 0 on the job's QuoteReport), the commission payable
 * on the Quote is locked: add-on / AFS pricing updates change the contract
 * totals, but they must never move a commission that has already been paid
 * against. Both the payable commission and the recorded payout stay exactly as
 * finance entered them, so the paid / remaining balances on the job never drift.
 *
 * Jobs with no payout recorded yet are not locked and keep following the
 * current pricing rules.
 *
 * Pure functions only (no SDK imports) so every backend path that recomputes
 * commission shares the same rule.
 */

export const COMMISSION_PAID_FIELDS = [
  'commission_paid_1',
  'commission_paid_2',
  'commission_paid_3',
] as const;

/** True when finance has recorded any commission payout for this job. */
export function isCommissionLocked(report: any): boolean {
  if (!report) return false;
  return COMMISSION_PAID_FIELDS.some((f) => Number(report[f]) > 0);
}