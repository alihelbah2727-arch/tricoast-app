/**
 * Builds ONE purchase order document that holds both the finished-material
 * lines and the rough-material lines for a job, each under its own heading.
 * Used by the purchasing "Combined PO" screen.
 */
import { getPOBrandHeaderHtml } from '@/lib/poBrands';

const TH = 'background:#1B2A4A;color:white;padding:8px 12px;font-size:11px;';
const TD = 'padding:8px 12px;border-bottom:1px solid #eee;font-size:12px;';
const money = (n) => `$${Number(n || 0).toFixed(2)}`;

export function getRoughQty(item) {
  return (Number(item.store_qty) || 0) + (Number(item.shop_qty) || 0);
}

function sectionTitle(text, count) {
  return `<h3 style="font-size:13px;font-weight:700;color:#1B2A4A;margin:24px 0 8px;text-transform:uppercase;letter-spacing:.5px">${text} (${count})</h3>`;
}

function finishedTable(items) {
  const rows = items.map((m, i) => `<tr style="background:${i % 2 === 0 ? '#fff' : '#f8f9fa'}">
    <td style="${TD}">${m.quantity || 1}<span style="font-size:10px;color:#888;margin-left:2px">${m.qty_unit || 'Each'}</span></td>
    <td style="${TD}font-weight:500">${m.material}</td>
    <td style="${TD}font-family:monospace;color:#555;font-size:11px">${m.sku || '—'}</td>
    <td style="${TD}color:#666;font-size:11px">${m.description || '—'}</td>
    <td style="${TD}text-align:right;font-weight:600">${money((m.unit_price || 0) * (m.quantity || 1))}</td>
  </tr>`).join('');
  const total = items.reduce((s, m) => s + (m.unit_price || 0) * (m.quantity || 1), 0);
  return `<table style="width:100%;border-collapse:collapse"><thead><tr>
    <th style="${TH}text-align:left">Qty / Unit</th><th style="${TH}text-align:left">Item</th><th style="${TH}text-align:left">SKU</th><th style="${TH}text-align:left">Description</th><th style="${TH}text-align:right">Total</th>
  </tr></thead><tbody>${rows}</tbody>
  <tfoot><tr><td colspan="4" style="${TH}font-weight:700">Finished Subtotal</td><td style="${TH}text-align:right;font-weight:700">${money(total)}</td></tr></tfoot></table>`;
}

function roughTable(items) {
  const rows = items.map((it, i) => {
    const qty = getRoughQty(it);
    return `<tr style="background:${i % 2 === 0 ? '#fff' : '#f8f9fa'}">
    <td style="${TD}">${qty}<span style="font-size:10px;color:#888;margin-left:2px">${it.unit || ''}</span></td>
    <td style="${TD}font-weight:500">${it.description || '—'}</td>
    <td style="${TD}font-family:monospace;color:#555;font-size:11px">${it.sku || '—'}</td>
    <td style="${TD}color:#666;font-size:11px">${[it.colour, it.notes].filter(Boolean).join(' · ') || '—'}</td>
    <td style="${TD}text-align:right;font-weight:600">${it.unit_price ? money(qty * it.unit_price) : '—'}</td>
  </tr>`;
  }).join('');
  const total = items.reduce((s, it) => s + getRoughQty(it) * (it.unit_price || 0), 0);
  return `<table style="width:100%;border-collapse:collapse"><thead><tr>
    <th style="${TH}text-align:left">Qty / Unit</th><th style="${TH}text-align:left">Item</th><th style="${TH}text-align:left">SKU</th><th style="${TH}text-align:left">Colour / Notes</th><th style="${TH}text-align:right">Total</th>
  </tr></thead><tbody>${rows}</tbody>
  <tfoot><tr><td colspan="4" style="${TH}font-weight:700">Rough Subtotal</td><td style="${TH}text-align:right;font-weight:700">${money(total)}</td></tr></tfoot></table>`;
}

export function combinedPOTotal(finishedItems, roughItems) {
  return finishedItems.reduce((s, m) => s + (m.unit_price || 0) * (m.quantity || 1), 0)
    + roughItems.reduce((s, it) => s + getRoughQty(it) * (it.unit_price || 0), 0);
}

export function generateCombinedPOHtml({ quote, finishedItems, roughItems, storeInfo, deliveryType, leadNumber, creatorName, vendorInfo }) {
  const grand = combinedPOTotal(finishedItems, roughItems);
  const storeLine = storeInfo
    ? `#${storeInfo.store_number} — ${storeInfo.store_name}${storeInfo.district ? ` (${storeInfo.district})` : ''}`
    : '#____________';
  const vendorBlock = vendorInfo?.name
    ? `<div style="font-size:11px;color:#666;margin-top:8px;padding-top:6px;border-top:1px solid #eee;text-align:left"><div style="font-weight:600;color:#1B2A4A">Vendor: ${vendorInfo.name}</div>${vendorInfo.address ? `<div>${vendorInfo.address}</div>` : ''}${vendorInfo.contact_person ? `<div>Attn: ${vendorInfo.contact_person}</div>` : ''}${vendorInfo.phone ? `<div>${vendorInfo.phone}</div>` : ''}</div>`
    : '';

  return `<!DOCTYPE html><html><head><meta charset="UTF-8"/></head>
<body style="font-family:Arial,sans-serif;font-size:12px;color:#1a1a2e;padding:40px;margin:0">
<div style="display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:16px;border-bottom:3px solid #F26522;margin-bottom:8px">
  <div>${getPOBrandHeaderHtml('TriCoast', { poTypeLabel: 'Combined Purchase Order', deliveryType })}</div>
  <div style="text-align:right">
    <div style="font-size:12px;font-weight:600">${quote.quote_number || ''}</div>
    ${leadNumber ? `<div style="font-size:11px;color:#888">Lead #: ${leadNumber}</div>` : ''}
    <div style="font-size:11px;color:#666">${quote.customer_name || ''}</div>
    ${quote.customer_address ? `<div style="font-size:11px;color:#666">${quote.customer_address}</div>` : ''}
    ${creatorName ? `<div style="font-size:11px;color:#666">Created by: ${creatorName}</div>` : ''}
    <div style="font-size:11px;color:#F26522;font-weight:600;margin-top:4px">PO Store: ${storeLine}</div>
    ${vendorBlock}
  </div>
</div>
${finishedItems.length ? sectionTitle('Finished Materials', finishedItems.length) + finishedTable(finishedItems) : ''}
${roughItems.length ? sectionTitle('Rough Materials', roughItems.length) + roughTable(roughItems) : ''}
<table style="width:100%;border-collapse:collapse;margin-top:20px"><tr>
  <td style="${TH}font-size:13px;font-weight:700">Combined Total</td>
  <td style="${TH}font-size:13px;font-weight:700;text-align:right">${money(grand)}</td>
</tr></table>
</body></html>`;
}