import { format } from 'date-fns';
import { CONSTRUCTION_ORDER } from '@/lib/quoteUtils';

const getTaxLabel = (region) => region === 'British Columbia' ? 'GST' : 'HST';

const getDesc = (s) =>
  s.description || s.labour_description || s.plumbing_description ||
  s.electrical_description || s.hvac_description || s.line_item_name || '';

/**
 * Builds the customer-facing scope of work HTML document (same as QuotePreview)
 * but with totals hidden. Used for the "General Labour" print button.
 *
 * @param {object} quote
 * @param {array}  services - ServiceLineItem records
 * @param {array}  materials - MaterialLineItem records (optional)
 * @param {array}  sourceQuotes - source quotes for merged quotes (optional)
 */
export function buildGeneralLabourScopeHtml(quote, services = [], materials = [], sourceQuotes = []) {
  const validServices = services
    .filter(s => s.line_item_name && !s.is_optional)
    .sort((a, b) => {
      const aIdx = CONSTRUCTION_ORDER.indexOf(a.service_type || a.category);
      const bIdx = CONSTRUCTION_ORDER.indexOf(b.service_type || b.category);
      return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
    });

  const grouped = {};
  validServices.forEach(s => {
    const key = s.service_type || s.category || 'Custom';
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(s);
  });

  const validMats = materials.filter(m => m.material);
  const mergedSources = (sourceQuotes || []).filter(Boolean);
  // Only treat as merged if source quotes exist AND at least some services have source_renovation_type set
  const hasSourceTypes = validServices.some(s => s.source_renovation_type);
  const isMergedQuote = mergedSources.length > 0 && hasSourceTypes;

  let serviceGroupsHtml = '';
  if (isMergedQuote) {
    // Group services by their source_renovation_type (set during merge)
    // Each merged source quote gets its own labeled section
    const sourceQuoteIds = mergedSources.map(sq => sq.id);
    // Build ordered sections using source quote order
    const usedServiceIds = new Set();
    serviceGroupsHtml = mergedSources.map((sq, sqIdx) => {
      const renoType = sq.renovation_type || '';
      const isDuplicate = mergedSources.filter(s => s.renovation_type === renoType).length > 1;
      const headerLabel = isDuplicate ? `${renoType} #${sqIdx + 1}` : renoType;
      // Match services by source_renovation_type, excluding already-used ones
      const renoServices = validServices.filter(s => {
        if (usedServiceIds.has(s.id)) return false;
        return (s.source_renovation_type || '') === renoType || (!s.source_renovation_type && sqIdx === 0);
      });
      // If no source_renovation_type match, fall back to proportional allocation (legacy)
      const servicesForSection = renoServices.length > 0 ? renoServices : [];
      servicesForSection.forEach(s => usedServiceIds.add(s.id));
      const renoGrouped = {};
      servicesForSection.forEach(s => {
        const key = s.service_type || s.category || 'General';
        if (!renoGrouped[key]) renoGrouped[key] = [];
        renoGrouped[key].push(s);
      });
      const innerHtml = [...new Set([...CONSTRUCTION_ORDER, ...Object.keys(renoGrouped)])]
        .filter(key => renoGrouped[key])
        .map(key => {
          const items = renoGrouped[key];
          const itemsHtml = items.map(s => `<li>${getDesc(s)}</li>`).join('');
          return `<div style="font-weight:700; margin:10px 0 4px 0;">${key}</div><ul style="margin:0 0 8px 18px; padding:0;">${itemsHtml}</ul>`;
        }).join('');
      return `<div style="font-weight:800; font-size:13px; margin:16px 0 6px 0; padding:4px 8px; background:#f0f0f0; border-left:3px solid #F26522;">${headerLabel}</div>${innerHtml}`;
    }).join('');
    // Append any remaining services not matched to a source quote
    const remaining = validServices.filter(s => !usedServiceIds.has(s.id));
    if (remaining.length > 0) {
      const remGrouped = {};
      remaining.forEach(s => {
        const key = s.service_type || s.category || 'General';
        if (!remGrouped[key]) remGrouped[key] = [];
        remGrouped[key].push(s);
      });
      const remHtml = [...new Set([...CONSTRUCTION_ORDER, ...Object.keys(remGrouped)])]
        .filter(key => remGrouped[key])
        .map(key => {
          const items = remGrouped[key];
          const itemsHtml = items.map(s => `<li>${getDesc(s)}</li>`).join('');
          return `<div style="font-weight:700; margin:10px 0 4px 0;">${key}</div><ul style="margin:0 0 8px 18px; padding:0;">${itemsHtml}</ul>`;
        }).join('');
      serviceGroupsHtml += `<div style="font-weight:800; font-size:13px; margin:16px 0 6px 0; padding:4px 8px; background:#f0f0f0; border-left:3px solid #F26522;">Additional Items</div>${remHtml}`;
    }
  } else {
    serviceGroupsHtml = [...new Set([...CONSTRUCTION_ORDER, ...Object.keys(grouped)])]
      .filter(key => grouped[key])
      .map(key => {
        const items = grouped[key];
        const itemsHtml = items.map(s => `<li>${getDesc(s)}</li>`).join('');
        return `<div style="font-weight:700; margin:12px 0 6px 0;">${key}</div><ul style="margin:0 0 10px 18px; padding:0;">${itemsHtml}</ul>`;
      }).join('');
  }

  const allowancesHtml = (() => {
    if (validMats.length === 0) return '';
    const items = validMats.map(m => `<li>${m.material}${m.description ? ' – ' + m.description : ''}</li>`).join('');
    return `<div style="font-weight:700; margin:12px 0 6px 0;">Allowances</div><ul style="margin:0 0 10px 18px; padding:0;">${items}</ul>`;
  })();

  const notesHtml = quote.notes
    ? `<div style="margin:20px 0; padding:12px; border:1px solid #ddd; background:#f9f9f9; font-size:14px;"><strong>Notes:</strong><br>${quote.notes.replace(/\n/g, '<br>')}</div>`
    : '';

  const quoteDate = quote.quote_date ? format(new Date(quote.quote_date), 'MMMM d, yyyy') : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>General Labour Scope – ${quote.quote_number}</title>
  <style>
    @media print { @page { size: portrait; margin: 0.5in; } body { margin: 0 !important; } }
  </style>
</head>
<body style="font-family: Arial, sans-serif; margin: 0; padding: 32px 40px; color:#111; font-size:12px; line-height:1.4; max-width: 720px; margin-left: auto; margin-right: auto;">
  <!-- Header -->
  <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; padding-bottom:14px; border-bottom:3px solid #F26522;">
    <div style="display:flex; align-items:center; gap:16px;">
      <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png" alt="TriCoast Logo" style="height:60px; width:auto;" />
      <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/1ee799ab9_image.png" alt="Home Depot Home Services" style="height:54px; object-fit:contain;" />
    </div>
    <div style="text-align:right;">
      <div style="font-size:16px; font-weight:800; color:#1B2A4A;">SCOPE OF WORK</div>
      <div style="font-size:12px; color:#555; margin-top:2px;">${quote.quote_number || ''}</div>
      <div style="font-size:11px; color:#888;">${quoteDate}</div>
    </div>
  </div>

  <!-- Customer & Consultant -->
  <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:16px;">
    <div style="background:#f6f7f8; border-radius:6px; padding:12px;">
      <div style="font-size:9px; text-transform:uppercase; color:#999; font-weight:700; margin-bottom:4px;">Customer</div>
      <div style="font-weight:700; font-size:12px;">${quote.customer_name || ''}</div>
      ${quote.customer_address ? `<div style="font-size:11px; color:#555; margin-top:2px;">${quote.customer_address}</div>` : ''}
      ${quote.customer_phone ? `<div style="font-size:11px; color:#555;">${quote.customer_phone}</div>` : ''}
    </div>
    <div style="background:#f6f7f8; border-radius:6px; padding:12px;">
      <div style="font-size:9px; text-transform:uppercase; color:#999; font-weight:700; margin-bottom:4px;">Consultant</div>
      <div style="font-weight:700; font-size:12px;">${quote.sales_rep_name || ''}</div>
      ${quote.sales_rep_email ? `<div style="font-size:11px; color:#555; margin-top:2px;">${quote.sales_rep_email}</div>` : ''}
      ${quote.store_name ? `<div style="font-size:11px; color:#555;">Store: ${quote.store_name}</div>` : ''}
    </div>
  </div>

  <!-- Scope Title -->
  <div style="text-align:center; font-weight:700; font-size:13px; margin:14px 0; padding:8px 0; border-top:1px solid #d9d9d9; border-bottom:1px solid #d9d9d9; color:#1B2A4A;">SCOPE OF WORK – ${quote.renovation_type || ''} – ${quoteDate}</div>

  ${serviceGroupsHtml}
  ${allowancesHtml}
  ${notesHtml}

  <div style="margin-top:24px; padding-top:10px; border-top:1px solid #d9d9d9; font-size:10px; color:#999; text-align:center;">Prices valid for 30 days • Home Services</div>
</body>
</html>`;
}