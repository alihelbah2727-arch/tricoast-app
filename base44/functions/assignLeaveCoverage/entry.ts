import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const OPEN_STATUSES = ['New', 'In Progress', 'On Hold', 'Pending', 'Sent'];

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const rep_email = body?.rep_email;
    const coverage_rep_email = body?.coverage_rep_email;
    const coverage_rep_name = body?.coverage_rep_name || '';
    const coverage_end_date = body?.coverage_end_date || null;

    if (!rep_email || !coverage_rep_email) {
      return Response.json({ error: 'rep_email and coverage_rep_email are required' }, { status: 400 });
    }
    if (rep_email === coverage_rep_email) {
      return Response.json({ error: 'Cannot assign coverage to the same rep' }, { status: 400 });
    }

    // Resolve the on-leave rep's display name for the original snapshot.
    let original_name = '';
    try {
      const users = await base44.asServiceRole.entities.User.list();
      const u = users.find(x => x.email === rep_email);
      if (u) original_name = u.full_name || '';
    } catch (_) { /* best-effort */ }

    // Reassign all open leads currently owned by the on-leave rep.
    const result = await base44.asServiceRole.entities.Lead.updateMany(
      { assigned_to_email: rep_email, status: { $in: OPEN_STATUSES } },
      {
        $set: {
          assigned_to_email: coverage_rep_email,
          assigned_to_name: coverage_rep_name,
          coverage_rep_email,
          coverage_rep_name,
          coverage_end_date,
          original_assigned_to_email: rep_email,
          original_assigned_to_name: original_name,
        },
      }
    );

    return Response.json({
      message: 'Leave coverage assigned.',
      reassigned_count: result?.modified_count ?? 0,
      coverage_rep_email,
      coverage_end_date,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});