// Critical scheduling gates.
//
// A job cannot be acted on in the Scheduling Hub until BOTH critical gates are met:
//   1. Payment 1 is verified (QuoteReport.payment_1_verified)
//   2. The contract is signed
//
// "Contract signed" matches the definition used everywhere else in the app (e.g. the
// Signed Contracts page): the customer signed through the portal (customer_signature_date
// or customer_signature) OR a signed contract PDF was uploaded/frozen (signed_contract_url).
// Checking only customer_signature_date left jobs locked when the contract was uploaded
// rather than e-signed.
//
// These two conditions are enforced on two layers:
//   - Client-side: UI surfaces call canPerformSchedulingAction() to disable actions.
//   - Server-side: the `updateSchedulingStep` backend function re-checks the gates
//     and rejects out-of-order writes, so no UI path (or direct API call) can skip ahead.

export function isContractSigned(quote) {
  return !!(quote?.customer_signature_date || quote?.customer_signature || quote?.signed_contract_url);
}

export function getCriticalGates({ quote, p1Verified, contractSigned }) {
  const missing = [];
  if (!p1Verified) missing.push('Payment 1 verified');
  // Callers that already resolved "contract signed" with inheritance (e.g. the
  // scheduling grid, which inherits the parent's signed contract for add-on
  // children) pass it directly; otherwise derive it from the quote itself.
  const cs = contractSigned !== undefined ? !!contractSigned : isContractSigned(quote);
  if (!cs) missing.push('Contract signed');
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