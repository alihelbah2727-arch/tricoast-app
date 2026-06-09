import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const REGION_TO_SITE = {
  'Ontario': 'TriCoastOntario',
  'British Columbia': 'TriCoastBritishColumbia',
  'Calgary': 'TriCoastCalgary',
  'Edmonton': 'TriCoastEdmonton',
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  const body = await req.json();
  
  // Support entity automation payload (Quote entity)
  const quoteId = body.data?.id || body.quote_id;
  
  if (!quoteId) {
    return Response.json({ error: 'Missing quote_id' }, { status: 400 });
  }

  // Fetch the quote to get customer details
  const quotes = await base44.entities.Quote.filter({ id: quoteId });
  const quote = quotes[0];
  
  if (!quote) {
    return Response.json({ error: 'Quote not found' }, { status: 404 });
  }

  const customerName = quote.customer_name;
  const region = quote.region;

  if (!customerName || !region) {
    return Response.json({ error: 'Missing customer_name or region from quote' }, { status: 400 });
  }

  const siteName = REGION_TO_SITE[region];
  if (!siteName) {
    return Response.json({ error: `No SharePoint site mapped for region: ${region}` }, { status: 400 });
  }

  const { accessToken } = await base44.asServiceRole.connectors.getConnection('share_point');

  // Resolve tenant hostname from Graph API
  const rootRes = await fetch('https://graph.microsoft.com/v1.0/sites/root', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const rootData = await rootRes.json();
  const tenant = rootData.siteCollection?.hostname;

  if (!tenant) {
    return Response.json({ error: 'Could not resolve SharePoint tenant', detail: rootData }, { status: 500 });
  }

  // Get the site ID for the regional site
  const siteRes = await fetch(
    `https://graph.microsoft.com/v1.0/sites/${tenant}:/sites/${siteName}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const siteData = await siteRes.json();
  const siteId = siteData.id;

  if (!siteId) {
    return Response.json({ error: `Could not find site: ${siteName}`, detail: siteData }, { status: 500 });
  }

  // Get the "Pricing Program" document library drive
  const drivesRes = await fetch(
    `https://graph.microsoft.com/v1.0/sites/${siteId}/drives`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const drivesData = await drivesRes.json();
  const drive = (drivesData.value || []).find(d => d.name === 'Pricing Program');

  if (!drive) {
    return Response.json({ error: `Could not find "Pricing Program" library in site: ${siteName}`, drives: drivesData.value?.map(d => d.name) }, { status: 500 });
  }

  // Create the folder named after the customer at root of the library
  const createRes = await fetch(
    `https://graph.microsoft.com/v1.0/drives/${drive.id}/root/children`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: customerName,
        folder: {},
        '@microsoft.graph.conflictBehavior': 'rename',
      }),
    }
  );

  const createData = await createRes.json();

  if (!createRes.ok) {
    return Response.json({ error: 'Failed to create folder', detail: createData }, { status: 500 });
  }

  const folderId = createData.id;
  const folderWebUrl = createData.webUrl;

  // Upload contract PDF if available
  if (quote.signed_contract_url) {
    try {
      const contractRes = await fetch(quote.signed_contract_url);
      if (contractRes.ok) {
        const contractBuffer = await contractRes.arrayBuffer();
        const contractBytes = new Uint8Array(contractBuffer);
        
        await fetch(
          `https://graph.microsoft.com/v1.0/drives/${drive.id}/items/${folderId}:/${encodeURIComponent('Contract.pdf')}:/content`,
          {
            method: 'PUT',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/octet-stream',
            },
            body: contractBytes,
          }
        );
      }
    } catch (e) {
      console.error('Failed to upload contract:', e.message);
    }
  }

  // Upload photos and drawings from QuoteAttachment
  const attachments = await base44.entities.QuoteAttachment.filter({ quote_id: quoteId });
  
  for (const attachment of attachments) {
    try {
      const fileRes = await fetch(attachment.file_url);
      if (fileRes.ok) {
        const fileBuffer = await fileRes.arrayBuffer();
        const fileBytes = new Uint8Array(fileBuffer);
        
        const fileName = `${attachment.attachment_type || 'Attachment'}_${attachment.file_name}`;
        
        await fetch(
          `https://graph.microsoft.com/v1.0/drives/${drive.id}/items/${folderId}:/${encodeURIComponent(fileName)}:/content`,
          {
            method: 'PUT',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/octet-stream',
            },
            body: fileBytes,
          }
        );
      }
    } catch (e) {
      console.error(`Failed to upload attachment ${attachment.file_name}:`, e.message);
    }
  }

  return Response.json({
    success: true,
    folder: createData.name,
    webUrl: createData.webUrl,
    site: siteName,
    filesUploaded: {
      contract: !!quote.signed_contract_url,
      attachments: attachments.length,
    },
  });
});