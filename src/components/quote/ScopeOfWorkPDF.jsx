import React, { useState } from 'react';

import { Button } from '@/components/ui/button';
import { FileText } from 'lucide-react';
import { CONSTRUCTION_ORDER, formatCurrency } from '@/lib/quoteUtils';
import { buildMergedGroups } from '@/lib/mergedQuoteGroups';
import { formatQuoteAddress } from '@/lib/formatQuoteAddress';
import { scopeDocServices, scopeDocMaterials } from '@/lib/afsScope';
import { format } from 'date-fns';
import { isFrenchQuote } from '@/lib/catalogFrench';
import { labelFr } from '@/lib/i18n/labelTable';

// Structural identity of a scope section — the catalog trade name. A French copy
// carries the English original in `service_type_en` / `category_en`, so ordering
// and the description-suppression rules below keep working while the heading
// itself is shown in the document's language.
const tradeKey = (s) => s?.service_type_en || s?.service_type || s?.category_en || s?.category;
const tradeLabel = (items, key) => items?.[0]?.service_type || items?.[0]?.category || key;

const getTaxLabel = (region) => {
  if (region === 'Alberta' || region === 'Calgary' || region === 'Edmonton') return 'GST';
  if (region === 'British Columbia') return 'PST+GST';
  return 'HST';
};

