import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const GRAPH_BASE = "https://graph.microsoft.com/v1.0";

async function batchGraphRequests(accessToken, requests) {
  // Graph batch supports up to 20 requests at a time
  const results = [];
  for (let i = 0; i < requests.length; i += 20) {
    const chunk = requests.slice(i, i + 20).map((r, idx) => ({ id: String(idx + 1), ...r }));
    const res = await fetch(`${GRAPH_BASE}/$batch`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests: chunk }),
    });
    const data = await res.json();
    results.push(...(data.responses || []));
  }
  return results;
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const { accessToken } = await base44.asServiceRole.connectors.getConnection("share_point");

    // Resolve tenant dynamically then find site
    const rootRes = await fetch(`${GRAPH_BASE}/sites/root`, { headers: { Authorization: `Bearer ${accessToken}` } });
    const rootData = await rootRes.json();
    const tenant = rootData.siteCollection?.hostname;
    if (!tenant) throw new Error('Could not resolve SharePoint tenant');

    const siteRes = await fetch(`${GRAPH_BASE}/sites/${tenant}:/sites/QuotationsManagement`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const site = await siteRes.json();
    const siteId = site.id;
    if (!siteId) throw new Error('Could not resolve SharePoint site: ' + JSON.stringify(site));

    // Find the Quotations list
    const listsRes = await fetch(`${GRAPH_BASE}/sites/${siteId}/lists`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const listsData = await listsRes.json();
    const quotationsList = (listsData.value || []).find(l => l.displayName === 'Quotations');
    if (!quotationsList) return Response.json({ error: 'Quotations list not found on SharePoint' }, { status: 404 });

    // Fetch existing SP items to detect updates
    let spItems = [];
    let nextUrl = `${GRAPH_BASE}/sites/${siteId}/lists/${quotationsList.id}/items?$expand=fields&$top=500`;
    while (nextUrl) {
      const res = await fetch(nextUrl, { headers: { Authorization: `Bearer ${accessToken}` } });
      const data = await res.json();
      spItems = spItems.concat(data.value || []);
      nextUrl = data['@odata.nextLink'] || null;
    }

    const spIdToItemId = {};
    for (const item of spItems) {
      if (item.fields?.id) spIdToItemId[String(item.fields.id)] = item.id;
    }

    // Fetch local quotes (limit to recent 500 to stay within timeout)
    const quotes = await base44.asServiceRole.entities.Quote.list('-created_date', 500);

    // Build batch requests
    const batchRequests = [];
    for (const q of quotes) {
      const fields = {
        Title: q.customer_name || '',
        Status: q.status || '',
        Region: q.region || '',
        SalesRepName: q.sales_rep_name || '',
        SalesRepEmail: q.sales_rep_email || '',
        QuoteDate: q.quote_date || null,
        TotalCost: q.subtotal || 0,
        MaterialCost: q.material_total || 0,
        Totalaftertax: q.total || 0,
        Tax: q.tax_amount || 0,
        Notes: (q.notes || '').substring(0, 255),
        Condo: q.condo_charge_enabled || false,
      };

      if (q.sharepoint_id && spIdToItemId[q.sharepoint_id]) {
        batchRequests.push({
          method: 'PATCH',
          url: `/sites/${siteId}/lists/${quotationsList.id}/items/${spIdToItemId[q.sharepoint_id]}/fields`,
          headers: { 'Content-Type': 'application/json' },
          body: fields,
        });
      } else {
        batchRequests.push({
          method: 'POST',
          url: `/sites/${siteId}/lists/${quotationsList.id}/items`,
          headers: { 'Content-Type': 'application/json' },
          body: { fields },
        });
      }
    }

    const responses = await batchGraphRequests(accessToken, batchRequests);
    let created = 0, updated = 0, errors = [];

    for (let i = 0; i < responses.length; i++) {
      const r = responses[i];
      if (r.status >= 200 && r.status < 300) {
        const q = quotes[i];
        if (batchRequests[i].method === 'POST' && r.body?.fields?.id) {
          await base44.asServiceRole.entities.Quote.update(q.id, { sharepoint_id: String(r.body.fields.id) });
          created++;
        } else {
          updated++;
        }
      } else {
        errors.push({ index: i, status: r.status, error: JSON.stringify(r.body) });
      }
    }

    return Response.json({ success: true, created, updated, total: quotes.length, errors });
  } catch (error) {
    console.error('exportQuotesToSharePoint error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});