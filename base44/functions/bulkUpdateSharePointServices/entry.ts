import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const PRICE_FIELDS = ['UnitPrice', 'Labour', 'Plumbing', 'Electrical', 'HVAC'];

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const { itemIds, percentage, operation } = await req.json();

    if (!itemIds || !Array.isArray(itemIds) || itemIds.length === 0) {
      return Response.json({ error: 'itemIds array is required' }, { status: 400 });
    }
    if (!percentage || percentage <= 0) {
      return Response.json({ error: 'percentage must be a positive number' }, { status: 400 });
    }
    if (!['add', 'subtract'].includes(operation)) {
      return Response.json({ error: 'operation must be "add" or "subtract"' }, { status: 400 });
    }

    const { accessToken } = await base44.asServiceRole.connectors.getConnection('share_point');

    // Resolve site
    const siteRes = await fetch(
      'https://graph.microsoft.com/v1.0/sites/tricoastreno.sharepoint.com:/sites/QuotationsManagement',
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const siteData = await siteRes.json();
    if (!siteData.id) {
      return Response.json({ error: 'Could not resolve site', details: siteData }, { status: 500 });
    }
    const siteId = siteData.id;

    // Get the Services list
    const listRes = await fetch(
      `https://graph.microsoft.com/v1.0/sites/${siteId}/lists?$filter=displayName eq 'Services'`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const listData = await listRes.json();
    const list = listData.value?.[0];
    if (!list) {
      return Response.json({ error: 'Services list not found' }, { status: 404 });
    }
    const listId = list.id;

    const multiplier = operation === 'add'
      ? 1 + percentage / 100
      : 1 - percentage / 100;

    const results = { updated: 0, failed: 0, errors: [] };

    for (const itemId of itemIds) {
      // Fetch current item fields
      const itemRes = await fetch(
        `https://graph.microsoft.com/v1.0/sites/${siteId}/lists/${listId}/items/${itemId}?$expand=fields`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      const itemData = await itemRes.json();
      if (!itemData.fields) {
        results.failed++;
        results.errors.push({ id: itemId, error: 'Item not found' });
        continue;
      }

      const fields = itemData.fields;
      const updatedFields = {};
      for (const f of PRICE_FIELDS) {
        const current = parseFloat(fields[f]) || 0;
        if (current > 0) {
          updatedFields[f] = Math.round(current * multiplier * 100) / 100;
        }
      }

      const patchRes = await fetch(
        `https://graph.microsoft.com/v1.0/sites/${siteId}/lists/${listId}/items/${itemId}/fields`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(updatedFields),
        }
      );

      if (patchRes.ok) {
        results.updated++;
      } else {
        const err = await patchRes.json();
        results.failed++;
        results.errors.push({ id: itemId, error: err });
      }
    }

    return Response.json({ success: true, ...results });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});