// In-memory implementation of the entity store interface.
//
// STORE INTERFACE (every method async, every record a plain JSON object with a
// string `id`). The fake Base44 client only talks to a store through these, so
// a Postgres store (e.g. one jsonb table per entity, or one `records(entity, id,
// data jsonb)` table) can be dropped in without touching the client:
//
//   find(entity, { query, sort, limit, skip })  -> Record[]   (query = Mongo-style, see query.js)
//   get(entity, id)                             -> Record | null
//   insert(entity, record)                      -> Record     (assigns `id` if absent)
//   patch(entity, id, changes)                  -> Record | null (shallow merge; null if no such id)
//   remove(entity, id)                          -> boolean
//   count(entity, query)                        -> number
//   dump(entity)                                -> Record[]   (test inspection; insertion order)
//   entityNames()                               -> string[]
//
// Records handed out are copies: callers can never mutate stored state by
// accident, which is also how a real database behaves.

import { randomInt } from 'node:crypto';
import { matchesQuery, sortRecords } from './query.js';

// Random start (not 0) so ids minted by two processes in the same second (e.g.
// the seed script, then the local server) never collide in a shared database.
let idCounter = randomInt(0, 2 ** 40);
export function newId() {
  // 24 hex chars, the shape Base44 (Mongo ObjectId) ids have.
  idCounter += 1;
  const time = Math.floor(Date.now() / 1000).toString(16).padStart(8, '0');
  return (time + idCounter.toString(16).padStart(16, '0')).slice(0, 24);
}

const clone = (v) => (v === undefined ? v : structuredClone(v));

export function createMemoryStore(seed = {}) {
  /** @type {Map<string, Map<string, object>>} */
  const tables = new Map();
  const table = (entity) => {
    if (!tables.has(entity)) tables.set(entity, new Map());
    return tables.get(entity);
  };

  const store = {
    kind: 'memory',

    async find(entity, { query, sort, limit, skip } = {}) {
      let rows = [...table(entity).values()].filter((r) => matchesQuery(r, query));
      rows = sortRecords(rows, sort);
      if (skip) rows = rows.slice(skip);
      if (limit) rows = rows.slice(0, limit);
      return rows.map(clone);
    },

    async get(entity, id) {
      const row = table(entity).get(String(id));
      return row ? clone(row) : null;
    },

    async insert(entity, record) {
      const row = clone(record);
      if (!row.id) row.id = newId();
      row.id = String(row.id);
      table(entity).set(row.id, row);
      return clone(row);
    },

    async patch(entity, id, changes) {
      const t = table(entity);
      const row = t.get(String(id));
      if (!row) return null;
      const next = { ...row, ...clone(changes), id: row.id };
      t.set(row.id, next);
      return clone(next);
    },

    async replace(entity, id, record) {
      const t = table(entity);
      if (!t.has(String(id))) return null;
      const next = { ...clone(record), id: String(id) };
      t.set(String(id), next);
      return clone(next);
    },

    async remove(entity, id) {
      return table(entity).delete(String(id));
    },

    async count(entity, query) {
      return [...table(entity).values()].filter((r) => matchesQuery(r, query)).length;
    },

    dump(entity) {
      return [...table(entity).values()].map(clone);
    },

    entityNames() {
      return [...tables.keys()];
    },
  };

  // Seed synchronously so tests can inspect immediately.
  for (const [entity, rows] of Object.entries(seed || {})) {
    for (const r of rows) {
      const row = clone(r);
      if (!row.id) row.id = newId();
      row.id = String(row.id);
      table(entity).set(row.id, row);
    }
  }

  return store;
}
