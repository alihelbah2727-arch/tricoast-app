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

import { readAll } from '../base44/shared/readAll.ts';
import { maxLeadNumber, nextLeadNumber } from '../base44/shared/leadNumber.ts';
import { pickLock } from '../base44/shared/contractLock.ts';

// filter(query, sort, limit, skip) over an in-memory list, newest first
const pagedEntity = (rows) => ({ filter: async (_q, _sort, limit, skip = 0) => rows.slice(skip, skip + limit) });

describe('L27: readAll reads every record, not the newest N', () => {
  it('walks all pages', async () => {
    const rows = Array.from({ length: 1234 }, (_, i) => ({ id: `r${i}` }));
    const { items, truncated } = await readAll(pagedEntity(rows), {}, { pageSize: 500 });
    expect(items).toHaveLength(1234);
    expect(truncated).toBe(false);
  });
  it('says so when it hits the safety ceiling', async () => {
    const rows = Array.from({ length: 30 }, (_, i) => ({ id: `r${i}` }));
    const { items, truncated } = await readAll(pagedEntity(rows), {}, { pageSize: 10, max: 25 });
    expect(items).toHaveLength(25);
    expect(truncated).toBe(true);
  });
});

describe('L19 / D11: lead numbers', () => {
  it('next number = highest numeric lead number + 1; blanks and text are ignored; first is 1001', () => {
    expect(maxLeadNumber([])).toBe(1000);
    expect(maxLeadNumber([{ lead_number: '1005' }, { lead_number: '' }, { lead_number: 'abc' }, {}, { lead_number: '1010' }])).toBe(1010);
  });
  it('reads all leads, so an older high number beyond the newest 10,000 still counts', async () => {
    const leads = Array.from({ length: 10500 }, (_, i) => ({ id: `l${i}`, lead_number: String(1001 + (i % 50)) }));
    leads[10400].lead_number = '701999999'; // an old lead past the newest 10,000
    const base44 = { asServiceRole: { entities: { Lead: pagedEntity(leads) } } };
    expect(await nextLeadNumber(base44)).toBe('702000000');
  });
});

describe('L20: the lock that counts is the one the quote points to', () => {
  const locks = [
    { id: 'first-listed', created_date: '2026-12-06T00:56:29.300Z' },
    { id: 'pointed', created_date: '2026-12-06T00:56:29.400Z' },
    { id: 'oldest', created_date: '2026-12-06T00:56:29.100Z' },
  ];
  it('uses the quote pointer when it matches a lock', () => {
    expect(pickLock(locks, { contract_value_lock_id: 'pointed' }).id).toBe('pointed');
  });
  it('falls back to the oldest lock, not the first listed', () => {
    expect(pickLock(locks, {}).id).toBe('oldest');
    expect(pickLock(locks, { contract_value_lock_id: 'gone' }).id).toBe('oldest');
  });
  it('no locks: null', () => { expect(pickLock([], {})).toBe(null); });
});
