import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { accessToken } = await base44.asServiceRole.connectors.getConnection('share_point');

    // Resolve site ID
    const siteRes = await fetch(
      'https://graph.microsoft.com/v1.0/sites/tricoastreno.sharepoint.com:/sites/QuotationsManagement',
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const siteData = await siteRes.json();

    if (!siteData.id) {
      return Response.json({ error: 'Could not resolve site', details: siteData }, { status: 500 });
    }

    const siteId = siteData.id;

    // Get the Stores list
    const listRes = await fetch(
      `https://graph.microsoft.com/v1.0/sites/${siteId}/lists?$filter=displayName eq 'Stores'`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const listData = await listRes.json();
    const list = listData.value?.[0];

    if (!list) {
      return Response.json({ error: 'Stores list not found', details: listData }, { status: 404 });
    }

    // Fetch all items
    const itemsRes = await fetch(
      `https://graph.microsoft.com/v1.0/sites/${siteId}/lists/${list.id}/items?$expand=fields&$top=2000`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const itemsData = await itemsRes.json();

    const items = (itemsData.value || []).map(item => item.fields);

    return Response.json({ items, count: items.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});