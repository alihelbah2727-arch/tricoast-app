import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { quote_id, customer_signature, customer_signature_date, customer_printed_name } = await req.json();

    if (!quote_id || !customer_signature) {
      return Response.json({ error: 'quote_id and customer_signature are required' }, { status: 400 });
    }

    const updateData: Record<string, unknown> = { customer_signature, customer_signature_date, status: 'Sold' };
    if (customer_printed_name) updateData.customer_printed_name = customer_printed_name;

    // 1. Update the Quote
    const quote = await base44.asServiceRole.entities.Quote.update(quote_id, updateData);

    // 2. Write a backup log entry — preserved even if the quote is later overwritten
    try {
      const quoteData = await base44.asServiceRole.entities.Quote.get(quote_id);
      const ip = req.headers.get('x-forwarded-for') || req.headers.get('cf-connecting-ip') || 'unknown';
      await base44.asServiceRole.entities.CustomerSignatureLog.create({
        quote_id,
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