import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import {
  REGION_TO_SITE,
  getSharePointDrive,
  buildQuoteFolderPath,
  generateAllPdfs,
  uploadSoldQuoteDocuments,
} from '../../shared/soldQuoteDocuments.ts';

// Admin backfill tool — re-exports sold-quote documents to SharePoint for all
// sold quotes, using the same "Sale 3.0" / Consultant / Customer hierarchy as
// the per-quote createSharePointCustomerFolder function. Paginated by offset.
async function processQuote(base44: any, accessToken: string, quote: any) {
  const driveId = await getSharePointDrive(accessToken, quote.region);
  const folderPath = buildQuoteFolderPath(quote);
  const quoteNum = quote.quote_number || quote.id;

  const [services, materials, attachments] = await Promise.all([
    base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id: quote.id }),
    base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: quote.id }),
    base44.asServiceRole.entities.QuoteAttachment.filter({ quote_id: quote.id }),
  ]);

  let customer: any = null;
  if (quote.customer_id) {
    const customers = await base44.asServiceRole.entities.Customer.filter({ id: quote.customer_id });
    customer = customers[0];
  }

  const pdfs = await generateAllPdfs(quote, services, materials, customer, quoteNum);
  return await uploadSoldQuoteDocuments(accessToken, driveId, folderPath, quote, pdfs, attachments, quoteNum);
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
    const soldQuotes = allQuotes.filter((q: any) =>
      (q.status === 'Sold' || q.status === 'Sold Paid in Full') &&
      q.region && REGION_TO_SITE[q.region],
    );

    const skipped = allQuotes.filter((q: any) =>
      (q.status === 'Sold' || q.status === 'Sold Paid in Full') &&
      (!q.region || !REGION_TO_SITE[q.region]),
    ).length;

    const batch = soldQuotes.slice(offset, offset + batchSize);
    const hasMore = offset + batchSize < soldQuotes.length;

    let processed = 0;
    const errors: any[] = [];

    for (const quote of batch) {
      try {
        await processQuote(base44, accessToken, quote);
        processed++;
      } catch (err: any) {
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