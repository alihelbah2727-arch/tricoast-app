import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const REGION_TO_SITE = {
  'Ontario': 'TriCoastOntario',
  'British Columbia': 'TriCoastBritishColumbia',
  'Calgary': 'TriCoastCalgary',
  'Edmonton': 'TriCoastEdmonton',
};

async function getOrCreateSharePointList(accessToken, siteId, listName) {
  const graphBase = 'https://graph.microsoft.com/v1.0';

  const listsRes = await fetch(`${graphBase}/sites/${siteId}/lists`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const listsData = await listsRes.json();
  const existing = (listsData.value || []).find(l => l.displayName === listName);
  if (existing) return existing.id;

  // Create the list
  const createRes = await fetch(`${graphBase}/sites/${siteId}/lists`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      displayName: listName,
      list: { template: 'genericList' },
    }),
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
    const graphBase = 'https://graph.microsoft.com/v1.0';

    // Resolve root tenant
    const rootRes = await fetch(`${graphBase}/sites/root`, { headers: { Authorization: `Bearer ${accessToken}` } });
    const rootData = await rootRes.json();
    const tenant = rootData.siteCollection?.hostname;
    if (!tenant) throw new Error('Could not resolve SharePoint tenant');

    // Use the main QuotationsManagement site for material orders
    const siteRes = await fetch(`${graphBase}/sites/${tenant}:/sites/QuotationsManagement`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const siteData = await siteRes.json();
    if (!siteData.id) throw new Error('Could not find QuotationsManagement site');
    const siteId = siteData.id;

    // Get or create "MaterialOrders" list
    const listId = await getOrCreateSharePointList(accessToken, siteId, 'MaterialOrders');

    // Fetch existing SP items to detect updates
    let spItems = [];
    let nextUrl = `${graphBase}/sites/${siteId}/lists/${listId}/items?$expand=fields&$top=500`;
    while (nextUrl) {
      const res = await fetch(nextUrl, { headers: { Authorization: `Bearer ${accessToken}` } });
      const data = await res.json();
      spItems = spItems.concat(data.value || []);
      nextUrl = data['@odata.nextLink'] || null;
    }
    // Map by quote_id + material description for de-duplication
    const spKeyToItemId = {};
    for (const item of spItems) {
      const key = `${item.fields.QuoteId || ''}_${item.fields.Title || ''}`;
      spKeyToItemId[key] = item.id;
    }

    // Fetch sold quotes and their materials
    const allQuotes = await base44.asServiceRole.entities.Quote.list('-created_date', 2000);
    const soldQuotes = allQuotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full');
    const allMaterials = await base44.asServiceRole.entities.MaterialLineItem.list('-created_date', 5000);

    let processed = 0;
    const errors = [];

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
          Description: m.description || '',
          QuoteStatus: quote.status || '',
        };

        const key = `${quote.id}_${m.material}`;
        try {
          if (spKeyToItemId[key]) {
            await fetch(`${graphBase}/sites/${siteId}/lists/${listId}/items/${spKeyToItemId[key]}/fields`, {
              method: 'PATCH',
              headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
              body: JSON.stringify(fields),
            });
          } else {
            await fetch(`${graphBase}/sites/${siteId}/lists/${listId}/items`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ fields }),
            });
          }
          processed++;
        } catch (err) {
          console.error(`Error exporting material ${m.id}:`, err.message);
          errors.push({ quoteId: quote.id, materialId: m.id, error: err.message });
        }
      }
    }

    return Response.json({ success: true, processed, soldQuoteCount: soldQuotes.length, errors });
  } catch (error) {
    console.error('exportMaterialOrdersToSharePoint error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});