import { describe, it, expect } from 'vitest';
import { settleNewLock } from '../base44/shared/contractLock.ts';
import { sumOrderLines, refreshOrderTotal } from '../base44/shared/materialOrderTotal.ts';

// A tiny in-memory stand-in for base44.asServiceRole.entities (filter / update / delete).
function fakeBase44(tables) {
  const entities = {};
  for (const name of Object.keys(tables)) {
    entities[name] = {
      filter: async (q) => tables[name].filter((r) => Object.entries(q).every(([k, v]) => r[k] === v)),
      update: async (id, patch) => { const r = tables[name].find((x) => x.id === id); Object.assign(r, patch); return r; },
      delete: async (id) => { tables[name] = tables[name].filter((x) => x.id !== id); },
    };
  }
  return { asServiceRole: { entities }, tables };
}

describe('C03: one contract value lock per quote after a race', () => {
  it('two runs that both created a lock end with one, and both pick the same one', async () => {
    const b = fakeBase44({ ContractValueLock: [
      { id: 'b-lock', quote_id: 'q1', created_date: '2026-12-06T00:56:29.100Z' },
      { id: 'a-lock', quote_id: 'q1', created_date: '2026-12-06T00:56:29.050Z' },
    ] });
    const keepA = await settleNewLock(b, 'q1', { id: 'a-lock' });
    const keepB = await settleNewLock(b, 'q1', { id: 'b-lock' });
    expect(keepA.id).toBe('a-lock');
    expect(keepB.id).toBe('a-lock');
    expect(b.tables.ContractValueLock.map((l) => l.id)).toEqual(['a-lock']);
  });
  it('same timestamp: the tie is broken by id, the same way for every run', async () => {
    const b = fakeBase44({ ContractValueLock: [
      { id: 'z9', quote_id: 'q1', created_date: '2026-12-06T00:56:29.000Z' },
      { id: 'a1', quote_id: 'q1', created_date: '2026-12-06T00:56:29.000Z' },
    ] });
    expect((await settleNewLock(b, 'q1', { id: 'z9' })).id).toBe('a1');
    expect(b.tables.ContractValueLock.map((l) => l.id)).toEqual(['a1']);
  });
  it('a single lock is left alone', async () => {
    const b = fakeBase44({ ContractValueLock: [{ id: 'only', quote_id: 'q1', created_date: '2026-12-06' }] });
    expect((await settleNewLock(b, 'q1', { id: 'only' })).id).toBe('only');
    expect(b.tables.ContractValueLock).toHaveLength(1);
  });
});

describe('M05: material order total follows its lines', () => {
  it('adds the line totals and rounds to cents', () => {
    expect(sumOrderLines([{ total_allowance: 100.126 }, { total_allowance: '0.10' }, { total_allowance: null }, {}])).toBe(100.23);
  });
  it('a $6,000 rough list is saved as a $6,000 order total', async () => {
    const b = fakeBase44({
      MaterialOrder: [{ id: 'mo1', total_amount: 0 }],
      MaterialLineItem: [{ id: 'l1', material_order_id: 'mo1', total_allowance: 6000 }, { id: 'l2', material_order_id: 'other', total_allowance: 99 }],
    });
    expect(await refreshOrderTotal(b, 'mo1')).toBe(6000);
    expect(b.tables.MaterialOrder[0].total_amount).toBe(6000);
  });
});
