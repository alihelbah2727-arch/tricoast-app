// Remembers, on the customer's device, the access-code grant they already
// earned for one contract link. The grant is only good while the code that
// produced it is still valid, so reopening the link inside that window shows
// the contract straight away instead of asking for the code again — and once
// the code expires the grant is discarded and the gate comes back.

const keyFor = (quoteId, token) => `contract_access_grant:${quoteId}:${token || ''}`;

const isUsable = (expiresAt) =>
  Boolean(expiresAt) && new Date(expiresAt).getTime() > Date.now();

/** The grant this device already holds for the link, or '' when it needs a code. */
export function readStoredGrant(quoteId, token) {
  if (!quoteId || !token) return '';
  try {
    const raw = window.localStorage.getItem(keyFor(quoteId, token));
    if (!raw) return '';
    const parsed = JSON.parse(raw);
    if (!parsed?.token || !isUsable(parsed.expires_at)) {
      window.localStorage.removeItem(keyFor(quoteId, token));
      return '';
    }
    return parsed.token;
  } catch {
    return '';
  }
}

/** Keeps a freshly verified grant for as long as its code stays valid. */
export function storeGrant(quoteId, token, grantToken, expiresAt) {
  if (!quoteId || !token || !grantToken || !isUsable(expiresAt)) return;
  try {
    window.localStorage.setItem(
      keyFor(quoteId, token),
      JSON.stringify({ token: grantToken, expires_at: expiresAt })
    );
  } catch {
    // Storage unavailable (private mode): the customer just verifies again.
  }
}

export function clearStoredGrant(quoteId, token) {
  if (!quoteId || !token) return;
  try {
    window.localStorage.removeItem(keyFor(quoteId, token));
  } catch {
    // nothing to clear
  }
}