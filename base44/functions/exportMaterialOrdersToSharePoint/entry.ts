import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const GRAPH_BASE = 'https://graph.microsoft.com/v1.0';

async function batchGraphRequests(accessToken, requests) {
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

async function getOrCreateList(accessToken, siteId, listName) {
  const listsRes = await fetch(`${GRAPH_BASE}/sites/${siteId}/lists`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const listsData = await listsRes.json();
  const existing = (listsData.value || []).find(l => l.displayName === listName);
  if (existing) return existing.id;
  const createRes = await fetch(`${GRAPH_BASE}/sites/${siteId}/lists`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName: listName, list: { template: 'genericList' } }),
  });
  const created = await createRes.json();
  return created.id;
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const { accessToken } = await base44.asServiceRole.connectors.getConnection('share_point');

    // Resolve site
    const rootRes = await fetch(`${GRAPH_BASE}/sites/root`, { headers: { Authorization: `Bearer ${accessToken}` } });
    const rootData = await rootRes.json();
    const tenant = rootData.siteCollection?.hostname;
    if (!tenant) throw new Error('Could not resolve SharePoint tenant');

    const siteRes = await fetch(`${GRAPH_BASE}/sites/${tenant}:/sites/QuotationsManagement`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const siteData = await siteRes.json();
    if (!siteData.id) throw new Error('Could not find QuotationsManagement site');
    const siteId = siteData.id;

    const listId = await getOrCreateList(accessToken, siteId, 'MaterialOrders');

    // Fetch existing SP items
    let spItems = [];
    let nextUrl = `${GRAPH_BASE}/sites/${siteId}/lists/${listId}/items?$expand=fields&$top=500`;
    while (nextUrl) {
      const res = await fetch(nextUrl, { headers: { Authorization: `Bearer ${accessToken}` } });
      const data = await res.json();
      spItems = spItems.concat(data.value || []);
      nextUrl = data['@odata.nextLink'] || null;
    }
    const spKeyToItemId = {};
    for (const item of spItems) {
      const key = `${item.fields?.QuoteId || ''}_${item.fields?.Title || ''}`;
      spKeyToItemId[key] = item.id;
    }

    // Fetch sold quotes and materials (limit to keep within timeout)
    const allQuotes = await base44.asServiceRole.entities.Quote.list('-created_date', 500);
    const soldQuotes = allQuotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full');
    const allMaterials = await base44.asServiceRole.entities.MaterialLineItem.list('-created_date', 2000);

    const batchRequests = [];
    const batchMeta = [];

    for (const quote of soldQuotes) {
      const materials = allMaterials.filter(m => m.quote_id === quote.id && m.material);
      for (const m of materials) {
        const fields = {
          Title: m.material || '',
          QuoteId: quote.id,
          QuoteNumber: quote.quote_number || '',
          CustomerName: quote.customer_name || '',
          Region: quote.region || '',
          SalesRep: quote.sales_rep_name || '',
          SKU: m.sku || '',
          Store: m.store || '',
          Quantity: String(m.quantity || 1),
          UnitPrice: String(m.unit_price || 0),
          Allowance: String(m.material_allowance || 0),
          TotalAllowance: String(m.total_allowance || 0),
          Description: (m.description || '').substring(0, 255),
          QuoteStatus: quote.status || '',
        };
        const key = `${quote.id}_${m.material}`;
        if (spKeyToItemId[key]) {
          batchRequests.push({
            method: 'PATCH',
            url: `/sites/${siteId}/lists/${listId}/items/${spKeyToItemId[key]}/fields`,
            headers: { 'Content-Type': 'application/json' },
            body: fields,
          });
        } else {
          batchRequests.push({
            method: 'POST',
            url: `/sites/${siteId}/lists/${listId}/items`,
            headers: { 'Content-Type': 'application/json' },
            body: { fields },
          });
        }
        batchMeta.push({ quoteId: quote.id, materialId: m.id });
      }
    }

    const responses = await batchGraphRequests(accessToken, batchRequests);
    let processed = 0, errors = [];
    for (let i = 0; i < responses.length; i++) {
      const r = responses[i];
      if (r.status >= 200 && r.status < 300) {
        processed++;
      } else {
        errors.push({ ...batchMeta[i], status: r.status, error: JSON.stringify(r.body) });
      }
    }

    return Response.json({ success: true, processed, soldQuoteCount: soldQuotes.length, errors });
  } catch (error) {
    console.error('exportMaterialOrdersToSharePoint error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});