import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { lookupPrice } from '../../shared/homeDepotPriceLookup.ts';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { sku, productName } = await req.json();
    const query = (sku || productName || '').trim();
    if (!query) return Response.json({ error: 'sku or productName is required' }, { status: 400 });

    const result = await lookupPrice(base44, query);
    return Response.json({
      success: true,
      sku: result.sku || query,
      product_name: result.product_name || null,
      price: result.price || null,
      unit_price: result.unit_price ?? null,
      product_url: result.product_url || null,
      not_found: !result.product_name && result.unit_price == null,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}