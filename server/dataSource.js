// Which local database the local app shows: the test data (DATABASE_URL's own
// database) or the anonymised copy of live (tricoast_livecopy, filled by
// test-lab/tools/live-copy.mjs). Both are on this PC only.
//
// The choice is kept in repo/data-source.local (git-ignored). Changing it
// restarts the API process (exit code 75; `npm run dev:local` starts it again),
// so one process only ever holds one database.

import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { REPO_ROOT, withDatabase } from './config.js';

export const LIVE_COPY_DB = 'tricoast_livecopy';
export const RESTART_CODE = 75;
const CHOICE_FILE = path.join(REPO_ROOT, 'data-source.local');
const STATUS_FILE = path.resolve(REPO_ROOT, '..', 'test-lab', 'results', 'live', 'live-copy-status.json');
const SOURCES = ['test', 'live-copy'];

export function chosenSource() {
  try { const s = fs.readFileSync(CHOICE_FILE, 'utf8').trim(); return SOURCES.includes(s) ? s : 'test'; } catch { return 'test'; }
}

/** How many records the copy holds (0 when the database is missing or empty). */
async function liveCopyRecords(baseUrl) {
  const pool = new pg.Pool({ connectionString: withDatabase(baseUrl, LIVE_COPY_DB), max: 1, connectionTimeoutMillis: 3000 });
  try { const r = await pool.query('SELECT count(*)::int AS n FROM public.records'); return r.rows[0].n; }
  catch { return 0; }
  finally { await pool.end().catch(() => {}); }
}

/** Picks the database for this run. Falls back to the test data when the copy is not there. */
export async function resolveDataSource(baseUrl) {
  let source = chosenSource();
  let copyRecords = await liveCopyRecords(baseUrl);
  if (source === 'live-copy' && !copyRecords) source = 'test';
  const url = source === 'live-copy' ? withDatabase(baseUrl, LIVE_COPY_DB) : baseUrl;
  return {
    source,
    url,
    async status() {
      copyRecords = await liveCopyRecords(baseUrl); // the copy can be loaded while this server runs
      let copy = null;
      try { const j = JSON.parse(fs.readFileSync(STATUS_FILE, 'utf8')); copy = { at: j.at || j.ranAt || j.finishedAt || null, cutoff: j.cutoff || null }; } catch { /* never run */ }
      return { source, liveCopyReady: copyRecords > 0, liveCopyRecords: copyRecords, liveCopy: copy };
    },
    /** Saves the choice. Returns true when the process must restart to apply it. */
    async choose(next) {
      copyRecords = await liveCopyRecords(baseUrl);
      if (!SOURCES.includes(next)) throw Object.assign(new Error('Unknown data source'), { status: 400 });
      if (next === 'live-copy' && !copyRecords) throw Object.assign(new Error('The live copy has not been loaded yet'), { status: 409 });
      fs.writeFileSync(CHOICE_FILE, next + '\n');
      return next !== source;
    },
  };
}
