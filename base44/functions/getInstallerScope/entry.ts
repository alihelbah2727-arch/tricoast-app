import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

/**
 * Public resolver for a shared installer scope link.
 *
 * The installer has no app account, so access is granted by the long random
 * token in the URL created by the subcontractor. Only the fields the scope
 * document actually renders are returned — no pricing, commission or internal
 * notes leak beyond what the document itself shows.
 */
const QUOTE_FIELDS = [
  'quote_number',
  'customer_name',
  'customer_address',
  'customer_city',
  'customer_postal_code',
  'customer_phone',
  'region',
  'tax_rate',
  'renovation_type',
  'quote_date',
  'sales_rep_name',
  'after_sold_notes',
  'management_fee_enabled',
  'condo_charge_enabled',
  'scope_condo_charge_enabled',
];

const LINE_FIELDS = [
  'line_item_name',
  'description',
  'labour_description',
  'plumbing_description',
  'electrical_description',
  'hvac_description',
  'scope_description',
  'quantity',
  'unit_price',
  'scope_labour_prices',
  'assigned_scopes',
  'is_custom',
  'is_hidden_from_subcontractor',
  'include_management_fee',
  'service_type',
  'category',
];

const pick = (obj, fields) => {
  const out = {};
  for (const f of fields) {
    if (obj && obj[f] !== undefined && obj[f] !== null) out[f] = obj[f];
  }
  return out;
};

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const token = (body.token || '').toString().trim();
    if (!token) return Response.json({ error: 'token is required' }, { status: 400 });

    const svc = base44.asServiceRole;

    const links = await svc.entities.InstallerScopeLink.filter({ token }, null, 1);
    const link = (links || [])[0];
    if (!link || link.revoked) {
      return Response.json({ error: 'This scope link is no longer available' }, { status: 404 });
    }

    const quote = await svc.entities.Quote.get(link.quote_id).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!quote) return Response.json({ error: 'This scope link is no longer available' }, { status: 404 });

    const allServices = await svc.entities.ServiceLineItem.filter({ quote_id: link.quote_id }, null, 500).catch(() => []);

    // A link issued for specific lines shows only those lines; otherwise the
    // installer covers the trade's whole scope.
    const scopedIds = Array.isArray(link.line_item_ids) ? link.line_item_ids : [];
    const services = scopedIds.length
      ? (allServices || []).filter((s) => scopedIds.includes(s.id))
      : (allServices || []);

    // Prices the subcontractor set for this trade when handing it to their
    // installer. The job's own approved pricing is never changed: these replace
    // it only on the installer's document.
    const overrides = await svc.entities.InstallerScopePriceOverride
      .filter({ quote_id: link.quote_id, trade: link.trade }, null, 500)
      .catch(() => []);
    const lineOverrides = {};
    let totalOverride = null;
    (overrides || []).forEach((o) => {
      if (o.line_item_id) lineOverrides[o.line_item_id] = Number(o.price) || 0;
      else totalOverride = Number(o.price) || 0;
    });

    // What this installer is actually paid, line by line. Once the subcontractor
    // has allocated this installer's pay on a trade, that trade shows the
    // installer's pay on the document instead of the trade's full price.
    const allocations = await svc.entities.InstallerPayAllocation
      .filter({ quote_id: link.quote_id }, null, 500)
      .catch(() => []);
    const normalizeName = (value: unknown) => String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();
    const installerKey = normalizeName(link.installer_name);
    const payByTrade = {};
    (allocations || []).forEach((a) => {
      if (!a.line_item_id || !a.trade) return;
      if (normalizeName(a.installer_name) !== installerKey) return;
      if (!payByTrade[a.trade]) payByTrade[a.trade] = {};
      payByTrade[a.trade][a.line_item_id] = Number(a.amount) || 0;
    });
    const installerPayUsed = !!payByTrade[link.trade];

    const pricedServices = (services || []).map((s) => {
      const line = pick(s, LINE_FIELDS);
      const qty = Number(s.quantity) || 1;
      const prices = { ...(s.scope_labour_prices || {}) };
      Object.keys(payByTrade).forEach((trade) => {
        // The allocation is the line's total pay, so it becomes the unit price
        // the document multiplies by the line's quantity.
        prices[trade] = (payByTrade[trade][s.id] || 0) / qty;
      });
      if (!installerPayUsed && lineOverrides[s.id] !== undefined) {
        prices[link.trade] = lineOverrides[s.id];
      }
      line.scope_labour_prices = prices;
      return line;
    });

    await svc.entities.InstallerScopeLink.update(link.id, {
      view_count: (link.view_count || 0) + 1,
      last_viewed_at: new Date().toISOString(),
    }).catch(() => {});

    return Response.json({
      quote: pick(quote, QUOTE_FIELDS),
      services: pricedServices,
      trade: link.trade,
      pricing_mode: link.pricing_mode || 'totals_only',
      pricing_options: link.pricing_options || null,
      installer_name: link.installer_name || '',
      subcontractor_name: link.subcontractor_name || '',
      line_item_ids: scopedIds,
      // A trade total the subcontractor typed is the trade's price, so it never
      // replaces the installer's own pay on the document.
      total_override: installerPayUsed ? null : totalOverride,
      installer_pay_applied: installerPayUsed,
      issued_at: link.created_date || '',
    });
  } catch (error) {
    return Response.json({ error: error?.message || String(error) }, { status: 500 });
  }
}