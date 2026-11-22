// @vitest-environment jsdom
/**
 * Modules covered: src/lib/useSubcontractorWork.js (with the real
 * subcontractorJobBuckets.js and jobArchived.js rules underneath).
 *
 * Finding IDs: D6 family (date-only strings vs "now"), NEW-G8-3 (a task that
 * starts today is listed as overdue AND upcoming).
 *
 * Plain English: the subcontractor portal resolves which Subcontractor record
 * belongs to the signed-in user (by name, else by any installer/contact email),
 * then shows only sold jobs that have a live assignment for them, which of those
 * wait for acceptance, which are finished (payment 3 verified or every task
 * done), upcoming/overdue tasks and how many materials are not yet on site.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { cleanup } from '@testing-library/react';
import { makeQueryClient, wrapperFor } from './g8-helpers.jsx';

const mocks = vi.hoisted(() => {
  const entity = () => ({ filter: vi.fn(), list: vi.fn() });
  return {
    base44: { entities: new Proxy({}, { get(t, k) { if (!t[k]) t[k] = entity(); return t[k]; } }) },
    auth: { user: null },
  };
});
vi.mock('@/api/base44Client', () => ({ base44: mocks.base44 }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => mocks.auth }));

import useSubcontractorWork from '@/lib/useSubcontractorWork';

const E = mocks.base44.entities;
let qc;

function seed() {
  E.Subcontractor.list.mockResolvedValue([
    { id: 's0', name: 'Other Co', installer_email: 'x@x.test' },
    { id: 's1', name: 'Pipe Co', installers: [{ email: 'installer@pipe.test' }] },
  ]);
  E.ServiceLineItem.filter.mockResolvedValue([
    { quote_id: 'q1', assigned_contractor_trade: 'Plumbing' },
    { quote_id: 'q1', assigned_contractor_trade: 'HVAC' },
    { quote_id: 'q2', assigned_contractor_trade: 'Plumbing' },
    { quote_id: 'q9' }, // not sold
  ]);
  E.ScheduleTask.filter.mockResolvedValue([
    { id: 't1', quote_id: 'q1', start_date: '2026-11-25', status: 'Scheduled' },
    { id: 't2', quote_id: 'q1', start_date: '2026-11-10', status: 'Scheduled' },
    { id: 't3', quote_id: 'q3', start_date: '2026-11-01', status: 'Completed' },
    { id: 't4', quote_id: 'q2', start_date: '2026-11-21', status: 'Scheduled' },
  ]);
  E.Quote.filter.mockImplementation(async (f) => {
    if (f.status) return [
      { id: 'q1', status: 'Sold', job_accepted_by_contractor: true, project_manager_name: 'Pat PM', job_start_date: '2026-11-25' },
      { id: 'q2', status: 'Sold', project_manager_name: 'Alex PM' },
      { id: 'q3', status: 'Sold', project_manager_name: 'Pat PM' },
      { id: 'q4', status: 'Sold Paid in Full' }, // not assigned to this sub
    ];
    if (f.parent_quote_id) return [{ id: 'a1', parent_quote_id: 'q2' }];
    return [];
  });
  E.QuoteReport.filter.mockResolvedValue([{ quote_id: 'q2', payment_3_verified: false }]);
  E.MaterialLineItem.filter.mockImplementation(async ({ quote_id }) => (
    quote_id === 'q1' ? [{ material: 'Valve', received_on_site: false }, { material: 'Pipe', received_on_site: true }, { material: '' }] : [{ material: 'Fan' }]
  ));
}

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 21, 15, 0, 0)); // 21 Nov 2026, 3 pm local
  qc = makeQueryClient();
  mocks.auth.user = { email: 'installer@pipe.test', full_name: 'Some Installer' };
  seed();
});
afterEach(() => vi.useRealTimers());

const render = () => renderHook(() => useSubcontractorWork(), { wrapper: wrapperFor(qc) });

describe('useSubcontractorWork', () => {
  it('resolves the subcontractor through an installer email when the name does not match', async () => {
    const { result } = render();
    await waitFor(() => expect(result.current.resolvedSubcontractor?.id).toBe('s1'));
    expect(result.current.contractorLookupName).toBe('Pipe Co');
    await waitFor(() => expect(E.ServiceLineItem.filter).toHaveBeenCalledWith({ assigned_contractor_name: 'Pipe Co' }, null, 500));
  });

  it('keeps only sold jobs with a live assignment and derives the portal figures', async () => {
    const { result } = render();
    await waitFor(() => expect(result.current.materialsPending).toBe(3));
    const r = result.current;
    expect(r.myQuoteIds).toEqual(['q1', 'q2', 'q3']);
    expect([...r.afsChangeQuoteIds]).toEqual(['q2']);
    // q3: its only task is Completed -> completed; q2 not accepted -> pending.
    expect(r.pendingAcceptance.map((q) => q.id)).toEqual(['q2']);
    expect(r.jobBuckets.completed.map((q) => q.id)).toEqual(['q3']);
    expect(r.jobBuckets.active.map((q) => q.id)).toEqual(['q1']);
    expect(r.jobBuckets.upcoming.map((q) => q.id)).toEqual(['q1']);
    expect(r.jobBuckets.scopeChanged.map((q) => q.id)).toEqual(['q2']);
    expect([...r.bucketIdSets.pending]).toEqual(['q2']);
    expect([...r.assignedTradesByQuote.q1]).toEqual(['Plumbing', 'HVAC']);
    expect(r.pmOptions).toEqual(['Alex PM', 'Pat PM']);
    expect(r.completedTasks.map((t) => t.id)).toEqual(['t3']);
    // Materials: Valve (q1, not received) + Fan for q2 and q3 -> 3 pending.
    expect(r.allMaterials).toHaveLength(5);
  });

  it('payment 3 verified on the job report archives the job for the trade', async () => {
    E.QuoteReport.filter.mockResolvedValue([{ quote_id: 'q2', payment_3_verified: true }]);
    const { result } = render();
    await waitFor(() => expect(result.current.archivedIds.has('q2')).toBe(true));
    expect(result.current.pendingAcceptance).toEqual([]);
    expect(result.current.jobBuckets.completed.map((q) => q.id).sort()).toEqual(['q2', 'q3']);
  });

  it('upcoming tasks start yesterday-or-later and are not completed, soonest first', async () => {
    const { result } = render();
    await waitFor(() => expect(result.current.contractorScheduleTasks).toHaveLength(4));
    expect(result.current.upcomingTasks.map((t) => t.id)).toEqual(['t4', 't1']);
    expect(result.current.overdueTasks.map((t) => t.id)).toContain('t2');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G8-3: a task starting TODAY is not overdue', async () => {
    const { result } = render();
    await waitFor(() => expect(result.current.contractorScheduleTasks).toHaveLength(4));
    expect(result.current.overdueTasks.map((t) => t.id)).toEqual(['t2']);
  });

  it('pins today (NEW-G8-3): the task starting today (t4) is both upcoming and overdue', async () => {
    const { result } = render();
    await waitFor(() => expect(result.current.contractorScheduleTasks).toHaveLength(4));
    expect(result.current.overdueTasks.map((t) => t.id)).toEqual(['t2', 't4']);
    expect(result.current.upcomingTasks.map((t) => t.id)).toContain('t4');
  });

  it('matches by exact full name first; no user means no reads', async () => {
    mocks.auth.user = { full_name: 'Other Co', email: 'installer@pipe.test' };
    const { result } = render();
    await waitFor(() => expect(result.current.resolvedSubcontractor?.id).toBe('s0'));

    vi.clearAllMocks();
    mocks.auth.user = null;
    const r2 = renderHook(() => useSubcontractorWork(), { wrapper: wrapperFor(makeQueryClient()) });
    expect(r2.result.current.myQuotes).toEqual([]);
    expect(E.Subcontractor.list).not.toHaveBeenCalled();
  });

  it('no matching subcontractor record: falls back to the user\'s full name for assignments', async () => {
    E.Subcontractor.list.mockResolvedValue([]);
    mocks.auth.user = { full_name: 'Solo Trades', email: 'solo@example.test' };
    const { result } = render();
    await waitFor(() => expect(result.current.resolvedSubcontractor).toBe(null));
    expect(result.current.contractorLookupName).toBe('Solo Trades');
  });
});
