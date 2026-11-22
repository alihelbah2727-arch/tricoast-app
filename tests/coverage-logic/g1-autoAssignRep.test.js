/**
 * Modules covered: base44/shared/autoAssignRep.ts (lead -> rep routing:
 * project-type assignments, store round-robin with rep percentages and
 * per-lead-type overrides, lead-type assignments, region/capacity fallback,
 * leave and capacity rules).
 * Findings: S8 context (leave coverage), NEW-G1-3 (leave end date compared in
 * UTC), owner questions on 0% reps.
 *
 * Plain English: a new lead goes to (0) the rep explicitly assigned for its
 * project type, else (1) a rep of its Home Depot store, chosen evenly, never a
 * rep whose share is 0%, else (2) a rep set up for its renovation type in the
 * lead's region, else (3) the lightest-loaded active rep in its region, else
 * nobody. Reps on leave, inactive, or at their open-lead cap are skipped.
 * Found: the "today" used for leave is the UTC date, so after 7 pm Toronto
 * (8 pm in summer) a rep whose leave ends today is already treated as back.
 * When the only 100% rep is away, a 0% rep receives the lead on the
 * project-type and lead-type paths (owner question).
 *
 * Synthetic data only.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createFakeBase44, activate, deactivate } from '../harness/index.js';
import { autoAssignRep } from '../../base44/shared/autoAssignRep.ts';

afterEach(() => { deactivate(); vi.useRealTimers(); });

const A = 'a@example.test';
const B = 'b@example.test';
const C = 'c@example.test';
const users = [
  { email: A, full_name: 'Rep A', role: 'user', region: 'Ontario' },
  { email: B, full_name: 'Rep B', role: 'user', region: 'Ontario' },
  { email: C, full_name: 'Rep C', role: 'user', region: 'Alberta' },
];

function client(data = {}, u = users) {
  const e = createFakeBase44({ users: u, data });
  activate(e);
  return e.client;
}
const ts = (d) => `2026-11-${String(d).padStart(2, '0')}T12:00:00.000Z`;

describe('0. project-type LeadTypeAssignment (no renovation_type)', () => {
  it('a 100% rep always receives the project type, with the share-weighted pick', async () => {
    const c = client({ LeadTypeAssignment: [
      { renovation_type: 'Renos for Realtors', rep_email: A, percentage: 100 },
      { renovation_type: 'Renos for Realtors', rep_email: B, percentage: 0 },
    ] });
    expect(await autoAssignRep(c, { project_type: 'renos for realtors' }))
      .toEqual({ rep_email: A, rep_name: 'Rep A', matched_rule: 'lead_type' });
  });
  it('50/50 shares balance on history: A has 2 of the type, B has 1 → B', async () => {
    const c = client({
      LeadTypeAssignment: [
        { renovation_type: 'Renos for Realtors', rep_email: A, percentage: 50 },
        { renovation_type: 'Renos for Realtors', rep_email: B, percentage: 50 },
      ],
      Lead: [
        { assigned_to_email: A, project_type: 'Renos for Realtors', status: 'Sold', created_date: ts(1) },
        { assigned_to_email: A, project_type: 'Renos for Realtors', status: 'Sold', created_date: ts(2) },
        { assigned_to_email: B, project_type: 'Renos for Realtors', status: 'Sold', created_date: ts(3) },
        { assigned_to_email: B, project_type: 'Other', status: 'Sold', created_date: ts(3) },
      ],
    });
    expect((await autoAssignRep(c, { project_type: 'Renos for Realtors' })).rep_email).toBe(B);
  });
  it('all-zero shares mean an even split; name falls back to the assignment row', async () => {
    const c = client({ LeadTypeAssignment: [
      { renovation_type: 'Accessible', rep_email: 'z@example.test', rep_name: 'Row Name', percentage: 0 },
    ] });
    expect(await autoAssignRep(c, { project_type: 'Accessible' }))
      .toEqual({ rep_email: 'z@example.test', rep_name: 'Row Name', matched_rule: 'lead_type' });
  });
  describe('CURRENT BEHAVIOUR — pending owner decision: does a 0% rep cover for an absent 100% rep?', () => {
    it('A (100%) inactive → B (0%) receives the lead', async () => {
      const c = client({
        LeadTypeAssignment: [
          { renovation_type: 'Renos for Realtors', rep_email: A, percentage: 100 },
          { renovation_type: 'Renos for Realtors', rep_email: B, percentage: 0 },
        ],
        RepCapacityConfig: [{ rep_email: A, is_active: false }],
      });
      expect((await autoAssignRep(c, { project_type: 'Renos for Realtors' })).rep_email).toBe(B);
    });
  });
});

describe('1. store match', () => {
  const store = (o = {}) => ({ store_number: '7001', status: 'Active', representative_emails: [A, B], ...o });
  it('picks the store rep with fewer store leads', async () => {
    const c = client({
      StoreCatalog: [store()],
      Lead: [{ assigned_to_email: A, store_number: '7001', status: 'New', created_date: ts(5) }],
    });
    expect(await autoAssignRep(c, { store_number: '7001' })).toEqual({ rep_email: B, rep_name: 'Rep B', matched_rule: 'store' });
  });
  it('ties go to the rep whose last store lead is oldest', async () => {
    const c = client({
      StoreCatalog: [store()],
      Lead: [
        { assigned_to_email: A, store_number: '7001', status: 'Sold', created_date: ts(1) },
        { assigned_to_email: B, store_number: '7001', status: 'Sold', created_date: ts(9) },
        { assigned_to_email: B, store_number: '9999', status: 'Sold', created_date: ts(9) },
      ],
    });
    expect((await autoAssignRep(c, { store_number: 7001 })).rep_email).toBe(A);
  });
  it('falls back to the store\'s rep_names when the rep has no User record', async () => {
    const c = client({ StoreCatalog: [store({ representative_emails: ['x@example.test'], rep_names: ['Store Listed Name'] })] });
    expect(await autoAssignRep(c, { store_number: '7001' }))
      .toEqual({ rep_email: 'x@example.test', rep_name: 'Store Listed Name', matched_rule: 'store' });
  });
  it('an Inactive store is ignored (and nothing else matches → none)', async () => {
    const c = client({ StoreCatalog: [store({ status: 'Inactive' })] });
    expect(await autoAssignRep(c, { store_number: '7001' })).toEqual({ rep_email: null, rep_name: null, matched_rule: 'none' });
  });
  it('store lead_types cover renovation subtypes through their category', async () => {
    const c = client({ StoreCatalog: [store({ lead_types: ['Bathroom'], representative_emails: [A] })] });
    expect((await autoAssignRep(c, { store_number: '7001', renovation_type: '3PC Bathroom' })).matched_rule).toBe('store');
    // A Kitchen-only store does not take a bathroom lead; the lead falls to lead-type routing.
    const c2 = client({ StoreCatalog: [store({ lead_types: ['Kitchen'], representative_emails: [A] })] });
    expect(await autoAssignRep(c2, { store_number: '7001', renovation_type: '3PC Bathroom' }))
      .toEqual({ rep_email: null, rep_name: null, matched_rule: 'none' });
  });
  it('a rep with a 0% store share never gets the store lead', async () => {
    const c = client({ StoreCatalog: [store({ rep_percentages: [0, 100] })],
      Lead: [{ assigned_to_email: B, store_number: '7001', status: 'New', created_date: ts(1) }] });
    expect((await autoAssignRep(c, { store_number: '7001', renovation_type: 'Tile Install' })).rep_email).toBe(B);
  });
  it('all-zero store shares mean an even split', async () => {
    const c = client({ StoreCatalog: [store({ rep_percentages: [0, 0] })],
      Lead: [{ assigned_to_email: A, store_number: '7001', status: 'New', created_date: ts(1) }] });
    expect((await autoAssignRep(c, { store_number: '7001', renovation_type: 'Tile Install' })).rep_email).toBe(B);
  });
  it('per-lead-type override: lead_type key, exact subtype key, then covering category', async () => {
    const overrides = { lead_type_rep_percentages: { Tiles: [100, 0] }, rep_percentages: [0, 100] };
    const c = client({ StoreCatalog: [store(overrides)] });
    // "Tile Install" is covered by the Tiles category → override [100, 0] → A.
    expect((await autoAssignRep(c, { store_number: '7001', renovation_type: 'Tile Install' })).rep_email).toBe(A);
    // Kitchen has no override → store default [0, 100] → B.
    expect((await autoAssignRep(c, { store_number: '7001', renovation_type: 'Full Kitchen Renovation' })).rep_email).toBe(B);
    const c2 = client({ StoreCatalog: [store({ lead_type_rep_percentages: { ' tile install ': [0, 100], Tiles: [100, 0] } })] });
    expect((await autoAssignRep(c2, { store_number: '7001', renovation_type: 'Tile Install' })).rep_email).toBe(B);
    const c3 = client({ StoreCatalog: [store({ lead_type_rep_percentages: { Bathroom: [0, 100], Measure: [100, 0] } })] });
    expect((await autoAssignRep(c3, { store_number: '7001', renovation_type: '3PC Bathroom', lead_type: 'measure' })).rep_email).toBe(A);
  });
  it('catch-all "Measure" overrides are never applied implicitly to other subtypes', async () => {
    const c = client({ StoreCatalog: [store({ lead_type_rep_percentages: { Measure: [100, 0] } })],
      Lead: [{ assigned_to_email: A, store_number: '7001', status: 'New', created_date: ts(1) }] });
    // Without the Measure override B (fewer store leads) wins.
    expect((await autoAssignRep(c, { store_number: '7001', renovation_type: '3PC Bathroom', lead_type: 'Bathroom' })).rep_email).toBe(B);
  });
  it('a 0% LeadTypeAssignment blocks that rep on the store path', async () => {
    const c = client({
      StoreCatalog: [store()],
      LeadTypeAssignment: [
        { renovation_type: 'Bathroom', rep_email: A, percentage: 100 },
        { renovation_type: 'Bathroom', rep_email: B, percentage: 0 },
      ],
      Lead: [{ assigned_to_email: A, store_number: '7001', status: 'New', created_date: ts(1) }],
    });
    expect(await autoAssignRep(c, { store_number: '7001', renovation_type: '4 Piece Bathroom' }))
      .toEqual({ rep_email: A, rep_name: 'Rep A', matched_rule: 'store' });
  });
});

describe('availability and capacity', () => {
  const store = { store_number: '7001', status: 'Active', representative_emails: [A, B] };
  it('skips inactive, on-leave (no dates) and at-capacity reps', async () => {
    const lead = (o) => ({ status: 'In Progress', created_date: ts(1), ...o });
    let c = client({ StoreCatalog: [store], RepCapacityConfig: [{ rep_email: A, is_active: false }] });
    expect((await autoAssignRep(c, { store_number: '7001' })).rep_email).toBe(B);
    c = client({ StoreCatalog: [store], RepCapacityConfig: [{ rep_email: 'B@EXAMPLE.TEST', on_leave: true }],
      Lead: [lead({ assigned_to_email: A, store_number: '7001' })] });
    expect((await autoAssignRep(c, { store_number: '7001' })).rep_email).toBe(A);
    // B holds 2 open leads (cap 2); closed leads don't count toward the cap.
    c = client({
      StoreCatalog: [store],
      RepCapacityConfig: [{ rep_email: B, max_open_leads: 2 }],
      Lead: [lead({ assigned_to_email: B }), lead({ assigned_to_email: B, status: 'On Hold' }),
        lead({ assigned_to_email: A, store_number: '7001' }), lead({ assigned_to_email: A, store_number: '7001' })],
    });
    expect((await autoAssignRep(c, { store_number: '7001' })).rep_email).toBe(A);
    c = client({ StoreCatalog: [store], RepCapacityConfig: [{ rep_email: B, max_open_leads: 0 }],
      Lead: [lead({ assigned_to_email: A, store_number: '7001' })] });
    expect((await autoAssignRep(c, { store_number: '7001' })).rep_email).toBe(B);
  });
  it('leave with dates: future leave and finished leave are available, current leave is not', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-20T15:00:00Z'));
    const run = async (cap) => {
      const c = client({ StoreCatalog: [store], RepCapacityConfig: [{ rep_email: A, on_leave: true, ...cap }],
        Lead: [{ assigned_to_email: B, store_number: '7001', status: 'New', created_date: ts(1) }] });
      return (await autoAssignRep(c, { store_number: '7001' })).rep_email;
    };
    expect(await run({ leave_start_date: '2026-11-25' })).toBe(A);
    expect(await run({ leave_end_date: '2026-11-19' })).toBe(A);
    expect(await run({ leave_start_date: '2026-11-18', leave_end_date: '2026-11-22' })).toBe(B);
    expect(await run({ leave_start_date: '2026-11-18' })).toBe(B);
  });
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G1-3: a rep whose leave ends 21 Nov is still on leave at 9 pm Toronto on 21 Nov', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-22T02:00:00Z')); // Sat 21 Nov 21:00 EST
    const c = client({ StoreCatalog: [store], RepCapacityConfig: [{ rep_email: A, on_leave: true, leave_end_date: '2026-11-21' }],
      Lead: [{ assigned_to_email: B, store_number: '7001', status: 'New', created_date: ts(1) }] });
    expect((await autoAssignRep(c, { store_number: '7001' })).rep_email).toBe(B);
  });
  it('when every store rep is unavailable the lead falls through to region routing', async () => {
    const c = client({
      StoreCatalog: [store],
      RepCapacityConfig: [{ rep_email: A, is_active: false }, { rep_email: B, is_active: false }, { rep_email: C }],
    });
    expect(await autoAssignRep(c, { store_number: '7001', region: 'Alberta' }))
      .toEqual({ rep_email: C, rep_name: 'Rep C', matched_rule: 'capacity_region' });
  });
});

describe('2. lead-type routing', () => {
  it('LeadTypeAssignment rows by category, limited to the lead region', async () => {
    const c = client({ LeadTypeAssignment: [
      { renovation_type: 'Bathroom', rep_email: A, percentage: 50 },
      { renovation_type: 'Bathroom', rep_email: C, percentage: 50 },
    ] });
    expect(await autoAssignRep(c, { renovation_type: 'Powder Room', region: 'Alberta' }))
      .toEqual({ rep_email: C, rep_name: 'Rep C', matched_rule: 'lead_type' });
    // No in-region rep → no lead-type match → none (no capacity configs).
    expect((await autoAssignRep(c, { renovation_type: 'Powder Room', region: 'Quebec' })).matched_rule).toBe('none');
  });
  it('share-weighted: 75/25 with history 3 A / 0 B → B is furthest below target', async () => {
    const leads = [1, 2, 3].map((d) => ({ assigned_to_email: A, renovation_type: 'Tile Install', status: 'Sold', created_date: ts(d) }));
    const c = client({
      LeadTypeAssignment: [
        { renovation_type: 'Tiles', rep_email: A, percentage: 75 },
        { renovation_type: 'Tiles', rep_email: B, percentage: 25 },
      ],
      Lead: [...leads, { assigned_to_email: B, renovation_type: 'Kitchen', status: 'Sold' }, { renovation_type: 'Tile Install' }],
    });
    expect((await autoAssignRep(c, { renovation_type: 'Tile Install' })).rep_email).toBe(B);
  });
  describe('CURRENT BEHAVIOUR — pending owner decision: 0% reps receive leads when no positive-share rep is available', () => {
    it('A (100%) on leave → B (0%) gets the tile lead via the fewest-leads tie-break', async () => {
      const c = client({
        LeadTypeAssignment: [
          { renovation_type: 'Tiles', rep_email: A, percentage: 100 },
          { renovation_type: 'Tiles', rep_email: B, percentage: 0 },
        ],
        RepCapacityConfig: [{ rep_email: A, on_leave: true }],
      });
      expect((await autoAssignRep(c, { renovation_type: 'Tile Install' })).rep_email).toBe(B);
    });
  });
  it('without assignment rows: union of active stores\' reps for the type, avoiding the last rep for the type', async () => {
    const c = client({
      StoreCatalog: [
        { store_number: '1', status: 'Active', lead_types: ['Kitchen'], representative_emails: [A] },
        { store_number: '2', status: 'Active', lead_types: ['Kitchen'], representative_emails: [B, null] },
        { store_number: '3', status: 'Inactive', lead_types: ['Kitchen'], representative_emails: [C] },
        { store_number: '4', status: 'Active', lead_types: ['Tiles'], representative_emails: [C] },
      ],
      Lead: [{ assigned_to_email: A, renovation_type: 'Full Kitchen Renovation', status: 'Sold', created_date: ts(9) }],
    });
    expect(await autoAssignRep(c, { renovation_type: 'Full Kitchen Renovation', region: 'Ontario' }))
      .toEqual({ rep_email: B, rep_name: 'Rep B', matched_rule: 'lead_type' });
  });
});

describe('3. region capacity and 4. none', () => {
  it('lightest-loaded active rep in the region; no region means any active rep', async () => {
    const c = client({
      RepCapacityConfig: [{ rep_email: A }, { rep_email: B }, { rep_email: C }],
      Lead: [{ assigned_to_email: A, status: 'New' }],
    });
    expect(await autoAssignRep(c, { region: 'Ontario' })).toEqual({ rep_email: B, rep_name: 'Rep B', matched_rule: 'capacity_region' });
    expect((await autoAssignRep(c, {})).rep_email).toBe(B);
    // A capacity config for an email with no User record is never matched to a region.
    const c2 = client({ RepCapacityConfig: [{ rep_email: 'ghost@example.test' }] });
    expect((await autoAssignRep(c2, { region: 'Ontario' })).matched_rule).toBe('none');
  });
  it('never falls back to an arbitrary user', async () => {
    const c = client({});
    expect(await autoAssignRep(c, { region: 'Ontario', renovation_type: 'Kitchen' }))
      .toEqual({ rep_email: null, rep_name: null, matched_rule: 'none' });
  });
});
