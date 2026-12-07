import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { readAll } from '../../shared/readAll.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const { accessToken } = await base44.asServiceRole.connectors.getConnection("share_point");

    const graphBase = "https://graph.microsoft.com/v1.0";
    const hostname = "tricoastreno.sharepoint.com";
    const siteRelPath = "sites/QuotationsManagement";

    // Resolve site ID
    const siteRes = await fetch(`${graphBase}/sites/${hostname}:/${siteRelPath}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const site = await siteRes.json();
    const siteId = site.id;

    // Find the lists we need
    const listsRes = await fetch(
      `${graphBase}/sites/${siteId}/lists`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const listsData = await listsRes.json();
    const allLists = listsData.value || [];

    const quotationsList = allLists.find(l => l.displayName === 'Quotations');
    const customersList = allLists.find(l => l.displayName === 'Customers' || l.displayName === 'Customer');

    if (!quotationsList) return Response.json({ error: 'Quotations list not found' }, { status: 404 });

    // Fetch all Customers for name lookup (if available)
    const customerMap = {}; // id -> { name, email, phone, address }
    if (customersList) {
      let customerUrl = `${graphBase}/sites/${siteId}/lists/${customersList.id}/items?$expand=fields&$top=500`;
      while (customerUrl) {
        const cRes = await fetch(customerUrl, { headers: { Authorization: `Bearer ${accessToken}` } });
        const cData = await cRes.json();
        for (const item of (cData.value || [])) {
          const f = item.fields;
          customerMap[f.id] = {
            name: f.Title || f.CustomerName || f.FullName || '',
            email: f.Email || f.CustomerEmail || '',
            phone: f.Phone || f.PhoneNumber || '',
            address: f.Address || f.StreetAddress || '',
          };
        }
        customerUrl = cData['@odata.nextLink'] || null;
      }
    }

    // Fetch ALL Quotation items with pagination
    let allItems = [];
    let nextUrl = `${graphBase}/sites/${siteId}/lists/${quotationsList.id}/items?$expand=fields&$top=500`;
    while (nextUrl) {
      const res = await fetch(nextUrl, { headers: { Authorization: `Bearer ${accessToken}` } });
      const data = await res.json();
      allItems = allItems.concat(data.value || []);
      nextUrl = data['@odata.nextLink'] || null;
    }

    // Get existing imported quotes to avoid duplicates
    const { items: existingQuotes, truncated } = await readAll(base44.asServiceRole.entities.Quote, {}, { fields: ['id', 'sharepoint_id'] }); // L27: all quotes, not the newest 2,000
    // The duplicate guard needs every quote: with an incomplete list it would import copies
    if (truncated) return Response.json({ error: 'Too many quotes to check for duplicates safely; nothing was imported.' }, { status: 409 });
    const existingSharePointIds = new Set(
      existingQuotes.filter(q => q.sharepoint_id).map(q => q.sharepoint_id)
    );

    const STATUS_MAP = {
      'Draft': 'Draft',
      'In-progress': 'In-progress',
      'In Progress': 'In-progress',
      'Sent': 'Sent',
      'Sold': 'Sold',
      'Sold Paid in Full': 'Sold Paid in Full',
    };

    let imported = 0;
    let skipped = 0;
    const errors = [];

    for (const item of allItems) {
      const f = item.fields;
      const spId = String(f.id);

      if (existingSharePointIds.has(spId)) {
        skipped++;
        continue;
      }

      // Resolve customer
      const customerId = f.CustomerLookupId ? String(f.CustomerLookupId) : null;
      const customer = customerId ? customerMap[customerId] : null;
      const customerName = customer?.name || f.Title || `Customer ${customerId || 'Unknown'}`;
      const customerEmail = customer?.email || '';
      const customerPhone = customer?.phone || '';
      const customerAddress = customer?.address || '';

      const status = STATUS_MAP[f.Status] || 'Draft';
      const totalAfterTax = parseFloat(f.Totalaftertax) || 0;
      const totalCost = parseFloat(f.TotalCost) || 0;
      const materialCost = parseFloat(f.MaterialCost) || 0;
      const tax = parseFloat(f.Tax) || 0;
      const quoteDate = f.QuoteDate ? f.QuoteDate.split('T')[0] : null;

      // HD fee is stored as a string like "2,052.0384"
      const hdFeeRaw = f.HomeDepo_x0020_12_x0025_;
      const hdFee = hdFeeRaw ? parseFloat(String(hdFeeRaw).replace(/,/g, '')) : 0;

      const quotePayload = {
        sharepoint_id: spId,
        quote_number: `SP-${spId}`,
        customer_name: customerName,
        customer_email: customerEmail,
        customer_phone: customerPhone,
        customer_address: customerAddress,
        status,
        region: f.Region || '',
        sales_rep_name: f.SalesRepName || '',
        sales_rep_email: f.SalesRepEmail || '',
        quote_date: quoteDate,
        service_total: totalCost - materialCost,
        material_total: materialCost,
        tax_amount: tax,
        total: totalAfterTax || totalCost,
        subtotal: totalCost,
        optional_line_items: f.Optionallineitems || f.Notes || '',
        condo_charge_enabled: f.Condo === true,
        management_fee: hdFee,
        management_fee_enabled: hdFee > 0,
      };

      try {
        await base44.asServiceRole.entities.Quote.create(quotePayload);
        imported++;
      } catch (err) {
        errors.push({ spId, error: err.message });
      }
    }

    return Response.json({ success: true, imported, skipped, total: allItems.length, errors });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});