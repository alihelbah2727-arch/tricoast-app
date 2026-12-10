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

/** The General Labour scope of work is shown price-free, so only its wording is returned. */
const GL_FIELDS = [
  // The id lets the document drop any line it has already listed for the trade.
  'id',
  'line_item_name',
  'description',
  'labour_description',
  'plumbing_description',
  'electrical_description',
  'hvac_description',
  'service_type',
  'category',
  'is_custom',
];

/** The same trade routing the scope documents use, so "the whole trade" is measurable. */
function inTrade(s, trade) {
  const cat = s.service_type || s.category || '';
  if (trade === 'Labour') {
    return !['Plumbing', 'Electrical', 'HVAC'].includes(cat)
      && (s.assigned_scopes?.includes('Labour') || (s.scope_labour_prices?.Labour || 0) > 0 || (s.unit_price || 0) > 0);
  }
  return s.assigned_scopes?.includes(trade) || (s.scope_labour_prices?.[trade] || 0) > 0;
}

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
    (overrides || []).forEach((o) => {
      // A trade-wide total is the subcontractor's own figure for the whole
      // scope and is never printed on an installer's document: an installer
      // sees only the prices set for their lines.
      if (o.line_item_id) lineOverrides[o.line_item_id] = Number(o.price) || 0;
    });

    // The amount the subcontractor set aside for THIS installer on each line.
    // When it is set it replaces the trade's installer price on this installer's
    // document, so the installer is never shown the whole scope payout.
    const payAllocations = await svc.entities.InstallerPayAllocation
      .filter({ quote_id: link.quote_id, trade: link.trade }, null, 500)
      .catch(() => []);
    const nameKey = (v) => (v || '').replace(/\s+/g, ' ').trim().toLowerCase();
    // A link issued without an installer still belongs to the one installer the
    // subcontractor set pay for on this trade, so it never falls back to the
    // trade's whole payout.
    const payInstallers = [...new Set((payAllocations || [])
      .map((a) => nameKey(a.installer_name))
      .filter(Boolean))];
    const installerKey = nameKey(link.installer_name) || (payInstallers.length === 1 ? payInstallers[0] : '');
    const payByLine = {};
    (payAllocations || []).forEach((a) => {
      if (!a.line_item_id) return;
      if (!installerKey) return;
      if (nameKey(a.installer_name) !== installerKey) return;
      payByLine[a.line_item_id] = Number(a.amount) || 0;
    });

    // Once the subcontractor has set this installer's pay, the document prices
    // every line from that pay alone: a line with nothing set for this
    // installer is not their money, so it carries no amount.
    // Pay exists on the trade but belongs to no single installer we can name:
    // the document shows no payout rather than the trade's whole amount.
    const hasPay = installerKey ? Object.keys(payByLine).length > 0 : payInstallers.length > 0;
    const pricedServices = (services || []).map((s) => {
      const line = pick(s, LINE_FIELDS);
      const qty = Number(s.quantity) || 1;
      if (payByLine[s.id] !== undefined) {
        // The allocation is the line's total for this installer; the document
        // renders unit price × quantity, so store it per unit.
        line.scope_labour_prices = { ...(s.scope_labour_prices || {}), [link.trade]: payByLine[s.id] / qty };
      } else if (lineOverrides[s.id] !== undefined) {
        line.scope_labour_prices = { ...(s.scope_labour_prices || {}), [link.trade]: lineOverrides[s.id] };
      } else if (hasPay) {
        line.scope_labour_prices = { ...(s.scope_labour_prices || {}), [link.trade]: 0 };
      }
      return line;
    });

    // The job's own General Labour scope of work, sent with the link when the
    // "General labour" option is on: the whole job's scope, not only the lines
    // this installer is assigned.
    const pricingOptions = Array.isArray(link.pricing_options) ? link.pricing_options : [];
    const generalLabourServices = pricingOptions.includes('general_labour')
      ? (allServices || [])
        .filter((s) => s.line_item_name && !s.is_optional && !s.is_hidden_from_subcontractor
          && (s.category || s.service_type || s.is_custom))
        .map((s) => pick(s, GL_FIELDS))
      : [];

    await svc.entities.InstallerScopeLink.update(link.id, {
      view_count: (link.view_count || 0) + 1,
      last_viewed_at: new Date().toISOString(),
    }).catch(() => {});

    return Response.json({
      quote: pick(quote, QUOTE_FIELDS),
      services: pricedServices,
      general_labour_services: generalLabourServices,
      trade: link.trade,
      pricing_mode: link.pricing_mode || 'totals_only',
      pricing_options: link.pricing_options || null,
      installer_name: link.installer_name || '',
      subcontractor_name: link.subcontractor_name || '',
      line_item_ids: scopedIds,
      // Installer documents are always priced line by line — never from the
      // subcontractor's trade-wide total.
      total_override: null,
      issued_at: link.created_date || '',
    });
  } catch (error) {
    return Response.json({ error: error?.message || String(error) }, { status: 500 });
  }
}