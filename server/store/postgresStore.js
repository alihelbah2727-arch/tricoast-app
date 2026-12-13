// PostgreSQL implementation of the entity store interface (see memoryStore.js).
//
// Storage: one table, <schema>.records(entity, id, seq, data jsonb, ...) created
// by server/db/migrations. `data` is the full record; `seq` is insertion order.
//
// Queries: compiled to SQL by sqlQuery.js when every part is translatable;
// otherwise the entity's rows are loaded and filtered / sorted with query.js
// (the reference implementation), so semantics never silently change. Set
// store.stats to see how often each path is taken.
//
// Differences from memoryStore that callers can see:
//   * dump() and entityNames() return Promises (the memory store's are sync);
//   * records come back with Postgres jsonb key order, and values that are not
//     JSON (undefined, Date, Map, ...) are stored as JSON would store them
//     (undefined fields dropped, Dates as ISO strings);
//   * entityNames() lists entities that have rows (memory also lists entities
//     that were only queried).

import pg from 'pg';
import { matchesQuery, sortRecords } from './query.js';
import { newId } from './memoryStore.js';
import { compileWhere, compileSort, Params } from './sqlQuery.js';
import { quoteIdent } from '../db/migrate.js';

const toInt = (v) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

// JSON round-trip, dropping undefined the way JSON.stringify does.
const toJson = (v) => JSON.stringify(v);

/**
 * @param {object} opts
 * @param {pg.Pool} [opts.pool]           existing pool (not closed by store.close())
 * @param {string} [opts.connectionString]
 * @param {string} [opts.schema]          default 'public'
 */
export function createPostgresStore({ pool, connectionString, schema = 'public' } = {}) {
  const ownPool = !pool;
  const db = pool || new pg.Pool({ connectionString, max: 10 });
  const T = `${quoteIdent(schema)}.records`;
  const stats = { sql: 0, fallback: 0 };

  const loadAll = async (entity) => {
    const { rows } = await db.query(`SELECT data FROM ${T} WHERE entity = $1 ORDER BY seq`, [entity]);
    return rows.map((r) => r.data);
  };

  const store = {
    kind: 'postgres',
    schema,
    pool: db,
    stats,

    async find(entity, { query, sort, limit, skip } = {}) {
      const p = new Params([entity]);
      const where = compileWhere(query, p);
      if (!where) {
        stats.fallback += 1;
        let rows = (await loadAll(entity)).filter((r) => matchesQuery(r, query));
        rows = sortRecords(rows, sort);
        if (skip) rows = rows.slice(skip);
        if (limit) rows = rows.slice(0, limit);
        return rows;
      }
      stats.sql += 1;
      let sql = `SELECT data FROM ${T} WHERE entity = $1 AND ${where.sql} ORDER BY ${compileSort(sort, p)}`;
      const lim = toInt(limit);
      const off = toInt(skip);
      if (lim) sql += ` LIMIT ${p.add(lim)}`;
      if (off) sql += ` OFFSET ${p.add(off)}`;
      const { rows } = await db.query(sql, p.values);
      return rows.map((r) => r.data);
    },

    async get(entity, id) {
      const { rows } = await db.query(`SELECT data FROM ${T} WHERE entity = $1 AND id = $2`, [entity, String(id)]);
      return rows[0]?.data ?? null;
    },

    async insert(entity, record) {
      const row = { ...record };
      if (!row.id) row.id = newId();
      row.id = String(row.id);
      // Same id again replaces the record in place (memoryStore Map.set semantics).
      const { rows } = await db.query(
        `INSERT INTO ${T} (entity, id, data) VALUES ($1, $2, $3::jsonb)
         ON CONFLICT (entity, id) DO UPDATE SET data = EXCLUDED.data
         RETURNING data`,
        [entity, row.id, toJson(row)],
      );
      return rows[0].data;
    },

    async patch(entity, id, changes) {
      const set = {};
      const unset = [];
      for (const [k, v] of Object.entries(changes || {})) {
        if (k === 'id') continue;
        if (v === undefined) unset.push(k); else set[k] = v;
      }
      const { rows } = await db.query(
        `UPDATE ${T} SET data = ((data || $3::jsonb) - $4::text[]) || jsonb_build_object('id', id)
         WHERE entity = $1 AND id = $2 RETURNING data`,
        [entity, String(id), toJson(set), unset],
      );
      return rows[0]?.data ?? null;
    },

    async replace(entity, id, record) {
      const { rows } = await db.query(
        `UPDATE ${T} SET data = $3::jsonb || jsonb_build_object('id', id)
         WHERE entity = $1 AND id = $2 RETURNING data`,
        [entity, String(id), toJson({ ...record })],
      );
      return rows[0]?.data ?? null;
    },

    async remove(entity, id) {
      const { rowCount } = await db.query(`DELETE FROM ${T} WHERE entity = $1 AND id = $2`, [entity, String(id)]);
      return rowCount > 0;
    },

    async count(entity, query) {
      const p = new Params([entity]);
      const where = compileWhere(query, p);
      if (!where) {
        stats.fallback += 1;
        return (await loadAll(entity)).filter((r) => matchesQuery(r, query)).length;
      }
      stats.sql += 1;
      const { rows } = await db.query(`SELECT count(*)::int AS n FROM ${T} WHERE entity = $1 AND ${where.sql}`, p.values);
      return rows[0].n;
    },

    async dump(entity) {
      return loadAll(entity);
    },

    async entityNames() {
      const { rows } = await db.query(`SELECT entity FROM ${T} GROUP BY entity ORDER BY min(seq)`);
      return rows.map((r) => r.entity);
    },

    /** Delete every record (tests, re-seeding). */
    async clear(entity) {
      if (entity) await db.query(`DELETE FROM ${T} WHERE entity = $1`, [entity]);
      else await db.query(`DELETE FROM ${T}`);
    },

    async close() {
      if (ownPool) await db.end();
    },
  };
  return store;
}
