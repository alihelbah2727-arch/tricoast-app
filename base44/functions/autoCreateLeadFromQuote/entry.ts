import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const payload = await req.json();

    const { event, data } = payload;

    // Only handle new quote creations
    if (event?.type !== 'create') {
      return Response.json({ skipped: true });
    }

    const quote = data;
    if (!quote) {
      return Response.json({ error: 'No quote data' }, { status: 400 });
    }

    // Skip if this quote already has a lead_id (created from a lead)
    if (quote.lead_id) {
      return Response.json({ skipped: true, reason: 'Quote already linked to a lead' });
    }

    // Create a lead from the quote data
    const leadData = {
      customer_name: quote.customer_name || 'Unknown',
      email: quote.customer_email || '',
      phone: quote.customer_phone || '',
      address: quote.customer_address || '',
      region: quote.region || '',
      store_number: quote.store_number || '',
      store_name: quote.store_name || '',
      district: quote.district || '',
      renovation_type: quote.renovation_type || undefined,
      assigned_to_email: quote.sales_rep_email || '',
      assigned_to_name: quote.sales_rep_name || '',
      site_visit_date: quote.site_visit_date || undefined,
      status: 'In Progress',
      source: 'Quote Builder',
      date_lead_captured: new Date().toISOString().split('T')[0],
      quote_created_from_site_visit: true,
      notes: `Auto-created from Quote #${quote.quote_number}`,
    };

    const lead = await base44.asServiceRole.entities.Lead.create(leadData);

    // Link the lead back to the quote
    await base44.asServiceRole.entities.Quote.update(quote.id, { lead_id: lead.id });

    console.log(`Created lead ${lead.id} for quote ${quote.id}`);
    return Response.json({ success: true, lead_id: lead.id });
  } catch (error) {
    console.error('autoCreateLeadFromQuote error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});