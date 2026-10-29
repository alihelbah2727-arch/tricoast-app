import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { retryWithBackoff } from '../../shared/retryWithBackoff.ts';

function generateQuoteNumber(bookingId?: string) {
  if (bookingId) return `TC-${bookingId}`;
  // Fallback if no booking ID
  const now = new Date();
  const y = now.getFullYear().toString().slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `TC-${y}${m}${d}-${rand}`;
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();
    // Support both direct invocation (lead_id) and entity automation payload (event.entity_id)
    const lead_id = body.lead_id || body.event?.entity_id;
    const force = body.force === true; // allow bypassing the duplicate guard

    if (!lead_id) {
      return Response.json({ error: 'lead_id is required' }, { status: 400 });
    }

    // Fetch the lead (retry on rate-limit so a busy app doesn't fail the whole create)
    const leads = await retryWithBackoff(() => base44.asServiceRole.entities.Lead.filter({ id: lead_id }));
    const lead = leads[0];

    // Leads often arrive without a district; fall back to the store's district.
    let storeDistrict = '';
    if (lead && !lead.district && lead.store_number) {
      const stores = await retryWithBackoff(() => base44.asServiceRole.entities.StoreCatalog.filter({ store_number: String(lead.store_number) }));
      storeDistrict = stores?.[0]?.district ? String(stores[0].district) : '';
    }

    if (!lead) {
      return Response.json({ error: 'Lead not found' }, { status: 404 });
    }

    // Robust backstop: never create a second quote for a lead that already has a
    // SOLD contract — this is NOT bypassable by force, since force-creating over a
    // sold quote is exactly what produces duplicate sold contracts sharing the same
    // TC-{bookingId} number. Cancel the existing sold quote first to re-quote.
    const existingSold = await retryWithBackoff(() => base44.asServiceRole.entities.Quote.filter({
      lead_id: lead_id,
      status: { $in: ['Sold', 'Sold Paid in Full'] },
    }));
    if (existingSold && existingSold.length > 0) {
      return Response.json({
        message: 'A sold quote already exists for this lead — cancel it before creating a new quote',
        skipped: true,
        quote_id: existingSold[0].id,
      });
    }

    // Hard guard (NOT bypassable by force): a lead's booking_id maps 1:1 to a
    // TC-{bookingId} quote number. Re-converting the same lead — whether through
    // the New Quote dialog (force=true), the site-visit workflow, or a retry —
    // must never mint a second quote record with the same number, or the rep
    // ends up looking at an empty quote while yesterday's line items sit on a
    // sibling record (TC-701803588 had 4 such duplicates). Return the existing
    // active quote instead of creating a new one.
    const prospectiveNumber = generateQuoteNumber(lead.booking_id);
    if (prospectiveNumber) {
      const existingByNumber = await retryWithBackoff(() => base44.asServiceRole.entities.Quote.filter({
        quote_number: prospectiveNumber,
        is_active: true,
        is_deleted: { $ne: true },
        lifecycle_state: { $nin: ['archived', 'trashed'] },
      }));
      if (existingByNumber && existingByNumber.length > 0) {
        const existing = existingByNumber[0];
        // A lead reassigned after its quote was auto-created leaves the quote on
        // the previous rep. Whoever now creates a quote from this lead is sent to
        // that stale quote and sees the old rep's name. Keep a pre-sale quote on
        // the lead's current assigned rep so ownership follows the lead.
        const leadRepEmail = (lead.assigned_to_email || '').toLowerCase().trim();
        const quoteRepEmail = (existing.sales_rep_email || '').toLowerCase().trim();
        const closed = ['Sold', 'Sold Paid in Full', 'Merged', 'Cancelled'].includes(existing.status);
        if (leadRepEmail && leadRepEmail !== quoteRepEmail && !closed) {
          await retryWithBackoff(() => base44.asServiceRole.entities.Quote.update(existing.id, {
            sales_rep_email: leadRepEmail,
            sales_rep_name: lead.assigned_to_name || '',
          }));
        }
        return Response.json({
          message: 'A quote with this number already exists for this lead — opening it instead of creating a duplicate',
          skipped: true,
          quote_id: existing.id,
          quote_number: existing.quote_number,
        });
      }
    }

    // Soft guard: don't create duplicate quote (bypass with force=true)
    if (lead.quote_created_from_site_visit && !force) {
      return Response.json({ message: 'Quote already created for this lead', skipped: true });
    }

    // Find or create a Customer record from the lead
    let customerId = lead.customer_id || '';
    if (!customerId) {
      // Check if a customer already exists for this lead
      const existingCustomers = await retryWithBackoff(() => base44.asServiceRole.entities.Customer.filter({ lead_id: lead_id }));
      if (existingCustomers.length > 0) {
        customerId = existingCustomers[0].id;
      } else {
        const customer = await retryWithBackoff(() => base44.asServiceRole.entities.Customer.create({
          name: lead.customer_name || '',
          email: lead.email || '',
          phone: lead.phone || '',
          address: lead.address || '',
          region: lead.region || '',
          lead_id: lead_id,
          assigned_to_email: lead.assigned_to_email || '',
          assigned_to_name: lead.assigned_to_name || '',
        }));
        customerId = customer.id;
        // Link the customer back to the lead
        await retryWithBackoff(() => base44.asServiceRole.entities.Lead.update(lead_id, { customer_id: customerId }));
      }
    }

    // Create the quote using the USER's client (not asServiceRole) so that
    // created_by_id is set to the calling user's id. This is critical for RLS:
    // a regular consultant (role 'user') can only read a quote if they created
    // it (created_by_id === user.id) or are the sales rep (sales_rep_email ===
    // user.email). When the quote is created with asServiceRole, created_by_id
    // is the service role, so a consultant who isn't the assigned rep gets
    // "Quote not found or you don't have permission to view it" the moment
    // they navigate to the new quote. Using the user client makes the creator
    // the owner, so they can always read their own quote back.
    // Falls back to asServiceRole if the user-context create fails (e.g. RLS
    // edge case), so the quote is still created.
    let quote;
    try {
      quote = await retryWithBackoff(() => base44.entities.Quote.create({
        customer_id: customerId,
        quote_number: generateQuoteNumber(lead.booking_id),
        lead_id: lead_id,
        is_private: !!lead.is_private,
        customer_name: lead.customer_name || '',
        customer_email: lead.email || '',
        customer_phone: lead.phone || '',
        customer_address: lead.address || '',
        customer_city: lead.city || '',
        customer_postal_code: lead.postal_code || '',
        lockbox_code: lead.lockbox_code || '',
        parking_instructions: lead.parking_instructions || '',
        buzz_code: lead.buzz_code || '',
        has_concierge: !!lead.has_concierge,
        concierge_info: lead.concierge_info || '',
        store_number: lead.store_number || '',
        store_name: lead.store_name || '',
        district: lead.district || storeDistrict || '',
        region: lead.region || '',
        renovation_type: lead.renovation_type || '',
        sales_rep_name: lead.assigned_to_name || '',
        sales_rep_email: lead.assigned_to_email || '',
        quote_date: new Date().toISOString().split('T')[0],
        site_visit_date: lead.site_visit_date || '',
        status: 'Pending',
        is_active: true,
        // Lead notes must never carry over into the quote — keep quote notes blank of lead context.
        notes: `Created from lead site visit on ${lead.site_visit_date}.`,
      }));
    } catch (userCreateErr) {
      // Fallback: create with service role so the quote is still created even
      // if the user-context create failed (rare RLS edge case).
      console.warn('User-context Quote.create failed, falling back to asServiceRole:', userCreateErr?.message);
      quote = await retryWithBackoff(() => base44.asServiceRole.entities.Quote.create({
        customer_id: customerId,
        quote_number: generateQuoteNumber(lead.booking_id),
        lead_id: lead_id,
        is_private: !!lead.is_private,
        customer_name: lead.customer_name || '',
        customer_email: lead.email || '',
        customer_phone: lead.phone || '',
        customer_address: lead.address || '',
        customer_city: lead.city || '',
        customer_postal_code: lead.postal_code || '',
        lockbox_code: lead.lockbox_code || '',
        parking_instructions: lead.parking_instructions || '',
        buzz_code: lead.buzz_code || '',
        has_concierge: !!lead.has_concierge,
        concierge_info: lead.concierge_info || '',
        store_number: lead.store_number || '',
        store_name: lead.store_name || '',
        district: lead.district || storeDistrict || '',
        region: lead.region || '',
        renovation_type: lead.renovation_type || '',
        sales_rep_name: lead.assigned_to_name || '',
        sales_rep_email: lead.assigned_to_email || '',
        quote_date: new Date().toISOString().split('T')[0],
        site_visit_date: lead.site_visit_date || '',
        status: 'Pending',
        is_active: true,
        notes: `Created from lead site visit on ${lead.site_visit_date}.`,
      }));
    }

    // Create the QuoteReport so site_visit_date and lead_id appear in Quote Builder
    await retryWithBackoff(() => base44.asServiceRole.entities.QuoteReport.create({
      quote_id: quote.id,
      site_visit_date: lead.site_visit_date || '',
      lead_id: lead_id,
    }));

    // Mark the lead so we don't create duplicates
    await retryWithBackoff(() => base44.asServiceRole.entities.Lead.update(lead_id, {
      quote_created_from_site_visit: true,
    }));

    return Response.json({ success: true, quote_id: quote.id, quote_number: quote.quote_number });
  } catch (error) {
    // Distinguish a rate-limit from a real server error so the frontend can
    // show a useful message instead of a generic "Request failed with status 500".
    const msg = (error?.message || String(error || '')).toLowerCase();
    const isRateLimit =
      msg.includes('rate limit') ||
      msg.includes('limit exceeded') ||
      msg.includes('traffic volume') ||
      msg.includes('too many requests') ||
      msg.includes('429');
    const status = isRateLimit ? 429 : 500;
    return Response.json({ error: error.message, rate_limited: isRateLimit }, { status });
  }
});