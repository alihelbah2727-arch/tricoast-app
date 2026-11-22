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

    let leadCount = 0;
    if (leads && leads.length > 0) {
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
      leadCount = leads.length;
    }

    // Revert temporary store coverage assignments whose leave has ended. For each
    // expired entry, remove the covering rep from the store's rep pool unless that
    // rep is also covered by another still-active leave on the same store.
    let storesReverted = 0;
    const stores = await base44.asServiceRole.entities.StoreCatalog.list('-updated_date', 1000);
    for (const store of stores) {
      const entries = Array.isArray(store.leave_coverage_added_reps) ? store.leave_coverage_added_reps : [];
      if (entries.length === 0) continue;

      const expiredReps = new Set();
      const activeReps = new Set();
      const remaining = [];
      for (const e of entries) {
        const isExpired = !!(e?.leave_end_date && String(e.leave_end_date) <= today);
        if (isExpired) {
          if (e?.covering_rep_email) expiredReps.add(String(e.covering_rep_email).toLowerCase());
        } else {
          remaining.push(e);
          if (e?.covering_rep_email) activeReps.add(String(e.covering_rep_email).toLowerCase());
        }
      }
      if (expiredReps.size === 0) continue;

      const emails = Array.isArray(store.representative_emails) ? store.representative_emails : [];
      const names = Array.isArray(store.rep_names) ? store.rep_names : [];
      const keepEmails = [];
      const keepNames = [];
      for (let i = 0; i < emails.length; i++) {
        const k = String(emails[i]).toLowerCase();
        if (expiredReps.has(k) && !activeReps.has(k)) continue; // drop temporarily added rep
        keepEmails.push(emails[i]);
        keepNames.push(names[i] || '');
      }

      await base44.asServiceRole.entities.StoreCatalog.update(store.id, {
        representative_emails: keepEmails,
        rep_names: keepNames,
        leave_coverage_added_reps: remaining,
      });
      storesReverted++;
    }

    return Response.json({
      message: `Reverted ${leadCount} lead(s) and ${storesReverted} store(s) to their original reps.`,
      reverted_count: leadCount,
      stores_reverted: storesReverted,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});