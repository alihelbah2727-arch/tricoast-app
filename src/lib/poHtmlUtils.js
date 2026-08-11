/**
 * Generates the full PO HTML document for finished materials.
 * Used by both MaterialOrder (Send to Vendor) and PurchasingActionMenu (Send PO).
 */
export function generateFinishedPOHtml(quote, items, storeInfo = null, deliveryType = 'Delivery', leadNumber = null, creatorName = null, vendorInfo = null) {
  const totalAmount = items.reduce((sum, m) => sum + ((m.unit_price || 0) * (m.quantity || 1)), 0);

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
  th { background: #1B2A4A; color: white; text-align: left; padding: 8px 12px; font-size: 11px; font-weight: 600; }
  td { padding: 8px 12px; }
  .total-row td { font-weight: 700; background: #1B2A4A; color: white; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; padding-bottom: 16px; border-bottom: 3px solid #F26522; margin-bottom: 24px; }
</style>
</head>
<body>
<div class="header">
  <div>
    <div style="font-size:22px;font-weight:800;color:#1B2A4A"><span style="color:#F26522">Tri Coast</span> Renovations</div>
    <div style="font-size:11px;color:#555;margin-top:2px">4 Abacus Rd, Brampton, Unit 10, Ontario L6T 5J6, CA</div>
    <div style="font-size:11px;color:#555">+1 (888) 510-7366</div>
    <div style="font-size:11px;color:#888;margin-top:4px">Finished Materials PO</div>
    <div style="font-size:11px;font-weight:700;color:${deliveryType === 'Pickup' ? '#1B2A4A' : '#F26522'};margin-top:4px">${deliveryType === 'Pickup' ? '📦 Pickup' : '🚚 Delivery'}</div>
  </div>
  <div style="text-align:right">
    <div style="font-size:12px;font-weight:600">${quote.quote_number || ''}</div>
    ${leadNumber ? `<div style="font-size:11px;color:#888">Lead #: ${leadNumber}</div>` : ''}
    <div style="font-size:11px;color:#666">${quote.customer_name || ''}</div>
    ${quote.customer_address ? `<div style="font-size:11px;color:#666">${quote.customer_address}</div>` : ''}
    ${creatorName ? `<div style="font-size:11px;color:#666">Created by: ${creatorName}</div>` : ''}
    <div style="font-size:11px;color:#F26522;font-weight:600;margin-top:4px">PO Store: ${storeInfo ? `#${storeInfo.store_number} — ${storeInfo.store_name}${storeInfo.district ? ` (${storeInfo.district})` : ''}` : '#____________'}</div>
    ${vendorInfo ? `
    <div style="font-size:11px;color:#666;margin-top:8px;padding-top:6px;border-top:1px solid #eee;text-align:left">
      ${vendorInfo.name ? `<div style="font-weight:600;color:#1B2A4A">Vendor: ${vendorInfo.name}</div>` : ''}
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