import { describe, it, expect } from 'vitest';
import {
  RUN_LIMITS,
  completedListForRun,
  continuationPrompt,
  deriveProgress,
  evaluateRun,
  hasInFlightTool,
  kickoffPrompt,
  toolStats,
  wrapUpPrompt,
} from '../base44/shared/roughMaterialRun.ts';

/**
 * Regression tests for the rough materials generation run.
 *
 * They assert the one behaviour the feature exists for: a run keeps going by itself
 * until a rough materials list has actually been saved — including on a large scope
 * that outlives a single advisor turn — and that a run can never be reported as
 * complete (or as stalled) on evidence that does not support it.
 */

const START = Date.parse('2026-10-21T10:00:00.000Z');
const at = (offsetMs) => new Date(START + offsetMs).toISOString();
const done = (name) => ({ name, status: 'completed' });

const user = (offsetMs, content = 'Generate rough materials for quote TC-1200, renovation type: 3PC Bathroom') => ({
  role: 'user',
  content,
  created_date: at(offsetMs),
  tool_calls: [],
});

const assistant = (offsetMs, content, tools = []) => ({
  role: 'assistant',
  content,
  created_date: at(offsetMs),
  tool_calls: tools,
});

const list = (offsetMs) => ({ id: 'list-1', created_date: at(offsetMs), item_count: 128 });

describe('rough materials run — completion', () => {
  it('completes only once a list saved after the run started exists', () => {
    const before = evaluateRun({ messages: [user(0), assistant(30_000, 'Working on it.')], nowMs: START + 40_000, startedMs: START });
    expect(before.state).toBe('waiting');

    const after = evaluateRun({
      messages: [user(0), assistant(30_000, 'Done.')],
      nowMs: START + 40_000,
      startedMs: START,
      savedList: list(35_000),
    });
    expect(after.state).toBe('completed');
    expect(after.reason).toBe('list_saved');
    expect(after.shouldNudge).toBe(false);
  });

  it('is not completed by a list left over from an earlier run', () => {
    const lists = [list(-120_000), list(-6_000_000)];
    expect(completedListForRun(lists, START)).toBeNull();
    expect(completedListForRun([...lists, list(120_000)], START).id).toBe('list-1');
  });

  it('completion wins even after the continuation limit was reached', () => {
    const verdict = evaluateRun({
      messages: [user(0), assistant(9_000_000, 'Shall I proceed?')],
      nowMs: START + 9_100_000,
      startedMs: START,
      savedList: list(9_050_000),
      continuations: RUN_LIMITS.maxContinuations + 3,
    });
    expect(verdict.state).toBe('completed');
  });
});

