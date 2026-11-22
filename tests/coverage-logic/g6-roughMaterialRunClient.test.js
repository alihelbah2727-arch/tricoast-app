/**
 * Coverage (G6): src/lib/roughMaterialRunClient.js.
 *
 * Findings: none from the review (the server-side run driver is
 * base44/shared/roughMaterialRun.ts, covered elsewhere).
 *
 * Plain English: the AI rough-materials advisor sometimes stops halfway. The
 * panel reads the advisor's conversation to show a progress bar and decides
 * when to nudge it to carry on — at most 6 times, only after 90 seconds of
 * silence, never while a tool is still running, and never after the list was
 * saved (a second save would duplicate the purchase order).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  MAX_AUTO_CONTINUATIONS, continuationText, conversationState, shouldAutoContinue,
} from '@/lib/roughMaterialRunClient';

const NOW = Date.parse('2026-11-21T15:00:00Z');
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); });
afterEach(() => vi.useRealTimers());

const tc = (name, status = 'completed') => ({ name, status });
const conv = (calls, extra = {}) => ({ messages: [{ role: 'assistant', tool_calls: calls }], ...extra });

describe('continuationText', () => {
  it('numbers the attempt out of 6 and forbids re-pricing and a second save', () => {
    const t = continuationText('Q-1042', 2);
    expect(MAX_AUTO_CONTINUATIONS).toBe(6);
    expect(t.split('\n')[0]).toBe('Automatic continuation 2 of 6 for quote Q-1042.');
    expect(t).toContain('call saveRoughMaterials exactly once with the FULL list');
    expect(t).toContain('Do NOT repeat, re-list or re-price');
  });
});

describe('conversationState stages and progress', () => {
  it('empty / missing conversation: starting at 5%', () => {
    expect(conversationState(null)).toMatchObject({ stage: 'starting', progress_pct: 5, tools: 0, lookups: 0, inFlight: false, saved: false, quietMs: 0, stage_label: 'Starting the advisor' });
  });
  it('any tool -> reading_scope 15%; attachments -> reading_photos 40%', () => {
    expect(conversationState(conv([tc('getQuote')]))).toMatchObject({ stage: 'reading_scope', progress_pct: 15, tools: 1 });
    expect(conversationState(conv([tc('getQuote'), tc('interpretQuoteAttachments')]))).toMatchObject({ stage: 'reading_photos', progress_pct: 40 });
  });
  it('pricing: 55% + 2% per lookup, capped at 83%', () => {
    const lookups = (n) => Array.from({ length: n }, () => tc('lookupHomeDepotUnitPrice'));
    expect(conversationState(conv(lookups(1)))).toMatchObject({ stage: 'pricing', progress_pct: 57, lookups: 1 });
    expect(conversationState(conv(lookups(10)))).toMatchObject({ progress_pct: 75 });
    expect(conversationState(conv(lookups(30)))).toMatchObject({ progress_pct: 83 });
  });
  it('validating 85%, saving 95% and saved=true; never above 95%', () => {
    const many = Array.from({ length: 30 }, () => tc('lookupHomeDepotUnitPrice'));
    expect(conversationState(conv([...many, tc('validateRoughMaterials')]))).toMatchObject({ stage: 'validating', progress_pct: 85 });
    expect(conversationState(conv([...many, tc('validateRoughMaterials'), tc('saveRoughMaterials')])))
      .toMatchObject({ stage: 'saving', progress_pct: 95, saved: true, stage_label: 'Saving the completed list' });
  });
  it('a pending/running tool call is in flight and not counted as done', () => {
    const s = conversationState(conv([tc('getQuote'), tc('lookupHomeDepotUnitPrice', 'RUNNING'), { status: 'pending' }]));
    expect(s).toMatchObject({ inFlight: true, tools: 1, lookups: 1 });
  });
});

describe('conversationState heartbeat (platform timestamps without zone)', () => {
  it('treats a zone-less microsecond timestamp as UTC', () => {
    const s = conversationState(conv([], { updated_date: '2026-11-21T14:58:30.123456' }));
    expect(s.quietMs).toBe(89_877);
  });
  it('honours an explicit offset and ignores garbage', () => {
    expect(conversationState(conv([], { updated_date: '2026-11-21T09:59:00-05:00' })).quietMs).toBe(60_000);
    expect(conversationState(conv([], { updated_date: 'yesterday' })).quietMs).toBe(0);
    expect(conversationState(conv([], { updated_date: '2026-11-21T16:00:00Z' })).quietMs).toBe(0); // future clamps to 0
  });
  it('"answering" holds the turn open for 3 minutes of silence, then is ignored', () => {
    expect(conversationState(conv([], { answering: true, updated_date: '2026-11-21T14:57:01Z' })).inFlight).toBe(true);
    expect(conversationState(conv([], { answering: true, updated_date: '2026-11-21T14:57:00Z' })).inFlight).toBe(false);
  });
});

describe('shouldAutoContinue', () => {
  const quiet = (ms, extra = {}) => ({ saved: false, inFlight: false, quietMs: ms, ...extra });
  it('continues only after 90s of silence', () => {
    expect(shouldAutoContinue(quiet(89_999), 0)).toBe(false);
    expect(shouldAutoContinue(quiet(90_000), 0)).toBe(true);
  });
  it('never after 6 attempts, after a save, or while a tool runs', () => {
    expect(shouldAutoContinue(quiet(200_000), 5)).toBe(true);
    expect(shouldAutoContinue(quiet(200_000), 6)).toBe(false);
    expect(shouldAutoContinue(quiet(200_000, { saved: true }), 0)).toBe(false);
    expect(shouldAutoContinue(quiet(200_000, { inFlight: true }), 0)).toBe(false);
  });
  it('end to end: a stalled, unsaved conversation 2 minutes quiet is continued', () => {
    const s = conversationState(conv([tc('getQuote'), tc('lookupHomeDepotUnitPrice')], { updated_date: '2026-11-21T14:58:00Z' }));
    expect(shouldAutoContinue(s, 1)).toBe(true);
  });
});
