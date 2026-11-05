// Single source of truth for "why is this quote out of the active list?".
//
// A quote can leave the active Quotes list in several ways: soft-deleted into
// the Deleted Archive, auto-archived after 60 days unsold, auto-trashed after 6
// months unsold, manually archived from Scheduling, or archived because the job
// is complete (P3 verified / Sold Paid in Full).
//
// Search must still find all of them, so every search result surface uses this
// helper to label the match and show when it was archived.
import { format } from 'date-fns';

export function getQuoteArchiveInfo(quote, report) {
  if (!quote) return null;

  // Soft-deleted (Deleted Archive — the recoverable trash).
  if (quote.is_deleted) {
    return { key: 'deleted', label: 'In trash', date: quote.deleted_at };
  }
  // Automatic lifecycle trash (6 months unsold).
  if (quote.lifecycle_state === 'trashed') {
    return { key: 'trashed', label: 'In trash', date: quote.lifecycle_trashed_at };
  }
  // Automatic lifecycle archive (60 days unsold).
  if (quote.lifecycle_state === 'archived') {
    return { key: 'auto', label: 'Auto-archived', date: quote.lifecycle_archived_at };
  }
  // Archived by hand from the Scheduling Hub.
  if (quote.manually_archived) {
    return { key: 'manual', label: 'Archived', date: quote.manually_archived_at };
  }
  // Job complete: Payment 3 verified, or paid in full.
  if (report?.payment_3_verified) {
    return { key: 'p3', label: 'Archived · P3', date: report.payment_3_date || quote.updated_date };
  }
  if (quote.status === 'Sold Paid in Full') {
    return { key: 'p3', label: 'Archived · Paid in full', date: quote.sold_date || quote.updated_date };
  }
  return null;
}

export function formatArchiveDate(value) {
  if (!value) return null;
  const raw = String(value);
  const d = new Date(raw.length === 10 ? `${raw}T12:00:00` : raw);
  if (isNaN(d.getTime())) return null;
  return format(d, 'MMM d, yyyy');
}