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
  base44: { asServiceRole: { entities: any } },
  email?: string | null,
  bodyForCheck?: string
): Promise<string> {
  if (!email) return '';
  const bodyLower = String(bodyForCheck || '').toLowerCase();
  let signatureHtml = '';
  let signatureImageUrl = '';

  try {
    const rows: any[] = await base44.asServiceRole.entities.EmailSignature.filter({ user_email: email });
    const row = rows && rows[0];
    if (row) {
      const marker = (row.email || '').trim().toLowerCase();
      if (marker && bodyLower.includes(marker)) {
        // User already inserted their signature into the message manually — don't re-append anything (including the image).
        return '';
      }
      const htmlUrl = row.signature_html_url;
      if (htmlUrl) {
        try {
          const res = await fetch(htmlUrl);
          if (res.ok) signatureHtml = await res.text();
        } catch { /* ignore fetch failure */ }
      }
      if (!signatureHtml) signatureHtml = row.signature_html || '';
    }
  } catch { /* ignore */ }

  // Look up the user's uploaded branded signature image (set from the Profile page signature area).
  try {
    const users: any[] = await base44.asServiceRole.entities.User.filter({ email });
    const u = users && users[0];
    if (u && u.signature_image_url && !bodyLower.includes(String(u.signature_image_url).toLowerCase())) {
      signatureImageUrl = u.signature_image_url;
    }
  } catch { /* ignore */ }

  if (!signatureHtml && !signatureImageUrl) return '';
  const imageBlock = signatureImageUrl
    ? `<div style="margin-top:16px;"><img src="${signatureImageUrl}" alt="Signature" style="max-width:100%;height:auto;max-height:220px;" /></div>`
    : '';
  if (signatureHtml && imageBlock) return `${signatureHtml}${imageBlock}`;
  return signatureHtml || imageBlock;
}