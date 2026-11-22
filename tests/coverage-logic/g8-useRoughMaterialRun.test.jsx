// @vitest-environment jsdom
/**
 * Modules covered: src/lib/useRoughMaterialRun.js (with the real
 * roughMaterialRunClient.js rules: conversationState / shouldAutoContinue /
 * continuationText).
 *
 * Finding IDs: none specific; pins the AI rough-materials run driver.
 *
 * Plain English: "Generate rough materials" opens an advisor conversation,
 * registers a run on the server and sends the kickoff prompt. Every 6 s the
 * panel reads the conversation; if the advisor went quiet (90 s+) before saving,
 * it sends an automatic "continue" (numbered, at most 6), reports progress to the
 * server, and re-reads the run. A completed run refreshes the lists and fires
 * onCompleted exactly once; a failed run shows its error.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { cleanup } from '@testing-library/react';
import { makeQueryClient, wrapperFor } from './g8-helpers.jsx';

const mocks = vi.hoisted(() => ({
  base44: {
    entities: { RoughMaterialRun: { filter: vi.fn(), get: vi.fn() } },
    functions: { invoke: vi.fn() },
    agents: { createConversation: vi.fn(), getConversation: vi.fn(), addMessage: vi.fn() },
  },
}));
vi.mock('@/api/base44Client', () => ({ base44: mocks.base44 }));

import { useRoughMaterialRun } from '@/lib/useRoughMaterialRun';
import { continuationText } from '@/lib/roughMaterialRunClient';

const B = mocks.base44;
const NOW = new Date('2026-11-21T15:00:00Z').getTime();
let runRecord;
let conversation;
let qc;

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  qc = makeQueryClient();
  runRecord = { id: 'r1', status: 'running', quote_number: 'Q-5', conversation_id: 'c1' };
  conversation = {
    id: 'c1',
    updated_date: new Date(NOW - 120_000).toISOString(), // quiet for 2 minutes
    messages: [{ tool_calls: [
      { name: 'lookupHomeDepotUnitPrice', status: 'completed' },
      { name: 'lookupHomeDepotUnitPrice', status: 'completed' },
      { name: 'lookupHomeDepotUnitPrice', status: 'completed' },
    ] }],
  };
  B.entities.RoughMaterialRun.filter.mockResolvedValue([]);
  B.entities.RoughMaterialRun.get.mockImplementation(async () => ({ ...runRecord }));
  B.agents.createConversation.mockResolvedValue({ id: 'c1', messages: [] });
  B.agents.getConversation.mockImplementation(async () => conversation);
  B.agents.addMessage.mockResolvedValue({});
  B.functions.invoke.mockImplementation(async (name) => {
    if (name === 'generateRoughMaterialsOnP1') return { data: { run_id: 'r1', kickoff_prompt: 'Build the list for Q-5' } };
    return { data: {} };
  });
});
afterEach(() => vi.useRealTimers());

const flush = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
const quote = { id: 'q5', quote_number: 'Q-5', customer_name: 'Test Customer' };
const render = (props) => renderHook(() => useRoughMaterialRun(props), { wrapper: wrapperFor(qc) });

describe('useRoughMaterialRun', () => {
  it('start: opens the conversation, starts the run, sends the kickoff, then auto-continues a quiet turn', async () => {
    const onCompleted = vi.fn();
    const { result } = render({ quote, onCompleted });
    await flush(0);
    await act(async () => { await result.current.start('manual'); });
    expect(B.agents.createConversation).toHaveBeenCalledWith({
      agent_name: 'rough_materials_advisor', metadata: { name: 'Test Customer Rough Materials List' },
    });
    expect(B.functions.invoke).toHaveBeenCalledWith('generateRoughMaterialsOnP1', { quote_id: 'q5', source: 'manual', conversation_id: 'c1' });
    expect(B.agents.addMessage).toHaveBeenCalledWith({ id: 'c1', messages: [] }, { role: 'user', content: 'Build the list for Q-5' });
    expect(result.current.running).toBe(true);

    await flush(0);
    // First pass: quiet for 2 min with 3 price lookups and nothing in flight -> continuation 1.
    expect(B.agents.addMessage).toHaveBeenCalledWith(conversation, { role: 'user', content: continuationText('Q-5', 1) });
    expect(B.functions.invoke).toHaveBeenCalledWith('watchRoughMaterialRun', {
      run_id: 'r1',
      progress: { stage: 'pricing', stage_label: 'Pricing SKUs on homedepot.ca', progress_pct: 61, tools_completed: 3, price_lookups: 3, continuations: 1 },
    });

    // The run completes: lists refreshed and onCompleted fired once only.
    const inv = vi.spyOn(qc, 'invalidateQueries');
    runRecord = { ...runRecord, status: 'completed' };
    await flush(6000);
    expect(onCompleted).toHaveBeenCalledTimes(1);
    expect(onCompleted).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1', status: 'completed' }));
    expect(inv).toHaveBeenCalledWith({ queryKey: ['roughMaterialLists'] });
    expect(inv).toHaveBeenCalledWith({ queryKey: ['roughMaterialItems'] });
    expect(result.current.running).toBe(false);
    await flush(12000);
    expect(onCompleted).toHaveBeenCalledTimes(1);
  });

  it('does not continue while a tool is still running, or once the list is saved', async () => {
    conversation.messages = [{ tool_calls: [{ name: 'lookupHomeDepotUnitPrice', status: 'running' }] }];
    const { result } = render({ quote });
    await act(async () => { await result.current.start(); });
    await flush(0);
    const continuations = () => B.agents.addMessage.mock.calls.filter((c) => String(c[1].content).startsWith('Automatic continuation'));
    expect(continuations()).toHaveLength(0);
    conversation = { ...conversation, messages: [{ tool_calls: [{ name: 'saveRoughMaterials', status: 'completed' }] }] };
    await flush(6000);
    expect(continuations()).toHaveLength(0);
    const lastWatch = B.functions.invoke.mock.calls.filter((c) => c[0] === 'watchRoughMaterialRun').at(-1)[1];
    expect(lastWatch.progress).toMatchObject({ stage: 'saving', progress_pct: 95 });
  });

  it('a failed run shows the server error, or a default message', async () => {
    const { result } = render({ quote });
    await act(async () => { await result.current.start(); });
    runRecord = { ...runRecord, status: 'failed', error: 'Scope is empty' };
    await flush(6000);
    expect(result.current.error).toBe('Scope is empty');
    expect(result.current.running).toBe(false);
  });

  it('start: no run id from the server is an error; nothing starts without a quote', async () => {
    B.functions.invoke.mockResolvedValue({ data: { error: 'Payment 1 not verified' } });
    const { result } = render({ quote });
    let r;
    await act(async () => { r = await result.current.start(); });
    expect(r).toBe(null);
    expect(result.current.error).toBe('Payment 1 not verified');
    expect(result.current.starting).toBe(false);

    const none = render({});
    await act(async () => { expect(await none.result.current.start()).toBe(null); });
  });

  it('a quote override names the conversation after its quote number', async () => {
    const { result } = render({ quote });
    await act(async () => { await result.current.start('auto', { id: 'q6', quote_number: 'Q-6' }); });
    expect(B.agents.createConversation).toHaveBeenCalledWith(expect.objectContaining({ metadata: { name: 'Q-6 Rough Materials List' } }));
    expect(B.functions.invoke).toHaveBeenCalledWith('generateRoughMaterialsOnP1', { quote_id: 'q6', source: 'auto', conversation_id: 'c1' });
  });

  it('re-attaches to a running run on open; an automation-owned conversation is stepped by the server on Resume', async () => {
    B.entities.RoughMaterialRun.filter.mockResolvedValue([{ id: 'old', status: 'completed' }, { ...runRecord, continuations: 2 }]);
    B.agents.getConversation.mockRejectedValue(new Error('not yours'));
    const { result } = render({ quote });
    await flush(0);
    expect(B.entities.RoughMaterialRun.filter).toHaveBeenCalledWith({ quote_id: 'q5' }, '-created_date', 5);
    expect(result.current.run.id).toBe('r1');
    expect(B.functions.invoke).toHaveBeenCalledWith('watchRoughMaterialRun', { run_id: 'r1', progress: null });
    await act(async () => { await result.current.resume(); });
    expect(B.functions.invoke).toHaveBeenCalledWith('watchRoughMaterialRun', { run_id: 'r1', force: true });
  });

  it('Resume on this panel\'s own conversation sends the next numbered continuation', async () => {
    conversation.messages = [{ tool_calls: [{ name: 'x', status: 'running' }] }]; // no auto-continue
    const { result } = render({ quote });
    await act(async () => { await result.current.start(); });
    await flush(0);
    await act(async () => { await result.current.resume(); });
    expect(B.agents.addMessage).toHaveBeenCalledWith(conversation, { role: 'user', content: continuationText('Q-5', 1) });
  });

  it('Resume with no run does nothing', async () => {
    const { result } = render({ quote });
    await act(async () => { expect(await result.current.resume()).toBe(null); });
  });
});
