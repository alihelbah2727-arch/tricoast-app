import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { readAll } from '../../shared/readAll.ts';

const GRAPH_BASE = "https://graph.microsoft.com/v1.0";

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
  const listsRes = await fetch(`${GRAPH_BASE}/sites/${siteId}/lists?$top=200`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const listsData = await listsRes.json();
  const existing = (listsData.value || []).find(l => l.displayName?.toLowerCase() === listName.toLowerCase());
  if (existing) return existing.id;
  const createRes = await fetch(`${GRAPH_BASE}/sites/${siteId}/lists`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName: listName, list: { template: 'genericList' } }),
  });
  const created = await createRes.json();
  if (!created.id) throw new Error(`Failed to create list "${listName}": ${JSON.stringify(created)}`);
  return created.id;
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
    if (!site.id) return Response.json({ error: 'SharePoint site not found', details: site }, { status: 404 });
    const siteId = site.id;

    // Find or create the Financial Reports list
    const financeListId = await getOrCreateList(accessToken, siteId, 'Financial Reports');

    // Fetch existing SP items
    let spItems = [];
    let nextUrl = `${GRAPH_BASE}/sites/${siteId}/lists/${financeListId}/items?$expand=fields&$top=500`;
    while (nextUrl) {
      const res = await fetch(nextUrl, { headers: { Authorization: `Bearer ${accessToken}` } });
      const data = await res.json();
      spItems = spItems.concat(data.value || []);
      nextUrl = data['@odata.nextLink'] || null;
    }
    const quoteIdToSpItemId = {};
    for (const item of spItems) {
      if (item.fields?.QuoteId) quoteIdToSpItemId[item.fields.QuoteId] = item.id;
    }

    // Fetch quotes and reports in parallel
    const [quotes, reports] = await Promise.all([
      // L27: every sold quote, not only the newest 500 (the export runs in one pass, so older sold jobs were never exported)
      readAll(base44.asServiceRole.entities.Quote, { status: { $in: ['Sold', 'Sold Paid in Full'] } }).then((r) => r.items),
      readAll(base44.asServiceRole.entities.QuoteReport, {}).then((r) => r.items), // L27: every schedule, so older sold quotes are not exported without theirs
    ]);

    const reportByQuoteId = {};
    for (const r of reports) reportByQuoteId[r.quote_id] = r;

    const batchRequests = [];
    for (const q of quotes) {
      const r = reportByQuoteId[q.id] || {};
      const totalPaid = (r.payment_1_verified ? (r.payment_1_amount || 0) : 0)
        + (r.payment_2_verified ? (r.payment_2_amount || 0) : 0)
        + (r.payment_3_verified ? (r.payment_3_amount || 0) : 0);

      const fields = {
        Title: q.customer_name || '',
        QuoteId: q.id,
        QuoteNumber: q.quote_number || '',
        Status: q.status || '',
        Region: q.region || '',
        SalesRepName: q.sales_rep_name || '',
        SalesRepEmail: q.sales_rep_email || '',
        QuoteDate: q.quote_date || null,
        SubTotal: q.subtotal || 0,
        TaxAmount: q.tax_amount || 0,
        Total: q.total || 0,
        CommissionAmount: q.commission_amount || 0,
        ConsultantPaid: q.consultant_paid || false,
        Payment1Amount: r.payment_1_amount || 0,
        Payment1Date: r.payment_1_date || null,
        Payment1Verified: r.payment_1_verified || false,
        Payment2Amount: r.payment_2_amount || 0,
        Payment2Date: r.payment_2_date || null,
        Payment2Verified: r.payment_2_verified || false,
        Payment3Amount: r.payment_3_amount || 0,
        Payment3Date: r.payment_3_date || null,
        Payment3Verified: r.payment_3_verified || false,
        TotalVerifiedPayments: totalPaid,
        LabourCost: r.labour_cost || 0,
        PlumbingCost: r.plumbing_cost || 0,
        ElectricalCost: r.electrical_cost || 0,
        HvacCost: r.hvac_cost || 0,
        DocumentationStatus: q.documentation_status || '',
      };

      if (quoteIdToSpItemId[q.id]) {
        batchRequests.push({
          method: 'PATCH',
          url: `/sites/${siteId}/lists/${financeListId}/items/${quoteIdToSpItemId[q.id]}/fields`,
          headers: { 'Content-Type': 'application/json' },
          body: fields,
        });
      } else {
        batchRequests.push({
          method: 'POST',
          url: `/sites/${siteId}/lists/${financeListId}/items`,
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
        batchRequests[i].method === 'POST' ? created++ : updated++;
      } else {
        errors.push({ index: i, status: r.status, error: JSON.stringify(r.body) });
      }
    }

    console.log(`Financial reports export: ${created} created, ${updated} updated, ${errors.length} errors`);
    return Response.json({ success: true, created, updated, total: quotes.length, errors });
  } catch (error) {
    console.error('exportFinancialReportsToSharePoint error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});