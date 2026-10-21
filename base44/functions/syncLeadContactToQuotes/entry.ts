import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { retryWithBackoff } from '../../shared/retryWithBackoff.ts';

// Syncs the lead's contact details (name, phone, email, address, city, postal code) to every
// quote linked to that lead, so the quote, its contract and every other quote-generated
// document show the current customer name after the rep edits the lead.
// Quotes store lead_id as lead.booking_id || lead.lead_number || lead.id.
// Entity calls are wrapped in retryWithBackoff so a transient platform rate-limit window no
// longer leaves the linked quotes showing a stale name.

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const leadId = body?.lead_id;
    if (!leadId) return Response.json({ error: 'lead_id required' }, { status: 400 });

    // Fetch the (already-updated) lead
    const leads = await retryWithBackoff(() => base44.asServiceRole.entities.Lead.filter({ id: leadId }));
    const lead = leads?.[0];
    if (!lead) return Response.json({ skipped: true, reason: 'lead not found' });

    // Build the lead_id candidates quotes may store
    const candidates = Array.from(new Set(
      [lead.booking_id, lead.lead_number, lead.id].filter(Boolean).map(String)
    ));
    if (candidates.length === 0) {
      return Response.json({ skipped: true, reason: 'no lead id candidates' });
    }

    // Collect quotes matching any candidate (dedupe by id)
    const seen = new Set();
    const matched = [];
    for (const c of candidates) {
      const qs = await retryWithBackoff(() => base44.asServiceRole.entities.Quote.filter({ lead_id: c }));
      for (const q of qs || []) {
        if (!seen.has(q.id)) { seen.add(q.id); matched.push(q); }
      }
    }
    if (matched.length === 0) return Response.json({ updated: 0 });

    // Only update fields that are present on the lead so we never wipe a value
    const updates = {};
    if (lead.phone !== undefined) updates.customer_phone = lead.phone || '';
    if (lead.email !== undefined) updates.customer_email = lead.email || '';
    if (lead.customer_name !== undefined) updates.customer_name = lead.customer_name || '';
    if (lead.address !== undefined) updates.customer_address = lead.address || '';
    if (lead.city !== undefined) updates.customer_city = lead.city || '';
    if (lead.postal_code !== undefined) updates.customer_postal_code = lead.postal_code || '';

    if (Object.keys(updates).length === 0) return Response.json({ updated: 0, reason: 'no contact fields' });

    await retryWithBackoff(() =>
      Promise.all(matched.map(q => base44.asServiceRole.entities.Quote.update(q.id, updates)))
    );

    return Response.json({ success: true, updated: matched.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}