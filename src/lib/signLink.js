import { base44 } from '@/api/base44Client';
import { getLatestSentVersionUrl } from '@/lib/quoteVersionLink';

/**
 * Customer contract link. The token in it is issued by the server and validated
 * on every view and on the signature itself, so the link — never a bare quote
 * id — is what grants access.
 */
export async function getSignLink(quoteId) {
  const res = await base44.functions.invoke('getQuoteSignLink', { quote_id: quoteId });
  const data = res?.data || res || {};
  if (!data.token) throw new Error(data.error || 'Could not create the signing link');
  return `${window.location.origin}/sign-contract/${quoteId}/${data.token}`;
}

/**
 * Customer-facing link for a quote or a contract. The quote link shows the
 * version last sent, so it is empty until the quote has actually been sent.
 */
export async function getCustomerLink(kind, quoteId) {
  if (kind === 'contract') return await getSignLink(quoteId);
  return await getLatestSentVersionUrl(quoteId);
}