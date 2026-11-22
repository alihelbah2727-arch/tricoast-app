// Isolated Postgres for tests: database `tricoast_test` (created on first use,
// same server/credentials as DATABASE_URL) and a fresh schema per call, dropped
// by cleanup(). Never touches tricoast_dev.
//
//   const db = await openTestDb();      // null when Postgres is not available
//   if (db) { db.pool; db.schema; await db.cleanup(); }

import pg from 'pg';
import { randomBytes } from 'node:crypto';
import { getDatabaseUrl, withDatabase } from '../../server/config.js';
import { migrate, quoteIdent } from '../../server/db/migrate.js';

export const TEST_DATABASE = 'tricoast_test';

let probe = null;
/** Resolves to the test database URL, or null when DATABASE_URL is unset / unreachable. */
export function testDatabaseUrl() {
  if (!probe) {
    probe = (async () => {
      const url = getDatabaseUrl();
      if (!url) return null;
      const admin = new pg.Client({ connectionString: url, connectionTimeoutMillis: 3000 });
      try {
        await admin.connect();
        const { rows } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [TEST_DATABASE]);
        if (!rows.length) {
          try {
            await admin.query(`CREATE DATABASE ${quoteIdent(TEST_DATABASE)}`);
          } catch (err) {
            if (err.code !== '42P04') throw err; // created concurrently by another test file
          }
        }
        return withDatabase(url, TEST_DATABASE);
      } catch {
        return null;
      } finally {
        await admin.end().catch(() => {});
      }
    })();
  }
  return probe;
}

export async function openTestDb(label = 't') {
  const url = await testDatabaseUrl();
  if (!url) return null;
  const pool = new pg.Pool({ connectionString: url, max: 5 });
  const schema = `${label}_${process.pid}_${randomBytes(4).toString('hex')}`.toLowerCase();
  await migrate({ pool, schema });
  return {
    url,
    pool,
    schema,
    async cleanup() {
      await pool.query(`DROP SCHEMA IF EXISTS ${quoteIdent(schema)} CASCADE`).catch(() => {});
      await pool.end().catch(() => {});
    },
  };
}
