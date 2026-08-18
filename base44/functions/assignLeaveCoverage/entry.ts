import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const rep_email = body?.rep_email;
    const coverage_end_date = body?.coverage_end_date || null;

    // Coverage is store-based: we intentionally do NOT reassign the on-leave
    // rep's existing/past leads. Only NEW inbound leads route to the covering
    // rep(s) added to the store pool (the on-leave rep is skipped via
    // RepCapacityConfig on_leave during routing). Multiple covering reps may be
    // added per store — pass one store_coverage entry per (store, covering rep).
    const store_coverage = Array.isArray(body?.store_coverage) ? body.store_coverage : [];

    if (!rep_email) {
      return Response.json({ error: 'rep_email is required' }, { status: 400 });
    }

    // Name-by-email lookup for covering reps.
    const nameByEmail = {};
    try {
      const users = await base44.asServiceRole.entities.User.list();
      for (const x of users) { if (x.email) nameByEmail[String(x.email).toLowerCase()] = x.full_name || ''; }
    } catch (_) { /* best-effort */ }

    // Temporarily add covering rep(s) to each of the on-leave rep's stores so new
    // store leads still route. Multiple covering reps per store are supported via
    // multiple entries with the same store_number. Entries are tagged with the
    // leave end date so the daily revert function can remove them once the leave
    // ends. Existing leads owned by the on-leave rep are intentionally left
    // untouched.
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
      message: 'Leave coverage assigned. New inbound store leads will route to the covering rep(s); existing leads are left with the on-leave rep.',
      store_covered_count,
      coverage_end_date,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});