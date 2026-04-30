import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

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

    // Find the Quotations list
    const listsRes = await fetch(`${graphBase}/sites/${siteId}/lists`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const listsData = await listsRes.json();
    const allLists = listsData.value || [];
    const quotationsList = allLists.find(l => l.displayName === 'Quotations');
    if (!quotationsList) return Response.json({ error: 'Quotations list not found on SharePoint' }, { status: 404 });

    // Fetch existing SharePoint items to check for updates vs creates
    let spItems = [];
    let nextUrl = `${graphBase}/sites/${siteId}/lists/${quotationsList.id}/items?$expand=fields&$top=500`;
    while (nextUrl) {
      const res = await fetch(nextUrl, { headers: { Authorization: `Bearer ${accessToken}` } });
      const data = await res.json();
      spItems = spItems.concat(data.value || []);
      nextUrl = data['@odata.nextLink'] || null;
    }

    // Build a map of sharepoint_id -> SP item id for updates
    const spIdToItemId = {};
    for (const item of spItems) {
      spIdToItemId[String(item.fields.id)] = item.id;
    }

    // Fetch all local quotes
    const quotes = await base44.asServiceRole.entities.Quote.list('-created_date', 2000);

    let created = 0;
    let updated = 0;
    const errors = [];

    for (const q of quotes) {
      const fields = {
        Title: q.customer_name || '',
        Status: q.status || 'In-progress',
        Region: q.region || '',
        SalesRepName: q.sales_rep_name || '',
        SalesRepEmail: q.sales_rep_email || '',
        QuoteDate: q.quote_date || null,
        TotalCost: q.subtotal || 0,
        MaterialCost: q.material_total || 0,
        Totalaftertax: q.total || 0,
        Tax: q.tax_amount || 0,
        Notes: q.notes || '',
        Condo: q.condo_charge_enabled || false,
      };

      try {
        if (q.sharepoint_id && spIdToItemId[q.sharepoint_id]) {
          // Update existing SP item
          await fetch(
            `${graphBase}/sites/${siteId}/lists/${quotationsList.id}/items/${spIdToItemId[q.sharepoint_id]}/fields`,
            {
              method: 'PATCH',
              headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(fields),
            }
          );
          updated++;
        } else {
          // Create new SP item
          const createRes = await fetch(
            `${graphBase}/sites/${siteId}/lists/${quotationsList.id}/items`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ fields }),
            }
          );
          const created_item = await createRes.json();
          // Save sharepoint_id back to local quote
          if (created_item.fields?.id) {
            await base44.asServiceRole.entities.Quote.update(q.id, {
              sharepoint_id: String(created_item.fields.id),
            });
          }
          created++;
        }
      } catch (err) {
        errors.push({ quoteId: q.id, quoteNumber: q.quote_number, error: err.message });
      }
    }

    return Response.json({ success: true, created, updated, total: quotes.length, errors });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});