import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

    // Find leads whose temporary coverage has ended.
    const leads = await base44.asServiceRole.entities.Lead.filter(
      {
        coverage_rep_email: { $exists: true, $ne: '' },
        original_assigned_to_email: { $exists: true, $ne: '' },
        coverage_end_date: { $lte: today },
      },
      '-created_date',
      500
    );

    if (!leads || leads.length === 0) {
      return Response.json({ message: 'No coverage to revert today.', reverted_count: 0 });
    }

    const updates = leads.map(l => ({
      id: l.id,
      assigned_to_email: l.original_assigned_to_email,
      assigned_to_name: l.original_assigned_to_name || '',
      coverage_rep_email: null,
      coverage_rep_name: null,
      coverage_end_date: null,
      original_assigned_to_email: null,
      original_assigned_to_name: null,
    }));

    await base44.asServiceRole.entities.Lead.bulkUpdate(updates);

    return Response.json({
      message: `Reverted ${leads.length} lead(s) to their original reps.`,
      reverted_count: leads.length,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});