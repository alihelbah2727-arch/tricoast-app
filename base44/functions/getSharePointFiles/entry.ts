import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const folderPath = body.folderPath || '';

    const { accessToken, connectionConfig } = await base44.asServiceRole.connectors.getConnection('share_point');

    // Get the root site info to find the tenant hostname
    const rootRes = await fetch('https://graph.microsoft.com/v1.0/sites/root', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const rootData = await rootRes.json();
    const hostname = rootData.siteCollection?.hostname;

    if (!hostname) {
      return Response.json({ error: 'Could not resolve SharePoint tenant', details: rootData }, { status: 500 });
    }

    // Use the root site directly (already fetched above)
    const siteId = rootData.id;

    if (!siteId) {
      return Response.json({ error: 'Could not resolve site ID', details: rootData }, { status: 500 });
    }

    const siteData = rootData;

    // Get default document library drive
    const drivesRes = await fetch(`https://graph.microsoft.com/v1.0/sites/${siteId}/drives`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const drivesData = await drivesRes.json();
    const drive = drivesData.value?.[0];

    if (!drive) {
      return Response.json({ error: 'No drives found' }, { status: 404 });
    }

    // List files in folder or root
    const itemsUrl = folderPath
      ? `https://graph.microsoft.com/v1.0/drives/${drive.id}/root:/${folderPath}:/children`
      : `https://graph.microsoft.com/v1.0/drives/${drive.id}/root/children`;

    const itemsRes = await fetch(itemsUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const itemsData = await itemsRes.json();

    const files = (itemsData.value || []).map(item => ({
      id: item.id,
      name: item.name,
      size: item.size,
      lastModified: item.lastModifiedDateTime,
      webUrl: item.webUrl,
      downloadUrl: item['@microsoft.graph.downloadUrl'],
      isFolder: !!item.folder,
      mimeType: item.file?.mimeType || null,
    }));

    return Response.json({ files, driveName: drive.name, siteName: siteData.displayName });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});