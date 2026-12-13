// Idempotent migrations: `npm run db:migrate` (or migrate({ pool, schema }) from code).
//
// Each server/db/migrations/NNN_name.sql file runs once per schema, inside a
// transaction, with search_path set to that schema, and is recorded in
// <schema>.schema_migrations. Re-running skips applied files.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import pg from 'pg';
import { getDatabaseUrl, describeDatabaseUrl } from '../config.js';

const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

export const quoteIdent = (name) => {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error(`Unsafe SQL identifier: ${name}`);
  return `"${name}"`;
};

export function listMigrations() {
  return fs.readdirSync(MIGRATIONS_DIR).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
}

/** Apply pending migrations to `schema`. Returns the names applied this run. */
export async function migrate({ pool, schema = 'public' }) {
  const s = quoteIdent(schema);
  const client = await pool.connect();
  const applied = [];
  try {
    // Serialise concurrent migrators (e.g. two test files) on the same schema.
    await client.query('SELECT pg_advisory_lock(hashtext($1))', [`tricoast-migrate:${schema}`]);
    await client.query(`CREATE SCHEMA IF NOT EXISTS ${s}`);
    await client.query(`CREATE TABLE IF NOT EXISTS ${s}.schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
    const done = new Set((await client.query(`SELECT name FROM ${s}.schema_migrations`)).rows.map((r) => r.name));
    for (const file of listMigrations()) {
      if (done.has(file)) continue;
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(`SET LOCAL search_path TO ${s}, public`);
        await client.query(sql);
        await client.query(`INSERT INTO ${s}.schema_migrations (name) VALUES ($1)`, [file]);
        await client.query('COMMIT');
        applied.push(file);
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${file} failed: ${err.message}`);
      }
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock(hashtext($1))', [`tricoast-migrate:${schema}`]).catch(() => {});
    client.release();
  }
  return applied;
}

// CLI: node server/db/migrate.js
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const url = getDatabaseUrl();
  if (!url) {
    console.error('DATABASE_URL is not set (process env or repo/.env.local).');
    process.exit(1);
  }
  const schema = process.env.DB_SCHEMA || 'public';
  const pool = new pg.Pool({ connectionString: url });
  migrate({ pool, schema })
    .then((applied) => {
      console.log(`[db:migrate] ${describeDatabaseUrl(url)} schema ${schema}: ${applied.length ? `applied ${applied.join(', ')}` : 'up to date'}`);
    })
    .catch((err) => { console.error(`[db:migrate] ${err.message}`); process.exitCode = 1; })
    .finally(() => pool.end());
}
