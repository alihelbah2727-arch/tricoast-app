// Critical scheduling gate.
//
// A job cannot be acted on in the Scheduling Hub until Payment 1 is verified
// (QuoteReport.payment_1_verified). The contract-signed requirement was removed
// by design — scheduling now unlocks as soon as P1 is verified.
//
// This is enforced on two layers:
//   - Client-side: UI surfaces call canPerformSchedulingAction() to disable actions.
//   - Server-side: the `updateSchedulingStep` backend function re-checks the gate
//     and rejects out-of-order writes, so no UI path (or direct API call) can skip ahead.

export function isContractSigned(quote) {
  return !!(quote?.customer_signature_date || quote?.customer_signature || quote?.signed_contract_url);
}

export function getCriticalGates({ quote, p1Verified }) {
  const missing = [];
  if (!p1Verified) missing.push('Payment 1 verified');
  return {
    gatesMet: missing.length === 0,
    missing,
    reason: missing.length ? `Locked — complete first: ${missing.join(' + ')}` : null,
  };
}

export function canPerformSchedulingAction({ quote, p1Verified }) {
  return getCriticalGates({ quote, p1Verified }).gatesMet;
}

// Extracts the guard's rejection message from a failed updateSchedulingStep call
// so the UI can surface "Scheduling locked — ..." instead of a generic error.
export function schedulingErrorMessage(e, fallback = 'Scheduling action failed') {
  return e?.response?.data?.error || e?.message || fallback;
}