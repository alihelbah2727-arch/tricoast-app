// Central Open Pipeline definition for every dashboard and report.
//
// One rule set, used by the Reporting Overview and by getOpenPipeline (the
// Sales Dashboard + Reporting drill-down), so the number can never differ
// between surfaces:
//   - only active, non-archived, non-deleted opportunities count;
//   - only open statuses count (New / Pending / Sent, plus the aliases the
//     business uses for the same stages: Draft, In-progress, Follow-up,
//     Negotiation — quotes never store those yet, but they are recognised if
//     the status set ever grows);
//   - the quote must carry a real positive value (total, else subtotal);
//   - an AFS / add-on child quote is never counted on its own: its value is
//     consolidated under its parent opportunity, so nothing is double counted.

export const OPEN_PIPELINE_STATUSES = [
  'New',
  'Pending',
  'Sent',
  'Draft',
  'In-progress',
  'In Progress',
  'Follow-up',
  'Follow up',
  'Negotiation',
];

// Listed for documentation and for any caller that needs to explain the
// exclusion. Sold / Merged / Cancelled are real Quote statuses; the rest are
// the closed stages the business names.
export const CLOSED_PIPELINE_STATUSES = [
  'Sold',
  'Sold Paid in Full',
  'Merged',
  'Cancelled',
  'Lost',
  'Declined',
  'Archived',
];

const ARCHIVED_LIFECYCLE = ['archived', 'trashed'];

/** Money value a quote contributes to the pipeline (0 when it has none). */
export const quotePipelineValue = (quote) => {
  const total = Number(quote && quote.total);
  if (Number.isFinite(total) && total > 0) return Math.round(total * 100) / 100;
  const subtotal = Number(quote && quote.subtotal);
  if (Number.isFinite(subtotal) && subtotal > 0) return Math.round(subtotal * 100) / 100;
  return 0;
};

/** Archived in any of the three ways the app archives a quote. */
export const isArchivedQuote = (quote) =>
  quote?.is_deleted === true ||
  quote?.manually_archived === true ||
  quote?.is_active === false ||
  ARCHIVED_LIFECYCLE.includes(String(quote?.lifecycle_state || '').toLowerCase());

/** An AFS / add-on child quote — consolidated under its parent, never counted alone. */
export const isChildAddOnQuote = (quote) => !!String(quote?.parent_quote_id || '').trim();

/** The single eligibility rule every surface must use. */
export const isOpenPipelineQuote = (quote) => {
  if (!quote) return false;
  if (isArchivedQuote(quote) || isChildAddOnQuote(quote)) return false;
  if (!OPEN_PIPELINE_STATUSES.includes(quote.status)) return false;
  return quotePipelineValue(quote) > 0;
};

/** Server query for the eligible candidate set (final eligibility is applied in JS). */
export const openPipelineQuery = (scope = {}) => {
  const query = {
    status: { $in: OPEN_PIPELINE_STATUSES },
    is_deleted: { $ne: true },
    manually_archived: { $ne: true },
  };
  if (scope.salesRepEmail) query.sales_rep_email = scope.salesRepEmail;
  if (scope.region) query.region = scope.region;
  return query;
};

const dayOf = (value) => String(value || '').slice(0, 10);

/** Applies the drill-down filters. The date filter is quote CREATION date. */
export const filterPipelineQuotes = (quotes, filters = {}) => {
  const from = filters.dateFrom ? dayOf(filters.dateFrom) : null;
  const to = filters.dateTo ? dayOf(filters.dateTo) : null;
  const rep = filters.salesRepEmail || null;
  const store = filters.storeNumber ? String(filters.storeNumber) : null;
  const reno = filters.renovationType || null;
  const region = filters.region || null;

  return (quotes || []).filter((quote) => {
    const created = dayOf(quote.created_date);
    if (from && created && created < from) return false;
    if (to && created && created > to) return false;
    if (rep && quote.sales_rep_email !== rep) return false;
    if (store && String(quote.store_number || '') !== store) return false;
    if (reno && quote.renovation_type !== reno) return false;
    if (region && quote.region !== region) return false;
    return true;
  });
};

/** Value + count, always reported separately. */
export const summarizeOpenPipeline = (quotes = []) => {
  const sum = (quotes || []).reduce(
    (acc, quote) => acc + Number(quote.pipeline_value ?? quotePipelineValue(quote) ?? 0),
    0,
  );
  return { value: Math.round(sum * 100) / 100, count: (quotes || []).length };
};

/**
 * Loads every open-pipeline quote the caller is allowed to see and summarises
 * it. `entityApi` is an entities client (service role): callers must apply the
 * sales-rep restriction themselves before trusting the result.
 */
export async function loadOpenPipeline(entityApi, scope = {}, opts = {}) {
  const pageSize = opts.pageSize || 500;
  const maxPages = opts.maxPages || 40;
  const query = openPipelineQuery(scope);
  const rows = [];
  let cursor = null;
  let truncated = false;

  for (let page = 0; page < maxPages; page += 1) {
    const result = await entityApi.filter(query, { sort: '-created_date', limit: pageSize, cursor });
    const items = Array.isArray(result) ? result : (result && result.items) || [];
    rows.push(...items);
    if (Array.isArray(result) || !result || !result.has_more || !result.next_cursor) break;
    cursor = result.next_cursor;
    if (page === maxPages - 1) truncated = true;
  }

  const quotes = rows
    .filter(isOpenPipelineQuote)
    .map((quote) => ({ ...quote, pipeline_value: quotePipelineValue(quote) }));

  return { quotes, ...summarizeOpenPipeline(quotes), scanned: rows.length, truncated };
}