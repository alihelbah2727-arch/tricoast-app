import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { isFrenchQuote, localizeQuoteServicesFr } from '../../shared/catalogFrench.ts';
import { renovationTypeFr } from '../../shared/renovationTypesFr.ts';

const DOCRAPTOR_API_KEY = Deno.env.get('DOCRAPTOR_API_KEY');

const CONSTRUCTION_ORDER = [
  'Demolition (3PC)', 'Demolition',
  'Framing / drywall', 'Structural / Door Install',
  'Tub / Shower Area',
  'Flooring and Wall Install', 'Floor and Wall Install',
  'Plumbing', 'Plummbing - Existing',
  'Electrical', 'HVAC',
  'Drywall / Tape', 'Painting',
  'Disposal ', 'Powder Room', 'Flooring / Trim / Doors',
  'Kitchen Installation ', 'Backsplash', 'Stairs', 'Appliances', 'Laundry room', 'Flooring',
  'Add ons / custom finishes', 'Add ons / Custom Finishes', 'Shower Glass Options',
  'Custom', 'Tub-To-Shower',
];

const getTaxLabel = (region) => region === 'British Columbia' ? 'GST' : 'HST';
const getDesc = (s) => s.description || s.labour_description || s.plumbing_description || s.electrical_description || s.hvac_description || s.line_item_name || '';

// Format description with bullet points for PDF (converts lines starting with - or • to proper bullets)
const formatDescForPDF = (desc) => {
  if (!desc) return '';
  const lines = desc.split('\n').filter(l => l.trim() !== '');
  const hasBullets = lines.some(line => line.trim().startsWith('-') || line.trim().startsWith('•'));

  if (hasBullets) {
    return lines.map(line => {
      const isBullet = line.trim().startsWith('-') || line.trim().startsWith('•');
      if (isBullet) {
        return `<div style="display:flex;gap:4px;"><span style="color:#F26522;font-weight:700;">•</span><span>${line.replace(/^[-•]\s*/, '').trim()}</span></div>`;
      }
      return `<div>${line}</div>`;
    }).join('');
  }
  return desc;
};

