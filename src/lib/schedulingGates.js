// Critical scheduling gates.
//
// A job cannot be acted on in the Scheduling Hub until BOTH critical gates are met:
//   1. Payment 1 is verified (QuoteReport.payment_1_verified)
//   2. The contract is signed (Quote.customer_signature_date)
//
// These two conditions are enforced on two layers:
//   - Client-side: UI surfaces call getCriticalGates() / canPerformSchedulingAction()
//     to disable actions and show why scheduling is locked.
//   - Server-side: the `updateSchedulingStep` backend function re-checks the gates
//     and rejects out-of-order writes, so no UI path (or direct API call) can skip ahead.

export function getCriticalGates({ quote, p1Verified }) {
  const missing = [];
  if (!p1Verified) missing.push('Payment 1 verified');
  if (!quote?.customer_signature_date) missing.push('signed contract');
  if (missing.length) {
    return {
      gatesMet: false,
      missing,
      reason: `Scheduling locked — missing: ${missing.join(', ')}`,
    };
  }
  return { gatesMet: true, missing: [], reason: null };
}

export function canPerformSchedulingAction({ quote, p1Verified }) {
  return getCriticalGates({ quote, p1Verified }).gatesMet;
}

// Extracts the guard's rejection message from a failed updateSchedulingStep call
// so the UI can surface "Scheduling locked — ..." instead of a generic error.
export function schedulingErrorMessage(e, fallback = 'Scheduling action failed') {
  return e?.response?.data?.error || e?.message || fallback;
}