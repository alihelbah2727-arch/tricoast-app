import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

function generateQuoteNumber() {
  const now = new Date();
  const y = now.getFullYear().toString().slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `Q${y}${m}${d}-${rand}`;
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();
    // Support both direct invocation (lead_id) and entity automation payload (event.entity_id)
    const lead_id = body.lead_id || body.event?.entity_id;

    if (!lead_id) {
      return Response.json({ error: 'lead_id is required' }, { status: 400 });
    }

    // Fetch the lead
    const leads = await base44.asServiceRole.entities.Lead.filter({ id: lead_id });
    const lead = leads[0];

    if (!lead) {
      return Response.json({ error: 'Lead not found' }, { status: 404 });
    }

    // Guard: don't create duplicate quote
    if (lead.quote_created_from_site_visit) {
      return Response.json({ message: 'Quote already created for this lead', skipped: true });
    }

    // Find or create a Customer record from the lead
    let customerId = lead.customer_id || '';
    if (!customerId) {
      // Check if a customer already exists for this lead
      const existingCustomers = await base44.asServiceRole.entities.Customer.filter({ lead_id: lead_id });
      if (existingCustomers.length > 0) {
        customerId = existingCustomers[0].id;
      } else {
        const customer = await base44.asServiceRole.entities.Customer.create({
          name: lead.customer_name || '',
          email: lead.email || '',
          phone: lead.phone || '',
          address: lead.address || '',
          region: lead.region || '',
          lead_id: lead_id,
          assigned_to_email: lead.assigned_to_email || '',
          assigned_to_name: lead.assigned_to_name || '',
        });
        customerId = customer.id;
        // Link the customer back to the lead
        await base44.asServiceRole.entities.Lead.update(lead_id, { customer_id: customerId });
      }
    }

    // Create the quote
    const quote = await base44.asServiceRole.entities.Quote.create({
      customer_id: customerId,
      quote_number: generateQuoteNumber(),
      lead_id: lead.booking_id || lead_id,
      customer_name: lead.customer_name || '',
      customer_email: lead.email || '',
      customer_phone: lead.phone || '',
      customer_address: lead.address || '',
      store_number: lead.store_number || '',
      store_name: lead.store_name || '',
      district: lead.district || '',
      region: lead.region || '',
      renovation_type: lead.renovation_type || '',
      sales_rep_name: lead.assigned_to_name || '',
      sales_rep_email: lead.assigned_to_email || '',
      quote_date: new Date().toISOString().split('T')[0],
      site_visit_date: lead.site_visit_date || '',
      status: 'Pending',
      is_active: true,
      notes: lead.notes ? `Created from lead site visit on ${lead.site_visit_date}.\n\n${lead.notes}` : `Created from lead site visit on ${lead.site_visit_date}.`,
    });

    // Create the QuoteReport so site_visit_date and lead_id appear in Quote Builder
    await base44.asServiceRole.entities.QuoteReport.create({
      quote_id: quote.id,
      site_visit_date: lead.site_visit_date || '',
      lead_id: lead.booking_id || lead_id,
    });

    // Auto-populate standard line items from ServiceCatalog based on renovation_type and region
    const catalogItems = await base44.asServiceRole.entities.ServiceCatalog.filter({
      renovation_type: lead.renovation_type,
      region: lead.region,
    });

    if (catalogItems.length > 0) {
      const lineItems = catalogItems.map(item => ({
        quote_id: quote.id,
        source_renovation_type: lead.renovation_type,
        category: item.service_type,
        service_type: item.service_type,
        line_item_name: item.line_item,
        description: item.description,
        labour_description: item.labour_description,
        plumbing_description: item.plumbing_description,
        electrical_description: item.electrical_description,
        hvac_description: item.hvac_description,
        quantity: 1,
        unit_price: item.unit_price || 0,
        total_price: item.unit_price || 0,
        is_custom: false,
        is_optional: false,
        approval_status: 'N/A',
        assigned_scopes: item.service_type ? [item.service_type] : [],
        scope_labour_prices: item.service_type ? { [item.service_type]: item.unit_price || 0 } : {},
        include_management_fee: false,
      }));

      await base44.asServiceRole.entities.ServiceLineItem.bulkCreate(lineItems);
      console.log(`Auto-populated ${lineItems.length} line items for quote ${quote.quote_number}`);
    }

    // Mark the lead so we don't create duplicates
    await base44.asServiceRole.entities.Lead.update(lead_id, {
      quote_created_from_site_visit: true,
    });

    return Response.json({ success: true, quote_id: quote.id, quote_number: quote.quote_number });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});