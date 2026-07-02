import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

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
    if (!site.id) return Response.json({ error: 'SharePoint site not found', details: site }, { status: 404 });
    const siteId = site.id;

    // Find the Financial Reports list
    const listsRes = await fetch(`${graphBase}/sites/${siteId}/lists`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const listsData = await listsRes.json();
    const allLists = listsData.value || [];
    const financeList = allLists.find(l => l.displayName === 'Financial Reports');
    if (!financeList) return Response.json({ error: 'Financial Reports list not found on SharePoint. Please create it first.' }, { status: 404 });

    // Fetch existing SP items to know what to update vs create
    let spItems = [];
    let nextUrl = `${graphBase}/sites/${siteId}/lists/${financeList.id}/items?$expand=fields&$top=500`;
    while (nextUrl) {
      const res = await fetch(nextUrl, { headers: { Authorization: `Bearer ${accessToken}` } });
      const data = await res.json();
      spItems = spItems.concat(data.value || []);
      nextUrl = data['@odata.nextLink'] || null;
    }

    // Map quote_id -> SP item id
    const quoteIdToSpItemId = {};
    for (const item of spItems) {
      if (item.fields.QuoteId) quoteIdToSpItemId[item.fields.QuoteId] = item.id;
    }

    // Fetch quotes and reports in parallel
    const [quotes, reports] = await Promise.all([
      base44.asServiceRole.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full'] } }, '-created_date', 2000),
      base44.asServiceRole.entities.QuoteReport.list('-created_date', 2000),
    ]);

    // Map quote_id -> report
    const reportByQuoteId = {};
    for (const r of reports) {
      reportByQuoteId[r.quote_id] = r;
    }

    let created = 0;
    let updated = 0;
    const errors = [];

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

      try {
        if (quoteIdToSpItemId[q.id]) {
          await fetch(
            `${graphBase}/sites/${siteId}/lists/${financeList.id}/items/${quoteIdToSpItemId[q.id]}/fields`,
            {
              method: 'PATCH',
              headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
              body: JSON.stringify(fields),
            }
          );
          updated++;
        } else {
          await fetch(
            `${graphBase}/sites/${siteId}/lists/${financeList.id}/items`,
            {
              method: 'POST',
              headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ fields }),
            }
          );
          created++;
        }
      } catch (err) {
        console.error(`Error exporting quote ${q.quote_number}:`, err.message);
        errors.push({ quoteId: q.id, quoteNumber: q.quote_number, error: err.message });
      }
    }

    console.log(`Financial reports export: ${created} created, ${updated} updated, ${errors.length} errors`);
    return Response.json({ success: true, created, updated, total: quotes.length, errors });
  } catch (error) {
    console.error('exportFinancialReportsToSharePoint error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});