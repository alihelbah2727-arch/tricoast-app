import { describe, it, expect, vi, afterEach } from 'vitest';
vi.mock('@/api/base44Client', () => ({ base44: { entities: {} } }));
import { runEntityRead, configureReadGateway, withRateLimitRetry } from '@/lib/entityReadRetry';
import { fetchCompleteRecords } from '@/lib/kpiFetch';
import { inBackupReadWindow } from '../base44/shared/backupTrafficWindow';
import { UNSIGNED_SOLD_QUERY, overdueSoldQuery } from '@/lib/financeReadQueries';

afterEach(() => { vi.useRealTimers(); configureReadGateway({ maxConcurrent: 6, reset: true }); });
describe('entity traffic hardening', () => {
  it('coordinates a 429 cooldown across different entity reads', async () => {
    vi.useFakeTimers(); vi.setSystemTime(0); configureReadGateway({ maxConcurrent: 2, reset: true });
    const limited = Object.assign(new Error('Request failed with status code 429'), { status: 429, data: { error: 'retry after 2 seconds' } });
    let attempts = 0; const dispatchTimes = [];
    const first = runEntityRead({ entity: 'Quote', operation: 'get', key: 'a', read: async () => {
      if (++attempts === 1) throw limited;
      return { id: 'a' };
    } });
    await vi.advanceTimersByTimeAsync(0);
    const second = runEntityRead({ entity: 'Customer', operation: 'get', key: 'c', read: async () => {
      dispatchTimes.push(Date.now()); return { id: 'c' };
    } });
    await vi.advanceTimersByTimeAsync(1999);
    expect(dispatchTimes).toEqual([]);
    await vi.runAllTimersAsync();
    expect(await first).toEqual({ id: 'a' }); expect(await second).toEqual({ id: 'c' });
    expect(attempts).toBe(2); expect(dispatchTimes[0]).toBeGreaterThanOrEqual(2000);
  });
  it('does not wait or retry beyond the recovery budget', async () => {
    const read = vi.fn().mockRejectedValue(Object.assign(new Error('429'), { status: 429, retryAfter: 200 }));
    await expect(withRateLimitRetry(read, { maxElapsedMs: 120000 })).rejects.toThrow('429');
    expect(read).toHaveBeenCalledTimes(1);
  });
  it('puts a selected quote ahead of queued background lists', async () => {
    configureReadGateway({ maxConcurrent: 1, reset: true });
    let release; const sent = [];
    const blocking = runEntityRead({ entity: 'Lead', operation: 'get', read: () => new Promise(r => { release = r; }) });
    await Promise.resolve(); await Promise.resolve();
    const background = runEntityRead({ entity: 'Services', operation: 'list', read: async () => { sent.push('catalog'); return []; } });
    const quote = runEntityRead({ entity: 'Quote', operation: 'get', read: async () => { sent.push('quote'); return { id: 'a' }; } });
    release([]); await Promise.all([blocking, background, quote]);
    expect(sent).toEqual(['quote', 'catalog']);
  });
  it('loads all 1,201 related records across cursor pages', async () => {
    const records = Array.from({ length: 1201 }, (_, id) => ({ id }));
    const entity = { filter: vi.fn(async (_query, options) => {
      const start = Number(options.cursor || 0), end = start + options.limit;
      return { items: records.slice(start, end), next_cursor: end < records.length ? String(end) : null };
    }) };
    const result = await fetchCompleteRecords('QuoteReport', { quote_id: 'a' }, { entity });
    expect(result).toEqual(records); expect(entity.filter).toHaveBeenCalledTimes(3);
  });
  it('fails visibly rather than exposing a partial total at a ceiling', async () => {
    const entity = { filter: async () => ({ items: [{ id: 1 }, { id: 2 }], next_cursor: 'more' }) };
    await expect(fetchCompleteRecords('QuoteReport', {}, { entity, maxRecords: 2 })).rejects.toThrow('incomplete');
  });
  it('keeps scheduled reads in the Toronto overnight window across DST', () => {
    expect(inBackupReadWindow(new Date('2026-10-23T06:00:00Z'))).toBe(true);
    expect(inBackupReadWindow(new Date('2026-10-23T11:00:00Z'))).toBe(false);
    expect(inBackupReadWindow(new Date('2026-12-23T07:00:00Z'))).toBe(true);
    expect(inBackupReadWindow(new Date('2026-12-23T12:00:00Z'))).toBe(false);
  });
  it('uses one complete sold-contract count definition in both finance views', () => {
    expect(UNSIGNED_SOLD_QUERY.status.$in).toEqual(['Sold', 'Sold Paid in Full']);
    expect(UNSIGNED_SOLD_QUERY.is_deleted).toEqual({ $ne: true });
    expect(UNSIGNED_SOLD_QUERY.$and).toHaveLength(3);
    expect(overdueSoldQuery(new Date('2026-10-23T12:00:00Z')).quote_date.$lte).toBe('2026-09-22T12:00:00.000Z');
  });
});
