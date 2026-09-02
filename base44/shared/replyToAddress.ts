// Shared among outbound send functions + the inbound webhook.
// Encodes the related record AND the original sender into a subaddressed
// Reply-To address on the Resend inbound domain, so customer replies are
// captured in Email Logs and a copy is forwarded back to the staff member
// whose inbox should receive it.

export const INBOUND_DOMAIN = 'inbound.tricoast-os.com';

function senderEncode(email?: string | null): string {
  if (!email) return '';
  try {
    return btoa(email).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  } catch {
    return '';
  }
}

function senderDecode(enc: string): string {
  if (!enc) return '';
  try {
    const b64 = enc.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
    return atob(b64 + pad);
  } catch {
    return '';
  }
}

export function buildReplyTo(
  entityType: string,
  entityId: string,
  senderEmail?: string | null,
): string | null {
  if (!entityType) return null;
  const senderEnc = senderEncode(senderEmail);
  const candidates: string[] = [];
  if (entityId && senderEnc) candidates.push(`reply+${entityType}.${entityId}.${senderEnc}`);
  if (entityId) candidates.push(`reply+${entityType}.${entityId}`);
  if (senderEnc) candidates.push(`reply+${entityType}.${senderEnc}`);
  for (const c of candidates) {
    if (c.length <= 64) return `${c}@${INBOUND_DOMAIN}`;
  }
  return null;
}

export interface InboundMatch {
  type: string;
  id: string;
  sender: string;
}

const ID_RE = /^[0-9a-f]{24}$/;

export function parseInboundAddress(raw?: string | null): InboundMatch | null {
  if (!raw) return null;
  const match = String(raw).match(/<([^>]+)>/);
  const full = (match ? match[1] : String(raw)).trim();
  const atIdx = full.lastIndexOf('@');
  if (atIdx < 0) return null;
  const local = full.slice(0, atIdx);
  const domain = full.slice(atIdx + 1).toLowerCase();
  if (domain !== INBOUND_DOMAIN) return null;
  if (!local.startsWith('reply+')) return null;
  const rest = local.slice('reply+'.length);
  const parts = rest.split('.');
  if (parts.length === 1) return { type: parts[0], id: '', sender: '' };
  if (parts.length === 2) {
    if (ID_RE.test(parts[1])) return { type: parts[0], id: parts[1], sender: '' };
    return { type: parts[0], id: '', sender: senderDecode(parts[1]) };
  }
  // 3+ parts: [type, id, senderEnc...] (senderEnc has no dots)
  return { type: parts[0], id: parts[1], sender: senderDecode(parts.slice(2).join('')) };
}