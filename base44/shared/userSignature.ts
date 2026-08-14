/**
 * Looks up the saved email signature HTML for a given app user (by email).
 * The signature HTML is stored as an uploaded file (signature_html_url) and
 * fetched on demand, because the rendered HTML (with inline base64 logos) is
 * too large for an entity field. Legacy records may still hold signature_html.
 *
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
    if (!row) return '';
    const marker = (row.email || '').trim().toLowerCase();
    if (marker && String(bodyForCheck || '').toLowerCase().includes(marker)) return '';

    const url = row.signature_html_url;
    if (url) {
      const res = await fetch(url);
      if (res.ok) return await res.text();
    }
    // Fallback for legacy records that still store the HTML inline.
    return row.signature_html || '';
  } catch {
    return '';
  }
}