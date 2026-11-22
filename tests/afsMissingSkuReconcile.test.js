import { describe, it, expect, vi } from 'vitest';
import {
  isMissingSku,
  planSkuReconciliation,
  stripSkuReason,
  reconcileAfsMissingSku,
} from '../base44/shared/afsMissingSkuReconcile.ts';

const parentRow = (over = {}) => ({ id: 'p1', material: 'Kohler Faucet', sku: '', source: 'Online', ...over });
const afsRow = (over = {}) => ({
  id: 'a1',
  material: 'Kohler Faucet',
  sku: 'HD-12345',
  source: 'AFS Archive',
  ...over,
});

describe('isMissingSku', () => {
  it('flags a named line with no SKU', () => {
    expect(isMissingSku(parentRow())).toBe(true);
  });
  it('does not flag a line whose SKU is filled in', () => {
    expect(isMissingSku(parentRow({ sku: 'HD-1' }))).toBe(false);
  });
  it('ignores empty placeholder rows', () => {
    expect(isMissingSku({ material: '  ', sku: '' })).toBe(false);
  });
});

describe('planSkuReconciliation', () => {
  it('resolves a parent line from the AFS line carrying the same material', () => {
    const { resolutions, ambiguous } = planSkuReconciliation([parentRow()], [afsRow()]);
    expect(ambiguous).toHaveLength(0);
    expect(resolutions).toEqual([{ id: 'p1', material: 'Kohler Faucet', sku: 'HD-12345', via: 'material' }]);
  });

  it('matches names case- and punctuation-insensitively', () => {
    const { resolutions } = planSkuReconciliation(
      [parentRow({ material: 'Kohler  Faucet, chrome' })],
      [afsRow({ material: 'kohler faucet CHROME' })],
    );
    expect(resolutions).toHaveLength(1);
  });

  it('resolves through orig_material when the AFS replaced the parent material', () => {
    const { resolutions } = planSkuReconciliation(
      [parentRow()],
      [afsRow({ material: 'Delta Faucet', orig_material: 'Kohler Faucet', sku: 'HD-999' })],
    );
    expect(resolutions).toEqual([{ id: 'p1', material: 'Kohler Faucet', sku: 'HD-999', via: 'replacement' }]);
  });

  it('leaves the warning alone when two AFS lines claim different SKUs', () => {
    const { resolutions, ambiguous } = planSkuReconciliation(
      [parentRow()],
      [afsRow(), afsRow({ id: 'a2', sku: 'HD-777' })],
    );
    expect(resolutions).toHaveLength(0);
    expect(ambiguous).toEqual([{ material: 'Kohler Faucet', skus: ['HD-12345', 'HD-777'] }]);
  });

  it('does not resolve when the AFS line has no SKU of its own', () => {
    const { resolutions } = planSkuReconciliation([parentRow()], [afsRow({ sku: '' })]);
    expect(resolutions).toHaveLength(0);
  });

  it('does not resolve a material the AFS never mentions', () => {
    const { resolutions } = planSkuReconciliation(
      [parentRow({ material: 'Tile' })],
      [afsRow({ material: 'Grout' })],
    );
    expect(resolutions).toHaveLength(0);
  });

  it('applies one SKU to every identically named parent line', () => {
    const { resolutions } = planSkuReconciliation(
      [parentRow(), parentRow({ id: 'p2' })],
      [afsRow()],
    );
    expect(resolutions.map((r) => r.id)).toEqual(['p1', 'p2']);
  });
});

