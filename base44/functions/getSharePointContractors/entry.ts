import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { accessToken } = await base44.asServiceRole.connectors.getConnection("share_point");

    const graphBase = "https://graph.microsoft.com/v1.0";
    const hostname = "tricoastreno.sharepoint.com";
    const siteRelPath = "sites/QuotationsManagement";

    // Resolve site ID
    const siteRes = await fetch(`${graphBase}/sites/${hostname}:/${siteRelPath}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!siteRes.ok) {
      const err = await siteRes.text();
      return Response.json({ error: `Site lookup failed: ${err}` }, { status: siteRes.status });
    }
    const site = await siteRes.json();
    const siteId = site.id;

    // Find the "Contractor Scopes" list
    const listRes = await fetch(
      `${graphBase}/sites/${siteId}/lists?$filter=displayName eq 'Contractor Scopes'`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!listRes.ok) {
      const err = await listRes.text();
      return Response.json({ error: `List lookup failed: ${err}` }, { status: listRes.status });
    }
    const listData = await listRes.json();
    const list = listData.value?.[0];
    if (!list) return Response.json({ error: 'Contractor Scopes list not found' }, { status: 404 });

    // Fetch all items with all fields
    const itemsRes = await fetch(
      `${graphBase}/sites/${siteId}/lists/${list.id}/items?$expand=fields&$top=500`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!itemsRes.ok) {
      const err = await itemsRes.text();
      return Response.json({ error: `Items fetch failed: ${err}` }, { status: itemsRes.status });
    }
    const itemsData = await itemsRes.json();

    const contractors = itemsData.value.map(i => {
      const f = i.fields;
      return {
        id: f.id,
        name: f.Title || '',
        email: f.Email || '',
        phone: f.Phone || f.PhoneNumber || f.ContactPhone || '',
        trade: f.ScopeType || f.Trade || f.Category || 'General',
        region: f.Region || f.Location || '',
        active: f.Active !== false,
        scope_type: f.ScopeType || '',
        notes: f.Notes || f.Comments || '',
        // raw fields for reference
        _raw: f,
      };
    });

    return Response.json({ contractors });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});