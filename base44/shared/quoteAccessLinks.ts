/**
 * Contract-link tokens for quotes.
 *
 * The customer contract page and the signature endpoint are open to anyone who
 * holds the link, so the link itself has to be the credential: a quote id alone
 * must never open a contract or record a signature. Every contract link
 * therefore carries a random token stored on a QuoteAccessLink row, and the
 * server validates that token against the quote before returning anything or
 * accepting a signature. One link per quote is reused across sends; revoking
 * the row stops the link immediately.
 */
import { retryWithBackoff } from './retryWithBackoff.ts';

function rows(result: any): any[] {
  if (Array.isArray(result)) return result;
  return Array.isArray(result?.items) ? result.items : [];
}

export function newAccessToken(): string {
  const uuid = (globalThis.crypto as any)?.randomUUID?.();
  if (uuid) return String(uuid).replace(/-/g, '');
  const bytes = new Uint8Array(16);
  (globalThis.crypto as any).getRandomValues(bytes);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The quote's reusable contract link, created on first request. */
export async function ensureContractLink(base44: any, quoteId: string, user?: any) {
  const existing = await retryWithBackoff(() =>
    base44.asServiceRole.entities.QuoteAccessLink.filter(
      { quote_id: quoteId, kind: 'contract', revoked: false },
      '-created_date',
      1
    )
  );
  const found = rows(existing)[0];
  if (found?.token) return found;

  return await base44.asServiceRole.entities.QuoteAccessLink.create({
    quote_id: quoteId,
    token: newAccessToken(),
    kind: 'contract',
    revoked: false,
    created_by_email: user?.email || '',
  });
}

/** Resolves a presented token to this quote's link, or null when it does not match. */
export async function resolveContractLink(base44: any, quoteId: string, token: string) {
  if (!quoteId || !token || typeof token !== 'string') return null;
  const found = rows(
    await retryWithBackoff(() =>
      base44.asServiceRole.entities.QuoteAccessLink.filter({ quote_id: quoteId, token })
    )
  )[0];
  if (!found || found.revoked === true) return null;
  return found;
}

/** Marks the link as used for signing. Never blocks the signature itself. */
export async function markLinkSigned(base44: any, link: any) {
  if (!link?.id) return;
  try {
    await base44.asServiceRole.entities.QuoteAccessLink.update(link.id, {
      signed_at: new Date().toISOString(),
    });
  } catch (_) {
    /* best-effort audit only */
  }
}