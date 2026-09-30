// Computes effective compliance dates for a subcontractor by merging the
// built-in expiry fields (wsib_expiry, liability_insurance_expiry) with
// VendorCredential records of the same type. When a credential is renewed
// (new expiry later than the built-in field), the renewed date wins so the
// UI no longer shows a stale "Expired" status after a document is renewed
// in the Compliance & Documents tab.

const WSIB_LABELS = ['wsib', 'wcb'];
const LIABILITY_LABELS = ['liability', 'insurance'];

function normalize(type) {
  return (type || '').trim().toLowerCase();
}

function typeKey(credential) {
  return `${normalize(credential.credential_type)} ${normalize(credential.credential_label)}`;
}

// Returns the single latest-dated credential matching any of the label substrings.
export function getLatestCredentialExpiry(credentials, labelMatches) {
  let best = null;
  (credentials || []).forEach((c) => {
    const key = typeKey(c);
    if (!labelMatches.some((m) => key.includes(m))) return;
    if (!c.expiry_date) return;
    const d = new Date(c.expiry_date);
    if (isNaN(d.getTime())) return;
    if (!best || d > best.date) {
      best = { date: d, iso: c.expiry_date, docUrl: c.document_url || null };
    }
  });
  return best;
}

// Effective WSIB: latest of built-in wsib_expiry and any WSIB/WCB credential.
export function effectiveWsib(subcontractor, credentials) {
  const credBest = getLatestCredentialExpiry(credentials, WSIB_LABELS);
  const builtExpiry = subcontractor?.wsib_expiry;
  const builtDate = builtExpiry ? new Date(builtExpiry) : null;
  const builtValid = builtDate && !isNaN(builtDate.getTime());
  if (credBest && (!builtValid || credBest.date >= builtDate)) {
    return { expiry: credBest.iso, docUrl: credBest.docUrl };
  }
  return { expiry: builtExpiry || null, docUrl: subcontractor?.wsib_document_url || null };
}

// Effective Liability Insurance: latest of built-in and any liability credential.
export function effectiveLiability(subcontractor, credentials) {
  const credBest = getLatestCredentialExpiry(credentials, LIABILITY_LABELS);
  const builtExpiry = subcontractor?.liability_insurance_expiry;
  const builtDate = builtExpiry ? new Date(builtExpiry) : null;
  const builtValid = builtDate && !isNaN(builtDate.getTime());
  if (credBest && (!builtValid || credBest.date >= builtDate)) {
    return { expiry: credBest.iso, docUrl: credBest.docUrl };
  }
  return { expiry: builtExpiry || null, docUrl: subcontractor?.liability_insurance_document_url || null };
}

// Credential rows already represented by the built-in fields — the compliance
// tracker should skip these as standalone rows (they're merged into the built-in
// WSIB / Liability rows) so a stale expired credential no longer surfaces.
export function isMergedCredentialType(credential) {
  const key = typeKey(credential);
  return [...WSIB_LABELS, ...LIABILITY_LABELS].some((m) => key.includes(m));
}