/**
 * Looks up the saved email signature HTML for a given app user (by email).
 * Returns '' when the user has no saved signature, so callers can always
 * append the result without conditional branching.
 */
export async function getUserSignatureHtml(
  base44: { asServiceRole: { entities: { EmailSignature: { filter: (q: unknown) => Promise<any[]> } } } },
  email?: string | null
): Promise<string> {
  if (!email) return '';
  try {
    const rows = await base44.asServiceRole.entities.EmailSignature.filter({ user_email: email });
    const row = rows && rows[0];
    return (row && row.signature_html) || '';
  } catch {
    return '';
  }
}