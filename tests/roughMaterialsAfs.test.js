import { describe, it, expect } from 'vitest';
import { buildAfsScopeBlock } from '../base44/shared/roughMaterialsAfs.ts';

/**
 * Rough materials for a main job must cover the job as it now stands: the sold
 * scope plus every active AFS change order. These tests pin the prompt block the
 * advisor receives, so an AFS change can never be silently dropped from a list.
 */

const fakeClient = ({ children = [], linesByQuote = {} } = {}) => {
  const calls = [];
  const base44 = {
    asServiceRole: {
      entities: {
        Quote: {
          filter: async (query) => {
            calls.push(['Quote', query]);
            return children;
          },
        },
        ServiceLineItem: {
          filter: async (query) => {
            calls.push(['ServiceLineItem', query]);
            return linesByQuote[query.quote_id] || [];
          },
        },
      },
    },
  };
  return { base44, calls };
};

const afsChild = (over = {}) => ({
  id: 'afs-1',
  parent_quote_id: 'job-1',
  renovation_type: 'AFS Add-on',
  status: 'Sold',
  quote_number: 'Q260703-1099',
  quote_date: '2026-07-10',
  ...over,
});

describe('buildAfsScopeBlock', () => {
  it('returns nothing for a job with no AFS change orders', async () => {
    const { base44 } = fakeClient();
    const block = await buildAfsScopeBlock(base44, { id: 'job-1' });
    expect(block).toEqual({ count: 0, text: '' });
  });

  it('never builds a block for a change order itself', async () => {
    const { base44, calls } = fakeClient({ children: [afsChild()] });
    const block = await buildAfsScopeBlock(base44, { id: 'afs-1', parent_quote_id: 'job-1' });
    expect(block).toEqual({ count: 0, text: '' });
    expect(calls).toHaveLength(0);
  });

  it('includes active change orders and their scope lines', async () => {
    const { base44 } = fakeClient({
      children: [
        afsChild(),
        afsChild({ id: 'afs-2', quote_number: 'Q260703-1100', status: 'Cancelled' }),
        afsChild({ id: 'afs-3', quote_number: 'Q260703-1101', is_deleted: true }),
      ],
      linesByQuote: {
        'afs-1': [
          { line_item_name: 'Add shower valve', quantity: 1, total_price: 240, description: 'Install new thermostatic valve' },
          { line_item_name: 'Remove bench', quantity: 1, total_price: -120 },
        ],
      },
    });
    const block = await buildAfsScopeBlock(base44, { id: 'job-1' });

    expect(block.count).toBe(1);
    expect(block.text).toContain('AFS CHANGE ORDERS ON THIS JOB');
    expect(block.text).toContain('Q260703-1099');
    expect(block.text).toContain('Add shower valve');
    expect(block.text).toContain('[REMOVAL] Remove bench');
    // Cancelled and deleted change orders must not drive materials.
    expect(block.text).not.toContain('Q260703-1100');
    expect(block.text).not.toContain('Q260703-1101');
  });
});