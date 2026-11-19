// Shared commission paid-status helpers used by the Reporting → Commissions
// detailed breakdown (CommissionDetailPanel) and the Consultant Commission
// Invoices panel (ConsultantInvoicesPanel).
//
// The per-installment commission_paid_1/2/3 fields on the QuoteReport are the
// single source of truth for how much of a consultant's commission has been
// paid out. The job-level Quote.consultant_paid flag is derived from those
// totals so downstream consumers keep working without a separate manual
// "Mark Paid" toggle.

// Split a job's total commission across the 3 payment milestones in
// proportion to the recorded payment amounts. Falls back to the full
// commission on milestone 1 when no payment amounts are recorded yet.
export function computeMilestones(report = {}, commissionTotal = 0) {
  const payments = [1, 2, 3].map((n) => report[`payment_${n}_amount`] || 0);
  const paymentTotal = payments.reduce((s, p) => s + p, 0);
  return [1, 2, 3].map((num, i) => {
    const amount = payments[i];
    let share = 0;
    if (paymentTotal > 0 && amount > 0) {
      share = (amount / paymentTotal) * commissionTotal;
    } else if (i === 0 && paymentTotal === 0) {
      share = commissionTotal;
    }
    return {
      num,
      paymentAmount: amount,
      date: report[`payment_${num}_date`] || null,
      verified: !!report[`payment_${num}_verified`],
      commissionShare: Math.round(share * 100) / 100,
      commissionPaid: report[`commission_paid_${num}`] || 0,
    };
  });
}

// A job's commission is locked as soon as finance records any payout against it
// (commission_paid_1/2/3 > 0). From that moment the payable commission and the
// recorded payout are a frozen snapshot — add-on / AFS pricing updates change
// the contract totals but must never move the commission.
export function isCommissionLocked(report = {}) {
  return [1, 2, 3].some((n) => Number(report[`commission_paid_${n}`] || 0) > 0);
}

// Derive overall paid status from a milestones array (shaped by
// computeMilestones, or the equivalent objects built in the detail panel).
export function computePaidStatus(milestones = []) {
  const totalPaid = milestones.reduce((s, m) => s + (m.commissionPaid || 0), 0);
  const verifiedCommission = milestones
    .filter((m) => m.verified)
    .reduce((s, m) => s + (m.commissionShare || 0), 0);
  const fullyPaid = verifiedCommission > 0 && totalPaid >= verifiedCommission - 0.005;
  const partial = totalPaid > 0 && !fullyPaid;
  return { totalPaid, verifiedCommission, fullyPaid, partial };
}