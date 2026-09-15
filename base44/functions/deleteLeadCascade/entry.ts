import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';

/**
 * Deletes a lead and every quote tied to it (Quote.lead_id === lead_id).
 * Runs as the service role so the cascade works regardless of quote-delete RLS
 * (quote deletion is admin-only, but lead deletion is allowed for data_admin too).
 * Only admin / data_admin may call this — matching Lead.delete RLS.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin' && user.role !== 'data_admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const lead_id = body?.lead_id;
    if (!lead_id) return Response.json({ error: 'lead_id is required' }, { status: 400 });

    // Delete all quotes tied to the lead, then the lead itself.
    const quotes = await base44.asServiceRole.entities.Quote.filter({ lead_id }, '-created_date', 500);
    let quotesDeleted = 0;
    for (const q of quotes) {
      try {
        await base44.asServiceRole.entities.Quote.delete(q.id);
        quotesDeleted++;
      } catch (e) {
        // Continue so one stuck quote doesn't block lead deletion.
        console.warn('Failed to delete quote', q.id, e?.message || e);
      }
    }

    await base44.asServiceRole.entities.Lead.delete(lead_id);

    return Response.json({ ok: true, lead_id, quotes_deleted: quotesDeleted });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}