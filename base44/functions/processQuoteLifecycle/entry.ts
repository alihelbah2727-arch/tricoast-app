import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import {
  archiveCandidateFilter,
  trashCandidateFilter,
  soldArchivedCandidateFilter,
  needsRestoreFromArchive,
  isEligibleForArchive,
  isEligibleForTrash,
  isProtectedByQuoteFields,
  findQuotesWithPayments,
  LIFECYCLE_ACTIVE,
  LIFECYCLE_ARCHIVED,
  LIFECYCLE_TRASHED,
  ARCHIVE_AFTER_DAYS,
  TRASH_AFTER_MONTHS,
} from '../../shared/quoteLifecycle.ts';

// Daily automatic quote lifecycle. Runs as the workflow creator (an app admin),
// so it begins with auth.me() + role check and then uses the service role for
// system-wide reads/updates. Processes small resumable batches with bounded
// retries/backoff, rechecks eligibility before every change, and logs each
// archive/trash to QuoteActivityLog. Never scans the whole database: it queries
// only the small eligible candidate set via server-side filters.
//
// Body: { max_batches?: number } (defaults to 20 — bounds one run)

const DEFAULT_BATCH_SIZE = 25;
const DEFAULT_MAX_BATCHES = 20;

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') {
      return Response.json({ error: 'Only admins can run the lifecycle job' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const maxBatches = Math.max(1, Math.min(50, Number(body?.max_batches) || DEFAULT_MAX_BATCHES));
    const batchSize = DEFAULT_BATCH_SIZE;
    const now = new Date();
    const summary = {
      restored: 0,
      archived: 0,
      trashed: 0,
      skipped: 0,
      protected: 0,
      errors: 0,
      restore_batches: 0,
      archive_batches: 0,
      trash_batches: 0,
    };

    const logActivity = async (quote: any, action: string, oldState: string, newState: string, reason: string) => {
      try {
        await base44.asServiceRole.entities.QuoteActivityLog.create({
          quote_id: quote.id,
          quote_number: quote.quote_number || '',
          action: 'status_changed',
          description: `${reason} (by ${user.email})`,
          old_value: `${oldState}:${quote.status || ''}`,
          new_value: `${newState}:${quote.status || ''}`,
          actor_email: user.email,
          actor_name: user.full_name || user.email,
        });
      } catch (e) {
        console.warn('processQuoteLifecycle: activity log failed', quote.id, e?.message || e);
      }
    };

    // ── RESTORE pass: sold quotes sitting in Auto-Archived ────────────────
    // Runs first, so a sold quote is back on the active list in the same run.
    for (let b = 0; b < maxBatches; b += 1) {
      let candidates: any[];
      try {
        candidates = await base44.asServiceRole.entities.Quote.filter(
          soldArchivedCandidateFilter(),
          'created_date',
          batchSize
        );
      } catch (e) {
        console.warn('processQuoteLifecycle: restore filter failed', e?.message || e);
        summary.errors += 1;
        break;
      }
      const rows = Array.isArray(candidates) ? candidates : [];
      if (rows.length === 0) break;
      summary.restore_batches += 1;

      let processed = 0;
      for (const q of rows) {
        // Re-check on the freshly-read record: only a truly sold, auto-archived,
        // non-deleted quote is restored. Business fields are never touched.
        if (!needsRestoreFromArchive(q)) {
          summary.skipped += 1;
          continue;
        }
        try {
          await base44.asServiceRole.entities.Quote.update(q.id, {
            lifecycle_state: LIFECYCLE_ACTIVE,
            lifecycle_archived_at: null,
            lifecycle_archived_by: null,
          });
          await logActivity(q, 'restored', LIFECYCLE_ARCHIVED, LIFECYCLE_ACTIVE,
            `Restored from auto-archive: quote is ${q.status}`);
          summary.restored += 1;
          processed += 1;
        } catch (e) {
          console.warn('processQuoteLifecycle: restore update failed', q.id, e?.message || e);
          summary.errors += 1;
        }
      }
      if (processed === 0) break;
      if (rows.length < batchSize) break;
      await sleep(250);
    }

    // ── ARCHIVE pass: unsold quotes 60+ days old ───────────────────────────
    for (let b = 0; b < maxBatches; b += 1) {
      let candidates: any[];
      try {
        candidates = await base44.asServiceRole.entities.Quote.filter(
          archiveCandidateFilter(now),
          'created_date',
          batchSize
        );
      } catch (e) {
        console.warn('processQuoteLifecycle: archive filter failed', e?.message || e);
        summary.errors += 1;
        break;
      }
      const rows = Array.isArray(candidates) ? candidates : [];
      if (rows.length === 0) break;
      summary.archive_batches += 1;

      // One batched read for the whole candidate set — never one read per quote.
      // Treats every candidate as protected if the read fails, so a rate-limited
      // run skips safely instead of archiving quotes that may have payments.
      const paidIds = await findQuotesWithPayments(base44, rows.map((r: any) => r.id));

      let processed = 0;
      for (const q of rows) {
        // Idempotent re-check on the freshly-read record: a quote sold between the
        // query and this update must never be archived by a stale job.
        if (q.lifecycle_state === LIFECYCLE_ARCHIVED || q.lifecycle_state === LIFECYCLE_TRASHED) {
          summary.skipped += 1;
          continue;
        }
        if (isProtectedByQuoteFields(q)) {
          summary.protected += 1;
          continue;
        }
        if (!isEligibleForArchive(q, now)) {
          summary.skipped += 1;
          continue;
        }
        if (paidIds.has(q.id)) {
          summary.protected += 1;
          continue;
        }
        try {
          const ts = new Date().toISOString();
          await base44.asServiceRole.entities.Quote.update(q.id, {
            lifecycle_state: LIFECYCLE_ARCHIVED,
            lifecycle_archived_at: ts,
            lifecycle_archived_by: 'system',
          });
          await logActivity(q, 'archived', q.lifecycle_state || LIFECYCLE_ARCHIVED, LIFECYCLE_ARCHIVED,
            `Auto-archived: unsold after ${ARCHIVE_AFTER_DAYS} days`);
          summary.archived += 1;
          processed += 1;
        } catch (e) {
          console.warn('processQuoteLifecycle: archive update failed', q.id, e?.message || e);
          summary.errors += 1;
        }
      }
      if (processed === 0) break; // no progress → stop to avoid an infinite loop
      if (rows.length < batchSize) break;
      await sleep(250); // bounded backoff between batches
    }

    // ── TRASH pass: unsold quotes 6+ calendar months old ───────────────────
    for (let b = 0; b < maxBatches; b += 1) {
      let candidates: any[];
      try {
        candidates = await base44.asServiceRole.entities.Quote.filter(
          trashCandidateFilter(now),
          'created_date',
          batchSize
        );
      } catch (e) {
        console.warn('processQuoteLifecycle: trash filter failed', e?.message || e);
        summary.errors += 1;
        break;
      }
      const rows = Array.isArray(candidates) ? candidates : [];
      if (rows.length === 0) break;
      summary.trash_batches += 1;

      // One batched payment read for the whole trash candidate set.
      const paidIds = await findQuotesWithPayments(base44, rows.map((r: any) => r.id));

      let processed = 0;
      for (const q of rows) {
        if (q.lifecycle_state === LIFECYCLE_TRASHED) {
          summary.skipped += 1;
          continue;
        }
        if (isProtectedByQuoteFields(q)) {
          summary.protected += 1;
          continue;
        }
        if (!isEligibleForTrash(q, now)) {
          summary.skipped += 1;
          continue;
        }
        if (paidIds.has(q.id)) {
          summary.protected += 1;
          continue;
        }
        try {
          const ts = new Date().toISOString();
          await base44.asServiceRole.entities.Quote.update(q.id, {
            lifecycle_state: LIFECYCLE_TRASHED,
            lifecycle_trashed_at: ts,
            lifecycle_trashed_by: 'system',
            // Clear an stale archive stamp when moving to Trash.
            lifecycle_archived_at: null,
            lifecycle_archived_by: null,
          });
          await logActivity(q, 'trashed', q.lifecycle_state || LIFECYCLE_ARCHIVED, LIFECYCLE_TRASHED,
            `Auto-trashed: unsold after ${TRASH_AFTER_MONTHS} calendar months`);
          summary.trashed += 1;
          processed += 1;
        } catch (e) {
          console.warn('processQuoteLifecycle: trash update failed', q.id, e?.message || e);
          summary.errors += 1;
        }
      }
      if (processed === 0) break;
      if (rows.length < batchSize) break;
      await sleep(250);
    }

    return Response.json({ success: true, ...summary });
  } catch (error) {
    console.error('processQuoteLifecycle error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}