/**
 * Modules covered: base44/shared/quoteLifecycle.ts (restore pass, payments
 * protection, edge cases not in tests/quoteLifecycle.test.js),
 * base44/shared/quoteArchive.ts (soft-delete of a quote tree),
 * base44/shared/quoteReactivation.ts (bringing an auto-archived quote back).
 *
 * Findings: ground rule 6 (never hard-delete; sold quotes protected on the
 * server). NEW-G3-1 (archiveQuoteTree does not itself refuse sold quotes —
 * pinned as current behaviour, callers must call findSoldQuotesInTree first).
 *
 * Plain English: unsold quotes are auto-archived at 60 days and trashed at 6
 * months, only as soft flags. These tests check that anything with money,
 * signatures or a job date is never touched, that a failed payments read
 * protects every candidate, that archiving hides the whole add-on tree and
 * restore brings it all back, and that reactivating puts a quote back to New
 * with a pricing review.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createFakeBase44 } from '../harness/index.js';
import {
  isProtectedByQuoteFields, isEligibleForArchive, isEligibleForTrash,
  needsRestoreFromArchive, soldArchivedCandidateFilter, findQuotesWithPayments,
  lifecycleReferenceDate, LIFECYCLE_ARCHIVED, LIFECYCLE_TRASHED,
} from '../../base44/shared/quoteLifecycle.ts';
import {
  archiveQuoteTree, restoreQuoteTree, findSoldQuotesInTree, ARCHIVE_FIELDS, RESTORE_FIELDS, SOLD_QUOTE_STATUSES,
} from '../../base44/shared/quoteArchive.ts';
import { reactivateArchivedQuote, ReactivationError } from '../../base44/shared/quoteReactivation.ts';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

const NOW = new Date('2026-11-21T12:00:00Z');

describe('quoteLifecycle — protection edge cases', () => {
  it('a missing quote is treated as protected (never archived)', () => {
    expect(isProtectedByQuoteFields(null)).toBe(true);
    expect(isProtectedByQuoteFields(undefined)).toBe(true);
  });

  it('a customer or rep signature alone protects the quote', () => {
    expect(isProtectedByQuoteFields({ customer_signature: 'data:image/png;base64,AAA' })).toBe(true);
    expect(isProtectedByQuoteFields({ rep_signature: 'data:image/png;base64,AAA' })).toBe(true);
    expect(isProtectedByQuoteFields({ contract_value_locked: false, status: 'Sent' })).toBe(false);
  });

  it('a quote with an unparseable created_date is never archived or trashed', () => {
    const q = { status: 'Draft', created_date: 'not a date' };
    expect(isEligibleForArchive(q, NOW)).toBe(false);
    expect(isEligibleForTrash(q, NOW)).toBe(false);
  });

  it('exactly 60 days old is archived (boundary is inclusive)', () => {
    const q = { status: 'Draft', created_date: new Date(NOW.getTime() - 60 * 86400000).toISOString() };
    expect(isEligibleForArchive(q, NOW)).toBe(true);
    const younger = { status: 'Draft', created_date: new Date(NOW.getTime() - 60 * 86400000 + 1000).toISOString() };
    expect(isEligibleForArchive(younger, NOW)).toBe(false);
  });

  it('reactivated quote: the 60-day clock restarts from the reactivation date', () => {
    const q = { status: 'New', created_date: '2025-01-01T00:00:00Z', lifecycle_reactivated_at: '2026-11-01T00:00:00Z' };
    expect(lifecycleReferenceDate(q).toISOString()).toBe('2026-11-01T00:00:00.000Z');
    expect(isEligibleForArchive(q, NOW)).toBe(false);
    expect(isEligibleForTrash(q, NOW)).toBe(false);
  });

  it('a soft-deleted quote is never trashed by the lifecycle job', () => {
    expect(isEligibleForTrash({ status: 'Draft', is_deleted: true, created_date: '2020-01-01' }, NOW)).toBe(false);
  });
});

describe('quoteLifecycle — restore of sold quotes that were auto-archived', () => {
  it('needsRestoreFromArchive is true only for archived, non-deleted, sold quotes', () => {
    expect(needsRestoreFromArchive({ lifecycle_state: LIFECYCLE_ARCHIVED, status: 'Sold' })).toBe(true);
    expect(needsRestoreFromArchive({ lifecycle_state: LIFECYCLE_ARCHIVED, status: 'Sold Paid in Full' })).toBe(true);
    expect(needsRestoreFromArchive({ lifecycle_state: LIFECYCLE_ARCHIVED, status: 'Sent' })).toBe(false);
    expect(needsRestoreFromArchive({ lifecycle_state: LIFECYCLE_ARCHIVED, status: 'Sold', is_deleted: true })).toBe(false);
    expect(needsRestoreFromArchive({ lifecycle_state: LIFECYCLE_TRASHED, status: 'Sold' })).toBe(false);
    expect(needsRestoreFromArchive({ lifecycle_state: 'active', status: 'Sold' })).toBe(false);
    expect(needsRestoreFromArchive(null)).toBe(false);
  });

  it('soldArchivedCandidateFilter selects exactly those quotes from a store', async () => {
    const env = createFakeBase44({ data: { Quote: [
      { id: 'a', lifecycle_state: 'archived', status: 'Sold' },
      { id: 'b', lifecycle_state: 'archived', status: 'Sent' },
      { id: 'c', lifecycle_state: 'archived', status: 'Sold Paid in Full', is_deleted: true },
      { id: 'd', lifecycle_state: 'active', status: 'Sold' },
      { id: 'e', lifecycle_state: 'archived', status: 'Sold Paid in Full' },
    ] } });
    const rows = await env.client.asServiceRole.entities.Quote.filter(soldArchivedCandidateFilter());
    expect(rows.map((r) => r.id).sort()).toEqual(['a', 'e']);
  });
});

describe('quoteLifecycle — findQuotesWithPayments', () => {
  it('returns an empty set without reading when there are no candidates', async () => {
    const env = createFakeBase44();
    expect([...(await findQuotesWithPayments(env.client, []))]).toEqual([]);
    expect([...(await findQuotesWithPayments(env.client, null))]).toEqual([]);
    expect(env.calls((e) => e.type === 'entity')).toHaveLength(0);
  });

  it('protects only quotes whose report has a positive payment (any of P1/P2/P3)', async () => {
    const env = createFakeBase44({ data: { QuoteReport: [
      { quote_id: 'q1', payment_1_amount: 4000 },
      { quote_id: 'q2', payment_1_amount: 0, payment_2_amount: 0, payment_3_amount: 0.01 },
      { quote_id: 'q3', payment_1_amount: 0 },
      { quote_id: 'q4', payment_2_amount: -50 },
      { quote_id: 'other', payment_1_amount: 999 },
    ] } });
    const set = await findQuotesWithPayments(env.client, ['q1', 'q2', 'q3', 'q4', 'q5']);
    expect([...set].sort()).toEqual(['q1', 'q2']);
  });

  it('a failed read protects EVERY candidate (never archive on a failed read)', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const client = { asServiceRole: { entities: { QuoteReport: { filter: async () => { throw new Error('boom'); } } } } };
    const set = await findQuotesWithPayments(client, ['q1', 'q2']);
    expect([...set].sort()).toEqual(['q1', 'q2']);
  });

  it('accepts a paged { items } response shape', async () => {
    const client = { asServiceRole: { entities: { QuoteReport: { filter: async () => ({ items: [{ quote_id: 'q9' }, null, {}] }) } } } };
    expect([...(await findQuotesWithPayments(client, ['q9']))]).toEqual(['q9']);
  });
});

describe('quoteArchive — soft-delete a quote and its add-on tree', () => {
  const seed = () => createFakeBase44({ data: { Quote: [
    { id: 'root', status: 'Sent', quote_number: 'Q-100' },
    { id: 'child', parent_quote_id: 'root', status: 'Draft', quote_number: 'Q-100-A1' },
    { id: 'grandchild', parent_quote_id: 'child', status: 'Sold', quote_number: 'Q-100-A1-1', customer_name: 'Test Customer' },
    { id: 'unrelated', status: 'Draft' },
  ] } });

  it('archive flags root, child and grandchild (and nothing else) with timestamp and actor', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-21T15:00:00Z'));
    const env = seed();
    const r = await archiveQuoteTree(env.client, ['root'], 'admin@example.test');
    expect(r.archived).toBe(3);
    expect(r.ids.sort()).toEqual(['child', 'grandchild', 'root']);
    const byId = Object.fromEntries(env.records('Quote').map((q) => [q.id, q]));
    for (const id of ['root', 'child', 'grandchild']) {
      expect(byId[id]).toMatchObject({ is_deleted: true, deleted_at: '2026-11-21T15:00:00.000Z', deleted_by: 'admin@example.test' });
    }
    expect(byId.unrelated.is_deleted).toBeUndefined();
    // Soft delete only: nothing was deleted.
    expect(env.writes('Quote').every((w) => w.op === 'update')).toBe(true);
  });

  it('restore clears the flags on the whole tree', async () => {
    const env = seed();
    await archiveQuoteTree(env.client, ['root'], 'admin@example.test');
    const r = await restoreQuoteTree(env.client, ['root']);
    expect(r.restored).toBe(3);
    for (const q of env.records('Quote').filter((x) => x.id !== 'unrelated')) {
      expect(q).toMatchObject({ is_deleted: false, deleted_at: null, deleted_by: null });
    }
  });

  it('findSoldQuotesInTree finds a sold add-on two levels down', async () => {
    const env = seed();
    expect(await findSoldQuotesInTree(env.client, ['root'])).toEqual([
      { id: 'grandchild', quote_number: 'Q-100-A1-1', customer_name: 'Test Customer' },
    ]);
    expect(await findSoldQuotesInTree(env.client, ['unrelated'])).toEqual([]);
    expect(await findSoldQuotesInTree(env.client, [])).toEqual([]);
  });

  it('CURRENT BEHAVIOUR (NEW-G3-1): archiveQuoteTree itself archives a sold quote — the guard lives only in the callers', async () => {
    const env = seed();
    await archiveQuoteTree(env.client, ['grandchild'], 'x@example.test');
    expect(env.records('Quote').find((q) => q.id === 'grandchild').is_deleted).toBe(true);
    expect(SOLD_QUOTE_STATUSES).toEqual(['Sold', 'Sold Paid in Full']);
  });

  it('a cyclic parent link does not loop forever and each quote is archived once', async () => {
    const env = createFakeBase44({ data: { Quote: [
      { id: 'a', parent_quote_id: 'b' }, { id: 'b', parent_quote_id: 'a' },
    ] } });
    const r = await archiveQuoteTree(env.client, ['a'], 'x@example.test');
    expect(r.ids.sort()).toEqual(['a', 'b']);
    expect(r.archived).toBe(2);
  });

  it('an update failure is counted out, not thrown', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const env = createFakeBase44({ data: { Quote: [] } });
    // id not in the store -> update rejects 404
    const r = await archiveQuoteTree(env.client, ['ghost'], 'x@example.test');
    expect(r).toEqual({ archived: 0, ids: ['ghost'] });
    const rr = await restoreQuoteTree(env.client, ['ghost']);
    expect(rr).toEqual({ restored: 0, ids: ['ghost'] });
  });

  it('ARCHIVE_FIELDS / RESTORE_FIELDS shapes', () => {
    const a = ARCHIVE_FIELDS('me@example.test');
    expect(a.is_deleted).toBe(true);
    expect(a.deleted_by).toBe('me@example.test');
    expect(Number.isNaN(Date.parse(a.deleted_at))).toBe(false);
    expect(RESTORE_FIELDS()).toEqual({ is_deleted: false, deleted_at: null, deleted_by: null });
  });
});

describe('quoteReactivation — reactivateArchivedQuote', () => {
  const actor = { email: 'admin@example.test', full_name: 'Test Admin' };

  it('archived quote goes back to New, pending approval, with a fresh lifecycle clock and an activity log', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-21T10:00:00Z'));
    const env = createFakeBase44({ data: { Quote: [
      { id: 'q1', quote_number: 'Q-200', status: 'Sent', lifecycle_state: 'archived', lifecycle_archived_at: '2026-09-01T00:00:00Z', created_date: '2026-06-01T00:00:00Z' },
    ] } });
    const r = await reactivateArchivedQuote(env.client, 'q1', actor);
    expect(r.previousState).toBe('archived');
    expect(r.previousStatus).toBe('Sent');
    const q = env.records('Quote')[0];
    expect(q).toMatchObject({
      lifecycle_state: 'active', lifecycle_archived_at: null, lifecycle_trashed_at: null,
      lifecycle_reactivated_at: '2026-11-21T10:00:00.000Z', lifecycle_reactivated_by: 'admin@example.test',
      lifecycle_review_required: true, status: 'New', approval_status: 'pending_approval',
      created_date: '2026-06-01T00:00:00Z',
    });
    const log = env.records('QuoteActivityLog')[0];
    expect(log).toMatchObject({ quote_id: 'q1', quote_number: 'Q-200', old_value: 'archived:Sent', new_value: 'active:New', actor_name: 'Test Admin' });
    expect(log.description).toContain('reactivated from archived by admin@example.test');
  });

  it('trashed quote can also be reactivated; actor_name falls back to the email', async () => {
    const env = createFakeBase44({ data: { Quote: [{ id: 'q2', lifecycle_state: 'trashed' }] } });
    const r = await reactivateArchivedQuote(env.client, 'q2', { email: 'a@example.test' });
    expect(r.previousState).toBe('trashed');
    expect(r.previousStatus).toBe('');
    expect(env.records('QuoteActivityLog')[0]).toMatchObject({ actor_name: 'a@example.test', old_value: 'trashed:', quote_number: '' });
  });

  it('refuses an active quote with 400 and a missing quote with 404', async () => {
    const env = createFakeBase44({ data: { Quote: [{ id: 'q3', lifecycle_state: 'active', status: 'Sold' }] } });
    await expect(reactivateArchivedQuote(env.client, 'q3', actor)).rejects.toMatchObject({ status: 400, message: 'Quote is not archived or trashed' });
    await expect(reactivateArchivedQuote(env.client, 'nope', actor)).rejects.toMatchObject({ status: 404 });
    const e = new ReactivationError('x', 418);
    expect(e).toBeInstanceOf(Error);
    expect(e.status).toBe(418);
    expect(env.records('Quote')[0].status).toBe('Sold');
  });

  it('a non-404 read error propagates; an activity-log failure does not undo the reactivation', async () => {
    const boom = { asServiceRole: { entities: { Quote: { get: async () => { throw Object.assign(new Error('rate limit'), { status: 429 }); } } } } };
    await expect(reactivateArchivedQuote(boom, 'q', actor)).rejects.toThrow('rate limit');

    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const updates = [];
    const client = { asServiceRole: { entities: {
      Quote: { get: async () => ({ id: 'q', lifecycle_state: 'archived', status: 'Draft' }), update: async (id, d) => updates.push([id, d]) },
      QuoteActivityLog: { create: async () => { throw new Error('log down'); } },
    } } };
    const r = await reactivateArchivedQuote(client, 'q', actor);
    expect(r.previousStatus).toBe('Draft');
    expect(updates).toHaveLength(1);
    expect(updates[0][1].status).toBe('New');
  });
});
