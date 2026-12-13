// `npm run dev:local`: start the local API (server/index.js) and, once it
// answers /health, the Vite dev server pointed at it:
//
//   VITE_BASE44_APP_ID=local
//   VITE_BASE44_APP_BASE_URL=http://127.0.0.1:8787   (the @base44/vite-plugin proxies /api/apps to it)
//
// Set only in these child processes' environments: no file is written, and
// `npm run dev` / `npm run build` / Base44 deploys are unaffected.
// Ctrl+C stops both.

import { spawn } from 'node:child_process';
import path from 'node:path';
import { REPO_ROOT } from './config.js';

const API_PORT = Number(process.env.PORT || 8787);
const API_URL = `http://127.0.0.1:${API_PORT}`;
const children = [];

function start(name, args, env) {
  const child = spawn(process.execPath, args, { cwd: REPO_ROOT, env: { ...process.env, ...env }, stdio: 'inherit' });
  child.on('exit', (code, signal) => {
    console.log(`[dev:local] ${name} exited (${signal || code})`);
    children.splice(children.indexOf(child), 1);
    // Exit code 75 from the API = "start me again" (the data source was switched).
    if (name === 'api' && code === 75 && !stopping) { start(name, args, env); return; }
    shutdown(code || 0);
  });
  children.push(child);
  return child;
}

let stopping = false;
function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const c of children) if (c.exitCode === null) c.kill();
  setTimeout(() => process.exit(code), 500);
}
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

async function waitForHealth(timeoutMs = 30000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      const r = await fetch(`${API_URL}/health`);
      if (r.ok) return true;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

// Access rules are enforced for the local app unless LOCAL_RLS=0 is set (see server/rls.js).
start('api', [path.join('server', 'index.js')], { PORT: String(API_PORT), LOCAL_RLS: process.env.LOCAL_RLS ?? '1' });
if (!(await waitForHealth())) {
  console.error(`[dev:local] API did not come up on ${API_URL}`);
  shutdown(1);
} else {
  const viteArgs = [path.join('node_modules', 'vite', 'bin', 'vite.js'), '--host', '127.0.0.1', '--port', process.env.VITE_PORT || '5173', '--strictPort'];
  start('vite', viteArgs, { VITE_BASE44_APP_ID: 'local', VITE_BASE44_APP_BASE_URL: API_URL });
}
