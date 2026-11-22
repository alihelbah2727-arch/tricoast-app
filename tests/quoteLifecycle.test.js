import { describe, it, expect } from 'vitest';
import {
  LIFECYCLE_ACTIVE,
  LIFECYCLE_ARCHIVED,
  LIFECYCLE_TRASHED,
  ARCHIVE_AFTER_DAYS,
  TRASH_AFTER_MONTHS,
  isProtectedByQuoteFields,
  lifecycleReferenceDate,
  isEligibleForArchive,
  isEligibleForTrash,
  archiveCandidateFilter,
  trashCandidateFilter,
} from '../base44/shared/quoteLifecycle.ts';

/**
 * Automatic quote lifecycle rules — the pure decision functions behind the
 * archive (60 days unsold) -> Trash (6 calendar months unsold) automation, and
 * the protection rules that keep sold / signed / locked / scheduled / paid
 * quotes out of both. These rules drive the UI covered by
 * tests/e2e/lifecycle-ui.e2e.js.
 */

const NOW = new Date('2026-10-23T12:00:00Z');
const days = (n) => new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000);
const MONTHS_AGO = (n) => new Date(NOW.getFullYear(), NOW.getMonth() - n, NOW.getDate());

const unsold = (over = {}) => ({
  id: 'q',
  status: 'New',
  is_deleted: false,
  lifecycle_state: LIFECYCLE_ACTIVE,
  created_date: days(70).toISOString(),
  ...over,
});

describe('lifecycle thresholds', () => {
  it('archives after 60 days and trashes after 6 calendar months', () => {
    expect(ARCHIVE_AFTER_DAYS).toBe(60);
    expect(TRASH_AFTER_MONTHS).toBe(6);
  });
});

describe('protection — a quote is never archived or trashed if it has sold/signed/locked/scheduled', () => {
  it('protects sold statuses and a sold_date', () => {
    expect(isProtectedByQuoteFields(unsold({ status: 'Sold' }))).toBe(true);
    expect(isProtectedByQuoteFields(unsold({ status: 'Sold Paid in Full' }))).toBe(true);
    expect(isProtectedByQuoteFields(unsold({ sold_date: '2026-07-01' }))).toBe(true);
  });
  it('protects a signed or locked contract', () => {
    expect(isProtectedByQuoteFields(unsold({ signed_contract_url: 'https://x/y.pdf' }))).toBe(true);
    expect(isProtectedByQuoteFields(unsold({ customer_signature: 'data:image/png;base64,abc' }))).toBe(true);
    expect(isProtectedByQuoteFields(unsold({ rep_signature: 'sig' }))).toBe(true);
    expect(isProtectedByQuoteFields(unsold({ contract_value_locked: true }))).toBe(true);
  });
  it('protects a scheduled job', () => {
    expect(isProtectedByQuoteFields(unsold({ job_start_date: '2026-10-25' }))).toBe(true);
  });
  it('does not protect a plain unsold quote', () => {
    expect(isProtectedByQuoteFields(unsold())).toBe(false);
  });
});

describe('archive eligibility', () => {
  it('archives a 70-day-old unsold quote', () => {
    expect(isEligibleForArchive(unsold(), NOW)).toBe(true);
  });
  it('does not archive a 30-day-old unsold quote', () => {
    expect(isEligibleForArchive(unsold({ created_date: days(30).toISOString() }), NOW)).toBe(false);
  });
  it('never archives an already-archived or trashed quote', () => {
    expect(isEligibleForArchive(unsold({ lifecycle_state: LIFECYCLE_ARCHIVED }), NOW)).toBe(false);
    expect(isEligibleForArchive(unsold({ lifecycle_state: LIFECYCLE_TRASHED }), NOW)).toBe(false);
  });
  it('never archives a soft-deleted or sold quote', () => {
    expect(isEligibleForArchive(unsold({ is_deleted: true }), NOW)).toBe(false);
    expect(isEligibleForArchive(unsold({ status: 'Sold' }), NOW)).toBe(false);
  });
});

describe('trash eligibility', () => {
  it('trashes a 7-month-old unsold quote', () => {
    expect(isEligibleForTrash(unsold({ created_date: MONTHS_AGO(7).toISOString() }), NOW)).toBe(true);
  });
  it('does not trash a 5-month-old unsold quote', () => {
    expect(isEligibleForTrash(unsold({ created_date: MONTHS_AGO(5).toISOString() }), NOW)).toBe(false);
  });
  it('trashes an already-archived quote once it is 6 months old', () => {
    expect(isEligibleForTrash(unsold({ lifecycle_state: LIFECYCLE_ARCHIVED, created_date: MONTHS_AGO(7).toISOString() }), NOW)).toBe(true);
  });
  it('never trashes an already-trashed, sold or deleted quote', () => {
    expect(isEligibleForTrash(unsold({ lifecycle_state: LIFECYCLE_TRASHED }), NOW)).toBe(false);
    expect(isEligibleForTrash(unsold({ status: 'Sold', created_date: MONTHS_AGO(12).toISOString() }), NOW)).toBe(false);
    expect(isEligibleForTrash(unsold({ is_deleted: true, created_date: MONTHS_AGO(12).toISOString() }), NOW)).toBe(false);
  });
});

describe('reactivation restarts the lifecycle clock without changing created_date', () => {
  it('measures from lifecycle_reactivated_at when set', () => {
    const reactivated = unsold({ created_date: days(120).toISOString(), lifecycle_reactivated_at: days(10).toISOString() });
    expect(lifecycleReferenceDate(reactivated).getTime()).toBe(new Date(days(10).toISOString()).getTime());
    // 10 days since reactivation -> not yet eligible to re-archive.
    expect(isEligibleForArchive(reactivated, NOW)).toBe(false);
  });
  it('falls back to created_date when there is no reactivation', () => {
    expect(lifecycleReferenceDate(unsold()).getTime()).toBe(new Date(days(70).toISOString()).getTime());
  });
});

describe('server-side candidate filters pre-exclude protected quotes', () => {
  it('archive filter excludes archived/trashed, sold, locked, signed, scheduled and young quotes', () => {
    const f = archiveCandidateFilter(NOW);
    expect(f.lifecycle_state.$nin).toEqual([LIFECYCLE_ARCHIVED, LIFECYCLE_TRASHED]);
    expect(f.is_deleted.$ne).toBe(true);
    expect(f.status.$nin).toEqual(['Sold', 'Sold Paid in Full']);
    expect(f.sold_date.$in).toEqual([null, '']);
    expect(f.contract_value_locked.$ne).toBe(true);
    expect(f.signed_contract_url.$in).toEqual([null, '']);
    expect(f.customer_signature.$in).toEqual([null, '']);
    expect(f.job_start_date.$in).toEqual([null, '']);
    expect(f.created_date.$lt).toBeTruthy();
  });
  it('trash filter includes archived quotes but still excludes trashed/sold/locked', () => {
    const f = trashCandidateFilter(NOW);
    expect(f.lifecycle_state.$nin).toEqual([LIFECYCLE_TRASHED]);
    expect(f.status.$nin).toEqual(['Sold', 'Sold Paid in Full']);
    expect(f.contract_value_locked.$ne).toBe(true);
  });
});