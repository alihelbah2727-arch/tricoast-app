// Critical scheduling gates.
//
// A job cannot be acted on in the Scheduling Hub until BOTH critical gates are met:
//   1. Payment 1 is verified (QuoteReport.payment_1_verified)
//   2. The contract is signed (Quote.customer_signature_date)
//
// These two conditions are enforced on two layers:
//   - Client-side: UI surfaces call canPerformSchedulingAction() to disable actions.
//   - Server-side: the `updateSchedulingStep` backend function re-checks the gates
//     and rejects out-of-order writes, so no UI path (or direct API call) can skip ahead.
//
// NOTE: The critical gates are temporarily disabled. getCriticalGates always reports
// the gates as met so the client-side UI never locks scheduling actions, and the
// server-side `updateSchedulingStep` guard has been bypassed. Re-enable both by
// restoring the original gate checks.

export function getCriticalGates({ quote, p1Verified }) {
  return {
    gatesMet: true,
    missing: [],
    reason: null,
  };
}

export function canPerformSchedulingAction({ quote, p1Verified }) {
  return true;
}

// Extracts the guard's rejection message from a failed updateSchedulingStep call
// so the UI can surface "Scheduling locked — ..." instead of a generic error.
export function schedulingErrorMessage(e, fallback = 'Scheduling action failed') {
  return e?.response?.data?.error || e?.message || fallback;
}