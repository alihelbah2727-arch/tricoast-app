import { describe, it, expect } from 'vitest';
import { isSoldJob, SOLD_JOB_STATUSES } from '../base44/shared/scopeChangeNotification.ts';

/**
 * The "📋 Scope Changed" email (and its in-app alert) is sent by
 * flagSchedulingScopeChange only when the job is Sold. These tests pin that
 * gate so a future edit cannot start emailing scheduling about quotes that
 * were never sold.
 */
describe('scope-change email — only for sold jobs', () => {
  it('treats Sold and Sold Paid in Full as sold jobs', () => {
    expect(isSoldJob('Sold')).toBe(true);
    expect(isSoldJob('Sold Paid in Full')).toBe(true);
    expect(SOLD_JOB_STATUSES).toEqual(['Sold', 'Sold Paid in Full']);
  });

  it('does not email for quotes that have not been sold', () => {
    for (const status of ['New', 'Pending', 'Sent']) {
      expect(isSoldJob(status), `${status} must not trigger the scope-change email`).toBe(false);
    }
  });

  it('does not email for merged or cancelled jobs', () => {
    expect(isSoldJob('Merged')).toBe(false);
    expect(isSoldJob('Cancelled')).toBe(false);
  });

  it('treats a missing status as not sold', () => {
    expect(isSoldJob(undefined)).toBe(false);
    expect(isSoldJob(null)).toBe(false);
    expect(isSoldJob('')).toBe(false);
  });

  it('ignores surrounding whitespace and casing of the stored status', () => {
    expect(isSoldJob('  Sold  ')).toBe(true);
    expect(isSoldJob('sold')).toBe(false);
  });
});