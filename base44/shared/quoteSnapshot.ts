/**
 * Sent-version snapshots for quotes.
 *
 * The customer quote link must never show live Quote Builder edits: it has to
 * stay exactly as it was when the customer received it. Every send therefore
 * freezes the customer-facing quote (quote record, service lines, material
 * lines and merged source quotes) into a QuoteSendSnapshot row with its own
 * unguessable token, and the link handed to the customer carries that token.
 * A revised quote simply produces the next snapshot, leaving older links intact.
 */
import { retryWithBackoff } from './retryWithBackoff.ts';
import { localizeQuoteServicesFr } from './catalogFrench.ts';

// Internal cost / margin / workflow fields that must never reach a customer.
export const QUOTE_INTERNAL_FIELDS = [
  'commission_slab', 'commission_percent', 'commission_amount', 'commission_override_by_finance',
  'consultant_paid', 'consultant_paid_date', 'consultant_paid_by',
  'materials_markup_pct', 'materials_markup',
  'approval_status', 'approved_by', 'approval_notes', 'approval_requested_at',
  'documentation_status', 'documentation_notes',
  'scheduling_notified', 'scheduling_ready', 'scheduling_ready_checked_at', 'scheduling_ready_missing',
  'trade_start_dates', 'trade_contractors', 'job_installers', 'job_accepted_by_contractor', 'job_accepted_at',
  'job_accepted_by_name', 'job_accepted_by_email', 'contractor_acceptance_verified',
  'contractor_acceptance_verified_at', 'contractor_acceptance_verified_by',
  'scope_sent_trades', 'scope_sent_versions', 'called_customer', 'called_customer_at', 'called_customer_by',
  'called_tentative_start', 'called_tentative_start_at', 'called_tentative_start_by',
  'called_confirmed_start', 'called_confirmed_start_at', 'called_confirmed_start_by',
  'scheduling_notes', 'pm_checklist', 'voc_review_status', 'voc_review_requested_at',
  'voc_review_responded_at', 'voc_customer_email_sent', 'voc_customer_email_sent_at',
];

export const SERVICE_INTERNAL_FIELDS = [
  'scope_labour_prices', 'approved_unit_price', 'approval_status', 'approved_by', 'approved_at',
  'stale_notified_at', 'is_hidden_from_subcontractor', 'include_management_fee',
  'source_quote_id', 'source_renovation_type', 'sort_order', 'assigned_scopes',
  'assigned_contractor_name', 'assigned_contractor_trade',
];

export const stripInternalFields = (obj: any, keys: string[]): any => {
  if (Array.isArray(obj)) return obj.map((o) => stripInternalFields(o, keys));
  if (!obj || typeof obj !== 'object') return obj;
  const out = { ...obj };
  for (const k of keys) delete out[k];
  return out;
};

/** Reads the live quote and shapes it exactly the way the customer view expects. */
export async function buildPublicQuotePayload(base44: any, quoteId: string) {
  const [quotesResult, services, materials] = await retryWithBackoff(() => Promise.all([
    base44.asServiceRole.entities.Quote.filter({ id: quoteId }),
    base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id: quoteId }),
    base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: quoteId }),
  ]));

  const quote = quotesResult[0] || null;
  if (!quote) return null;

  // A Quebec / French quote prints the reviewed French catalog wording for its
  // line items. If the catalog cannot be read, the English wording is kept.
  let documentServices = services;
  try {
    documentServices = await localizeQuoteServicesFr(base44, quote, services);
  } catch (_) { /* keep the English line items */ }

  // For merged quotes, expose minimal source-quote info (id, renovation_type,
  // quote_number, total) so the public view can render a separate header per
  // source quote — even when several share the same renovation type.
  let sourceQuotes: any[] = [];
  if (Array.isArray(quote.merged_from_quote_ids) && quote.merged_from_quote_ids.length > 0) {
    sourceQuotes = (await Promise.all(
      quote.merged_from_quote_ids.map((qid: string) =>
        base44.asServiceRole.entities.Quote.filter({ id: qid }).then((r: any[]) => r[0] || null).catch(() => null)
      )
    )).filter(Boolean).map((sq: any) => ({
      id: sq.id,
      quote_number: sq.quote_number || '',
      renovation_type: sq.renovation_type || '',
      total: sq.total || 0,
    }));
  }

  return {
    quote: stripInternalFields(quote, QUOTE_INTERNAL_FIELDS),
    services: stripInternalFields(documentServices, SERVICE_INTERNAL_FIELDS),
    materials: stripInternalFields(materials, SERVICE_INTERNAL_FIELDS),
    sourceQuotes,
  };
}

