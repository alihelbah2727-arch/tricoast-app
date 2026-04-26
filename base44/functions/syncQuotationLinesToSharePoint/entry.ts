import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { quoteId, lines } = await req.json();

    if (!quoteId || !lines || !Array.isArray(lines)) {
      return Response.json({ error: 'Missing quoteId or lines' }, { status: 400 });
    }

    // Get SharePoint connection
    const connector = await base44.asServiceRole.connectors.getConnection('share_point');
    const { accessToken } = connector;

    // Get tenant
    const graphRes = await fetch('https://graph.microsoft.com/v1.0/sites/root', {
      headers: { 'Authorization': `Bearer ${accessToken}` }
    });
    const graphData = await graphRes.json();
    const tenant = graphData.webUrl?.split('/')[2].split('.')[0];

    // Get site ID
    const siteRes = await fetch(
      `https://graph.microsoft.com/v1.0/sites/${tenant}.sharepoint.com:/sites/QuotationsManagement`,
      { headers: { 'Authorization': `Bearer ${accessToken}` } }
    );
    const siteData = await siteRes.json();
    const siteId = siteData.id;

    // Get list ID
    const listRes = await fetch(
      `https://graph.microsoft.com/v1.0/sites/${siteId}/lists?$filter=displayName eq 'Quotation Lines'`,
      { headers: { 'Authorization': `Bearer ${accessToken}` } }
    );
    const listData = await listRes.json();
    const listId = listData.value?.[0]?.id;

    if (!listId) {
      throw new Error('Quotation Lines list not found');
    }

    // Delete existing lines for this quote in SharePoint
    const existingRes = await fetch(
      `https://graph.microsoft.com/v1.0/sites/${siteId}/lists/${listId}/items?$filter=fields/QuoteID eq '${quoteId}'`,
      { headers: { 'Authorization': `Bearer ${accessToken}` } }
    );
    const existingData = await existingRes.json();
    for (const item of existingData.value || []) {
      await fetch(
        `https://graph.microsoft.com/v1.0/sites/${siteId}/lists/${listId}/items/${item.id}`,
        { method: 'DELETE', headers: { 'Authorization': `Bearer ${accessToken}` } }
      );
    }

    // Create new items
    let createdCount = 0;
    for (const line of lines.filter(l => l.line_item_name)) {
      const itemBody = {
        fields: {
          QuoteID: quoteId,
          LineItemName: line.line_item_name,
          Description: line.description || '',
          Category: line.category || '',
          ServiceType: line.service_type || '',
          Quantity: line.quantity || 1,
          UnitPrice: line.unit_price || 0,
          IsCustom: line.is_custom || false,
          ApprovalStatus: line.approval_status || 'N/A',
          ApprovedUnitPrice: line.approved_unit_price || null,
        }
      };

      await fetch(
        `https://graph.microsoft.com/v1.0/sites/${siteId}/lists/${listId}/items`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(itemBody)
        }
      );
      createdCount++;
    }

    return Response.json({ synced: createdCount });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});