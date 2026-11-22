// @vitest-environment jsdom
/**
 * Module covered: src/lib/useDatabaseBackup.js (Database Backup dashboard driver).
 * Findings: relates to D-backup items (backups exist, no restore) — no new defect.
 * Plain English: "Back up now" starts a run (or resumes an unfinished one from its
 * saved cursor), calls 'process' until the export is done (at most 60 slices,
 * failing if two slices in a row export nothing new), then 'finalize', and
 * reports completed / partial / failed. Errors show the server's message.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { renderHook, waitFor, act, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const B = vi.hoisted(() => ({ invoke: vi.fn(), filter: vi.fn() }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('@/api/base44Client', () => ({ base44: { functions: { invoke: B.invoke }, entities: { BackupRun: { filter: B.filter } } } }));
vi.mock('sonner', () => ({ toast }));
import { useDatabaseBackup, BACKUP_RUNS_KEY } from '@/lib/useDatabaseBackup';

afterEach(cleanup);
beforeEach(() => { B.invoke.mockReset(); B.filter.mockReset(); toast.success.mockReset(); toast.error.mockReset(); });
const wrapper = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }) => React.createElement(QueryClientProvider, { client: qc }, children);
};
const actions = () => B.invoke.mock.calls.map((c) => c[1].action);

async function mount(runs = []) {
  B.filter.mockResolvedValue({ items: runs });
  const hook = renderHook(() => useDatabaseBackup(), { wrapper: wrapper() });
  await waitFor(() => expect(hook.result.current.isLoadingRuns).toBe(false));
  return hook;
}

describe('useDatabaseBackup', () => {
  it('lists the last 20 runs newest first', async () => {
    const { result } = await mount([{ id: 'r1', status: 'completed' }]);
    expect(B.filter).toHaveBeenCalledWith({}, { sort: '-created_date', limit: 20 });
    expect(result.current.runs).toEqual([{ id: 'r1', status: 'completed' }]);
    expect(BACKUP_RUNS_KEY).toEqual(['backupRuns']);
  });

  it('fresh run: start -> process x2 -> finalize -> "completed" toast', async () => {
    const { result } = await mount([{ id: 'old', status: 'completed' }]);
    B.invoke
      .mockResolvedValueOnce({ data: { run: { id: 'r2', status: 'exporting', exported_records: 0 } } })
      .mockResolvedValueOnce({ data: { run: { id: 'r2', status: 'exporting', exported_records: 500 } } })
      .mockResolvedValueOnce({ data: { run: { id: 'r2', status: 'exported', exported_records: 900 } } })
      .mockResolvedValueOnce({ data: { run: { id: 'r2', status: 'completed' } } });
    await act(async () => { await result.current.startBackup(); });
    expect(actions()).toEqual(['start', 'process', 'process', 'finalize']);
    expect(B.invoke.mock.calls[1][1]).toEqual({ action: 'process', run_id: 'r2' });
    expect(toast.success).toHaveBeenCalledWith('Backup completed and fully verified');
    expect(result.current.liveRun).toEqual({ id: 'r2', status: 'completed' });
    expect(result.current.running).toBe(false);
    expect(result.current.phase).toBe('');
  });

  it('resumes an unfinished export instead of starting a new one', async () => {
    const unfinished = { id: 'r3', status: 'exporting', exported_records: 100, entity_progress: [{ status: 'done' }, { status: 'pending' }] };
    const { result } = await mount([unfinished]);
    B.invoke
      .mockResolvedValueOnce({ data: { run: { ...unfinished, status: 'exported' } } })
      .mockResolvedValueOnce({ data: { run: { id: 'r3', status: 'partial' } } });
    await act(async () => { await result.current.startBackup(); });
    expect(actions()).toEqual(['process', 'finalize']);
    expect(toast.error).toHaveBeenCalledWith('Backup finished but some entities could not be exported');
  });

  it('an "exported" run is finalized directly', async () => {
    const { result } = await mount([{ id: 'r4', status: 'exported' }]);
    B.invoke.mockResolvedValueOnce({ data: { run: { id: 'r4', status: 'failed' } } });
    await act(async () => { await result.current.startBackup(); });
    expect(actions()).toEqual(['finalize']);
    expect(toast.error).toHaveBeenCalledWith('Backup did not complete — see the run details below');
  });

  it('an "exporting" run with nothing pending is NOT resumed (a new run starts)', async () => {
    const { result } = await mount([{ id: 'r5', status: 'exporting', entity_progress: [{ status: 'done' }] }]);
    B.invoke.mockResolvedValueOnce({ data: { run: { id: 'r6', status: 'completed' } } });
    await act(async () => { await result.current.startBackup(); });
    expect(actions()).toEqual(['start']);
    expect(toast.success).toHaveBeenCalled();
  });

  it('two slices in a row with no new records -> stalled error, running cleared', async () => {
    const { result } = await mount();
    const stuck = { data: { run: { id: 'r7', status: 'exporting', exported_records: 42 } } };
    B.invoke.mockResolvedValueOnce(stuck).mockResolvedValue(stuck);
    await act(async () => { await result.current.startBackup(); });
    // first slice sets the baseline (42 vs -1), then two stalled slices
    expect(actions()).toEqual(['start', 'process', 'process', 'process']);
    expect(toast.error).toHaveBeenCalledWith('The backup stopped making progress — review the failed entities below');
    expect(result.current.running).toBe(false);
  });

  it('a process call with no run in the reply keeps the last known run', async () => {
    const { result } = await mount();
    let n = 0;
    B.invoke.mockImplementation(async (_f, { action }) => {
      if (action === 'start') return { data: { run: { id: 'r8', status: 'exporting', exported_records: 0 } } };
      if (action === 'process') { n += 1; return n === 1 ? { data: {} } : { data: { run: { id: 'r8', status: 'exported', exported_records: 10 } } }; }
      return { data: {} }; // finalize with no run
    });
    await act(async () => { await result.current.startBackup(); });
    expect(actions()).toEqual(['start', 'process', 'process', 'finalize']);
    expect(result.current.liveRun).toMatchObject({ id: 'r8', status: 'exported' });
    expect(toast.error).toHaveBeenCalledWith('Backup did not complete — see the run details below');
  });

  it('start returning no run -> "could not be started"; server error message is shown', async () => {
    const { result } = await mount();
    B.invoke.mockResolvedValueOnce({ data: {} });
    await act(async () => { await result.current.startBackup(); });
    expect(toast.error).toHaveBeenLastCalledWith('The backup could not be started');
    B.invoke.mockImplementationOnce(() => Promise.reject(Object.assign(new Error('x'), { response: { data: { error: 'S3 credentials missing' } } })));
    await act(async () => { await result.current.startBackup(); });
    expect(toast.error).toHaveBeenLastCalledWith('S3 credentials missing');
    B.invoke.mockImplementationOnce(() => Promise.reject({}));
    await act(async () => { await result.current.startBackup(); });
    expect(toast.error).toHaveBeenLastCalledWith('Backup failed');
  });

  it('gives up after 60 slices without finishing', async () => {
    const { result } = await mount();
    let rec = 0;
    B.invoke.mockImplementation(async (_f, { action }) => ({ data: { run: { id: 'r9', status: 'exporting', exported_records: action === 'start' ? 0 : ++rec } } }));
    await act(async () => { await result.current.startBackup(); });
    expect(actions().filter((a) => a === 'process')).toHaveLength(60);
    expect(actions()).not.toContain('finalize');
    expect(toast.error).toHaveBeenCalledWith('Backup did not complete — see the run details below');
  });
});
