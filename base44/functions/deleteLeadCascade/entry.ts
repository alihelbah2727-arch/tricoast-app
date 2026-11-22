import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';

/**
 * Deletes one lead — or many in one call — and every quote tied to them
 * (Quote.lead_id in the requested ids). Callers pass `lead_id` for a single lead
 * or `lead_ids` for a bulk delete from lead intake.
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
    const ids = Array.isArray(body?.lead_ids)
      ? body.lead_ids.filter((id) => typeof id === 'string' && id.trim())
      : (body?.lead_id ? [body.lead_id] : []);
    if (!ids.length) {
      return Response.json({ error: 'lead_id or lead_ids is required' }, { status: 400 });
    }

    // Delete every quote tied to the selected leads, then the leads themselves.
    const quotes = await base44.asServiceRole.entities.Quote.deleteMany({ lead_id: { $in: ids } });
    await base44.asServiceRole.entities.Lead.deleteMany({ id: { $in: ids } });

    return Response.json({
      ok: true,
      lead_id: ids[0],
      lead_ids: ids,
      leads_deleted: ids.length,
      quotes_deleted: Number(quotes?.deleted ?? 0),
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}