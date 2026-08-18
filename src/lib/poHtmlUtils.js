/**
 * Generates the full PO HTML document for finished materials.
 * Used by both MaterialOrder (Send to Vendor) and PurchasingActionMenu (Send PO).
 */
import { getPOBrand, getPOBrandHeaderHtml } from '@/lib/poBrands';

export function generateFinishedPOHtml(quote, items, storeInfo = null, deliveryType = 'Delivery', leadNumber = null, creatorName = null, vendorInfo = null, brand = 'TriCoast') {
  const totalAmount = items.reduce((sum, m) => sum + ((m.unit_price || 0) * (m.quantity || 1)), 0);
  const b = getPOBrand(brand);

  const itemsHtml = items.map((m, i) => `
    <tr style="background:${i % 2 === 0 ? '#ffffff' : '#f8f9fa'}">
      <td style="padding:8px 12px;border-bottom:1px solid #eee">${m.quantity || 1}<span style="font-size:10px;color:#888;margin-left:2px">${m.qty_unit || 'Each'}</span></td>
      <td style="padding:8px 12px;border-bottom:1px solid #eee;font-weight:500">${m.material}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #eee;font-family:monospace;color:#555;font-size:11px">${m.sku || '—'}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #eee;color:#666;font-size:11px">${m.description || '—'}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #eee;text-align:right;font-weight:600">$${((m.unit_price || 0) * (m.quantity || 1)).toFixed(2)}</td>
    </tr>
  `).join('');

  return `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"/>
<style>
  body { font-family: Arial, sans-serif; font-size: 12px; color: #1a1a2e; padding: 40px; margin: 0; }
  table { width: 100%; border-collapse: collapse; margin: 20px 0; }
  th { background: ${b.darkHex}; color: white; text-align: left; padding: 8px 12px; font-size: 11px; font-weight: 600; }
  td { padding: 8px 12px; }
  .total-row td { font-weight: 700; background: ${b.darkHex}; color: white; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; padding-bottom: 16px; border-bottom: 3px solid ${b.accent}; margin-bottom: 24px; }
</style>
</head>
<body>
<div class="header">
  <div>
    ${getPOBrandHeaderHtml(brand, { poTypeLabel: 'Finished Materials PO', deliveryType })}
  </div>
  <div style="text-align:right">
    <div style="font-size:12px;font-weight:600">${quote.quote_number || ''}</div>
    ${leadNumber ? `<div style="font-size:11px;color:#888">Lead #: ${leadNumber}</div>` : ''}
    <div style="font-size:11px;color:#666">${quote.customer_name || ''}</div>
    ${quote.customer_address ? `<div style="font-size:11px;color:#666">${quote.customer_address}</div>` : ''}
    ${creatorName ? `<div style="font-size:11px;color:#666">Created by: ${creatorName}</div>` : ''}
    <div style="font-size:11px;color:${b.accent};font-weight:600;margin-top:4px">PO Store: ${storeInfo ? `#${storeInfo.store_number} — ${storeInfo.store_name}${storeInfo.district ? ` (${storeInfo.district})` : ''}` : '#____________'}</div>
    ${vendorInfo ? `
    <div style="font-size:11px;color:#666;margin-top:8px;padding-top:6px;border-top:1px solid #eee;text-align:left">
      ${vendorInfo.name ? `<div style="font-weight:600;color:${b.darkHex}">Vendor: ${vendorInfo.name}</div>` : ''}
      ${vendorInfo.address ? `<div>${vendorInfo.address}</div>` : ''}
      ${vendorInfo.contact_person ? `<div>Attn: ${vendorInfo.contact_person}</div>` : ''}
      ${vendorInfo.phone ? `<div>${vendorInfo.phone}</div>` : ''}
    </div>` : ''}
  </div>
</div>
<table>
  <thead>
    <tr>
      <th>Qty / Unit</th>
      <th>Item</th>
      <th>SKU</th>
      <th>Description</th>
      <th style="text-align:right">Total</th>
    </tr>
  </thead>
  <tbody>${itemsHtml}</tbody>
  <tfoot>
    <tr class="total-row">
      <td colspan="4">Total</td>
      <td style="text-align:right">$${totalAmount.toFixed(2)}</td>
    </tr>
  </tfoot>
</table>
</body>
</html>`;
}