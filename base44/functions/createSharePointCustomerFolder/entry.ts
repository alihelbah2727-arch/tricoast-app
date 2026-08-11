import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const REGION_TO_SITE = {
  'Ontario': 'TriCoastOntario',
  'British Columbia': 'TriCoastBritishColumbia',
  'Calgary': 'TriCoastCalgary',
  'Edmonton': 'TriCoastEdmonton',
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();

    // Entity automation payload
    const quoteId = body.data?.id || body.quote_id;
    const newStatus = body.data?.status;
    const changedFields = body.changed_fields || [];

    if (!quoteId) {
      return Response.json({ error: 'Missing quote_id' }, { status: 400 });
    }

    // Only proceed when status changed to Sold or Sold Paid in Full
    const soldStatuses = ['Sold', 'Sold Paid in Full'];
    if (changedFields.length > 0 && !changedFields.includes('status')) {
      return Response.json({ skipped: true, reason: 'Status field not changed' });
    }
    if (newStatus && !soldStatuses.includes(newStatus)) {
      return Response.json({ skipped: true, reason: `Status is "${newStatus}", not Sold` });
    }

    // Use service role — automation has no user token
    const quotes = await base44.asServiceRole.entities.Quote.filter({ id: quoteId });
    const quote = quotes[0];

    if (!quote) {
      console.error('Quote not found:', quoteId);
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    if (!soldStatuses.includes(quote.status)) {
      return Response.json({ skipped: true, reason: `Quote status is "${quote.status}", not Sold` });
    }

    const { customer_name: rawCustomerName, region } = quote;
    // SharePoint rejects folder names with leading/trailing spaces and invalid characters
    const customerName = (rawCustomerName || '')
      .replace(/["*<>?\\/|#:~%&{}]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!customerName || !region) {
      console.error('Missing customer_name or region:', { customerName: rawCustomerName, region });
      return Response.json({ error: 'Missing customer_name or region from quote' }, { status: 400 });
    }

    const siteName = REGION_TO_SITE[region];
    if (!siteName) {
      console.error('No SharePoint site for region:', region);
      return Response.json({ error: `No SharePoint site mapped for region: ${region}` }, { status: 400 });
    }

    const { accessToken } = await base44.asServiceRole.connectors.getConnection('share_point');

    // Resolve tenant hostname
    const rootRes = await fetch('https://graph.microsoft.com/v1.0/sites/root', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const rootData = await rootRes.json();
    const tenant = rootData.siteCollection?.hostname;

    if (!tenant) {
      console.error('Could not resolve SharePoint tenant:', rootData);
      return Response.json({ error: 'Could not resolve SharePoint tenant', detail: rootData }, { status: 500 });
    }

    // Get the regional site ID
    const siteRes = await fetch(
      `https://graph.microsoft.com/v1.0/sites/${tenant}:/sites/${siteName}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const siteData = await siteRes.json();
    const siteId = siteData.id;

    if (!siteId) {
      console.error('Could not find site:', siteName, siteData);
      return Response.json({ error: `Could not find site: ${siteName}`, detail: siteData }, { status: 500 });
    }

    // Get the "Pricing Program" document library
    const drivesRes = await fetch(
      `https://graph.microsoft.com/v1.0/sites/${siteId}/drives`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const drivesData = await drivesRes.json();
    const drive = (drivesData.value || []).find(d => d.name === 'Pricing Program');

    if (!drive) {
      console.error('Could not find "Pricing Program" library. Available:', drivesData.value?.map(d => d.name));
      return Response.json({
        error: `Could not find "Pricing Program" library in site: ${siteName}`,
        drives: drivesData.value?.map(d => d.name),
      }, { status: 500 });
    }

    // Create the customer folder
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
      console.error('Failed to create folder:', createData);
      return Response.json({ error: 'Failed to create folder', detail: createData }, { status: 500 });
    }

    const folderId = createData.id;

    // Upload signed contract PDF if available
    if (quote.signed_contract_url) {
      try {
        const contractRes = await fetch(quote.signed_contract_url);
        if (contractRes.ok) {
          const contractBytes = new Uint8Array(await contractRes.arrayBuffer());
          await fetch(
            `https://graph.microsoft.com/v1.0/drives/${drive.id}/items/${folderId}:/${encodeURIComponent('Contract.pdf')}:/content`,
            {
              method: 'PUT',
              headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/octet-stream' },
              body: contractBytes,
            }
          );
        }
      } catch (e) {
        console.error('Failed to upload contract:', e.message);
      }
    }

    // Upload attachments from QuoteAttachment
    const attachments = await base44.asServiceRole.entities.QuoteAttachment.filter({ quote_id: quoteId });
    let attachmentsUploaded = 0;

    for (const attachment of attachments) {
      try {
        const fileRes = await fetch(attachment.file_url);
        if (fileRes.ok) {
          const fileBytes = new Uint8Array(await fileRes.arrayBuffer());
          const fileName = `${attachment.attachment_type || 'Attachment'}_${attachment.file_name}`;
          await fetch(
            `https://graph.microsoft.com/v1.0/drives/${drive.id}/items/${folderId}:/${encodeURIComponent(fileName)}:/content`,
            {
              method: 'PUT',
              headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/octet-stream' },
              body: fileBytes,
            }
          );
          attachmentsUploaded++;
        }
      } catch (e) {
        console.error(`Failed to upload attachment ${attachment.file_name}:`, e.message);
      }
    }

    console.log(`createSharePointCustomerFolder: created folder "${createData.name}" in ${siteName}, uploaded ${attachmentsUploaded} attachment(s)`);

    return Response.json({
      success: true,
      folder: createData.name,
      webUrl: createData.webUrl,
      site: siteName,
      filesUploaded: {
        contract: !!quote.signed_contract_url,
        attachments: attachmentsUploaded,
      },
    });
  } catch (error) {
    console.error('createSharePointCustomerFolder error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});