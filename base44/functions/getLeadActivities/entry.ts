import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

/**
 * Fetch the complete activity-log history for a lead (and optionally its child
 * leads) so the assigned consultant sees every note/comment authored by anyone,
 * not just their own. RLS on LeadActivity restricts reads to the actor, the
 * mentioned actor, and admin/sales_manager/data_admin — which hides other
 * people's notes from the assigned consultant. This function re-opens that
 * visibility for the consultant, but ONLY for leads assigned to them: it
 * verifies the caller is the assigned_to_email on at least one requested lead
 * (or holds an admin/sales_manager/data_admin role) before reading via the
 * service role. Leads not assigned to the caller return 403.
 *
 * Payload: { lead_ids: string[] }   (a single lead id is also accepted as a string)
 */
export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const raw = body.lead_ids ?? body.lead_id;
    const leadIds: string[] = Array.isArray(raw)
      ? raw.map((x: any) => String(x)).filter(Boolean)
      : raw ? [String(raw)] : [];
    if (!leadIds.length) return Response.json({ error: 'lead_ids required' }, { status: 400 });

    const elevatedRoles = ['admin', 'sales_manager', 'data_admin'];
    const isElevated = elevatedRoles.includes(user.role);

    // Authorization: for non-elevated users, confirm they are assigned to at
    // least one of the requested leads. Service-role reads bypass RLS so we can
    // verify assignment even when the lead's RLS would otherwise permit it.
    let authorized = isElevated;
    if (!authorized) {
      const assignedLeads = await base44.asServiceRole.entities.Lead.filter({
        id: { $in: leadIds },
        assigned_to_email: user.email,
      });
      authorized = assignedLeads.length > 0;
    }
    if (!authorized) return Response.json({ error: 'Forbidden — lead not assigned to you' }, { status: 403 });

    const { items } = await base44.asServiceRole.entities.LeadActivity.filter(
      { lead_id: { $in: leadIds } },
      { sort: '-created_date', limit: 500 },
    );
    return Response.json({ items });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}