describe('stripSkuReason', () => {
  it('clears the flag when the SKU reason was the only problem', () => {
    expect(
      stripSkuReason('flagged', 'Documentation incomplete: material line item missing SKU.'),
    ).toEqual({ documentation_status: 'complete', documentation_notes: '' });
  });

  it('keeps the drawing/photo problem flagged', () => {
    expect(
      stripSkuReason(
        'flagged',
        'Documentation incomplete: missing Drawing/Photo attachment; material line item missing SKU.',
      ),
    ).toEqual({
      documentation_status: 'flagged',
      documentation_notes: 'Documentation incomplete: missing Drawing/Photo attachment.',
    });
  });

  it('does nothing when the quote is not flagged or has no SKU reason', () => {
    expect(stripSkuReason('complete', 'Documentation incomplete: material line item missing SKU.')).toBeNull();
    expect(stripSkuReason('flagged', 'Documentation incomplete: missing Drawing/Photo attachment.')).toBeNull();
  });
});

// End-to-end of the write path against a fake client.
function fakeBase44({ parentRows, afsRows, quote = {} }) {
  const bulkUpdate = vi.fn(async () => ({}));
  const bulkCreate = vi.fn(async () => ({}));
  const quoteUpdate = vi.fn(async () => ({}));
  return {
    bulkUpdate,
    bulkCreate,
    quoteUpdate,
    asServiceRole: {
      entities: {
        MaterialLineItem: {
          filter: async ({ quote_id }) => (quote_id === 'addon1' ? afsRows : parentRows),
          bulkUpdate,
        },
        MaterialLineItemLog: { bulkCreate },
        Quote: { update: quoteUpdate },
      },
    },
    quote,
  };
}

describe('reconcileAfsMissingSku', () => {
  const parentQuote = {
    id: 'parent1',
    quote_number: 'TC-1',
    documentation_status: 'flagged',
    documentation_notes: 'Documentation incomplete: material line item missing SKU.',
  };

  it('writes the AFS SKU on the parent line, logs it and clears the flag', async () => {
    const client = fakeBase44({ parentRows: [parentRow()], afsRows: [afsRow()] });
    const result = await reconcileAfsMissingSku(client, {
      parentQuote,
      addonId: 'addon1',
      addonNumber: 'TC-AFS-9',
    });

    expect(client.bulkUpdate).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'p1', sku: 'HD-12345' }),
    ]);
    expect(client.bulkUpdate.mock.calls[0][0][0].reason).toContain('TC-AFS-9');
    expect(client.bulkCreate).toHaveBeenCalledTimes(1);
    expect(client.bulkCreate.mock.calls[0][0][0]).toMatchObject({
      quote_id: 'parent1',
      material_line_item_id: 'p1',
      action: 'updated',
    });
    expect(client.quoteUpdate).toHaveBeenCalledWith('parent1', {
      documentation_status: 'complete',
      documentation_notes: '',
    });
    expect(result.documentation).toBe('complete');
  });

  it('keeps the flag while another line is still missing a SKU', async () => {
    const client = fakeBase44({
      parentRows: [parentRow(), parentRow({ id: 'p2', material: 'Tile', sku: '' })],
      afsRows: [afsRow()],
    });
    const result = await reconcileAfsMissingSku(client, { parentQuote, addonId: 'addon1' });
    expect(result.resolved).toHaveLength(1);
    expect(client.quoteUpdate).not.toHaveBeenCalled();
    expect(result.documentation).toBe('unchanged');
  });

  it('writes nothing on a dry run', async () => {
    const client = fakeBase44({ parentRows: [parentRow()], afsRows: [afsRow()] });
    const result = await reconcileAfsMissingSku(client, {
      parentQuote,
      addonId: 'addon1',
      dryRun: true,
    });
    expect(result.resolved[0]).toMatchObject({ id: 'p1', sku: 'HD-12345', dry_run: true });
    expect(client.bulkUpdate).not.toHaveBeenCalled();
    expect(client.quoteUpdate).not.toHaveBeenCalled();
  });

  it('ignores AFS Archive rows on the parent side', async () => {
    const client = fakeBase44({
      parentRows: [parentRow({ source: 'AFS Archive' })],
      afsRows: [afsRow()],
    });
    const result = await reconcileAfsMissingSku(client, { parentQuote, addonId: 'addon1' });
    expect(result.resolved).toEqual([]);
    expect(client.bulkUpdate).not.toHaveBeenCalled();
  });
});