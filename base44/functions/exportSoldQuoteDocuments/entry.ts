import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const REGION_TO_SITE = {
  'Ontario': 'TriCoastOntario',
  'British Columbia': 'TriCoastBritishColumbia',
  'Calgary': 'TriCoastCalgary',
  'Edmonton': 'TriCoastEdmonton',
};

async function getSharePointDrive(accessToken, region) {
  const siteName = REGION_TO_SITE[region];
  if (!siteName) throw new Error(`No SharePoint site mapped for region: ${region}`);

  const rootRes = await fetch('https://graph.microsoft.com/v1.0/sites/root', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const rootData = await rootRes.json();
  const tenant = rootData.siteCollection?.hostname;
  if (!tenant) throw new Error('Could not resolve SharePoint tenant');

  const siteRes = await fetch(`https://graph.microsoft.com/v1.0/sites/${tenant}:/sites/${siteName}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const siteData = await siteRes.json();
  if (!siteData.id) throw new Error(`Could not find site: ${siteName}`);

  const drivesRes = await fetch(`https://graph.microsoft.com/v1.0/sites/${siteData.id}/drives`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const drivesData = await drivesRes.json();
  const drive = (drivesData.value || []).find(d => d.name === 'Pricing Program');
  if (!drive) throw new Error(`Could not find "Pricing Program" library in site: ${siteName}`);

  return drive.id;
}

async function uploadFileToSharePoint(accessToken, driveId, folderPath, fileName, fileBuffer, mimeType) {
  const uploadRes = await fetch(
    `https://graph.microsoft.com/v1.0/drives/${driveId}/root:/${encodeURIComponent(folderPath)}/${encodeURIComponent(fileName)}:/content`,
    {
      method: 'PUT',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': mimeType },
      body: fileBuffer,
    }
  );
  if (!uploadRes.ok) {
    const err = await uploadRes.text();
    throw new Error(`Failed to upload ${fileName}: ${err}`);
  }
  return await uploadRes.json();
}

async function htmlToPdf(html, filename) {
  const apiKey = Deno.env.get('DOCRAPTOR_API_KEY');
  const response = await fetch('https://docraptor.com/docs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      user_credentials: apiKey,
      doc: { document_content: html, name: filename, document_type: 'pdf', test: false },
    }),
  });
  if (!response.ok) {
    const err = await response.text();
    throw new Error(`DocRaptor error: ${response.status} – ${err}`);
  }
  return await response.arrayBuffer();
}

function buildSummaryHtml(quote) {
  const formatCurrency = (val) => '$' + Number(val || 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const quoteDate = quote.quote_date ? new Date(quote.quote_date).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' }) : '';
  const soldDate = new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });

  return `<!DOCTYPE html><html><head><meta charset="utf-8">
  <style>*{margin:0;padding:0;box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#1a1a2e;padding:40px;background:white}h1{font-size:22px;font-weight:800;color:#1B2A4A}h1 span{color:#F26522}.section{margin:20px 0;padding:16px;border:1px solid #e5e7eb;border-radius:8px}.section h2{font-size:13px;font-weight:700;color:#1B2A4A;margin-bottom:10px;padding-bottom:6px;border-bottom:1px solid #eee}.row{display:flex;justify-content:space-between;padding:4px 0;font-size:11px;border-bottom:1px solid #f5f5f5}.row .label{color:#666}.row .value{font-weight:600}.total-box{background:#F26522;color:white;padding:12px 16px;border-radius:8px;display:flex;justify-content:space-between;font-size:16px;font-weight:800;margin-top:12px}</style></head><body>
  <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:24px;border-bottom:3px solid #F26522;padding-bottom:16px;">
    <div><h1><span>Tri Coast</span> Renovations</h1><p style="font-size:11px;color:#888;margin-top:4px;">Quote Summary – SOLD</p></div>
    <div style="text-align:right;"><p style="font-size:14px;font-weight:700;color:#1B2A4A">${quote.quote_number || ''}</p><p style="font-size:11px;color:#888">Sold: ${soldDate}</p></div>
  </div>
  <div class="section"><h2>Customer Information</h2>
    <div class="row"><span class="label">Name</span><span class="value">${quote.customer_name || ''}</span></div>
    ${quote.customer_email ? `<div class="row"><span class="label">Email</span><span class="value">${quote.customer_email}</span></div>` : ''}
    ${quote.customer_phone ? `<div class="row"><span class="label">Phone</span><span class="value">${quote.customer_phone}</span></div>` : ''}
    ${quote.customer_address ? `<div class="row"><span class="label">Address</span><span class="value">${quote.customer_address}</span></div>` : ''}
    ${quote.region ? `<div class="row"><span class="label">Region</span><span class="value">${quote.region}</span></div>` : ''}
  </div>
  <div class="section"><h2>Quote Details</h2>
    <div class="row"><span class="label">Quote Number</span><span class="value">${quote.quote_number || ''}</span></div>
    <div class="row"><span class="label">Renovation Type</span><span class="value">${quote.renovation_type || ''}</span></div>
    <div class="row"><span class="label">Quote Date</span><span class="value">${quoteDate}</span></div>
    ${quote.store_name ? `<div class="row"><span class="label">Store</span><span class="value">${quote.store_name}${quote.store_number ? ' #' + quote.store_number : ''}</span></div>` : ''}
    <div class="row"><span class="label">Sales Rep</span><span class="value">${quote.sales_rep_name || ''}</span></div>
  </div>
  <div class="section"><h2>Financial Summary</h2>
    <div class="row"><span class="label">Subtotal</span><span class="value">${formatCurrency(quote.subtotal)}</span></div>
    <div class="row"><span class="label">HST (${quote.tax_rate || 13}%)</span><span class="value">${formatCurrency(quote.tax_amount)}</span></div>
    <div class="total-box"><span>TOTAL</span><span>${formatCurrency(quote.total)}</span></div>
  </div>
  </body></html>`;
}

