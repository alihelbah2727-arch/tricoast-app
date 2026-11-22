// One behavioural suite, run against every store implementation: the in-memory
// store (reference) and the Postgres store (skipped when Postgres is not
// reachable). Expected results always come from query.js, so a Postgres
// translation that drifts from the JS semantics fails here.

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { createMemoryStore } from '../../server/store/memoryStore.js';
import { createPostgresStore } from '../../server/store/postgresStore.js';
import { matchesQuery, sortRecords } from '../../server/store/query.js';
import { openTestDb, testDatabaseUrl } from './pgTestDb.js';

const pgUrl = await testDatabaseUrl();

const FIXTURE = [
  { id: 'r01', name: 'Alpha', status: 'draft', total: 100, tags: ['a', 'b'], region: 'GTA', created_date: '2026-01-01T10:00:00.000Z', meta: { level: 1, owner: 'x@example.com' }, active: true },
  { id: 'r02', name: 'Bravo', status: 'sent', total: 250.5, tags: ['b'], region: 'Ottawa', created_date: '2026-01-02T10:00:00.000Z', meta: { level: 2 }, active: false },
  { id: 'r03', name: 'Charlie', status: 'sold', total: 0, tags: [], region: null, created_date: '2026-01-03T10:00:00.000Z', meta: null },
  { id: 'r04', name: 'Delta', status: 'sold', total: 1000, region: 'GTA', created_date: '2026-01-04T10:00:00.000Z', meta: { level: 3, owner: 'y@example.com' }, active: true },
  { id: 'r05', name: 'echo', status: 'draft', total: -5, tags: ['c', 'a'], created_date: '2026-01-05T10:00:00.000Z' },
  { id: 'r06', name: 'Foxtrot', status: null, total: null, tags: ['a'], region: 'Victoria', created_date: '2026-01-06T10:00:00.000Z', ids: [1, 2, 3] },
  { id: 'r07', name: 'Golf', status: 'cancelled', total: 75, region: 'GTA', created_date: '2026-01-06T10:00:00.000Z', ids: [3, 4], payment: { amount: 10.25, verified: true } },
  { id: 'r08', name: 'Hotel', status: 'sent', total: 250.5, tags: ['b', 'c'], region: 'Ottawa', created_date: '2026-01-08T10:00:00.000Z', payment: { amount: 0, verified: false } },
  { id: 'r09', name: 'Índia', status: 'draft', total: 99.99, region: 'Kelowna', created_date: '2026-01-09T10:00:00.000Z', lead_number: '00012' },
  { id: 'r10', name: 'Juliet', status: 'sold', total: 1000, region: 'gta', created_date: '2026-01-10T10:00:00.000Z', lead_number: '0009', active: true },
];

const QUERIES = [
  undefined,
  {},
  { status: 'sold' },
  { status: null },
  { region: null },
  { status: 'sold', region: 'GTA' },
  { total: 250.5 },
  { total: 0 },
  { tags: 'a' },
  { tags: ['b'] },
  { tags: [] },
  { status: ['sold', 'sent'] },
  { status: ['draft', null] },
  { ids: 3 },
  { meta: { level: 2 } },
  { meta: null },
  { 'meta.level': 3 },
  { 'meta.owner': 'x@example.com' },
  { 'payment.verified': true },
  { 'payment.amount': { $gt: 0 } },
  { status: { $eq: 'draft' } },
  { status: { $ne: 'sold' } },
  { region: { $ne: null } },
  { status: { $in: ['sold', 'cancelled'] } },
  { status: { $in: [] } },
  { status: { $in: [null] } },
  { tags: { $in: ['c'] } },
  { status: { $nin: ['sold', 'draft'] } },
  { status: { $nin: [] } },
  { total: { $gt: 99.99 } },
  { total: { $gte: 99.99 } },
  { total: { $lt: 100 } },
  { total: { $lte: 0 } },
  { total: { $gt: 50, $lt: 300 } },
  { total: { $gt: null } },
  { ids: { $gte: 4 } },
  { created_date: { $gte: '2026-01-05T00:00:00.000Z' } },
  { created_date: { $lt: '2026-01-03' } },
  { name: { $gt: 'H' } },
  { lead_number: { $gt: '0010' } },
  { region: { $exists: true } },
  { region: { $exists: false } },
  { active: { $exists: true, $ne: false } },
  { active: true },
  { active: false },
  { $or: [{ status: 'sold' }, { total: { $lt: 0 } }] },
  { $or: [] },
  { $and: [{ region: 'GTA' }, { total: { $gte: 100 } }] },
  { $and: [] },
  { $nor: [{ status: 'sold' }, { status: 'draft' }] },
  { status: 'sold', $or: [{ region: 'GTA' }, { region: 'gta' }] },
  // fall back to query.js
  { name: { $regex: '^[a-e]', $options: 'i' } },
  { tags: { $all: ['a', 'b'] } },
  { tags: { $size: 1 } },
  { status: { $not: { $eq: 'sold' } } },
  { ids: { $elemMatch: { $gt: 3 } } },
  { total: { $gt: true } },
];

