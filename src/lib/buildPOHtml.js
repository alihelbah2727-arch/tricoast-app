import { format } from 'date-fns';
import { getPOBrand, getPOBrandHeaderHtml } from '@/lib/poBrands';

/**
 * Build the branded Finished Materials PO HTML used by the send-PO email flow.
 * Shared so the Edit PO panel and the Material Orders / Standalone POs tabs
 * render the exact same document a vendor receives.
 *
 * @param {object} q        { quote_number/order_number, customer_name, customer_address, order_date, quote_date, store_number }
 * @param {array}  mats     MaterialLineItem rows
 * @param {object} storeInfo  optional { store_number, store_name, district }
 * @param {object} vendor     optional { name, address, contact_person, phone, email }
 * @param {string} brand      PO brand id (default 'TriCoast')
 */
export function buildPOHtml(q, mats, storeInfo = null, vendor = null, brand = 'TriCoast') {
  const b = getPOBrand(brand);
  const totalAllowance = mats.reduce((s, m) => s + ((m.unit_price || 0) * (m.quantity || 1)), 0);
  const rows = mats.map((m, i) => `<tr style="background:${i % 2 === 0 ? 'white' : '#f8f9fa'}"><td style="padding:8px 12px;font-size:12px;border-bottom:1px solid #eee;font-weight:500">${m.material}</td><td style="padding:8px 12px;font-size:11px;border-bottom:1px solid #eee;font-family:monospace;color:#555">${m.sku || '—'}</td><td style="padding:8px 12px;font-size:11px;border-bottom:1px solid #eee;color:#555">${m.store || '—'}</td><td style="padding:8px 12px;font-size:11px;color:#666;border-bottom:1px solid #eee">${m.description || ''}</td><td style="padding:8px 12px;font-size:12px;text-align:center;border-bottom:1px solid #eee">${m.quantity}<span style="font-size:10px;color:#888;margin-left:2px">${m.qty_unit || 'Each'}</span></td><td style="padding:8px 12px;font-size:12px;text-align:right;border-bottom:1px solid #eee">$${(m.unit_price || 0).toFixed(2)}</td><td style="padding:8px 12px;font-size:12px;text-align:right;border-bottom:1px solid #eee">$${(m.material_allowance || 0).toFixed(2)}</td><td style="padding:8px 12px;font-size:12px;text-align:right;border-bottom:1px solid #eee;font-weight:600">$${((m.unit_price || 0) * (m.quantity || 1)).toFixed(2)}</td></tr>`).join('');
  const storeLine = storeInfo ? `Store #: ${storeInfo.store_number} — ${storeInfo.store_name}${storeInfo.district ? ` (${storeInfo.district})` : ''}` : (q.store_number ? `Store #: ${q.store_number}` : '');
  const vendorLines = vendor ? `<p style="font-size:11px;color:#444;margin:4px 0 0"><strong>Vendor:</strong> ${vendor.name}</p>${vendor.address ? `<p style="font-size:11px;color:#666;margin:1px 0">${vendor.address}</p>` : ''}${vendor.contact_person ? `<p style="font-size:11px;color:#666;margin:1px 0">Attn: ${vendor.contact_person}</p>` : ''}${vendor.phone ? `<p style="font-size:11px;color:#666;margin:1px 0">Tel: ${vendor.phone}</p>` : ''}${vendor.email ? `<p style="font-size:11px;color:#666;margin:1px 0">${vendor.email}</p>` : ''}` : (storeLine ? `<p style="font-size:11px;color:#888;margin:4px 0 0">${storeLine}</p>` : '');
  const orderNumber = q.quote_number || q.order_number || '';
  const dateLine = q.order_date ? format(new Date(q.order_date), 'MMM d, yyyy') : (q.quote_date ? format(new Date(q.quote_date), 'MMM d, yyyy') : '');
  return `<div style="font-family:'Inter',-apple-system,sans-serif;color:#1a1a2e;font-size:12px;margin-bottom:48px"><div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:24px;border-bottom:3px solid ${b.accent};padding-bottom:16px"><div>${getPOBrandHeaderHtml(brand, { poTypeLabel: 'Finished Materials PO' })}</div><div style="text-align:right"><p style="font-size:12px;font-weight:600;margin:0">${orderNumber}</p><p style="font-size:11px;color:#666;margin:2px 0">${q.customer_name || ''}</p>${q.customer_address ? `<p style="font-size:11px;color:#666;margin:2px 0">${q.customer_address}</p>` : ''}${dateLine ? `<p style="font-size:11px;color:#888;margin:2px 0">${dateLine}</p>` : ''}${vendorLines}</div></div><table style="width:100%;border-collapse:collapse;margin-bottom:16px"><thead><tr><th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">Material</th><th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">SKU</th><th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">Store</th><th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">Description</th><th style="background:#1B2A4A;color:white;text-align:center;padding:8px 12px;font-size:11px">Qty / Unit</th><th style="background:#1B2A4A;color:white;text-align:right;padding:8px 12px;font-size:11px">Unit Price</th><th style="background:#1B2A4A;color:white;text-align:right;padding:8px 12px;font-size:11px">Allowance</th><th style="background:#1B2A4A;color:white;text-align:right;padding:8px 12px;font-size:11px">Total</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td colspan="7" style="padding:10px 12px;font-weight:700;background:#1B2A4A;color:white;font-size:12px">Total</td><td style="padding:10px 12px;text-align:right;font-weight:700;background:#1B2A4A;color:white;font-size:12px">$${totalAllowance.toFixed(2)}</td></tr></tfoot></table></div>`;
}

/**
 * Resolve the effective vendor for a PO send: an explicit dialog selection
 * wins, then the PO's own vendor_name/email, then the first material line
 * carrying a vendor reference. Mirrors the resolution used by the existing
 * Material Orders / Standalone POs send flow so the Edit PO panel is
 * consistent with the rest of the app.
 */
export function resolvePOVendor(po, poMats, selectedVendor, vendorMap = {}) {
  if (selectedVendor) return selectedVendor;
  if (po?.vendor_name) {
    return vendorMap[po.vendor_name] || { name: po.vendor_name, email: po?.vendor_email || null, phone: null, address: null };
  }
  const withVendor = (poMats || []).find(m => m.vendor_id || m.vendor_name);
  if (!withVendor) return null;
  return vendorMap[withVendor.vendor_id] || vendorMap[withVendor.vendor_name] || (withVendor.vendor_name ? { name: withVendor.vendor_name, phone: null, email: null } : null);
}