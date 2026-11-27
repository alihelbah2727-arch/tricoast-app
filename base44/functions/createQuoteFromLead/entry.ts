import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { retryWithBackoff } from '../../shared/retryWithBackoff.ts';
import { resolveLeadRegion } from '../../shared/provinceRegion.ts';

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

function normalizeList(res) {
  if (Array.isArray(res)) return res;
  return res?.items || [];
}

// A lead can legitimately carry several quotes: a rep often prices more than
// one option for the same customer. The first quote keeps the familiar
// TC-{bookingId} number and each later quote takes the next free suffix
// (TC-{bookingId}-2, -3, …), so a new quote never has to reuse — and therefore
// reopen — an existing record.
async function nextFreeQuoteNumber(base44, lead, takenNumbers) {
  const base = generateQuoteNumber(lead.booking_id);
  if (!lead.booking_id) return base;
  const taken = new Set((takenNumbers || []).filter(Boolean).map(String));
  const takenOnServer = async (number) => {
    const clash = normalizeList(await retryWithBackoff(() =>
      base44.asServiceRole.entities.Quote.filter({ quote_number: number }, '-created_date', 1)
    ));
    return clash.length > 0;
  };
  // The lead's first quote keeps the clean TC-{bookingId} number; every quote
  // after it is suffixed so two records never share a number.
  if (taken.size === 0 && !(await takenOnServer(base))) return base;
  for (let n = 2; n <= 200; n += 1) {
    const candidate = `${base}-${n}`;
    if (taken.has(candidate)) continue;
    if (!(await takenOnServer(candidate))) return candidate;
  }
  return base;
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();
    // Support both direct invocation (lead_id) and entity automation payload (event.entity_id)
    const lead_id = body.lead_id || body.event?.entity_id;
    const force = body.force === true; // allow bypassing the duplicate guard
    // The site visit date can arrive with the request (New Quote dialog) so the
    // quote is created in one call instead of pre-writing it on the lead, which
    // would let the site-visit automation create a second quote for the same action.
    const requestedSiteVisitDate = String(body.site_visit_date || '').trim();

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

    const siteVisitDate = requestedSiteVisitDate || lead.site_visit_date || '';

    // A lead can hold a raw province code ("ON", "ON ") or no province at all —
    // Meta lead forms send it that way. The quote carries the normalised region
    // (or the one its postal code belongs to) so it never opens with a blank
    // region that the Quote Builder then refuses to save.
    const quoteRegion = resolveLeadRegion(lead.region, lead.postal_code);

    // A lead may always carry additional quotes, even after one of them is sold:
    // reps routinely price another option (or a change order) for the same
    // customer. The new quote takes the next free TC-{bookingId}-N number below,
    // so nothing is overwritten and the sold contract stays untouched.

    // Every creation action gets its own quote record. This used to look up the
    // lead's first quote by number and return it instead of creating a new one,
    // which made every "new quote" for an existing lead reopen the original.
    const siblingQuotes = normalizeList(await retryWithBackoff(() =>
      base44.asServiceRole.entities.Quote.filter({ lead_id: lead_id }, '-created_date', 500)
    ));
    const quoteNumber = await nextFreeQuoteNumber(base44, lead, siblingQuotes.map(q => q.quote_number));

    // Automatic runs (the site-visit automation, or a retry of one) must not
    // mint a second quote for the same action, so a quote created moments ago
    // for this same site visit is returned instead. An explicit user action
    // (force) always creates a new quote.
    if (!force) {
      const justCreated = siblingQuotes.find(q =>
        !q.is_deleted &&
        !['Merged', 'Cancelled'].includes(q.status) &&
        (q.site_visit_date || '') === siteVisitDate &&
        Date.now() - (Date.parse(q.created_date || '') || 0) < 60000
      );
      if (justCreated) {
        return Response.json({
          message: 'A quote was just created for this lead — opening it',
          skipped: true,
          quote_id: justCreated.id,
          quote_number: justCreated.quote_number,
        });
      }
    }

    // Soft guard: automatic / non-user-initiated runs don't create duplicates
    // (the explicit New Quote action passes force=true and always gets its own
    // quote). The lead's latest quote is returned so callers can open it.
    if (lead.quote_created_from_site_visit && !force) {
      const latest = siblingQuotes[0];
      return Response.json({
        message: 'Quote already created for this lead',
        skipped: true,
        quote_id: latest?.id,
        quote_number: latest?.quote_number,
      });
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
          region: quoteRegion,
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
        quote_number: quoteNumber,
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
        region: quoteRegion,
        renovation_type: lead.renovation_type || '',
        sales_rep_name: lead.assigned_to_name || '',
        sales_rep_email: lead.assigned_to_email || '',
        quote_date: new Date().toISOString().split('T')[0],
        site_visit_date: siteVisitDate,
        status: 'Pending',
        is_active: true,
        // Lead notes must never carry over into the quote — keep quote notes blank of lead context.
        notes: `Created from lead ${lead.lead_number ? `#${lead.lead_number}` : (lead.booking_id ? `#${lead.booking_id}` : 'details')}.`,
      }));
    } catch (userCreateErr) {
      // Fallback: create with service role so the quote is still created even
      // if the user-context create failed (rare RLS edge case).
      console.warn('User-context Quote.create failed, falling back to asServiceRole:', userCreateErr?.message);
      quote = await retryWithBackoff(() => base44.asServiceRole.entities.Quote.create({
        customer_id: customerId,
        quote_number: quoteNumber,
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
        region: quoteRegion,
        renovation_type: lead.renovation_type || '',
        sales_rep_name: lead.assigned_to_name || '',
        sales_rep_email: lead.assigned_to_email || '',
        quote_date: new Date().toISOString().split('T')[0],
        site_visit_date: siteVisitDate,
        status: 'Pending',
        is_active: true,
        notes: `Created from lead ${lead.lead_number ? `#${lead.lead_number}` : (lead.booking_id ? `#${lead.booking_id}` : 'details')}.`,
      }));
    }

    // Create the QuoteReport so site_visit_date and lead_id appear in Quote Builder
    await retryWithBackoff(() => base44.asServiceRole.entities.QuoteReport.create({
      quote_id: quote.id,
      site_visit_date: lead.site_visit_date || '',
      lead_id: lead_id,
    }));

    // Mark the lead so the site-visit automation doesn't create a second quote
    // for this action. The date is written together with the flag in one update.
    await retryWithBackoff(() => base44.asServiceRole.entities.Lead.update(lead_id, {
      site_visit_date: siteVisitDate || lead.site_visit_date || '',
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