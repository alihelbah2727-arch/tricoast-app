import { describe, it, expect } from 'vitest';
import {
  isChildQuote,
  isStandaloneJob,
  isCommittedAddOn,
  summarizeAddOns,
  addOnScopeChangeLines,
  consolidateJobValues,
  childrenByParent,
  linkedAddOns,
  COMMITTED_ADDON_STATUSES,
} from '@/lib/addOnRollup';
import * as server from '../base44/shared/addOnRollup.ts';

/**
 * Add-on / AFS rollup regression cover.
 *
 * The rule these tests protect: an add-on is a separate contract but never a
 * second job. A $20,000 job with a signed $3,000 add-on must appear once, as
 * $23,000 — one sold job, not two and not $20,000 with the $3,000 lost. Pending,
 * refused, cancelled and deleted add-ons must not move the job at all, and
 * nothing about a signed add-on may be booked, ordered or scheduled by counting.
 */

const SOLD = 'Sold';
const PIF = 'Sold Paid in Full';

const parent = (over = {}) => ({
  id: 'job-1',
  quote_number: 'TC-20261015-0001',
  customer_name: 'Real Customer',
  status: SOLD,
  renovation_type: '4 Piece Bathroom',
  subtotal: 20000,
  total: 20000,
  is_active: true,
  ...over,
});

const addon = (over = {}) => ({
  id: 'addon-1',
  quote_number: 'TC-20261020-0002',
  parent_quote_id: 'job-1',
  renovation_type: 'AFS Add-on',
  status: PIF,
  subtotal: 3000,
  total: 3000,
  is_active: true,
  ...over,
});

describe('one job, one value', () => {
  it('folds a signed $3,000 add-on into its $20,000 job — once, at $23,000', () => {
    const rows = consolidateJobValues([parent(), addon()]);

    expect(rows).toHaveLength(1);
    const job = rows[0];
    expect(job.id).toBe('job-1');
    expect(job.original_total).toBe(20000);
    expect(job.total).toBe(23000);
    expect(job.subtotal).toBe(23000);
    expect(job.addon_rollup.committed_count).toBe(1);
    expect(job.addon_rollup.change_orders[0].amount).toBe(3000);
    expect(job.addon_rollup.revised_value).toBe(23000);
  });

  it('a signed "Sold" add-on counts exactly like "Sold Paid in Full"', () => {
    const rows = consolidateJobValues([parent(), addon({ status: SOLD })]);
    expect(rows).toHaveLength(1);
    expect(rows[0].total).toBe(23000);
  });

  it('never counts an add-on as its own sold job', () => {
    const rows = consolidateJobValues([parent(), addon()]);
    expect(rows.filter((r) => r.id === 'addon-1')).toHaveLength(0);
    expect(rows.filter((r) => isStandaloneJob(r))).toHaveLength(1);
  });
});

describe('only a signed add-on moves the job', () => {
  it.each(['New', 'Pending', 'Sent', 'Rejected', 'Cancelled', 'Merged'])(
    'leaves the job at $20,000 while the add-on is %s',
    (status) => {
      const rows = consolidateJobValues([parent(), addon({ status })]);
      expect(rows[0].total).toBe(20000);
      expect(rows[0].addon_rollup.committed_count).toBe(0);
      expect(rows[0].addon_rollup.pending_count).toBe(status === 'Cancelled' || status === 'Merged' ? 0 : 1);
    },
  );

  it('ignores a rejected and a soft-deleted add-on', () => {
    const rows = consolidateJobValues([
      parent(),
      addon({ id: 'a-rejected', approval_status: 'rejected' }),
      addon({ id: 'a-deleted', is_deleted: true }),
      addon({ id: 'a-archived', is_active: false }),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].total).toBe(20000);
  });

  it('subtracts a signed credit change order', () => {
    const rows = consolidateJobValues([
      parent(),
      addon({ id: 'credit', total: -800, subtotal: -800 }),
    ]);
    expect(rows[0].total).toBe(19200);
    expect(rows[0].addon_rollup.credits_amount).toBe(800);
  });

  it('sums several signed add-ons and separates credits in the rollup', () => {
    const rollup = summarizeAddOns([
      addon({ id: 'a1', total: 3000 }),
      addon({ id: 'a2', total: 1200 }),
      addon({ id: 'a3', total: -500 }),
      addon({ id: 'a4', status: 'Pending', total: 9999 }),
    ], 20000);

    expect(rollup.original_value).toBe(20000);
    expect(rollup.approved_changes_amount).toBe(4200);
    expect(rollup.credits_amount).toBe(500);
    expect(rollup.revised_value).toBe(23700);
    expect(rollup.net_change).toBe(3700);
    expect(rollup.committed_count).toBe(3);
    expect(rollup.pending_count).toBe(1);
  });
});