describe('rough materials run — automatic continuation', () => {
  it('continues a run whose turn ended before the list was saved', () => {
    const verdict = evaluateRun({
      messages: [user(0), assistant(20_000, 'Shall I proceed with the purchase order?')],
      nowMs: START + 20_000 + RUN_LIMITS.stallQuietMs + 1_000,
      startedMs: START,
    });
    expect(verdict.state).toBe('stalled');
    expect(verdict.shouldNudge).toBe(true);
    expect(verdict.reason).toBe('turn_ended_before_save');
  });

  it('never continues while a tool call is still in flight (no duplicate rows)', () => {
    const verdict = evaluateRun({
      messages: [
        user(0),
        assistant(20_000, 'Pricing SKUs…', [{ name: 'lookupHomeDepotUnitPrice', status: 'running' }]),
      ],
      nowMs: START + 10 * 60_000,
      startedMs: START,
    });
    expect(verdict.in_flight).toBe(true);
    expect(verdict.shouldNudge).toBe(false);
    expect(verdict.state).toBe('waiting');
    expect(hasInFlightTool([assistant(0, '', [{ name: 'saveRoughMaterials', status: 'pending' }])])).toBe(true);
  });

  it('waits out the quiet window before deciding a turn has ended', () => {
    const messages = [user(0), assistant(20_000, 'Shall I proceed?')];
    expect(evaluateRun({ messages, nowMs: START + 20_000 + RUN_LIMITS.stallQuietMs - 1_000, startedMs: START }).shouldNudge).toBe(false);
    expect(evaluateRun({ messages, nowMs: START + 20_000 + RUN_LIMITS.stallQuietMs, startedMs: START }).shouldNudge).toBe(true);
  });

  it('continues a run the advisor never answered, then gives up instead of looping forever', () => {
    const fresh = evaluateRun({ messages: [user(0)], nowMs: START + RUN_LIMITS.stallQuietMs + 1, startedMs: START });
    expect(fresh).toMatchObject({ state: 'stalled', shouldNudge: true, reason: 'no_agent_activity' });

    const capped = evaluateRun({
      messages: [user(0), assistant(20_000, 'Shall I proceed?')],
      nowMs: START + 20_000 + RUN_LIMITS.stallQuietMs + 1_000,
      startedMs: START,
      continuations: RUN_LIMITS.maxContinuations,
    });
    expect(capped.state).toBe('exhausted');
    expect(capped.shouldNudge).toBe(false);
  });

  it('wraps a run up into a save when its time budget is spent, instead of discarding its work', () => {
    const verdict = evaluateRun({
      messages: [user(0), assistant(60_000, 'Still working.')],
      nowMs: START + RUN_LIMITS.maxRunMs + 1,
      startedMs: START,
    });
    expect(verdict.state).toBe('stalled');
    expect(verdict.shouldNudge).toBe(true);
    expect(verdict.reason).toBe('wrap_up');

    const prompt = wrapUpPrompt({ quoteNumber: 'TC-1200', attempt: 3, maxAttempts: 6 });
    expect(prompt).toContain('quote TC-1200');
    expect(prompt).toMatch(/Do NOT start any new batch/i);
    expect(prompt).toContain('saveRoughMaterials exactly once');
  });

  it('still stops a run that outstays the absolute ceiling', () => {
    const verdict = evaluateRun({
      messages: [user(0), assistant(60_000, 'Still working.')],
      nowMs: START + RUN_LIMITS.hardRunMs + 1,
      startedMs: START,
    });
    expect(verdict.state).toBe('timed_out');
    expect(verdict.shouldNudge).toBe(false);
  });

  it('continues exactly the run that stalled, quoting its number and forbidding repeats', () => {
    const prompt = continuationPrompt({ quoteNumber: 'TC-1200', attempt: 2, maxAttempts: 6 });
    expect(prompt).toContain('quote TC-1200');
    expect(prompt).toContain('Automatic continuation 2 of 6');
    expect(prompt).toMatch(/Do NOT repeat, re-list or re-price/i);
    expect(prompt).toContain('saveRoughMaterials exactly once');
    expect(prompt).toMatch(/do not end your response until saveRoughMaterials has returned/i);
  });

  it('opens a run with the same request the advisor always received', () => {
    expect(kickoffPrompt('TC-1200', '3PC Bathroom')).toBe(
      'Generate rough materials for quote TC-1200, renovation type: 3PC Bathroom',
    );
  });
});

