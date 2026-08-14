/**
 * Looks up the saved email signature HTML for a given app user (by email).
 * Returns '' when the user has no saved signature, OR when the supplied body
 * already contains the signature's email marker (i.e. the user inserted their
 * signature into the message field manually via the "My Email Signature" button)
 * — so the same signature is never appended twice.
 */
export async function getUserSignatureHtml(
  base44: { asServiceRole: { entities: { EmailSignature: { filter: (q: unknown) => Promise<any[]> } } } },
  email?: string | null,
  bodyForCheck?: string
): Promise<string> {
  if (!email) return '';
  try {
    const rows = await base44.asServiceRole.entities.EmailSignature.filter({ user_email: email });
    const row = rows && rows[0];
    if (!row || !row.signature_html) return '';
    const marker = (row.email || '').trim().toLowerCase();
    if (marker && String(bodyForCheck || '').toLowerCase().includes(marker)) return '';
    return row.signature_html;
  } catch {
    return '';
  }
}