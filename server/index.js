// Stage 1 local server: `npm run server`.
//
// Serves the Base44 REST API subset the front end uses on 127.0.0.1:8787 (PORT
// to change), backed by PostgreSQL (DATABASE_URL in repo/.env.local). See
// server/README.md.

import './runtime/register.mjs';
import pg from 'pg';
import { pathToFileURL } from 'node:url';
import { createLocalServer } from './app.js';
import { createPostgresStore } from './store/postgresStore.js';
import { createDevAuth } from './auth.js';
import { migrate } from './db/migrate.js';
import { getDatabaseUrl, describeDatabaseUrl, ensureLocalSecret, getConfigValue, readEnvLocal, UPLOADS_DIR } from './config.js';
import { startWorkflowRunner } from './workflows.js';
import { resolveDataSource, RESTART_CODE } from './dataSource.js';

// Function secrets for the local server: B44_SECRET_<NAME>=value in .env.local
// becomes secret <NAME> (Deno.env.get / base44:runtime secrets.get).
function functionSecrets() {
  const out = {};
  const all = { ...readEnvLocal(), ...process.env };
  for (const [k, v] of Object.entries(all)) if (k.startsWith('B44_SECRET_') && v) out[k.slice('B44_SECRET_'.length)] = v;
  return out;
}

export async function main() {
  const baseUrl = getDatabaseUrl();
  let url = baseUrl;
  if (!url) {
    console.error('[server] DATABASE_URL is not set. Add it to repo/.env.local (see server/README.md).');
    process.exit(1);
  }
  // Test data or the anonymised live copy (see server/dataSource.js).
  const dataSource = await resolveDataSource(baseUrl);
  url = dataSource.url;
  const schema = process.env.DB_SCHEMA || 'public';
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  try {
    await pool.query('SELECT 1');
  } catch (err) {
    console.error(`[server] Cannot reach Postgres at ${describeDatabaseUrl(url)}: ${err.message}. Start it with tools\\start-postgres.cmd.`);
    process.exit(1);
  }
  await migrate({ pool, schema });

  const auth = createDevAuth({
    password: ensureLocalSecret('DEV_LOGIN_PASSWORD', 12),
    secret: ensureLocalSecret('DEV_SESSION_SECRET', 32),
  });
  const port = Number(process.env.PORT || 8787);
  const host = '127.0.0.1';
  const store = createPostgresStore({ pool, schema });
  const app = createLocalServer({
    store,
    pool,
    schema,
    auth,
    dataSource: { status: dataSource.status, choose: dataSource.choose, restart: () => setTimeout(() => process.exit(RESTART_CODE), 300) },
    appId: 'local',
    publicBaseUrl: `http://${host}:${port}`,
    uploadsDir: UPLOADS_DIR,
    allowFakeTokens: getConfigValue('LOCAL_STRICT_AUTH') !== '1',
    allowAnonymousEntities: getConfigValue('LOCAL_ALLOW_ANON_ENTITIES') === '1',
    secrets: functionSecrets(),
    logRequests: getConfigValue('LOG_REQUESTS') !== '0',
    log: (line) => console.log(line),
  });
  await app.listen(port, host);
  console.log(`[server] Tri Coast OS local API on http://${host}:${port} (Postgres ${describeDatabaseUrl(url)}, schema ${schema}, data: ${dataSource.source})`);
  console.log('[server] Log in with any seeded user email and DEV_LOGIN_PASSWORD from repo/.env.local.');

  // Load the functions every page calls at startup in the background, so the
  // first login does not wait for their imports to be transpiled (~several s).
  for (const name of ['setReadOnlyMode', 'recordFirstSignIn', 'listAllUsers', 'getRepConfig', 'suggestAddresses', 'saveQuoteLineItems']) {
    if (app.runner.exists(name)) app.runner.load(name).catch((err) => console.log(`[functions] prewarm ${name} failed: ${err.message}`));
  }

  let workflows = null;
  if (getConfigValue('LOCAL_WORKFLOWS') === '1') {
    workflows = startWorkflowRunner({ app, log: (l) => console.log(l) });
  }

  const shutdown = async () => {
    workflows?.stop();
    await app.close().catch(() => {});
    await pool.end().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  return app;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().catch((err) => {
    console.error(`[server] ${err?.stack || err}`);
    process.exit(1);
  });
}