export default function ScopeOfWorkPDF({ quote, services, materials, sourceQuotes = [] }) {
  const [notesPlacement, setNotesPlacement] = useState('Bottom');
  // The document follows the customer: a Quebec / French quote prints its own
  // labels in French (the line items arrive already localized).
  const fr = isFrenchQuote(quote);
  const t = (s) => (fr && s ? labelFr(s) : s);

  const generatePDF = () => {
    // Valid services grouped by service_type (exclude optional items). Scope
    // documents carry the service scope only, so AFS material changes (recorded
    // as 'AFS Adjustment' lines) are omitted.
    const validServices = scopeDocServices(services)
      .filter(s => s.service_type && s.line_item_name && !s.is_optional)
      .sort((a, b) => {
        const aIdx = CONSTRUCTION_ORDER.indexOf(tradeKey(a));
        const bIdx = CONSTRUCTION_ORDER.indexOf(tradeKey(b));
        return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
      });

    const groupedServices = {};
    validServices.forEach(s => {
      const key = tradeKey(s);
      if (!groupedServices[key]) groupedServices[key] = [];
      groupedServices[key].push(s);
    });

    // Materials with price or allowance > 0 — never AFS archived material changes
    const validMaterials = scopeDocMaterials(materials).filter(m => m.material && (m.unit_price > 0 || m.material_allowance > 0));

    const formattedDate = quote.quote_date
      ? format(new Date(quote.quote_date), 'dd-MMM-yyyy').toUpperCase()
      : '';

    // Combined renovation-type label for the Scope of Work title — lists all merged
    // source types (with #N suffixes for duplicates) joined by " + "; falls back to single.
    const validSources = (sourceQuotes || []).filter(Boolean);
    const mergedRenoLabel = validSources.length > 0
      ? (() => {
          const counts = {};
          validSources.forEach(sq => { const rt = sq.renovation_type || quote.renovation_type || 'Other'; counts[rt] = (counts[rt] || 0) + 1; });
          const idx = {};
          return validSources.map(sq => {
            const rt = sq.renovation_type || quote.renovation_type || 'Other';
            if (counts[rt] > 1) { idx[rt] = (idx[rt] || 0) + 1; return `${rt} #${idx[rt]}`; }
            return rt;
          }).join(' + ');
        })()
      : (quote.renovation_type || '');

    const subtotal = quote.subtotal || 0;
    const taxAmount = quote.tax_amount || 0;
    const total = quote.total || 0;
    const taxRate = quote.tax_rate || 13;
    const taxLabel = fr ? 'TPS+TVQ' : getTaxLabel(quote.region);
    const condoCharge = quote.condo_charge || 0;
    const monthlyPayment = total * 0.0233;

    const notesHtml = quote.notes
      ? `<div class="notes-box"><strong>${t('Notes:')}</strong><p>${quote.notes.replace(/\n/g, '<br/>')}</p></div>`
      : '';

    const afterSoldNotesHtml = quote.after_sold_notes
      ? `<div class="notes-box" style="border-color:#f59e0b;background:#fffbeb;"><strong>${t('After Sold Notes:')}</strong><p>${quote.after_sold_notes.replace(/\n/g, '<br/>')}</p></div>`
      : '';

    const getDesc = (s) => s.description || s.labour_description || s.plumbing_description || s.electrical_description || s.hvac_description || '';
    const optionalServiceItems = services.filter(s => s.is_optional && s.line_item_name);
    const optionalServicesHtml = optionalServiceItems.length > 0
      ? `<div class="optional-services">
          ${optionalServiceItems.map(s => `
            <div class="optional-item">
              <div class="optional-item-left">
                <strong>${s.line_item_name}</strong>
                ${getDesc(s) ? ` – <span style="color:#555;font-weight:400">${getDesc(s)}</span>` : ''}
              </div>
              ${s.unit_price > 0 ? `<div class="optional-item-price">$${(s.unit_price * (s.quantity || 1)).toFixed(2)}</div>` : ''}
            </div>`).join('')}
        </div>`
      : '';

    const optionalHtml = (optionalServiceItems.length > 0 || quote.optional_line_items)
      ? `<div class="notes-box optional-box">
          <strong>Optional Line Items</strong>
          ${optionalServicesHtml}
          ${quote.optional_line_items ? `<p>${quote.optional_line_items.replace(/\n/g, '<br/>')}</p>` : ''}
        </div>`
      : '';

    // Categories where descriptions are suppressed for dependency-linked items
    const SUPPRESS_DESC_CATEGORIES = ['Flooring', 'Wall Install'];

    const isMergedScope = validServices.some(s => s.source_quote_id || s.source_renovation_type) || (quote.merged_from_quote_ids || []).length > 0;
    const renderScopeGroup = (key, items) => {
      const suppressDesc = SUPPRESS_DESC_CATEGORIES.includes(key);
      const bullets = items.map(s => {
        const d = suppressDesc ? '' : getDesc(s);
        const desc = d ? d : '';
        return `<li>${desc || s.line_item_name}</li>`;
      }).join('');
      return `
        <div class="scope-group">
          <div class="scope-heading">${tradeLabel(items, key)}</div>
          <ul class="scope-list">${bullets}</ul>
        </div>`;
    };

    let scopeGroupsHtml;
    if (isMergedScope) {
      scopeGroupsHtml = buildMergedGroups(validServices, sourceQuotes, quote)
        .map(({ label, items: renoServices }) => {
          const renoGrouped = {};
          renoServices.forEach(s => {
            const trade = tradeKey(s);
            if (!renoGrouped[trade]) renoGrouped[trade] = [];
            renoGrouped[trade].push(s);
          });
          const innerHtml = [...new Set([...CONSTRUCTION_ORDER, ...Object.keys(renoGrouped)])]
            .filter(key => renoGrouped[key])
            .map(key => renderScopeGroup(key, renoGrouped[key]))
            .join('');
          return `<div class="reno-header">${label}</div>${innerHtml}`;
        }).join('');
    } else {
      scopeGroupsHtml = [...new Set([...CONSTRUCTION_ORDER, ...Object.keys(groupedServices)])]
        .filter(key => groupedServices[key])
        .map(key => renderScopeGroup(key, groupedServices[key]))
        .join('');
    }

    const renderMaterialCard = (m) => {
      const priceLabel = m.unit_price > 0 ? 'Unit Price' : 'Allowance';
      const priceVal = m.unit_price > 0
        ? `${Number(m.unit_price).toFixed(2)}`
        : `${Number(m.material_allowance).toFixed(2)}`;
      return `
        <div class="material-card">
          <div class="material-card-left">
            <div class="material-name">${m.material}</div>
            ${m.description ? `<div class="material-desc">${m.description}</div>` : ''}
          </div>
          <div class="material-card-right">
            <div class="material-price">${priceVal}</div>
            <div class="material-price-label">${priceLabel}</div>
          </div>
        </div>`;
    };

    let materialsHtml = '';
    if (validMaterials.length > 0) {
      const isMergedMats = validMaterials.some(m => m.source_quote_id || m.source_renovation_type) || (quote.merged_from_quote_ids || []).length > 0;
      if (isMergedMats) {
        materialsHtml = buildMergedGroups(validMaterials, sourceQuotes, quote)
          .map(({ label, items: mats }) =>
            `<div class="reno-header">${label}</div><div class="materials-grid">${mats.map(renderMaterialCard).join('')}</div>`
          ).join('');
      } else {
        materialsHtml = `<div class="section-title">${t('Material Allowances')}</div><div class="materials-grid">${validMaterials.map(renderMaterialCard).join('')}</div>`;
      }
    }

    const printWindow = window.open('', '_blank');
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Scope of Work – ${quote.quote_number}</title>
          <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body {
              font-family: Arial, Helvetica, sans-serif;
              font-size: 11px;
              color: #1a1a1a;
              padding: 36px 44px;
              position: relative;
              background: white;
            }
            .watermark {
              position: fixed;
              top: 50%;
              left: 50%;
              transform: translate(-50%, -50%) rotate(-35deg);
              font-size: 96px;
              font-weight: 900;
              color: rgba(244,121,32,0.05);
              white-space: nowrap;
              pointer-events: none;
              z-index: 0;
              letter-spacing: 4px;
            }
            .content { position: relative; z-index: 1; }

            /* Logo */
            .logo-section {
              text-align: center;
              margin-bottom: 18px;
            }
            .logo-img {
              max-width: 280px;
              height: auto;
              display: inline-block;
            }

            /* Header */
            .header {
              display: flex;
              align-items: flex-start;
              justify-content: space-between;
              border-bottom: 3px solid #F47920;
              padding-bottom: 14px;
              margin-bottom: 18px;
            }
            .header-left { display: flex; flex-direction: column; gap: 2px; }
            .brand { font-size: 20px; font-weight: 900; color: #1B2A4A; letter-spacing: -0.5px; }
            .brand span { color: #F47920; }
            .tagline { font-size: 10px; color: #555; margin-top: 4px; }
            .phone { font-size: 10px; color: #555; }
            .hd-logo-box {
              display: flex;
              flex-direction: column;
              align-items: flex-end;
              gap: 2px;
            }
            .hd-logo-box img { display: block; }

            /* Meta grid */
            .meta-grid {
              display: grid;
              grid-template-columns: 1fr 1fr;
              gap: 12px;
              margin-bottom: 16px;
            }
            .meta-box {
              background: #f6f7f8;
              border: 1px solid #e5e7eb;
              border-radius: 6px;
              padding: 12px 14px;
            }
            .meta-box h4 {
              font-size: 9px;
              text-transform: uppercase;
              letter-spacing: 0.6px;
              color: #999;
              font-weight: 700;
              margin-bottom: 6px;
            }
            .meta-box p { font-size: 11px; margin-bottom: 2px; color: #333; }
            .meta-box .name { font-weight: 700; font-size: 12px; color: #1B2A4A; }

            /* Scope title */
            .scope-title {
              font-size: 13px;
              font-weight: 800;
              color: #1B2A4A;
              text-transform: uppercase;
              letter-spacing: 0.3px;
              margin-bottom: 14px;
              padding-bottom: 6px;
              border-bottom: 1px solid #e5e7eb;
            }

            .reno-header {
              font-size: 13px;
              font-weight: 800;
              color: white;
              background: #F26522;
              padding: 6px 14px;
              border-radius: 6px;
              margin: 16px 0 10px 0;
            }

            /* Scope groups */
            .scope-group { margin-bottom: 16px; }
            .scope-heading {
              display: inline-block;
              background: #1B2A4A;
              color: white;
              font-size: 9px;
              font-weight: 700;
              text-transform: uppercase;
              letter-spacing: 1px;
              padding: 3px 10px;
              border-radius: 20px;
              margin-bottom: 8px;
            }
            .scope-list {
              list-style: none;
              padding: 0;
              display: flex;
              flex-direction: column;
              gap: 5px;
            }
            .scope-list li {
              padding: 8px 12px 8px 14px;
              font-size: 11px;
              line-height: 1.5;
              position: relative;
              background: #fff;
              border-radius: 6px;
              border: 1px solid #eef0f3;
              box-shadow: 0 1px 2px rgba(0,0,0,0.04);
            }
            .scope-list li::before {
              content: '';
              position: absolute;
              left: 0;
              top: 0;
              bottom: 0;
              width: 3px;
              background: #F47920;
              border-radius: 6px 0 0 6px;
            }

            /* Section title */
            .section-title {
              font-size: 12px;
              font-weight: 700;
              color: #1B2A4A;
              margin-bottom: 8px;
              margin-top: 16px;
            }

            /* Materials Grid */
            .materials-grid { display: flex; flex-direction: column; gap: 8px; margin-bottom: 16px; }
            .material-card {
              display: flex;
              justify-content: space-between;
              align-items: center;
              padding: 10px 14px;
              background: #f8f9fb;
              border-left: 3px solid #F47920;
              border-radius: 0 6px 6px 0;
            }
            .material-card-left { flex: 1; }
            .material-name { font-size: 11px; font-weight: 700; color: #1B2A4A; margin-bottom: 2px; }
            .material-desc { font-size: 10px; color: #777; }
            .material-card-right { text-align: right; }
            .material-price { font-size: 12px; font-weight: 800; color: #1B2A4A; }
            .material-price-label { font-size: 9px; color: #999; text-transform: uppercase; letter-spacing: 0.4px; margin-top: 1px; }

            /* Totals */
            .totals-block {
              max-width: 300px;
              margin-left: auto;
              margin-top: 16px;
            }
            .total-row-line {
              display: flex;
              justify-content: space-between;
              padding: 5px 0;
              border-bottom: 1px solid #f0f0f0;
              font-size: 11px;
            }
            .total-final {
              background: #F47920;
              color: white;
              padding: 10px 14px;
              border-radius: 6px;
              margin-top: 8px;
              display: flex;
              justify-content: space-between;
              font-size: 14px;
              font-weight: 800;
            }

            /* Financing note */
            .financing {
              margin-top: 14px;
              background: #f0f7ff;
              border: 1px solid #b3d4f5;
              border-radius: 6px;
              padding: 10px 14px;
              font-size: 11px;
              color: #1B2A4A;
            }

            /* Notes box */
            .notes-box {
              border: 1px solid #e5c84a;
              background: #fffdf0;
              border-radius: 6px;
              padding: 12px 14px;
              margin-top: 14px;
              font-size: 11px;
              color: #444;
            }
            .notes-box p { margin-top: 4px; white-space: pre-wrap; line-height: 1.5; }
            .optional-box {
              border-color: #a0c8f0;
              background: #f0f8ff;
            }
            .optional-services { margin-top: 8px; display: flex; flex-direction: column; gap: 4px; }
            .optional-item {
              display: flex;
              justify-content: space-between;
              align-items: center;
              padding: 5px 8px;
              background: white;
              border-radius: 4px;
              border: 1px solid #d9eeff;
              font-size: 11px;
            }
            .optional-item-left { flex: 1; }
            .optional-item-price { font-weight: 700; color: #1B2A4A; white-space: nowrap; margin-left: 8px; }

            /* Footer */
            .footer {
              margin-top: 32px;
              padding-top: 12px;
              border-top: 1px solid #e5e7eb;
              text-align: center;
              font-size: 10px;
              color: #999;
            }

            @media print {
              body { padding: 16px 24px; }
              @page { margin: 0.4in; size: letter; }
            }
          </style>
        </head>
        <body>
          <div class="watermark">HOME DEPOT</div>
          <div class="content">
            <!-- Logo -->
            <div class="logo-section">
              <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png" alt="TriCoast Renovations Logo" class="logo-img"/>
            </div>

            <!-- Header -->
            <div class="header">
              <div class="header-left">
                <div class="brand"><span>TriCoast</span> Renovations</div>
                <div class="tagline">${t("The Home Depot's Trusted National Renovator")}</div>
                <div class="phone">1-888-510-RENO (7366)</div>
              </div>
              <div class="hd-logo-box">
                <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/1ee799ab9_image.png" alt="Home Depot Home Services" style="height:54px; object-fit:contain;"/>
              </div>
            </div>

            <!-- Customer & Consultant -->
            <div class="meta-grid">
              <div class="meta-box">
                <h4>${t('Customer')}</h4>
                <p class="name">${quote.customer_name || ''}</p>
                ${formatQuoteAddress(quote) ? `<p>${formatQuoteAddress(quote)}</p>` : ''}
                ${quote.customer_email ? `<p>${quote.customer_email}</p>` : ''}
              </div>
              <div class="meta-box">
                <h4>${t('Consultant')}</h4>
                <p class="name">${quote.sales_rep_name || ''}</p>
                ${quote.sales_rep_email ? `<p>${quote.sales_rep_email}</p>` : ''}
                ${quote.sales_rep_phone ? `<p>${quote.sales_rep_phone}</p>` : ''}
              </div>
            </div>

            ${notesPlacement === 'Top' && quote.notes ? notesHtml : ''}

            <!-- Scope Title -->
            <div class="scope-title">
              ${t('SCOPE OF WORK')} – ${t(mergedRenoLabel)} – ${formattedDate}
            </div>

            <!-- Service Groups -->
            ${scopeGroupsHtml}

            <!-- Materials -->
            ${materialsHtml}

            <!-- Totals -->
            <div class="totals-block">
            <div class="total-row-line"><span>${t('Subtotal (pre-tax)')}</span><span>${formatCurrency(subtotal)}</span></div>
            <div class="total-row-line"><span>${taxLabel} (${taxRate}%)</span><span>${formatCurrency(taxAmount)}</span></div>
            <div class="total-final"><span>${fr ? `TOTAL (${taxLabel} incluse)` : `TOTAL (incl. ${taxLabel})`}</span><span>${formatCurrency(total)}</span></div>
            </div>

            <!-- Financing -->
            <div class="financing">
              💳 ${t('Low monthly cost on The Home Depot Project Loan')}: <strong>${monthlyPayment.toFixed(2)} ${fr ? '/mois' : '/month'}</strong>
            </div>

            ${notesPlacement === 'Bottom' && quote.notes ? notesHtml : ''}
            ${afterSoldNotesHtml}
            ${optionalHtml}

            <!-- Footer -->
            <div class="footer">Prices valid for 30 days • Home Services · Printed: ${format(new Date(), 'dd-MMM-yyyy').toUpperCase()}</div>
          </div>
        </body>
      </html>
    `);
    printWindow.document.close();
    setTimeout(() => printWindow.print(), 300);
  };

  return (
    <div className="flex items-center gap-3">
      <select
        value={notesPlacement}
        onChange={e => setNotesPlacement(e.target.value)}
        className="h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
      >
        <option value="Top">Notes at Top</option>
        <option value="Bottom">Notes at Bottom</option>
      </select>
      <Button onClick={generatePDF} className="gap-2">
        <FileText className="w-4 h-4" /> Scope of Work PDF
      </Button>
    </div>
  );
}