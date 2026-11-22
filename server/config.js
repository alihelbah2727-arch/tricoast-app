// Local configuration for the Stage 1 server, the seed script and the tests.
//
// Values come from process.env first, then repo/.env.local (git-ignored). The
// file is parsed here (simple KEY=VALUE lines) so no dotenv dependency is
// needed. Secrets read from it (DATABASE_URL, DEV_LOGIN_PASSWORD,
// DEV_SESSION_SECRET) must never be printed or logged: use describeDatabaseUrl()
// when a connection has to be named in output.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ENV_LOCAL_PATH = path.join(REPO_ROOT, '.env.local');
export const UPLOADS_DIR = path.join(REPO_ROOT, '.local-uploads');

function parseEnvFile(text) {
  const out = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

export function readEnvLocal() {
  try {
    return parseEnvFile(fs.readFileSync(ENV_LOCAL_PATH, 'utf8'));
  } catch {
    return {};
  }
}

export function getConfigValue(key) {
  if (process.env[key] !== undefined && process.env[key] !== '') return process.env[key];
  return readEnvLocal()[key];
}

/**
 * Return the value of `key`, generating a random one and appending it to
 * .env.local when it is missing. The value is never printed.
 */
export function ensureLocalSecret(key, bytes = 18) {
  const existing = getConfigValue(key);
  if (existing) return existing;
  const value = crypto.randomBytes(bytes).toString('base64url');
  let text = '';
  try { text = fs.readFileSync(ENV_LOCAL_PATH, 'utf8'); } catch { /* new file */ }
  const sep = text && !text.endsWith('\n') ? '\n' : '';
  fs.writeFileSync(ENV_LOCAL_PATH, `${text}${sep}${key}=${value}\n`);
  return value;
}

export function getDatabaseUrl() {
  return getConfigValue('DATABASE_URL') || null;
}

/** Same server and credentials as DATABASE_URL, different database name. */
export function withDatabase(url, database) {
  const u = new URL(url);
  u.pathname = `/${database}`;
  return u.toString();
}

/** host:port/db, never the user or password. */
export function describeDatabaseUrl(url) {
  try {
    const u = new URL(url);
    return `${u.hostname}:${u.port || 5432}${u.pathname}`;
  } catch {
    return '<invalid DATABASE_URL>';
  }
}
