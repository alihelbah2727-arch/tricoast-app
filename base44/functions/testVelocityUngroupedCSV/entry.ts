import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const exportDate = body.export_date || '2026-07-08';
    const address = body.address || 'VELOCITY';

    const items = await base44.asServiceRole.entities.Inventory.filter({
      address,
      export_date: exportDate,
      is_draft: false
    });

    // Exact replica of buildUngroupedCSV from PrepCenterExportButton.jsx
    const headers = ['fulfillment_type','date','retailer','order_number','item_name','color','brand_sku','size','quantity','asin','amazon_sku','unit_cost','list_price','client_notes','trackings','sold_as','units_per_pack'];

    const formatDateU = (dateStr) => {
      if (!dateStr) return '';
      const [y, m, d] = dateStr.split('-');
      return `${m}/${d}/${y}`;
    };

    const escapeU = (val) => {
      const str = String(val ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const rows = items.map(item => {
      const trackingNums = (item.trackings || []).map(t => t.tracking_number).filter(Boolean);
      const trackingsStr = trackingNums.length > 0 ? trackingNums.join(', ') : (item.tracking_number || 'n/a');
      return [
        item.fulfillment_type || '',
        formatDateU(item.export_date),
        item.supplier || '',
        item.order_number || '',
        item.product_name || '',
        '', '', '',
        item.prep_center_quantity ?? '',
        item.asin || '',
        item.sku || '',
        item.cost_price ?? '',
        item.list_price || '',
        item.notes || '',
        trackingsStr,
        item.sold_as || '',
        item.sold_as === 'individual' ? '' : (item.units_per_pack ?? '')
      ];
    });

    const csv = [headers, ...rows].map(row => row.map(escapeU).join(',')).join('\n');

    return Response.json({ csv, row_count: items.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});