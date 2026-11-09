import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import {
  soldArchivedCandidateFilter,
  needsRestoreFromArchive,
  LIFECYCLE_ACTIVE,
  LIFECYCLE_ARCHIVED,
} from '../../shared/quoteLifecycle.ts';

// Bulk restore of sold jobs that are sitting in Auto-Archived.
//
// A quote archived at 60 days can be sold (or corrected to Sold) afterwards. The
// daily lifecycle job already restores those, but this gives the Quotes dashboard
// an explicit "restore them all now" action, using the very same rule
// (soldArchivedCandidateFilter / needsRestoreFromArchive) so the two can never
// drift apart.
//
// Guarded: only lifecycle_state "archived" + status Sold / Sold Paid in Full,
// non-deleted records are touched. Status, pricing and every other job field are
// left exactly as they are — only the automatic archive markers are cleared.
// Unsold archived quotes, manually archived jobs, deleted and trashed records are
// never selected, so running it again is a no-op.
//
// Authorized users: admins and sales managers (same as single-quote reactivation).

const BATCH_SIZE = 100;
const MAX_BATCHES = 10;

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth
      .me()
      .catch((e: any) => (e?.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const role = String(user.role || '').toLowerCase();
    if (role !== 'admin' && role !== 'sales_manager') {
      return Response.json(
        { error: 'Only admins and sales managers can restore auto-archived sold jobs' },
        { status: 403 }
      );
    }

    let restored = 0;
    let skipped = 0;
    let errors = 0;
    const quotes: any[] = [];

    for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
      let rows: any;
      try {
        rows = await base44.asServiceRole.entities.Quote.filter(
          soldArchivedCandidateFilter(),
          'created_date',
          BATCH_SIZE
        );
      } catch (e: any) {
        console.warn('restoreAutoArchivedSoldJobs: candidate filter failed', e?.message || e);
        errors += 1;
        break;
      }

      const list = Array.isArray(rows) ? rows : rows?.items || [];
      if (list.length === 0) break;

      let processed = 0;
      for (const q of list) {
        // Re-check on the freshly read record: only a genuinely sold,
        // auto-archived, non-deleted quote is restored.
        if (!needsRestoreFromArchive(q)) {
          skipped += 1;
          continue;
        }
        try {
          await base44.asServiceRole.entities.Quote.update(q.id, {
            lifecycle_state: LIFECYCLE_ACTIVE,
            lifecycle_archived_at: null,
            lifecycle_archived_by: null,
          });
          restored += 1;
          processed += 1;
          quotes.push({
            id: q.id,
            quote_number: q.quote_number || '',
            customer_name: q.customer_name || '',
            status: q.status || '',
          });

          try {
            await base44.asServiceRole.entities.QuoteActivityLog.create({
              quote_id: q.id,
              quote_number: q.quote_number || '',
              action: 'status_changed',
              description: `Restored from auto-archive in bulk (by ${user.email}): quote is ${q.status}. Status, pricing and job data unchanged.`,
              old_value: `${LIFECYCLE_ARCHIVED}:${q.status || ''}`,
              new_value: `${LIFECYCLE_ACTIVE}:${q.status || ''}`,
              actor_email: user.email,
              actor_name: user.full_name || user.email,
            });
          } catch (e: any) {
            console.warn('restoreAutoArchivedSoldJobs: activity log failed', q.id, e?.message || e);
          }
        } catch (e: any) {
          console.warn('restoreAutoArchivedSoldJobs: update failed', q.id, e?.message || e);
          errors += 1;
        }
      }

      if (processed === 0) break;
      if (list.length < BATCH_SIZE) break;
    }

    return Response.json({
      success: true,
      restored,
      skipped,
      errors,
      quotes: quotes.slice(0, 100),
    });
  } catch (error: any) {
    console.error('restoreAutoArchivedSoldJobs error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}