function newToken(): string {
  const uuid = (globalThis.crypto as any)?.randomUUID?.();
  if (uuid) return String(uuid).replace(/-/g, '');
  const bytes = new Uint8Array(16);
  (globalThis.crypto as any).getRandomValues(bytes);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Freezes the current quote as a new sent version and returns its token.
 * Each call creates a new version, so a revised quote gets its own link while
 * every earlier link keeps showing what was originally sent.
 */
export async function createQuoteSendSnapshot(base44: any, { quoteId, user, channel = 'email', recipients = [], hideMaterialPricing = false }: any) {
  const payload = await buildPublicQuotePayload(base44, quoteId);
  if (!payload) throw new Error('Quote not found');

  // Send-time display choice: the consultant may send the quote with material
  // allowances and unit prices hidden. It is frozen into this version only —
  // the quote's own saved values are never touched.
  if (hideMaterialPricing) payload.quote.hide_material_pricing = true;

  let versionNumber = 1;
  try {
    const last = await base44.asServiceRole.entities.QuoteSendSnapshot.filter(
      { quote_id: quoteId },
      { sort: '-version_number', limit: 1 }
    );
    const rows = Array.isArray(last) ? last : (last?.items || []);
    versionNumber = (rows[0]?.version_number || 0) + 1;
  } catch (_) { /* first version */ }

  const token = newToken();
  const quote = payload.quote;

  // The frozen payload is far too large for an entity field, so it is stored as
  // a private file and referenced from the snapshot record.
  const json = JSON.stringify(payload);
  const file = new File([json], `quote-version-${quoteId}-${token}.json`, { type: 'application/json' });
  const { file_uri } = await base44.asServiceRole.integrations.Core.UploadPrivateFile({ file });

  await base44.asServiceRole.entities.QuoteSendSnapshot.create({
    quote_id: quoteId,
    quote_number: quote.quote_number || '',
    customer_name: quote.customer_name || '',
    version_number: versionNumber,
    token,
    payload_uri: file_uri,
    total: quote.total || 0,
    channel,
    recipients: Array.isArray(recipients) ? recipients : [],
    sent_at: new Date().toISOString(),
    sent_by_email: user?.email || '',
    sent_by_name: user?.full_name || '',
  });

  return { token, version_number: versionNumber, total: quote.total || 0, payload };
}

/** Resolves a sent-version token to its frozen payload (null when unknown). */
export async function resolveQuoteSnapshot(base44: any, token: string, quoteId?: string) {
  const rows = await retryWithBackoff(() => base44.asServiceRole.entities.QuoteSendSnapshot.filter({ token }));
  const snapshot = rows[0] || null;
  if (!snapshot) return null;
  if (quoteId && snapshot.quote_id !== quoteId) return null;
  if (!snapshot.payload_uri) return null;
  try {
    const { signed_url } = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({
      file_uri: snapshot.payload_uri,
      expires_in: 300,
    });
    const res = await fetch(signed_url);
    if (!res.ok) return null;
    const payload = await res.json();
    return {
      ...payload,
      version: {
        token: snapshot.token,
        version_number: snapshot.version_number,
        sent_at: snapshot.sent_at,
      },
    };
  } catch (_) {
    return null;
  }
}

/** Latest sent-version token for a quote (used by copy-link / share actions). */
export async function latestQuoteSnapshotToken(base44: any, quoteId: string) {
  try {
    const last = await base44.asServiceRole.entities.QuoteSendSnapshot.filter(
      { quote_id: quoteId },
      { sort: '-version_number', limit: 1 }
    );
    const rows = Array.isArray(last) ? last : (last?.items || []);
    return rows[0]?.token || null;
  } catch (_) {
    return null;
  }
}