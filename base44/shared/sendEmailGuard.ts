/**
 * Guard rules for the generic outbound email endpoint.
 *
 * The endpoint sends through the company's own mail account, so who is sending
 * is decided by the verified session — never by the request body. These helpers
 * are pure so the identity rule and the attachment rule can be pinned by tests.
 */

/** Attachments are documents and images only — never archives or executables. */
export const ALLOWED_ATTACHMENT_EXTENSIONS = [
  'pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'csv', 'txt', 'md', 'ics', 'xlsx', 'docx',
];

/** Inline attachments are capped so one request can never carry an oversized payload. */
export const MAX_INLINE_ATTACHMENT_BYTES = 8 * 1024 * 1024;

export type SenderIdentity = { email: string; name: string };

/**
 * The sender of an email is the signed-in user, full stop.
 * Request-provided `sent_by_email` / `from_name` are ignored, so a caller can
 * never send as somebody else.
 */
export function resolveSenderIdentity(user: any): SenderIdentity | null {
  const email = String(user?.email || '').trim().toLowerCase();
  if (!user || !email.includes('@')) return null;
  const name = String(user?.full_name || user?.display_name || '').trim();
  return { email, name: name || email };
}

/**
 * A recipient has to look like an address before it is handed to the mail
 * provider. Anything without an "@" and a domain is dropped rather than sent,
 * so a malformed request cannot push junk into the delivery log.
 */
export function isDeliverableAddress(email: string): boolean {
  const value = String(email || '').trim();
  return /^[^\s@]+@[^\s@]+$/.test(value);
}

/**
 * A subject is a single header line. Line breaks are stripped so request input
 * can never add extra headers, and the length is capped.
 */
export function sanitizeSubject(subject: string): string {
  return String(subject || '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, 200);
}

export function attachmentExtension(filename: string): string {
  const clean = String(filename || '').trim();
  const dot = clean.lastIndexOf('.');
  return dot === -1 ? '' : clean.slice(dot + 1).toLowerCase();
}

/**
 * Validate an inline (base64) attachment. Only documents and images with an
 * allowed extension are accepted, within the size cap. A URL is deliberately not
 * supported: the server never fetches an address supplied by a request.
 */
export function validateInlineAttachment(
  filename: string,
  base64: string,
): { ok: true; filename: string; content: string } | { ok: false; reason: string } {
  const name = String(filename || '').trim();
  const content = String(base64 || '').trim();
  if (!name || !content) return { ok: false, reason: 'Attachment name and content are both required.' };
  if (!ALLOWED_ATTACHMENT_EXTENSIONS.includes(attachmentExtension(name))) {
    return { ok: false, reason: 'That file type cannot be attached to an email.' };
  }
  // base64 is 4 characters per 3 bytes; a little slack for padding.
  const approxBytes = Math.ceil((content.length * 3) / 4);
  if (approxBytes > MAX_INLINE_ATTACHMENT_BYTES) {
    return { ok: false, reason: 'That attachment is too large to email.' };
  }
  return { ok: true, filename: name, content };
}