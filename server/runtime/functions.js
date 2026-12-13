// Runs the real backend functions (base44/functions/<name>/entry.ts) in the
// server process. Each module is imported once (module-level code runs once,
// like a warm Deno isolate) and its Deno.serve handler is captured through the
// Deno shim in server/platform/context.js. Calls build a Request the way the
// Base44 platform does (Base44-App-Id + the caller's Authorization header), so
// createClientFromRequest inside the function resolves the same caller.

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { clearServedHandler, takeServedHandler } from '../platform/context.js';
import { REPO_ROOT } from '../config.js';

export const FUNCTIONS_DIR = path.join(REPO_ROOT, 'base44/functions');
const NAME_RE = /^[A-Za-z0-9_-]{1,100}$/;

export function listFunctions() {
  return fs.readdirSync(FUNCTIONS_DIR).filter((n) => fs.existsSync(path.join(FUNCTIONS_DIR, n, 'entry.ts')));
}

/**
 * @param {object} o
 * @param {object} o.env           platform env (createFakeBase44)
 * @param {(userId: string) => string} o.tokenForUser  bearer token for nested calls
 * @param {string|(() => string)} [o.baseUrl]  this server's URL (Base44-Api-Url header, Request URL)
 */
export function createFunctionRunner({ env, tokenForUser, baseUrl = 'http://127.0.0.1:8787', log = () => {} }) {
  const loaded = new Map();
  let chain = Promise.resolve();

  function exists(name) {
    return NAME_RE.test(name) && fs.existsSync(path.join(FUNCTIONS_DIR, name, 'entry.ts'));
  }

  // Imports are serialised: the Deno.serve capture is a single global slot.
  function load(name) {
    if (loaded.has(name)) return loaded.get(name);
    const p = chain.then(async () => {
      clearServedHandler();
      const file = path.join(FUNCTIONS_DIR, name, 'entry.ts');
      // Under vitest the import goes through vite-node (test.alias does the
      // npm:/base44: mapping), which wants a plain path; in Node, a file URL.
      const spec = process.env.VITEST ? file.replace(/\\/g, '/') : pathToFileURL(file).href;
      const mod = await import(/* @vite-ignore */ spec);
      const served = takeServedHandler();
      const handler = served || (typeof mod.default === 'function' ? mod.default : null);
      if (!handler) throw new Error(`Function ${name} neither called Deno.serve nor exported a default handler`);
      return handler;
    });
    chain = p.catch(() => {});
    loaded.set(name, p);
    p.catch(() => loaded.delete(name));
    return p;
  }

  /**
   * @param {string} name
   * @param {object} req
   * @param {string|null} [req.authorization]   raw Authorization header value
   * @param {Buffer|string|null} [req.body]
   * @param {string} [req.contentType]
   * @param {string} [req.method]
   * @param {Record<string,string>} [req.headers]  extra headers to forward
   * @returns {Promise<Response>}
   */
  async function call(name, { authorization = null, body = null, contentType = 'application/json', method = 'POST', headers = {} } = {}) {
    if (!exists(name)) {
      return Response.json({ error: `Function ${name} not found` }, { status: 404 });
    }
    const handler = await load(name);
    const base = typeof baseUrl === 'function' ? baseUrl() : baseUrl;
    const h = new Headers();
    for (const [k, v] of Object.entries(headers)) if (v != null) h.set(k, v);
    h.set('Base44-App-Id', env.appId);
    h.set('Base44-Api-Url', base);
    if (contentType) h.set('Content-Type', contentType);
    if (authorization) h.set('Authorization', authorization);
    else h.delete('Authorization');
    const init = { method, headers: h };
    if (body != null && method !== 'GET' && method !== 'HEAD') init.body = body;
    const request = new Request(`${base}/functions/${name}`, init);
    const started = Date.now();
    let res;
    try {
      res = await handler(request);
    } catch (err) {
      log(`[functions] ${name} threw: ${err?.stack || err}`);
      res = Response.json({ error: String(err?.message || err) }, { status: 500 });
    }
    if (!(res instanceof Response)) {
      log(`[functions] ${name} returned a non-Response value`);
      res = Response.json({ error: `Function ${name} returned an invalid response` }, { status: 500 });
    }
    log(`[functions] ${name} -> ${res.status} (${Date.now() - started} ms)`);
    // waitUntil() work continues after the response, like on the platform.
    env.flush().catch((err) => log(`[functions] ${name} background error: ${err?.message || err}`));
    return res;
  }

  // functions.invoke() from inside a function: same runner, same caller.
  env.realInvoker = async (target, payload, scope) => {
    const authorization = scope.userId ? `Bearer ${tokenForUser(scope.userId)}` : null;
    const res = await call(target, { authorization, body: JSON.stringify(payload ?? {}) });
    const text = await res.text();
    let json;
    try { json = text ? JSON.parse(text) : undefined; } catch { json = undefined; }
    return { status: res.status, json, text };
  };

  return { call, exists, load, list: listFunctions };
}
