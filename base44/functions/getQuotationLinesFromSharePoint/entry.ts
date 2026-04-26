import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { quoteId } = await req.json();

    // Get SharePoint connection
    const connector = await base44.asServiceRole.connectors.getConnection('share_point');
    const { accessToken } = connector;

    // Get tenant from Graph API
    const graphRes = await fetch('https://graph.microsoft.com/v1.0/sites/root', {
      headers: { 'Authorization': `Bearer ${accessToken}` }
    });
    const graphData = await graphRes.json();
    const tenant = graphData.webUrl?.split('/')[2].split('.')[0];

    if (!tenant) {
      throw new Error('Could not resolve tenant');
    }

    // Get QuotationsManagement site ID
    const siteRes = await fetch(
      `https://graph.microsoft.com/v1.0/sites/${tenant}.sharepoint.com:/sites/QuotationsManagement`,
      { headers: { 'Authorization': `Bearer ${accessToken}` } }
    );
    const siteData = await siteRes.json();
    const siteId = siteData.id;

    // Get Quotation Lines list ID
    const listRes = await fetch(
      `https://graph.microsoft.com/v1.0/sites/${siteId}/lists?$filter=displayName eq 'Quotation Lines'`,
      { headers: { 'Authorization': `Bearer ${accessToken}` } }
    );
    const listData = await listRes.json();
    const listId = listData.value?.[0]?.id;

    if (!listId) {
      throw new Error('Quotation Lines list not found');
    }

    // Get list items - filter by quote ID if provided
    let url = `https://graph.microsoft.com/v1.0/sites/${siteId}/lists/${listId}/items?$expand=fields`;
    if (quoteId) {
      url += `&$filter=fields/QuoteID eq '${quoteId}'`;
    }

    const itemsRes = await fetch(url, {
      headers: { 'Authorization': `Bearer ${accessToken}` }
    });
    const itemsData = await itemsRes.json();

    // Transform SharePoint fields to app format
    const lines = itemsData.value?.map(item => ({
      id: item.id,
      sharepoint_id: item.id,
      quote_id: item.fields.QuoteID,
      line_item_name: item.fields.LineItemName,
      description: item.fields.Description,
      category: item.fields.Category,
      service_type: item.fields.ServiceType,
      quantity: item.fields.Quantity || 1,
      unit_price: item.fields.UnitPrice || 0,
      total_price: (item.fields.Quantity || 1) * (item.fields.UnitPrice || 0),
      is_custom: item.fields.IsCustom || false,
      approval_status: item.fields.ApprovalStatus || 'N/A',
      approved_unit_price: item.fields.ApprovedUnitPrice,
      scope_labour_prices: {
        Labour: item.fields.Labour || 0,
        Plumbing: item.fields.Plumbing || 0,
        Electrical: item.fields.Electrical || 0,
        HVAC: item.fields.HVAC || 0,
      }
    })) || [];

    return Response.json({ lines, count: lines.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});