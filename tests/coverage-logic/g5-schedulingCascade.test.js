/**
 * Modules covered: src/lib/schedulingCascade.js, src/lib/schedulingGates.js
 * Findings: D6 (local dates), none new.
 *
 * Plain English: the Scheduling Hub filters each sold job into one start-week
 * bucket, one project stage and one scheduling status, and flags conflicts
 * (scope changed after sale; contractor acceptance not verified). These tests
 * walk a fixed "today" (Wed 2026-11-18, Toronto) through every bucket and
 * stage, and check the two critical gates (Payment 1 verified + signed
 * contract) that lock scheduling actions.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import {
  STAGE_VALUES, START_WEEK_OPTIONS, SCHED_STATUS_VALUES, startOfWeek, getJobStartDate,
  getStartWeekCategory, matchesStartWeek, getProjectStage, getTerritory, getAssignedContractors,
  getAssignedContractorRows, hasSchedulingConflict, getConflictReasons, hasUnassignedTrades,
  getSchedulingStatus,
} from '@/lib/schedulingCascade';
import { getCriticalGates, canPerformSchedulingAction, schedulingErrorMessage } from '@/lib/schedulingGates';

const ORIGINAL_TZ = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/Toronto'; });
afterAll(() => { process.env.TZ = ORIGINAL_TZ; });
afterEach(() => { vi.useRealTimers(); });

const NOW = new Date(2026, 10, 18, 15, 0); // Wed Nov 18 2026, 3 pm local

describe('constants', () => {
  it('exposes the stage, start-week and status vocabularies', () => {
    expect(STAGE_VALUES).toContain('On Hold');
    expect(START_WEEK_OPTIONS.map(o => o.value)).toEqual([
      'all', 'overdue', 'this_week', 'week_1', 'week_2', 'week_3', 'week_4', 'week_5', 'week_6', 'more_6', 'none', 'next_6_weeks',
    ]);
    expect(SCHED_STATUS_VALUES).toEqual(['Needs Action', 'Ready to Schedule', 'Scheduled', 'Completed']);
  });
});

describe('startOfWeek (Monday-based, local midnight)', () => {
  it('Wednesday -> previous Monday', () => {
    const d = startOfWeek(NOW);
    expect([d.getMonth(), d.getDate(), d.getHours()]).toEqual([10, 16, 0]);
  });
  it('Sunday -> Monday six days earlier; Monday stays', () => {
    expect(startOfWeek(new Date(2026, 10, 22)).getDate()).toBe(16);
    expect(startOfWeek(new Date(2026, 10, 16, 23)).getDate()).toBe(16);
  });
});

describe('getJobStartDate', () => {
  it('earliest of job_start_date and trade dates (string or {date})', () => {
    expect(getJobStartDate({
      job_start_date: '2026-12-10',
      trade_start_dates: { Plumbing: '2026-12-03', Electrical: { date: '2026-12-01', type: 'tentative' }, HVAC: null, Tile: { type: 'x' } },
    })).toBe('2026-12-01');
  });
  it('null when nothing is booked', () => {
    expect(getJobStartDate({})).toBeNull();
  });
});

describe('getStartWeekCategory / matchesStartWeek', () => {
  const at = (date) => ({ job_start_date: date });
  it.each([
    ['2026-11-17', 'overdue'],     // yesterday
    ['2026-11-18', 'this_week'],   // today
    ['2026-11-22', 'this_week'],   // Sunday of this week
    ['2026-11-23', 'week_1'],
    ['2026-12-04', 'week_2'],
    ['2026-12-28', 'week_6'],
    ['2027-01-04', 'more_6'],
  ])('%s -> %s', (date, cat) => {
    expect(getStartWeekCategory(at(date), NOW)).toBe(cat);
  });
  it('none for missing or unparseable dates', () => {
    expect(getStartWeekCategory({}, NOW)).toBe('none');
    expect(getStartWeekCategory(at('soon'), NOW)).toBe('none');
  });
  it('week buckets survive the DST change (Sun Mar 14 2027) without drifting', () => {
    const now = new Date(2027, 2, 10, 9); // Wed before DST starts
    expect(getStartWeekCategory(at('2027-03-15'), now)).toBe('week_1');
    expect(getStartWeekCategory(at('2027-03-22'), now)).toBe('week_2');
  });
  it('matchesStartWeek: all, exact, next_6_weeks', () => {
    expect(matchesStartWeek(at('2026-11-17'), 'all', NOW)).toBe(true);
    expect(matchesStartWeek(at('2026-11-23'), 'week_1', NOW)).toBe(true);
    expect(matchesStartWeek(at('2026-11-23'), 'week_2', NOW)).toBe(false);
    expect(matchesStartWeek(at('2026-12-28'), 'next_6_weeks', NOW)).toBe(true);
    expect(matchesStartWeek(at('2027-01-04'), 'next_6_weeks', NOW)).toBe(false);
    expect(matchesStartWeek(at('2026-11-17'), 'next_6_weeks', NOW)).toBe(false);
  });
});

describe('getProjectStage', () => {
  const freeze = () => { vi.useFakeTimers(); vi.setSystemTime(NOW); };
  it('Cancelled and Completed win', () => {
    freeze();
    expect(getProjectStage({ id: 'q1', status: 'Cancelled', job_start_date: '2026-11-01' }, new Set(['q1']))).toBe('Cancelled');
    expect(getProjectStage({ id: 'q1', job_start_date: '2026-11-01' }, new Set(['q1']))).toBe('Completed');
  });
  it('job start today or earlier -> In Progress; later -> Scheduled', () => {
    freeze();
    expect(getProjectStage({ id: 'a', job_start_date: '2026-11-17' })).toBe('In Progress');
    expect(getProjectStage({ id: 'a', job_start_date: '2026-11-19' })).toBe('Scheduled');
    expect(getProjectStage({ id: 'a', job_start_date: 'bad' })).toBe('Scheduled');
  });
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G5-4: a job whose start date is today is In Progress (code says "jsd <= today")', () => {
    // schedulingCascade.js:89-90 compares noon of the start day with midnight
    // today, so on the start day itself the job still shows "Scheduled".
    freeze();
    expect(getProjectStage({ id: 'a', job_start_date: '2026-11-18' })).toBe('In Progress');
  });
  it('pins today: on its start day the job is still Scheduled', () => {
    freeze();
    expect(getProjectStage({ id: 'a', job_start_date: '2026-11-18' })).toBe('Scheduled');
  });
  it('no dates -> On Hold; all confirmed -> Confirmed; any tentative or bare string -> Tentative', () => {
    freeze();
    expect(getProjectStage({ id: 'a', trade_start_dates: { Tile: null } })).toBe('On Hold');
    expect(getProjectStage({ id: 'a' })).toBe('On Hold');
    expect(getProjectStage({ id: 'a', trade_start_dates: { Tile: { date: '2026-12-01', type: 'confirmed' } } })).toBe('Confirmed');
    expect(getProjectStage({ id: 'a', trade_start_dates: { Tile: { date: '2026-12-01', type: 'confirmed' }, HVAC: { date: '2026-12-02', type: 'tentative' } } })).toBe('Tentative');
    expect(getProjectStage({ id: 'a', trade_start_dates: { Tile: { date: '2026-12-01', type: 'other' } } })).toBe('Tentative');
  });
  it('pins today: bare date strings count as confirmed for the stage (but not for status)', () => {
    freeze();
    const q = { id: 'a', trade_start_dates: { Tile: '2026-12-01' } };
    expect(getProjectStage(q)).toBe('Confirmed');
    expect(getSchedulingStatus(q, new Set(), false)).toBe('Needs Action');
  });
});

describe('territory and contractors', () => {
  it('getTerritory falls back to unassigned', () => {
    expect(getTerritory({ region: 'Alberta' })).toBe('Alberta');
    expect(getTerritory({})).toBe('unassigned');
  });
  it('getAssignedContractors de-duplicates and drops blanks', () => {
    expect(getAssignedContractors({ trade_contractors: { Tile: 'Acme', HVAC: 'Acme', Plumbing: '', Electric: 'Volt' } })).toEqual(['Acme', 'Volt']);
    expect(getAssignedContractors({})).toEqual([]);
  });
  it('getAssignedContractorRows merges quote map and scope-card rows by trade|name', () => {
    const rows = getAssignedContractorRows(
      { trade_contractors: { Tile: ' Acme ', HVAC: '' } },
      [{ trade: 'Tile', name: 'Acme' }, { trade: 'Plumbing', name: 'Pipes Co' }, { trade: null, name: 'Gen' }, { trade: 'X', name: '  ' }],
    );
    expect(rows).toEqual([
      { trade: 'Tile', name: 'Acme' }, { trade: 'Plumbing', name: 'Pipes Co' }, { trade: '', name: 'Gen' },
    ]);
    expect(getAssignedContractorRows({})).toEqual([]);
  });
});

describe('conflicts', () => {
  it('scope change with and without a note', () => {
    const withNote = getConflictReasons({ scope_change_for_scheduling: true, scope_change_for_scheduling_note: 'Added niche' }, NOW);
    expect(withNote).toEqual([expect.objectContaining({ key: 'scope_change', detail: 'Latest scope change: "Added niche"' })]);
    const noNote = getConflictReasons({ scope_change_for_scheduling: true }, NOW);
    expect(noNote[0].detail).toMatch(/re-confirm the trade scope/);
  });
  it('unverified acceptance: future start says "starts", past says "started on"', () => {
    const fut = getConflictReasons({ job_start_date: '2026-12-01' }, NOW);
    expect(fut[0].key).toBe('acceptance_unverified');
    expect(fut[0].detail).toMatch(/^Job starts .*Dec.*1.*2026/);
    const past = getConflictReasons({ job_start_date: '2026-11-02' }, NOW);
    expect(past[0].detail).toMatch(/^Job started on /);
  });
  it('verified acceptance or no start date -> no conflict', () => {
    expect(getConflictReasons({ job_start_date: '2026-12-01', contractor_acceptance_verified: true }, NOW)).toEqual([]);
    expect(getConflictReasons({}, NOW)).toEqual([]);
    expect(getConflictReasons({ job_start_date: 'garbage' }, NOW)).toEqual([]);
    expect(hasSchedulingConflict({})).toBe(false);
    expect(hasSchedulingConflict({ scope_change_for_scheduling: true })).toBe(true);
  });
});

describe('hasUnassignedTrades', () => {
  it('no trades scheduled: true only when no contractor at all', () => {
    expect(hasUnassignedTrades({})).toBe(true);
    expect(hasUnassignedTrades({ trade_contractors: { Tile: 'Acme' } })).toBe(false);
  });
  it('flags a partial gap: 1 of 2 booked trades has no contractor', () => {
    expect(hasUnassignedTrades({
      trade_contractors: { Tile: 'Acme' },
      trade_start_dates: { Tile: '2026-12-01', Plumbing: { date: '2026-12-02' }, HVAC: { date: '' } },
    })).toBe(true);
    expect(hasUnassignedTrades({
      trade_contractors: { Tile: 'Acme' }, trade_start_dates: { Tile: '2026-12-01', HVAC: null },
    })).toBe(false);
  });
});

describe('getSchedulingStatus', () => {
  it('Completed > confirmed date (Scheduled) > material ready > Needs Action', () => {
    expect(getSchedulingStatus({ id: 'a' }, new Set(['a']))).toBe('Completed');
    expect(getSchedulingStatus({ id: 'a', trade_start_dates: { Tile: { date: 'x', type: 'confirmed' } } })).toBe('Scheduled');
    expect(getSchedulingStatus({ id: 'a', trade_start_dates: { Tile: { date: 'x', type: 'tentative' }, P: null } }, null, true)).toBe('Ready to Schedule');
    expect(getSchedulingStatus({ id: 'a' })).toBe('Needs Action');
  });
});

describe('schedulingGates', () => {
  it('both gates missing', () => {
    expect(getCriticalGates({ quote: {}, p1Verified: false })).toEqual({
      gatesMet: false, missing: ['Payment 1 verified', 'signed contract'],
      reason: 'Scheduling locked — missing: Payment 1 verified, signed contract',
    });
  });
  it('one gate missing / no quote', () => {
    expect(getCriticalGates({ quote: null, p1Verified: true }).reason).toBe('Scheduling locked — missing: signed contract');
    expect(canPerformSchedulingAction({ quote: { customer_signature_date: '2026-11-01' }, p1Verified: false })).toBe(false);
  });
  it('both gates met', () => {
    expect(getCriticalGates({ quote: { customer_signature_date: '2026-11-01' }, p1Verified: true })).toEqual({ gatesMet: true, missing: [], reason: null });
    expect(canPerformSchedulingAction({ quote: { customer_signature_date: '2026-11-01' }, p1Verified: true })).toBe(true);
  });
  it('schedulingErrorMessage prefers the server guard message', () => {
    expect(schedulingErrorMessage({ response: { data: { error: 'Scheduling locked — missing: signed contract' } }, message: 'x' }))
      .toBe('Scheduling locked — missing: signed contract');
    expect(schedulingErrorMessage(new Error('Network down'))).toBe('Network down');
    expect(schedulingErrorMessage(null)).toBe('Scheduling action failed');
    expect(schedulingErrorMessage({}, 'Custom')).toBe('Custom');
  });
});