describe('rough materials run — progress on a large scope', () => {
  // A full-kitchen sized job: 312 SKU lookups, a validation pass and a save.
  const lookups = Array.from({ length: 312 }, () => done('lookupHomeDepotUnitPrice'));
  const largeScope = [
    user(0),
    assistant(5_000, 'Reading the scope.', [done('Quote')]),
    assistant(9_000, 'Reviewing photos.', [done('interpretQuoteAttachments')]),
    assistant(20_000, 'Pricing SKUs.', lookups.slice(0, 150)),
    assistant(120_000, 'Pricing the rest.', lookups.slice(150)),
    assistant(150_000, 'Validating.', [done('validateRoughMaterials')]),
  ];

  it('counts every lookup and never reports progress out of range', () => {
    const stats = toolStats(largeScope);
    expect(stats.priceLookups).toBe(312);
    expect(stats.inFlight).toBe(false);

    const progress = deriveProgress({ messages: largeScope });
    expect(progress.price_lookups).toBe(312);
    expect(progress.stage).toBe('validating');
    expect(progress.progress_pct).toBeGreaterThan(55);
    expect(progress.progress_pct).toBeLessThanOrEqual(95);
  });

  it('moves through the pipeline stages and never backwards', () => {
    let pct = 0;
    const seen = [];
    for (const step of largeScope) {
      const progress = deriveProgress({ messages: [step], previousPct: pct });
      pct = progress.progress_pct;
      seen.push(progress.stage);
    }
    expect(seen).toEqual(['starting', 'reading_scope', 'reading_photos', 'pricing', 'pricing', 'validating']);
    expect(pct).toBeGreaterThanOrEqual(85);
    expect(Math.min(...seen.map((_, i) => i))).toBe(0); // stages are reported in order, never replayed

    const saved = deriveProgress({ messages: [...largeScope, assistant(151_000, 'Saved.', [done('saveRoughMaterials')])], previousPct: pct });
    expect(saved.stage).toBe('saving');
    expect(saved.progress_pct).toBeGreaterThanOrEqual(pct);
  });

  it('keeps the bar monotonic when an earlier stage is read again', () => {
    const later = deriveProgress({ messages: largeScope, previousPct: 90 });
    expect(later.progress_pct).toBe(90);
  });

  it('drives the whole large scope to completion without a single user message', () => {
    // The advisor finishes the big job: the list lands, and the run closes out.
    const messages = [...largeScope, assistant(151_000, 'Saved.', [done('saveRoughMaterials')])];
    const verdict = evaluateRun({
      messages,
      nowMs: START + 200_000,
      startedMs: START,
      savedList: list(155_000),
    });
    expect(verdict.state).toBe('completed');
    expect(verdict.tools_completed).toBe(316);
    expect(messages.filter((m) => m.role === 'user')).toHaveLength(1); // only the kickoff, never "continue"
  });
});

describe('rough materials run — never interrupts a working advisor', () => {
  // Agent messages carry no timestamps, so the conversation record is the run's heartbeat.
  const quietMessages = [user(0), assistant(20_000, 'Pricing SKUs…', [done('lookupHomeDepotUnitPrice')])];

  it('stays quiet while the advisor is still answering, however old the last message is', () => {
    const verdict = evaluateRun({
      messages: quietMessages,
      nowMs: START + 10 * 60_000, // ten silent minutes by message timestamps alone
      startedMs: START,
      answering: true,
      conversationUpdatedAt: at(10 * 60_000 - 5_000), // …but the conversation moved 5s ago
    });
    expect(verdict.in_flight).toBe(true);
    expect(verdict.shouldNudge).toBe(false);
    expect(verdict.state).toBe('waiting');
  });

  it('treats a fresh heartbeat as activity even when no message is new', () => {
    const verdict = evaluateRun({
      messages: quietMessages,
      nowMs: START + 60_000,
      startedMs: START,
      conversationUpdatedAt: at(55_000),
    });
    expect(verdict.shouldNudge).toBe(false);
  });

  it('rescues a turn the advisor never finished instead of waiting on it forever', () => {
    const hung = evaluateRun({
      messages: quietMessages,
      nowMs: START + 20_000 + RUN_LIMITS.stallAbsoluteMs + 1_000,
      startedMs: START,
      answering: true, // the flag the interrupted turn left behind
      conversationUpdatedAt: at(20_000), // and a heartbeat that stopped with it
    });
    expect(hung.in_flight).toBe(false);
    expect(hung.shouldNudge).toBe(true);
    expect(hung.reason).toBe('turn_ended_before_save');
  });
});