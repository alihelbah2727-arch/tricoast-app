// Automatic quote lifecycle: archive (60 days unsold) -> Trash (6 calendar months
// unsold). Never archives or trashes quotes that have ever been Sold, have a
// signed contract, payments, or an active job. Every read is server-side
// filtered before fetching; the daily job queries only eligible candidates in
// small resumable batches and rechecks eligibility before each change so a quote
// sold between the query and the update can never be archived by a stale job.
//
// This is deliberately separate from is_deleted (manual Deleted Archive) and
// manually_archived (scheduling) so the three concepts never collide.

export const LIFECYCLE_ACTIVE = 'active';
export const LIFECYCLE_ARCHIVED = 'archived';
export const LIFECYCLE_TRASHED = 'trashed';

export const ARCHIVE_AFTER_DAYS = 60;
export const TRASH_AFTER_MONTHS = 6;

// Statuses that mean the quote has been sold — always protected.
export const SOLD_STATUSES = ['Sold', 'Sold Paid in Full'];

const DAY_MS = 24 * 60 * 60 * 1000;

// Protection predicates that read only fields stored on the quote record itself,
// so the daily job can pre-filter most of them server-side. Payments are checked
// per-candidate against QuoteReport (see hasPayments) because they live on a
// related record, not on the quote.
export function isProtectedByQuoteFields(q: any): boolean {
  if (!q) return true;
  if (SOLD_STATUSES.includes(q.status)) return true;
  if (q.sold_date) return true;
  if (q.contract_value_locked === true) return true;
  if (q.signed_contract_url) return true;
  if (q.customer_signature) return true;
  if (q.rep_signature) return true;
  if (q.job_start_date) return true;
  return false;
}

// The lifecycle clock starts from the reactivation date when one is set, else the
// original creation date. "Keep the original creation date unchanged" — we never
// overwrite created_date; we just measure from the later of the two.
export function lifecycleReferenceDate(q: any): Date {
  if (q?.lifecycle_reactivated_at) return new Date(q.lifecycle_reactivated_at);
  return new Date(q?.created_date || 0);
}

export function isEligibleForArchive(q: any, now: Date): boolean {
  if (q.lifecycle_state === LIFECYCLE_ARCHIVED || q.lifecycle_state === LIFECYCLE_TRASHED) return false;
  if (q.is_deleted) return false;
  if (isProtectedByQuoteFields(q)) return false;
  const ref = lifecycleReferenceDate(q);
  if (isNaN(ref.getTime())) return false;
  const threshold = new Date(now.getTime() - ARCHIVE_AFTER_DAYS * DAY_MS);
  return ref <= threshold;
}

export function isEligibleForTrash(q: any, now: Date): boolean {
  if (q.lifecycle_state === LIFECYCLE_TRASHED) return false;
  if (q.is_deleted) return false;
  if (isProtectedByQuoteFields(q)) return false;
  const ref = lifecycleReferenceDate(q);
  if (isNaN(ref.getTime())) return false;
  // 6 calendar months before now (handles year rollover).
  const threshold = new Date(now.getFullYear(), now.getMonth() - TRASH_AFTER_MONTHS, now.getDate());
  return ref <= threshold;
}

// Server-side filter for archive candidates. Excludes already-archived/trashed,
// soft-deleted, sold, signed, locked and scheduled quotes before a single
// record is fetched — so the active list and this job never pay for records they
// will discard.
export function archiveCandidateFilter(now: Date) {
  const createdBefore = new Date(now.getTime() - ARCHIVE_AFTER_DAYS * DAY_MS).toISOString();
  return {
    lifecycle_state: { $nin: [LIFECYCLE_ARCHIVED, LIFECYCLE_TRASHED] },
    is_deleted: { $ne: true },
    status: { $nin: SOLD_STATUSES },
    sold_date: { $in: [null, ''] },
    contract_value_locked: { $ne: true },
    signed_contract_url: { $in: [null, ''] },
    customer_signature: { $in: [null, ''] },
    rep_signature: { $in: [null, ''] },
    job_start_date: { $in: [null, ''] },
    created_date: { $lt: createdBefore },
  };
}

// Server-side filter for trash candidates. Includes both active and already-
// auto-archived unsold quotes (either is eligible once it is 6 months old), but
// never trashed/sold/signed/locked/scheduled ones.
export function trashCandidateFilter(now: Date) {
  const trashThreshold = new Date(now.getFullYear(), now.getMonth() - TRASH_AFTER_MONTHS, now.getDate());
  return {
    lifecycle_state: { $nin: [LIFECYCLE_TRASHED] },
    is_deleted: { $ne: true },
    status: { $nin: SOLD_STATUSES },
    sold_date: { $in: [null, ''] },
    contract_value_locked: { $ne: true },
    signed_contract_url: { $in: [null, ''] },
    customer_signature: { $in: [null, ''] },
    rep_signature: { $in: [null, ''] },
    job_start_date: { $in: [null, ''] },
    created_date: { $lt: trashThreshold.toISOString() },
  };
}

// ── Restoration of sold quotes that were archived before they were sold ─────
// A quote archived at 60 days can be sold later (or its status is corrected
// afterwards). It is still in lifecycle_state "archived" but no longer eligible
// for archiving, so without this pass it would stay hidden in Auto-Archived
// forever. Sold quotes are never archive candidates, so restoring them can never
// fight the archive pass.
export function needsRestoreFromArchive(q: any): boolean {
  if (!q) return false;
  if (q.lifecycle_state !== LIFECYCLE_ARCHIVED) return false;
  if (q.is_deleted) return false;
  return SOLD_STATUSES.includes(q.status);
}

// Server-side filter for that restore pass: only auto-archived, non-deleted
// quotes whose current status is Sold / Sold Paid in Full.
export function soldArchivedCandidateFilter() {
  return {
    lifecycle_state: LIFECYCLE_ARCHIVED,
    is_deleted: { $ne: true },
    status: { $in: SOLD_STATUSES },
  };
}

// Payments protection — a QuoteReport linked to a quote with any positive payment
// amount means money has been collected, so the quote is protected even if its
// status is not yet Sold. Done as ONE batched read for the whole candidate set
// (not one read per quote) so the daily job stays within the entity read-traffic
// limit. On any read failure every candidate is treated as protected — a
// transient failure never causes an incorrect archive.
export async function findQuotesWithPayments(base44: any, quoteIds: string[]): Promise<Set<string>> {
  const protectedIds = new Set<string>();
  if (!quoteIds || quoteIds.length === 0) return protectedIds;
  try {
    const rows = await base44.asServiceRole.entities.QuoteReport.filter(
      {
        quote_id: { $in: quoteIds },
        $or: [
          { payment_1_amount: { $gt: 0 } },
          { payment_2_amount: { $gt: 0 } },
          { payment_3_amount: { $gt: 0 } },
        ],
      },
      '-created_date',
      200
    );
    const list = Array.isArray(rows) ? rows : rows?.items || [];
    for (const r of list) {
      if (r && r.quote_id) protectedIds.add(r.quote_id);
    }
  } catch (e) {
    console.warn('quoteLifecycle: batch payment check failed', e?.message || e);
    // Treat ALL candidates as protected on a read failure — never archive on a failed read.
    for (const id of quoteIds) protectedIds.add(id);
  }
  return protectedIds;
}