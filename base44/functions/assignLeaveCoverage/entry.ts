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

    const store_coverage = Array.isArray(body?.store_coverage) ? body.store_coverage : [];

    if (!rep_email || !coverage_rep_email) {
      return Response.json({ error: 'rep_email and coverage_rep_email are required' }, { status: 400 });
    }
    if (rep_email === coverage_rep_email) {
      return Response.json({ error: 'Cannot assign coverage to the same rep' }, { status: 400 });
    }

    // Resolve the on-leave rep's display name + a name-by-email lookup for store covering reps.
    let original_name = '';
    const nameByEmail = {};
    try {
      const users = await base44.asServiceRole.entities.User.list();
      const u = users.find(x => x.email === rep_email);
      if (u) original_name = u.full_name || '';
      for (const x of users) { if (x.email) nameByEmail[String(x.email).toLowerCase()] = x.full_name || ''; }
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

    // Temporarily add covering rep(s) to each of the on-leave rep's stores so new
    // store leads still route. Entries are tagged with the leave end date so the
    // daily revert function can remove them once the leave ends.
    let store_covered_count = 0;
    if (store_coverage.length > 0) {
      const stores = await base44.asServiceRole.entities.StoreCatalog.list('-updated_date', 1000);
      for (const entry of store_coverage) {
        const storeNum = entry?.store_number;
        const covEmail = entry?.covering_rep_email;
        const covName = entry?.covering_rep_name || (covEmail ? nameByEmail[String(covEmail).toLowerCase()] : '') || '';
        if (!storeNum || !covEmail) continue;
        if (String(covEmail).toLowerCase() === String(rep_email).toLowerCase()) continue;

        const store = stores.find(s => String(s.store_number) === String(storeNum));
        if (!store) continue;

        const emails = Array.isArray(store.representative_emails) ? [...store.representative_emails] : [];
        const names = Array.isArray(store.rep_names) ? [...store.rep_names] : [];
        const alreadyPresent = emails.some(e => String(e).toLowerCase() === String(covEmail).toLowerCase());
        if (!alreadyPresent) {
          emails.push(covEmail);
          names.push(covName);
        }

        const tracks = Array.isArray(store.leave_coverage_added_reps) ? [...store.leave_coverage_added_reps] : [];
        const tdup = tracks.find(t =>
          String(t.covering_rep_email || '').toLowerCase() === String(covEmail).toLowerCase() &&
          String(t.leave_rep_email || '').toLowerCase() === String(rep_email).toLowerCase()
        );
        if (!tdup) {
          tracks.push({
            covering_rep_email: covEmail,
            covering_rep_name: covName,
            leave_rep_email: rep_email,
            leave_end_date: coverage_end_date || null,
          });
        }

        await base44.asServiceRole.entities.StoreCatalog.update(store.id, {
          representative_emails: emails,
          rep_names: names,
          leave_coverage_added_reps: tracks,
        });
        store_covered_count++;
      }
    }

    return Response.json({
      message: 'Leave coverage assigned.',
      reassigned_count: result?.modified_count ?? 0,
      store_covered_count,
      coverage_rep_email,
      coverage_end_date,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});