Deno.serve(async (req) => {
  try {
    const { quote_id } = await req.json();
    if (!quote_id) return Response.json({ error: 'Missing quote_id' }, { status: 400 });

    const base44 = createClientFromRequest(req);

    // Require an authenticated user before generating or serving any quote PDF
    let me;
    try {
      me = await base44.auth.me();
    } catch (_) { /* not authenticated */ }
    if (!me) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const [quotes, rawServices, materials] = await Promise.all([
      base44.asServiceRole.entities.Quote.filter({ id: quote_id }),
      base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id }),
      base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id }),
    ]);

    const quote = quotes[0];
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });

    // A Quebec / French customer receives this document in French: the reviewed
    // catalog wording for the line items, French wording for the document's own
    // labels. Every other quote prints exactly as before.
    const fr = isFrenchQuote(quote);
    const L = (en: string, french: string) => (fr ? french : en);
    const services = fr ? await localizeQuoteServicesFr(base44, quote, rawServices) : rawServices;

    // Fetch source quotes if merged
    const mergedFromIds = quote.merged_from_quote_ids || [];
    const sourceQuotes = mergedFromIds.length > 0
      ? (await Promise.all(mergedFromIds.map(qid => base44.asServiceRole.entities.Quote.filter({ id: qid }).then(r => r[0])))).filter(Boolean)
      : [];

    const validServices = services
      .filter(s => s.line_item_name && !s.is_optional && (s.category || s.service_type || s.is_custom))
      .sort((a, b) => {
        // French copies keep the English catalog trade name — order on that.
        const aIdx = CONSTRUCTION_ORDER.indexOf(a.service_type_en || a.service_type || a.category_en || a.category);
        const bIdx = CONSTRUCTION_ORDER.indexOf(b.service_type_en || b.service_type || b.category_en || b.category);
        return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
      });

    const validMaterials = materials.filter(m => m.material);
    const optionalServices = services.filter(s => s.is_optional && s.line_item_name);

    const subtotal = quote.subtotal || 0;
    const total = quote.total || 0;
    const condoCharge = quote.condo_charge || 0;
    const monthly = total > 0 ? total * 0.00899 : 0;
    const taxLabel = fr ? 'TPS+TVQ' : getTaxLabel(quote.region);

    const quoteDate = quote.quote_date
      ? new Date(quote.quote_date).toLocaleDateString(fr ? 'fr-CA' : 'en-CA', { year: 'numeric', month: 'long', day: 'numeric' })
      : '';

    const logoUrl = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png';
    const hdLogoUrl = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/1ee799ab9_image.png';

    // Build service groups HTML — bullet list style matching buildScopeHTML / Print PDF
    const isMergedQuote = sourceQuotes.length > 0;
    let serviceGroupsHtml = '';

    if (isMergedQuote) {
      const renoTypes = [...new Set(validServices.map(s => s.source_renovation_type || quote.renovation_type || ''))];
      serviceGroupsHtml = renoTypes.map(renoType => {
        const renoServices = validServices.filter(s => (s.source_renovation_type || quote.renovation_type || '') === renoType);
        const renoGrouped = {};
        renoServices.forEach(s => {
          const key = s.service_type || s.category;
          if (!renoGrouped[key]) renoGrouped[key] = [];
          renoGrouped[key].push(s);
        });
        const innerHtml = [...new Set([...CONSTRUCTION_ORDER, ...Object.keys(renoGrouped)])]
          .filter(key => renoGrouped[key])
          .map(key => {
            const items = renoGrouped[key];
            const listItems = items.map(s => `<li>${formatDescForPDF(getDesc(s))}</li>`).join('');
            return `<div style="font-weight:700;margin:10px 0 4px 0;">${key}</div><ul style="margin:0 0 8px 18px;padding:0;">${listItems}</ul>`;
          }).join('');
        return `<div style="font-weight:800;font-size:13px;margin:16px 0 6px 0;padding:4px 8px;background:#f0f0f0;border-left:3px solid #F26522;">${fr ? renovationTypeFr(renoType) : renoType}</div>${innerHtml}`;
      }).join('');
    } else {
      const grouped = {};
      validServices.forEach(s => {
        const key = s.service_type || s.category;
        if (!grouped[key]) grouped[key] = [];
        grouped[key].push(s);
      });
      serviceGroupsHtml = [...new Set([...CONSTRUCTION_ORDER, ...Object.keys(grouped)])]
        .filter(key => grouped[key])
        .map(key => {
          const items = grouped[key];
          const listItems = items.map(s => `<li>${formatDescForPDF(getDesc(s))}</li>`).join('');
          return `<div style="font-weight:700;margin:12px 0 6px 0;">${key}</div><ul style="margin:0 0 10px 18px;padding:0;">${listItems}</ul>`;
        }).join('');
    }

    // Allowances as bullet list (matching buildScopeHTML)
    const allowancesHtml = validMaterials.length > 0 ? `
      <div style="font-weight:700;margin:12px 0 6px 0;">${L('Allowances', 'Provisions')}</div>
      <ul style="margin:0 0 10px 18px;padding:0;">
        ${validMaterials.map(m => {
          const effectivePrice = (m.unit_price || 0) > 0 ? m.unit_price : (m.material_allowance || 0);
          const rowTotal = effectivePrice * (m.quantity || 1);
          const label = effectivePrice > 0 ? ` (${(m.unit_price || 0) > 0 ? L('unit price', 'prix unitaire') : L('allowance', 'provision')} ${rowTotal.toFixed(2)})` : '';
          const matDesc = m.description ? formatDescForPDF(m.description) : '';
          return `<li>${m.material}${matDesc ? ' – ' + matDesc : ''}${label}</li>`;
        }).join('')}
      </ul>` : '';

    // Merged from breakdown
    const mergedBreakdownHtml = sourceQuotes.length > 0 ? `
      <div style="margin-top:16px;border:1px solid #e5e7eb;border-radius:8px;padding:12px;background:#f8f9fa;">
        <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#888;letter-spacing:0.5px;margin-bottom:8px;">${L('Merged From', 'Fusionné de')}</div>
        ${sourceQuotes.map(sq => `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0;border-bottom:1px solid #eee;font-size:12px;">
            <div>
              <span style="font-family:monospace;color:#F26522;font-weight:600;">${sq.quote_number}</span>
              ${sq.renovation_type ? `<span style="color:#6b7280;margin-left:6px;">· ${sq.renovation_type}</span>` : ''}
            </div>
            <span style="font-weight:600;">${(sq.total || 0).toFixed(2)}</span>
          </div>`).join('')}
      </div>` : '';

    // Optional items
    const optionalHtml = (optionalServices.length > 0 || quote.optional_line_items) ? `
      <div style="margin:20px 0;padding:12px;border:1px solid #a0c8f0;background:#f0f8ff;font-size:12px;border-radius:6px;">
        <strong>${L('Optional Line Items', 'Postes optionnels')}</strong>
        ${optionalServices.map(s => `<div style="display:flex;justify-content:space-between;padding:5px 8px;background:white;border-radius:4px;border:1px solid #d9eeff;margin-top:4px;font-size:11px;">
          <span style="color:#555;">${s.description || s.line_item_name}</span>
          ${s.unit_price > 0 ? `<span style="font-weight:700;margin-left:12px;white-space:nowrap;">${s.unit_price.toFixed(2)}</span>` : ''}
        </div>`).join('')}
        ${quote.optional_line_items ? `<div style="margin-top:6px;font-size:11px;white-space:pre-wrap;">${quote.optional_line_items}</div>` : ''}
      </div>` : '';

    // Notes
    const notesHtml = quote.notes ? `
      <div style="margin:20px 0;padding:12px;border:1px solid #ddd;background:#f9f9f9;font-size:12px;">
        <strong>${L('Notes:', 'Notes :')}</strong><br>${quote.notes.replace(/\n/g, '<br>')}
      </div>` : '';

    const html = `<!DOCTYPE html>
<html lang="${fr ? 'fr' : 'en'}">
<head>
<meta charset="UTF-8"/>
<title>${L('Quote', 'Soumission')} ${quote.quote_number}</title>
<style>
  @media print { @page { size: portrait; margin: 0.5in; } body { margin: 0 !important; } }
  body { font-family: Arial, sans-serif; margin: 0; padding: 32px 40px; color: #111; font-size: 12px; line-height: 1.4; max-width: 720px; margin-left: auto; margin-right: auto; }
  ul { line-height: 1.6; }
  li { margin-bottom: 2px; }
</style>
</head>
<body>
  <!-- Header -->
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;padding-bottom:14px;border-bottom:3px solid #F26522;">
    <div style="display:flex;align-items:center;gap:16px;">
      <img src="${logoUrl}" alt="TriCoast Logo" style="height:60px;width:auto;"/>
      <img src="${hdLogoUrl}" alt="Home Depot Home Services" style="height:54px;object-fit:contain;"/>
    </div>
    <div style="text-align:right;">
      <div style="font-size:16px;font-weight:800;color:#1B2A4A;">${L('QUOTATION', 'SOUMISSION')}</div>
      <div style="font-size:12px;color:#555;margin-top:2px;">${quote.quote_number || ''}</div>
      <div style="font-size:11px;color:#888;">${quoteDate}</div>
    </div>
  </div>

  <!-- Customer & Consultant -->
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px;">
    <div style="background:#f6f7f8;border-radius:6px;padding:12px;">
      <div style="font-size:9px;text-transform:uppercase;color:#999;font-weight:700;margin-bottom:4px;">${L('Customer', 'Client')}</div>
      <div style="font-weight:700;font-size:12px;">${quote.customer_name || ''}</div>
      ${quote.customer_address ? `<div style="font-size:11px;color:#555;margin-top:2px;">${quote.customer_address}</div>` : ''}
      ${quote.customer_email ? `<div style="font-size:11px;color:#555;">${quote.customer_email}</div>` : ''}
      ${quote.customer_phone ? `<div style="font-size:11px;color:#555;">${quote.customer_phone}</div>` : ''}
    </div>
    <div style="background:#f6f7f8;border-radius:6px;padding:12px;">
      <div style="font-size:9px;text-transform:uppercase;color:#999;font-weight:700;margin-bottom:4px;">${L('Consultant', 'Consultant')}</div>
      <div style="font-weight:700;font-size:12px;">${quote.sales_rep_name || ''}</div>
      ${quote.sales_rep_email ? `<div style="font-size:11px;color:#555;margin-top:2px;">${quote.sales_rep_email}</div>` : ''}
      ${quote.sales_rep_phone ? `<div style="font-size:11px;color:#555;">${quote.sales_rep_phone}</div>` : ''}
      ${quote.store_name ? `<div style="font-size:11px;color:#555;">${L('Store', 'Magasin')}: ${quote.store_name}${quote.store_number ? ' (' + quote.store_number + ')' : ''}</div>` : ''}
    </div>
  </div>

  <!-- Scope Title -->
  <div style="text-align:center;font-weight:700;font-size:13px;margin:14px 0;padding:8px 0;border-top:1px solid #d9d9d9;border-bottom:1px solid #d9d9d9;color:#1B2A4A;">
    ${L('SCOPE OF WORK', 'PORTÉE DES TRAVAUX')} – ${fr ? renovationTypeFr(quote.renovation_type || '') : (quote.renovation_type || '')} – ${quoteDate}
  </div>

  ${serviceGroupsHtml}
  ${allowancesHtml}
  ${mergedBreakdownHtml}

  <!-- Totals -->
  <div style="margin-top:16px;border-top:1px solid #d9d9d9;padding-top:12px;max-width:280px;margin-left:auto;">
    <table style="width:100%;border-collapse:collapse;font-size:12px;">
      ${condoCharge > 0 ? `<tr><td style="color:#666;padding:3px 0;">${L('Condo Surcharge (10%):', 'Frais de copropriété (10 %) :')}</td><td style="text-align:right;font-weight:600;">${condoCharge.toFixed(2)}</td></tr>` : ''}
      <tr>
        <td style="color:#666;padding:3px 0;">${L('Subtotal:', 'Sous-total :')}</td>
        <td style="text-align:right;font-weight:600;">${subtotal.toFixed(2)} <span style="font-weight:400;color:#888;">(+${taxLabel})</span></td>
      </tr>
    </table>
  </div>
  ${monthly > 0 ? `<div style="color:#666;font-size:11px;margin-top:8px;text-align:right;">${L('Low monthly cost on The Home Depot Project Loan', 'Versement mensuel abordable avec le prêt de projet Home Depot')}: <strong>${fr ? `${monthly.toFixed(2).replace('.', ',')} $ par mois pendant 60 mois à 8,99 % (taux annuel)` : `$${monthly.toFixed(2)} per month for 60 months at 8.99% APR`}</strong> — <a href="https://www.financeit.ca/s/2XdDYg" style="color:#F26522;">${L('Apply here', 'Demander ici')}</a></div>` : ''}

  ${notesHtml}
  ${optionalHtml}

  <div style="margin-top:24px;padding-top:10px;border-top:1px solid #d9d9d9;font-size:10px;color:#999;text-align:center;">
    ${L('Prices valid for 30 days • Home Services', 'Prix valides 30 jours • Services d’installation')}
  </div>
</body>
</html>`;

    const docraptorRes = await fetch('https://docraptor.com/docs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_credentials: DOCRAPTOR_API_KEY,
        doc: {
          document_content: html,
          type: 'pdf',
          test: false,
          prince_options: { media: 'print' },
        },
      }),
    });

    if (!docraptorRes.ok) {
      const errText = await docraptorRes.text();
      return Response.json({ error: 'PDF generation failed', details: errText }, { status: 500 });
    }

    const pdfBuffer = await docraptorRes.arrayBuffer();
    const pdfBlob = new Blob([pdfBuffer], { type: 'application/pdf' });
    const safeName = (str) => (str || '').replace(/[^a-zA-Z0-9]/g, '_');
    const pdfFileName = `quote-${safeName(quote.customer_name)}-${safeName(quote.renovation_type)}-${quote.quote_number || quote_id}.pdf`;
    const pdfFile = new File([pdfBlob], pdfFileName, { type: 'application/pdf' });

    const uploadResult = await base44.asServiceRole.integrations.Core.UploadFile({ file: pdfFile });
    return Response.json({ file_url: uploadResult.file_url });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});