async function processQuote(base44, accessToken, quote) {
  const driveId = await getSharePointDrive(accessToken, quote.region);
  const folderPath = `Signed Contracts & Quote Documents/${quote.customer_name || quote.quote_number || quote.id}`;
  const quoteNum = quote.quote_number || quote.id;

  // Generate summary PDF
  const summaryPdf = await htmlToPdf(buildSummaryHtml(quote), `${quoteNum}-summary.pdf`);
  await uploadFileToSharePoint(accessToken, driveId, folderPath, `${quoteNum}-summary.pdf`, summaryPdf, 'application/pdf');

  // Upload signed contract if it exists
  if (quote.signed_contract_url) {
    const fileRes = await fetch(quote.signed_contract_url);
    if (fileRes.ok) {
      const fileBuffer = await fileRes.arrayBuffer();
      await uploadFileToSharePoint(accessToken, driveId, folderPath, `${quoteNum}-signed-contract.pdf`, fileBuffer, 'application/pdf');
    }
  }

  // Upload other attachments
  const attachments = await base44.asServiceRole.entities.QuoteAttachment.filter({ quote_id: quote.id });
  for (const att of attachments) {
    if (!att.file_url) continue;
    const attRes = await fetch(att.file_url);
    if (attRes.ok) {
      const attBuffer = await attRes.arrayBuffer();
      await uploadFileToSharePoint(accessToken, driveId, folderPath, att.file_name || `attachment-${att.id}`, attBuffer, att.file_type || 'application/octet-stream');
    }
  }
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    // offset allows paginated calls from the frontend (0-based)
    const offset = Number(body.offset ?? 0);
    const batchSize = Number(body.batchSize ?? 10);

    const { accessToken } = await base44.asServiceRole.connectors.getConnection('share_point');

    // Fetch sold quotes — paginated by offset
    const allQuotes = await base44.asServiceRole.entities.Quote.list('-created_date', 2000);
    const soldQuotes = allQuotes.filter(q =>
      (q.status === 'Sold' || q.status === 'Sold Paid in Full') &&
      q.region && REGION_TO_SITE[q.region]
    );

    const skipped = allQuotes.filter(q =>
      (q.status === 'Sold' || q.status === 'Sold Paid in Full') &&
      (!q.region || !REGION_TO_SITE[q.region])
    ).length;

    const batch = soldQuotes.slice(offset, offset + batchSize);
    const hasMore = offset + batchSize < soldQuotes.length;

    let processed = 0;
    const errors = [];

    for (const quote of batch) {
      try {
        await processQuote(base44, accessToken, quote);
        processed++;
      } catch (err) {
        console.error(`Error processing quote ${quote.quote_number}:`, err.message);
        errors.push({ quoteId: quote.id, quoteNumber: quote.quote_number, error: err.message });
      }
    }

    return Response.json({
      success: true,
      processed,
      skipped: offset === 0 ? skipped : 0,
      total: soldQuotes.length,
      offset,
      batchSize,
      hasMore,
      nextOffset: hasMore ? offset + batchSize : null,
      errors,
    });
  } catch (error) {
    console.error('exportSoldQuoteDocuments error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});