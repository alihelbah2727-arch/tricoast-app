import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

// Manual rough-material sign-off for jobs that already started or finished
// without a generated list. Admins and project managers use this to clear a job
// off the "Rough Materials Not Approved" work list WITHOUT running the Rough
// Materials Advisor: nothing is generated, and no material line items change.
const APPROVER_ROLES = ['admin', 'project_manager', 'senior_project_manager'];

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    if (!APPROVER_ROLES.includes(user.role)) {
      return Response.json(
        { error: 'Only admins and project managers can mark rough materials approved.' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({} as any));
    const quote_id = body?.quote_id;
    const note = typeof body?.note === 'string' ? body.note.trim() : '';
    if (!quote_id) return Response.json({ error: 'quote_id is required' }, { status: 400 });

    // Service role: approval must work for senior PMs too, whose role is not in
    // the client-side RLS update rule for RoughMaterialList.
    const quote = await base44.asServiceRole.entities.Quote.get(quote_id)
      .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });

    const lists = await base44.asServiceRole.entities.RoughMaterialList.filter(
      { quote_id: quote.id },
      '-created_date',
      50
    );

    if (lists.some((l: any) => l.status === 'approved')) {
      return Response.json({ success: true, already_approved: true });
    }

    const approvedBy = user.full_name || user.email || '';
    const approvedAt = new Date().toISOString();
    const stamp: Record<string, any> = {
      status: 'approved',
      approved_by: approvedBy,
      approved_at: approvedAt,
      manual_approval: true,
    };
    if (note) stamp.manual_approval_note = note;

    // Approve the existing list when the advisor already produced one.
    if (lists.length > 0) {
      const target = lists[0];
      const updated = await base44.asServiceRole.entities.RoughMaterialList.update(target.id, stamp);
      return Response.json({ success: true, list_id: updated.id, created: false });
    }

    // No list at all: record a zero-item approved placeholder so the job clears
    // the PM work list. A later real generation still creates its own list.
    const created = await base44.asServiceRole.entities.RoughMaterialList.create({
      quote_id: quote.id,
      quote_number: quote.quote_number,
      customer_name: quote.customer_name,
      created_by: approvedBy,
      date_created: approvedAt.slice(0, 10),
      item_count: 0,
      ...stamp,
    });

    return Response.json({ success: true, list_id: created.id, created: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}