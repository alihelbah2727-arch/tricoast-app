/**
 * Brand configuration for standalone Purchase Order headers.
 *
 * A PO's `brand` field (on MaterialOrder) selects which brand identity is
 * rendered on the generated standalone PO — the logo image, the header
 * accent/border color, and the table header color. Quote-linked PO sends
 * (PurchasingActionMenu / MaterialOrder.jsx) default to TriCoast because they
 * never carried a brand selection.
 */

export const PO_BRANDS = {
  TriCoast: {
    id: 'TriCoast',
    label: 'TriCoast Renovations',
    darkHex: '#1B2A4A',
    accent: '#F26522',
    logoUrl:
      'https://static.wixstatic.com/media/46ea91_10e569c1e9634be4a5d6ed39ca7d6266~mv2.png',
    address: '4 Abacus Rd, Brampton, Unit 10, Ontario L6T 5J6, CA',
    phone: '+1 (888) 510-7366',
  },
  Cerastone: {
    id: 'Cerastone',
    label: 'Cera Stone',
    darkHex: '#2A2A2A',
    accent: '#8A6D3B',
    logoUrl:
      'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/71ed4e0a4_generated_image.png',
    address: '4 Abacus Rd, Brampton, Unit 10, Ontario L6T 5J6, CA',
    phone: '+1 (888) 510-7366',
  },
};

export function getPOBrand(brand) {
  return PO_BRANDS[brand] || PO_BRANDS.TriCoast;
}

/**
 * Left-side brand header markup for the PO HTML: logo image + contact block.
 * `poTypeLabel`  — "Finished Materials PO" / "Rough Materials PO"
 * `deliveryType` — 'Delivery' | 'Pickup'
 */
export function getPOBrandHeaderHtml(brand, { poTypeLabel, deliveryType } = {}) {
  const b = getPOBrand(brand);
  const deliveryLabel = deliveryType === 'Pickup' ? '📦 Pickup' : '🚚 Delivery';
  const deliveryColor = deliveryType === 'Pickup' ? b.darkHex : b.accent;
  return `
    <div style="margin-bottom:8px"><img src="${b.logoUrl}" alt="${b.label}" style="height:42px;width:auto;display:block"/></div>
    <div style="font-size:11px;color:#555;margin-top:2px">${b.address}</div>
    <div style="font-size:11px;color:#555">${b.phone}</div>
    ${poTypeLabel ? `<div style="font-size:11px;color:#888;margin-top:4px">${poTypeLabel}</div>` : ''}
    <div style="font-size:11px;font-weight:700;color:${deliveryColor};margin-top:4px">${deliveryLabel}</div>
  `;
}