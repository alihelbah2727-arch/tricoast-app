// Shared among outbound send functions + the inbound webhook.
// Encodes the related record into a subaddressed Reply-To address on the
// Resend inbound domain, so replies can be matched back to the exact record.

export const INBOUND_DOMAIN = 'inbound.tricoast-os.com';

export function buildReplyTo(entityType: string, entityId: string): string | null {
  if (!entityType || !entityId) return null;
  return `reply+${entityType}.${entityId}@${INBOUND_DOMAIN}`;
}

export interface InboundMatch {
  type: string;
  id: string;
}

export function parseInboundAddress(raw?: string | null): InboundMatch | null {
  if (!raw) return null;
  const match = String(raw).match(/<([^>]+)>/);
  const email = (match ? match[1] : String(raw)).trim().toLowerCase();
  const suffix = `@${INBOUND_DOMAIN}`;
  if (!email.endsWith(suffix)) return null;
  const local = email.slice(0, email.length - suffix.length);
  if (!local.startsWith('reply+')) return null;
  const rest = local.slice('reply+'.length);
  const dot = rest.indexOf('.');
  if (dot <= 0 || dot >= rest.length - 1) return null;
  return { type: rest.slice(0, dot), id: rest.slice(dot + 1) };
}