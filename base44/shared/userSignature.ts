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
 *
 * When `publicQuoteUrl` is provided, a QR code linking to the public estimate
 * is generated, uploaded as a real PNG image URL (so it renders in every email
 * client, including Outlook which strips base64 data-URI images), and appended
 * below the signature so the customer can scan it to open the online quote view.
 */
import { toDataURL as qrToDataURL } from 'npm:qrcode@1.5.3';

export const PUBLIC_APP_BASE = 'https://tricoast-os.base44.app';

export function buildPublicQuoteUrl(quoteId: string, versionToken?: string | null): string {
  const base = `${PUBLIC_APP_BASE}/public-quote/${quoteId}`;
  return versionToken ? `${base}/${versionToken}` : base;
}

async function generateQrImageUrl(
  base44: { asServiceRole: { entities: any; integrations: { Core: { UploadPublicFile: (args: { file: Blob }) => Promise<{ file_url: string }> } } } },
  targetUrl: string
): Promise<string> {
  const dataUrl = await qrToDataURL(targetUrl, {
    width: 184,
    margin: 1,
    color: { dark: '#1a1a1a', light: '#ffffff' },
  });
  const base64 = String(dataUrl).split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const file = new File([bytes], 'qr.png', { type: 'image/png' });
  const { file_url } = await base44.asServiceRole.integrations.Core.UploadPublicFile({ file });
  return file_url;
}

function buildQrBlock(qrImageUrl: string): string {
  return `<div style="margin-top:14px;">
  <table cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
    <tr>
      <td style="padding-right:12px;"><img src="${qrImageUrl}" alt="Scan to view your estimate" width="92" height="92" style="display:block;width:92px;height:92px;" /></td>
      <td style="vertical-align:middle; font-family:Arial, Helvetica, sans-serif; font-size:11px; color:#444444; line-height:1.4;">
        <strong style="color:#1a1a1a;">Scan to view your estimate</strong><br/>
        Point your phone camera here to open your project quote online.
      </td>
    </tr>
  </table>
</div>`;
}

export async function getUserSignatureHtml(
  base44: { asServiceRole: { entities: any; integrations: { Core: { UploadPublicFile: (args: { file: Blob }) => Promise<{ file_url: string }> } } } },
  email?: string | null,
  bodyForCheck?: string,
  publicQuoteUrl?: string
): Promise<string> {
  const bodyLower = String(bodyForCheck || '').toLowerCase();
  let signatureHtml = '';
  let signatureImageUrl = '';
  let signatureAlreadyInBody = false;

  if (email) {
    try {
      const rows: any[] = await base44.asServiceRole.entities.EmailSignature.filter({ user_email: email });
      const row = rows && rows[0];
      if (row) {
        const marker = (row.email || '').trim().toLowerCase();
        if (marker && bodyLower.includes(marker)) {
          // User already inserted their signature into the message manually — don't re-append the saved signature (or its image).
          // Still fall through so a per-quote QR (if requested) can be appended below.
          signatureAlreadyInBody = true;
        } else {
          const htmlUrl = row.signature_html_url;
          if (htmlUrl) {
            try {
              const res = await fetch(htmlUrl);
              if (res.ok) signatureHtml = await res.text();
            } catch { /* ignore fetch failure */ }
          }
          if (!signatureHtml) signatureHtml = row.signature_html || '';
        }
      }
    } catch { /* ignore */ }

    // Look up the user's uploaded branded signature image (set from the Profile page signature area).
    if (!signatureAlreadyInBody) {
      try {
        const users: any[] = await base44.asServiceRole.entities.User.filter({ email });
        const u = users && users[0];
        if (u && u.signature_image_url && !bodyLower.includes(String(u.signature_image_url).toLowerCase())) {
          signatureImageUrl = u.signature_image_url;
        }
      } catch { /* ignore */ }
    }
  }

  // Generate a QR code linking to the public estimate when requested.
  // The QR is uploaded as a real PNG URL so it renders in every email client
  // (Outlook desktop strips base64 data-URI images).
  let qrBlock = '';
  if (publicQuoteUrl) {
    try {
      const qrImageUrl = await generateQrImageUrl(base44, publicQuoteUrl);
      qrBlock = buildQrBlock(qrImageUrl);
    } catch { /* ignore QR failure */ }
  }

  if (!signatureHtml && !signatureImageUrl && !qrBlock) return '';
  const imageBlock = signatureImageUrl
    ? `<div style="margin-top:16px;"><table cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;"><tr><td style="padding-right:12px;"><img src="${signatureImageUrl}" alt="FinanceIt financing program QR" style="max-width:100%;height:auto;max-height:220px;display:block;" /></td><td style="vertical-align:top; font-family:Arial, Helvetica, sans-serif; font-size:11px; color:#444444; line-height:1.4;"><strong style="color:#1a1a1a;">FinanceIt</strong><br/>Financing program</td></tr></table></div>`
    : '';
  let result = '';
  if (signatureHtml && imageBlock) result = `${signatureHtml}${imageBlock}`;
  else result = signatureHtml || imageBlock || '';
  if (qrBlock) result = result ? `${result}${qrBlock}` : qrBlock;
  return result;
}