describe('no money silently disappears', () => {
  it('keeps a signed add-on whose main job is not in the set', () => {
    const rows = consolidateJobValues([addon({ parent_quote_id: 'job-not-loaded' })]);
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe('addon-1');
    expect(rows[0].total).toBe(3000);
  });

  it('drops an unsigned add-on whose main job is missing — nothing was committed', () => {
    const rows = consolidateJobValues([addon({ parent_quote_id: 'job-not-loaded', status: 'Pending' })]);
    expect(rows).toHaveLength(0);
  });
});

describe('linkage helpers', () => {
  it('groups add-ons by parent and finds them per job', () => {
    const quotes = [parent(), addon(), addon({ id: 'addon-2', parent_quote_id: 'job-2' })];
    const map = childrenByParent(quotes);
    expect(Object.keys(map).sort()).toEqual(['job-1', 'job-2']);
    expect(linkedAddOns('job-1', quotes).map((q) => q.id)).toEqual(['addon-1']);
    expect(linkedAddOns(null, quotes)).toEqual([]);
  });

  it('classifies a quote as a child only when it has a parent', () => {
    expect(isChildQuote(addon())).toBe(true);
    expect(isChildQuote(parent())).toBe(false);
    expect(isStandaloneJob(addon())).toBe(false);
  });

  it('reads the scope changes a signed add-on records, for review only', () => {
    const lines = addOnScopeChangeLines(addon({
      notes: 'AFS Add-on:\nADDED SERVICE Half wall: $450.00\nREMOVED service — Tile install\nSome unrelated note',
    }));
    expect(lines).toEqual(['ADDED SERVICE Half wall: $450.00', 'REMOVED service — Tile install']);
  });
});

describe('the server copy states the same rules as the client copy', () => {
  const fixtures = [
    addon(),
    addon({ status: 'Pending' }),
    addon({ approval_status: 'rejected' }),
    addon({ is_deleted: true }),
    addon({ is_active: false }),
    addon({ parent_quote_id: '' }),
    parent(),
  ];

  it('agrees on the statuses that count', () => {
    expect(server.COMMITTED_ADDON_STATUSES).toEqual(COMMITTED_ADDON_STATUSES);
  });

  it('agrees on which add-ons are committed', () => {
    for (const q of fixtures) {
      expect(server.isCommittedAddOn(q)).toBe(isCommittedAddOn(q));
    }
  });

  it('agrees on the consolidated job value', () => {
    const set = [parent(), addon(), addon({ id: 'pending', status: 'Pending', total: 9999 })];
    const clientRow = consolidateJobValues(set).find((r) => r.id === 'job-1');
    const serverRow = server.consolidateJobValues(set).find((r) => r.id === 'job-1');
    expect(serverRow.total).toBe(clientRow.total);
    expect(serverRow.total).toBe(23000);
    expect(serverRow.addon_rollup.revised_value).toBe(clientRow.addon_rollup.revised_value);
  });
});