const SORTS = [undefined, 'total', '-total', 'name', '-name', 'created_date', '-created_date', 'region,-total', '-status,name', 'meta.level', '-payment.amount', 'lead_number'];

const ids = (rows) => rows.map((r) => r.id);
const reference = (query, sort) => ids(sortRecords(FIXTURE.filter((r) => matchesQuery(r, query)), sort));

const impls = [
  { name: 'memoryStore', available: true, open: async () => ({ store: createMemoryStore(), close: async () => {} }) },
  {
    name: 'postgresStore',
    available: Boolean(pgUrl),
    open: async () => {
      const db = await openTestDb('store');
      const store = createPostgresStore({ pool: db.pool, schema: db.schema });
      return { store, close: () => db.cleanup() };
    },
  },
];

for (const impl of impls) {
  describe.skipIf(!impl.available)(`${impl.name} (store interface)`, () => {
    let store;
    let close;
    beforeAll(async () => { ({ store, close } = await impl.open()); });
    afterAll(async () => { await close?.(); });

    describe('queries', () => {
      beforeAll(async () => {
        for (const r of FIXTURE) await store.insert('Q', r);
        await store.insert('Other', { id: 'r01', name: 'Not Q' });
      });

      for (const [i, query] of QUERIES.entries()) {
        it(`find #${i} ${JSON.stringify(query)} matches query.js`, async () => {
          expect(ids(await store.find('Q', { query }))).toEqual(reference(query));
          expect(await store.count('Q', query)).toBe(reference(query).length);
        });
      }

      for (const sort of SORTS) {
        it(`sort ${sort} matches query.js (stable, insertion-order ties)`, async () => {
          expect(ids(await store.find('Q', { sort }))).toEqual(reference(undefined, sort));
        });
      }

      it('limit and skip apply after filter and sort', async () => {
        const q = { status: { $ne: 'cancelled' } };
        const all = reference(q, '-total');
        expect(ids(await store.find('Q', { query: q, sort: '-total', limit: 3 }))).toEqual(all.slice(0, 3));
        expect(ids(await store.find('Q', { query: q, sort: '-total', skip: 2, limit: 3 }))).toEqual(all.slice(2, 5));
        expect(ids(await store.find('Q', { query: q, sort: '-total', skip: 100 }))).toEqual([]);
        expect(ids(await store.find('Q', { query: { name: { $regex: 'o' } }, sort: 'name', limit: 2 }))).toEqual(
          reference({ name: { $regex: 'o' } }, 'name').slice(0, 2),
        );
      });

      it('entities are separate tables', async () => {
        expect(ids(await store.find('Q', { query: { name: 'Not Q' } }))).toEqual([]);
        expect((await store.get('Other', 'r01')).name).toBe('Not Q');
        expect((await store.get('Q', 'r01')).name).toBe('Alpha');
        expect(await store.entityNames()).toEqual(expect.arrayContaining(['Q', 'Other']));
      });

      it('unsupported operators throw like query.js', async () => {
        await expect(store.find('Q', { query: { status: { $foo: 1 } } })).rejects.toThrow(/unsupported operator \$foo/);
        await expect(store.find('Q', { query: { $where: 'x' } })).rejects.toThrow(/unsupported root operator/);
        await expect(store.find('Q', { query: { status: { $in: 'sold' } } })).rejects.toThrow(/\$in needs an array/);
      });

      it('round-trips nested values and types', async () => {
        const r = await store.get('Q', 'r07');
        expect(r).toEqual(FIXTURE.find((x) => x.id === 'r07'));
        expect(typeof r.total).toBe('number');
        expect(r.payment.verified).toBe(true);
      });
    });

    describe('writes', () => {
      beforeEach(async () => {
        for (const r of await store.find('W')) await store.remove('W', r.id);
      });

      it('insert assigns a 24-hex id when none is given and returns a copy', async () => {
        const row = await store.insert('W', { name: 'x' });
        expect(row.id).toMatch(/^[0-9a-f]{24}$/);
        row.name = 'mutated';
        expect((await store.get('W', row.id)).name).toBe('x');
      });

      it('get of a missing id is null', async () => {
        expect(await store.get('W', 'nope')).toBeNull();
      });

      it('insert with an existing id replaces the record and keeps its position', async () => {
        await store.insert('W', { id: 'a', n: 1 });
        await store.insert('W', { id: 'b', n: 2 });
        await store.insert('W', { id: 'a', n: 3 });
        expect((await store.dump('W')).map((r) => [r.id, r.n])).toEqual([['a', 3], ['b', 2]]);
      });

      it('patch is a shallow merge, keeps the id, and an undefined value removes the field', async () => {
        await store.insert('W', { id: 'p', a: 1, nested: { x: 1, y: 2 }, gone: 'soon' });
        const out = await store.patch('W', 'p', { b: 2, nested: { x: 9 }, id: 'other', gone: undefined });
        expect(out).toEqual({ id: 'p', a: 1, b: 2, nested: { x: 9 } });
        const stored = await store.get('W', 'p');
        expect(stored).toEqual({ id: 'p', a: 1, b: 2, nested: { x: 9 } });
        expect(await store.count('W', { gone: { $exists: true } })).toBe(0);
      });

      it('patch / replace / remove of a missing id', async () => {
        expect(await store.patch('W', 'missing', { a: 1 })).toBeNull();
        expect(await store.replace('W', 'missing', { a: 1 })).toBeNull();
        expect(await store.remove('W', 'missing')).toBe(false);
      });

      it('replace swaps the whole record but keeps the id', async () => {
        await store.insert('W', { id: 'r', a: 1, b: 2 });
        expect(await store.replace('W', 'r', { id: 'zzz', c: 3 })).toEqual({ id: 'r', c: 3 });
      });

      it('remove deletes exactly one record', async () => {
        await store.insert('W', { id: 'x1' });
        await store.insert('W', { id: 'x2' });
        expect(await store.remove('W', 'x1')).toBe(true);
        expect(ids(await store.dump('W'))).toEqual(['x2']);
      });

      it('dump returns insertion order', async () => {
        for (const id of ['c', 'a', 'b']) await store.insert('W', { id });
        expect(ids(await store.dump('W'))).toEqual(['c', 'a', 'b']);
      });
    });

    if (impl.name === 'postgresStore') {
      it('simple queries run as SQL; regex falls back to query.js', async () => {
        const before = { ...store.stats };
        await store.find('Q', { query: { status: 'sold', total: { $gte: 1 } }, sort: '-total', limit: 2 });
        expect(store.stats.sql).toBe(before.sql + 1);
        await store.find('Q', { query: { name: { $regex: 'a' } } });
        expect(store.stats.fallback).toBe(before.fallback + 1);
      });

      it('keeps created_date / updated_date / created_by columns in sync with data', async () => {
        await store.insert('W', { id: 'cols', created_date: '2026-02-03T04:05:06.000Z', created_by: 'rep@example.com', updated_date: 'junk' });
        const { rows } = await store.pool.query(`SELECT created_date, updated_date, created_by FROM "${store.schema}".records WHERE entity = 'W' AND id = 'cols'`);
        expect(rows[0].created_date.toISOString()).toBe('2026-02-03T04:05:06.000Z');
        expect(rows[0].updated_date).toBeNull();
        expect(rows[0].created_by).toBe('rep@example.com');
      });
    }
  });
}
