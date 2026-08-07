import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    let { quoteId, taxRate, afsItems, parentQuote } = body || {};
    if (!quoteId || quoteId === 'new') return Response.json({ error: 'quoteId required' }, { status: 400 });
    if (!Array.isArray(afsItems) || afsItems.length === 0) return Response.json({ error: 'No AFS items provided' }, { status: 400 });

    // Authorize: caller must be the parent quote's sales rep or an admin/manager/finance
    const parents = await base44.asServiceRole.entities.Quote.filter({ id: quoteId });
    const parent = parents && parents[0];
    if (!parent) return Response.json({ error: 'Parent quote not found' }, { status: 404 });
    const authorized = user.email === parent.sales_rep_email
      || ['admin', 'sales_manager', 'data_admin', 'finance'].includes(user.role);
    if (!authorized) return Response.json({ error: 'Not authorized for this quote' }, { status: 403 });

    const rate = parseFloat(taxRate) || parent.tax_rate || 13;
    const num = (v) => parseFloat(v) || 0;
    const compute = (it) => {
      const qty = num(it.quantity) || 1;
      const originalVal = num(it.retail) > 0 ? num(it.retail) : num(it.total_allowance);
      const afsTotal = num(it.price_per_unit_sold) * qty;
      const diff = afsTotal - originalVal;
      return { qty, originalVal, afsTotal, diff };
    };
    // Dedupe AFS items by material+sku so duplicate parent material rows can't produce duplicate adjustment lines
    {
      const seen = new Set();
      afsItems = afsItems.filter((it) => {
        const key = `${it.material}__${it.sku || ''}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }
    const totalDiff = afsItems.reduce((sum, it) => sum + compute(it).diff, 0);
    const taxAmount = totalDiff * (rate / 100);
    const total = totalDiff + taxAmount;
    const notesLines = afsItems.map((it) => {
      const { originalVal, afsTotal, diff } = compute(it);
      const sign = diff >= 0 ? '+' : '-';
      return `${it.material} (${it.sku || ''}): Original $${originalVal.toFixed(2)}, AFS $${afsTotal.toFixed(2)}, Diff ${sign}$${Math.abs(diff).toFixed(2)}`;
    });

    // Idempotent: reuse existing AFS add-on if present (refresh its line items + total)
    const addons = await base44.asServiceRole.entities.Quote.filter({ parent_quote_id: quoteId });
    const existing = addons.find((a) => a.renovation_type === 'AFS Add-on');
    const today = new Date().toISOString().split('T')[0];
    const shared = {
      tax_rate: rate,
      service_total: totalDiff,
      material_total: 0,
      subtotal: totalDiff,
      tax_amount: taxAmount,
      total,
      notes: `AFS Add-on:\n${notesLines.join('\n')}`,
      sales_rep_email: parent.sales_rep_email || '',
      sales_rep_name: parent.sales_rep_name || '',
    };
    let addonId;
    let action;
    if (existing) {
      // Clear prior adjustment lines cleanly so re-editing never leaves stale/orphaned lines.
      // deleteMany is a single bulk op (more reliable than parallel single deletes whose errors were swallowed).
      await base44.asServiceRole.entities.ServiceLineItem.deleteMany({ quote_id: existing.id });
      await base44.asServiceRole.entities.Quote.update(existing.id, { ...shared, quote_date: today });
      addonId = existing.id;
      action = 'updated';
    } else {
      const pq = parentQuote || {};
      const created = await base44.asServiceRole.entities.Quote.create({
        quote_number: `TC-${today.replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`,
        parent_quote_id: quoteId,
        customer_id: pq.customer_id || parent.customer_id || '',
        customer_name: pq.customer_name || parent.customer_name || '',
        customer_email: pq.customer_email || parent.customer_email || '',
        customer_phone: pq.customer_phone || parent.customer_phone || '',
        customer_address: pq.customer_address || parent.customer_address || '',
        store_number: pq.store_number || parent.store_number || '',
        store_name: pq.store_name || parent.store_name || '',
        district: pq.district || parent.district || '',
        region: pq.region || parent.region || '',
        sales_rep_name: parent.sales_rep_name || '',
        sales_rep_email: parent.sales_rep_email || '',
        renovation_type: 'AFS Add-on',
        quote_date: today,
        status: 'Pending',
        ...shared,
      });
      addonId = created.id;
      action = 'created';
    }
    await Promise.all(afsItems.map((it) => {
      const { originalVal, afsTotal, diff } = compute(it);
      const sign = diff >= 0 ? '+' : '-';
      return base44.asServiceRole.entities.ServiceLineItem.create({
        quote_id: addonId,
        category: 'AFS Adjustment',
        service_type: 'AFS Adjustment',
        line_item_name: `${sign} AFS Adjustment — ${it.material}`,
        description: `Price after signing adjustment for ${it.material} (SKU: ${it.sku || 'N/A'}). Original: $${originalVal.toFixed(2)}, AFS: $${afsTotal.toFixed(2)}. Net: ${sign}$${Math.abs(diff).toFixed(2)}.`,
        quantity: 1,
        unit_price: diff,
        total_price: diff,
        is_custom: false,
        is_optional: false,
        approval_status: 'N/A',
      });
    }));
    return Response.json({ success: true, action, addonId, total });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}