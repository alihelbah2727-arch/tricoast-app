import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import {
  loadOpenPipeline,
  filterPipelineQuotes,
  summarizeOpenPipeline,
  OPEN_PIPELINE_STATUSES,
} from '../../shared/openPipeline.ts';

/**
 * The one Open Pipeline endpoint every dashboard reads.
 * Returns Open Pipeline Value and Open Opportunity Count separately, plus the
 * contributing quotes for the inline drill-down (filterable by sales rep,
 * quote creation date, store and renovation type).
 *
 * Reads run with the service role, so the permission scope is enforced here:
 * a sales rep only ever sees their own opportunities, while admin / sales
 * manager / finance / data admin / contract admin see the full authorised set.
 */

const VIEW_ALL_ROLES = ['admin', 'data_admin', 'sales_manager', 'finance', 'contract_admin'];
const MAX_QUOTES = 300;

const pick = (value) => (typeof value === 'string' && value && value !== 'all' ? value : null);

const toQuoteRow = (quote) => ({
  id: quote.id,
  quote_number: quote.quote_number || '',
  customer_name: quote.customer_name || '',
  status: quote.status || '',
  sales_rep_name: quote.sales_rep_name || '',
  sales_rep_email: quote.sales_rep_email || '',
  store_number: quote.store_number || '',
  store_name: quote.store_name || '',
  region: quote.region || '',
  renovation_type: quote.renovation_type || '',
  created_date: quote.created_date || null,
  quote_date: quote.quote_date || null,
  pipeline_value: quote.pipeline_value || 0,
});

const uniqueOptions = (quotes, key) => {
  const seen = new Map();
  quotes.forEach((quote) => {
    const id = String(quote[key] || '').trim();
    if (!id || seen.has(id)) return;
    seen.set(id, {
      value: id,
      label: key === 'store_number' ? [quote.store_number, quote.store_name].filter(Boolean).join(' — ') : id,
      secondary: key === 'sales_rep_email' ? quote.sales_rep_name || '' : '',
    });
  });
  return Array.from(seen.values()).sort((a, b) => a.label.localeCompare(b.label));
};

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const canViewAll = VIEW_ALL_ROLES.includes(user.role);
    const regionScope = pick(body.region);

    // Load the whole open set once (service role), then scope it to the user.
    const loaded = await loadOpenPipeline(base44.asServiceRole.entities.Quote, { region: regionScope });
    const visible = canViewAll
      ? loaded.quotes
      : loaded.quotes.filter((quote) => quote.sales_rep_email === user.email || quote.created_by_id === user.id);

    const filters = {
      dateFrom: pick(body.date_from),
      dateTo: pick(body.date_to),
      salesRepEmail: canViewAll ? pick(body.sales_rep_email) : null,
      storeNumber: pick(body.store_number),
      renovationType: pick(body.renovation_type),
      region: regionScope,
    };
    const matched = filterPipelineQuotes(visible, filters);
    const summary = summarizeOpenPipeline(matched);
    const sorted = [...matched].sort((a, b) => (b.pipeline_value || 0) - (a.pipeline_value || 0));

    return Response.json({
      generated_at: new Date().toISOString(),
      value: summary.value,
      count: summary.count,
      can_view_all: canViewAll,
      scope: canViewAll ? 'all' : 'own',
      open_statuses: OPEN_PIPELINE_STATUSES,
      quotes: sorted.slice(0, MAX_QUOTES).map(toQuoteRow),
      showing: Math.min(sorted.length, MAX_QUOTES),
      truncated: loaded.truncated || sorted.length > MAX_QUOTES,
      filters: {
        restricted_to_rep: canViewAll ? null : user.email,
        options: {
          sales_reps: uniqueOptions(visible, 'sales_rep_email'),
          stores: uniqueOptions(visible, 'store_number'),
          renovation_types: uniqueOptions(visible, 'renovation_type'),
        },
      },
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}