// dev_outbox: a record of everything the local server would have sent outside
// (emails, SMS, AI prompts, uploads, blocked HTTP requests, invites). Nothing
// recorded here was delivered anywhere.

import { quoteIdent } from './db/migrate.js';

// Make a payload JSON-safe: Blobs/Files become a description, long strings are cut.
export function sanitize(value, depth = 0) {
  if (value == null || typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'string') return value.length > 20000 ? `${value.slice(0, 20000)}…[${value.length} chars]` : value;
  if (typeof Blob !== 'undefined' && value instanceof Blob) {
    return { blob: true, name: value.name ?? null, type: value.type || null, size: value.size };
  }
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return { binary: true, bytes: value.byteLength };
  if (depth > 6) return '[deep]';
  if (Array.isArray(value)) return value.slice(0, 200).map((v) => sanitize(v, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = sanitize(v, depth + 1);
    return out;
  }
  return String(value);
}

export function createOutbox({ pool, schema = 'public', log = () => {} }) {
  const T = `${quoteIdent(schema)}.dev_outbox`;
  const memory = [];
  return {
    async record({ kind, name, actor = null, payload = null, result = null }) {
      const entry = { kind, name, actor, payload: sanitize(payload), result: sanitize(result) };
      if (!pool) {
        memory.push({ id: memory.length + 1, created_at: new Date().toISOString(), ...entry });
        return memory.length;
      }
      try {
        const { rows } = await pool.query(
          `INSERT INTO ${T} (kind, name, actor, payload, result) VALUES ($1, $2, $3, $4::jsonb, $5::jsonb) RETURNING id`,
          [entry.kind, entry.name, entry.actor, JSON.stringify(entry.payload), JSON.stringify(entry.result)],
        );
        return rows[0].id;
      } catch (err) {
        log(`[outbox] could not record ${kind} ${name}: ${err.message}`);
        return null;
      }
    },
    async list({ kind, limit = 100 } = {}) {
      if (!pool) return memory.filter((e) => !kind || e.kind === kind).slice(-limit).reverse();
      const { rows } = kind
        ? await pool.query(`SELECT * FROM ${T} WHERE kind = $1 ORDER BY id DESC LIMIT $2`, [kind, limit])
        : await pool.query(`SELECT * FROM ${T} ORDER BY id DESC LIMIT $1`, [limit]);
      return rows;
    },
  };
}
