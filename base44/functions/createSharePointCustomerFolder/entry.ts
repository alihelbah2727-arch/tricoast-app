import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import {
  getSharePointDrive,
  buildQuoteFolderPath,
  generateAllPdfs,
  uploadSoldQuoteDocuments,
} from '../../shared/soldQuoteDocuments.ts';

// Consolidated sold-quote document export to SharePoint.
// Triggered when a quote is marked Sold. Generates the Quote Summary, Scope of
// Work, Contract, and Finished Materials PO PDFs, then uploads them together
// with the signed contract and any quote attachments into the regional
// "Sale 3.0" library under Consultant/Customer folders.
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();

    // Entity automation payload OR direct invocation { quote_id }
    const quoteId = body.data?.id || body.quote_id || body.event?.entity_id;
    const newStatus = body.data?.status;
    const changedFields = body.changed_fields || [];

    if (!quoteId) {
      return Response.json({ error: 'Missing quote_id' }, { status: 400 });
    }

    const soldStatuses = ['Sold', 'Sold Paid in Full'];
    if (changedFields.length > 0 && !changedFields.includes('status')) {
      return Response.json({ skipped: true, reason: 'Status field not changed' });
    }
    if (newStatus && !soldStatuses.includes(newStatus)) {
      return Response.json({ skipped: true, reason: `Status is "${newStatus}", not Sold` });
    }

    // Fetch all required data in parallel
    const [quotes, services, materials, attachments] = await Promise.all([
      base44.asServiceRole.entities.Quote.filter({ id: quoteId }),
      base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id: quoteId }),
      base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: quoteId }),
      base44.asServiceRole.entities.QuoteAttachment.filter({ quote_id: quoteId }),
    ]);

    const quote = quotes[0];
    if (!quote) {
      console.error('Quote not found:', quoteId);
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }
    if (!soldStatuses.includes(quote.status)) {
      return Response.json({ skipped: true, reason: `Quote status is "${quote.status}", not Sold` });
    }

    // Fetch customer for region info
    let customer: any = null;
    if (quote.customer_id) {
      const customers = await base44.asServiceRole.entities.Customer.filter({ id: quote.customer_id });
      customer = customers[0];
    }

    const region = customer?.region || quote.region;
    if (!region) {
      return Response.json({ error: 'Quote/customer has no region set' }, { status: 400 });
    }

    const { accessToken } = await base44.asServiceRole.connectors.getConnection('share_point');
    const driveId = await getSharePointDrive(accessToken, region);
    const folderPath = buildQuoteFolderPath(quote);
    const quoteNum = quote.quote_number || quoteId;

    console.log(`createSharePointCustomerFolder: generating docs for ${quoteNum} → Sale 3.0/${folderPath} (${region})`);
    const pdfs = await generateAllPdfs(quote, services, materials, customer, quoteNum);
    const results = await uploadSoldQuoteDocuments(accessToken, driveId, folderPath, quote, pdfs, attachments, quoteNum);

    console.log(`createSharePointCustomerFolder: done — ${results.pdfs} PDFs, contract=${results.contract}, ${results.attachments} attachment(s)`);

    return Response.json({
      success: true,
      library: '3.0 Sales',
      folder: folderPath,
      region,
      filesUploaded: {
        pdfs: results.pdfs,
        contract: results.contract,
        attachments: results.attachments,
      },
      errors: results.errors,
    });
  } catch (error) {
    console.error('createSharePointCustomerFolder error:', error.message, error.stack);
    return Response.json({ error: error.message }, { status: 500 });
  }
});