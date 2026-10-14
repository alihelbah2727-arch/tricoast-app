import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { quote_id, customer_signature, customer_signature_date, customer_printed_name } = await req.json();

    if (!quote_id || !customer_signature) {
      return Response.json({ error: 'quote_id and customer_signature are required' }, { status: 400 });
    }

    // Verify the quote exists
    let existingQuote = await base44.asServiceRole.entities.Quote.get(quote_id);
    if (!existingQuote) {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    // If this quote was merged into a parent, redirect the signature to the parent quote
    // so customers who click an old contract link still sign the active quote.
    let targetQuoteId = quote_id;
    if (existingQuote.status === 'Merged') {
      const parents = await base44.asServiceRole.entities.Quote.filter({
        merged_from_quote_ids: quote_id,
        status: { $ne: 'Cancelled' },
      });
      const parentQuote = parents[0];
      if (parentQuote) {
        existingQuote = parentQuote;
        targetQuoteId = parentQuote.id;
      } else {
        return Response.json({ error: 'Quote is not in a signable state' }, { status: 403 });
      }
    }

    // Only allow signing quotes that are not already Sold, Cancelled, or Merged
    const unsignableStatuses = ['Sold', 'Sold Paid in Full', 'Cancelled'];
    if (unsignableStatuses.includes(existingQuote.status)) {
      return Response.json({ error: 'Quote is not in a signable state' }, { status: 403 });
    }

    // Sale gate: a quote can't be sold without at least one picture or drawing.
    // Add-on/child quotes never carry their own pictures, so they are exempt.
    if (!existingQuote.parent_quote_id) {
      const attachments = await base44.asServiceRole.entities.QuoteAttachment.filter({ quote_id: targetQuoteId });
      const imageExt = /\.(jpe?g|png|gif|webp|bmp|heic|heif|tiff?|avif|svg)$/i;
      const hasImage = attachments.some((a: any) =>
        a.attachment_type === 'Drawing' || a.attachment_type === 'Photo' ||
        (typeof a.file_type === 'string' && a.file_type.startsWith('image/')) ||
        (a.file_name && imageExt.test(a.file_name)));
      if (!hasImage) {
        return Response.json({
          error: 'This quote cannot be signed yet because it has no pictures or drawings attached. Please contact your sales representative.',
          code: 'MISSING_IMAGES',
        }, { status: 422 });
      }
    }

    const updateData: Record<string, unknown> = { customer_signature, customer_signature_date, status: 'Sold' };
    if (customer_printed_name) updateData.customer_printed_name = customer_printed_name;

    // 1. Update the Quote
    const quote = await base44.asServiceRole.entities.Quote.update(targetQuoteId, updateData);

    // 2. Write a backup log entry — preserved even if the quote is later overwritten
    try {
      const quoteData = await base44.asServiceRole.entities.Quote.get(targetQuoteId);
      const ip = req.headers.get('x-forwarded-for') || req.headers.get('cf-connecting-ip') || 'unknown';
      await base44.asServiceRole.entities.CustomerSignatureLog.create({
        quote_id: targetQuoteId,
        quote_number: quoteData?.quote_number || '',
        customer_name: quoteData?.customer_name || '',
        customer_printed_name: customer_printed_name || '',
        customer_signature,
        customer_signature_date: customer_signature_date || new Date().toISOString(),
        signed_at: new Date().toISOString(),
        ip_address: ip,
      });
    } catch (backupErr) {
      // Never fail the main request because of the backup
      console.error('Signature backup failed:', backupErr);
    }

    return Response.json({ success: true, quote });
  } catch (error) {
    console.error('submitCustomerSignature error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});