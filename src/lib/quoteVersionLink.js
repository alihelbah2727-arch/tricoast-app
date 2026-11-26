import { base44 } from '@/api/base44Client';

/**
 * Customer quote links are tied to a sent version, never to live quote data.
 * `buildVersionedQuoteUrl` builds the link for one frozen version; without a
 * token the legacy (live) link is produced as a safe fallback.
 */
export function buildVersionedQuoteUrl(quoteId, token) {
  // A customer link is only usable with its version token — the server refuses
  // a quote id on its own — so a missing token yields no link at all.
  if (!token) return '';
  return `${window.location.origin}/public-quote/${quoteId}/${token}`;
}

/**
 * Freezes the quote as it stands right now and returns that version's own link.
 * Call this immediately before a send so the customer receives exactly what
 * was on screen — later Quote Builder edits cannot reach it.
 */
export async function createSentVersionLink(quoteId, { channel = 'email', recipients = [], hideMaterialPricing = false } = {}) {
  if (!quoteId) return { url: '', token: null };
  try {
    const res = await base44.functions.invoke('createQuoteSendSnapshot', {
      quote_id: quoteId,
      channel,
      recipients,
      hide_material_pricing: hideMaterialPricing === true,
    });
    const data = res?.data || res || {};
    if (!data.token) return { url: buildVersionedQuoteUrl(quoteId), token: null };
    return {
      url: buildVersionedQuoteUrl(quoteId, data.token),
      token: data.token,
      versionNumber: data.version_number,
    };
  } catch (_) {
    return { url: buildVersionedQuoteUrl(quoteId), token: null };
  }
}

/** Token of the most recently sent version, for copy-link / share actions. */
export async function getLatestSentVersionToken(quoteId) {
  if (!quoteId) return null;
  try {
    const rows = await base44.entities.QuoteSendSnapshot.filter(
      { quote_id: quoteId },
      '-version_number',
      1
    );
    return rows?.[0]?.token || null;
  } catch (_) {
    return null;
  }
}

/** Link showing what the customer was last sent (falls back to the live link). */
export async function getLatestSentVersionUrl(quoteId) {
  const token = await getLatestSentVersionToken(quoteId);
  return buildVersionedQuoteUrl(quoteId, token);
}