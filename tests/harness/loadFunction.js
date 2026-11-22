// loadFunction(name, env): import base44/functions/<name>/entry.ts fresh, capture
// its handler (Deno.serve(...) at module load, or `export default`), and return
// a caller that builds a Request the way the Base44 platform would.

import path from 'node:path';
import { vi } from 'vitest';
import { activate, clearServedHandler, takeServedHandler } from './context.js';
import { REPO_ROOT } from './fakeBase44.js';

export const FUNCTIONS_DIR = path.join(REPO_ROOT, 'base44/functions');

/**
 * @param {string} name   folder name under base44/functions
 * @param {object} env    from createFakeBase44()
 * @param {{ fresh?: boolean }} [options]  fresh (default true): reset the module
 *        registry so module-level code (Deno.env reads, caches) re-runs against env.
 */
export async function loadFunction(name, env, { fresh = true } = {}) {
  if (!env) throw new Error('loadFunction(name, env): env is required (createFakeBase44())');
  await env.ready;
  activate(env);
  env._loaded = env._loaded || new Map();
  if (!fresh && env._loaded.has(name)) return env._loaded.get(name);
  if (fresh) vi.resetModules();
  clearServedHandler();
  const file = path.join(FUNCTIONS_DIR, name, 'entry.ts').replace(/\\/g, '/');
  const mod = await import(/* @vite-ignore */ file);
  const served = takeServedHandler();
  const handler = served || (typeof mod.default === 'function' ? mod.default : null);
  if (!handler) throw new Error(`loadFunction(${name}): module neither called Deno.serve nor exported a default function`);

  const fn = {
    name,
    style: served ? 'Deno.serve' : 'export default',
    handler,
    module: mod,
    /**
     * @param {any} [body]  JSON-serialised as the request body (omit for none)
     * @param {object} [o]
     * @param {object|null} [o.user]  caller (default env.user); null = anonymous
     * @param {boolean} [o.anonymous] shorthand for user: null
     * @param {Record<string,string>} [o.headers] extra/overriding headers
     *        (set Authorization yourself to send e.g. a shared secret)
     * @param {string} [o.method]     default POST
     * @param {string} [o.rawBody]    send this string instead of JSON.stringify(body)
     * @param {string} [o.url]
     * @param {boolean} [o.awaitBackground] wait for waitUntil() work (default true)
     */
    async call(body, o = {}) {
      activate(env);
      const user = o.anonymous ? null : (o.user !== undefined ? o.user : env.user);
      const headers = new Headers({ 'Base44-App-Id': env.appId, 'Content-Type': 'application/json' });
      if (user) headers.set('Authorization', `Bearer ${env.tokenFor(user)}`);
      for (const [k, v] of Object.entries(o.headers || {})) {
        if (v === null || v === undefined) headers.delete(k);
        else headers.set(k, v);
      }
      const method = (o.method || 'POST').toUpperCase();
      const init = { method, headers };
      if (method !== 'GET' && method !== 'HEAD') {
        if (o.rawBody !== undefined) init.body = o.rawBody;
        else if (body !== undefined) init.body = JSON.stringify(body);
      }
      const req = new Request(o.url || `https://fake-base44.test/functions/${name}`, init);
      let res;
      let threw = null;
      try {
        res = await handler(req);
      } catch (err) {
        // Deno turns an uncaught handler exception into a 500.
        threw = err;
        res = new Response(JSON.stringify({ error: String(err?.message || err) }), { status: 500 });
      }
      if (o.awaitBackground !== false) await env.flush();
      if (!(res instanceof Response)) {
        return { status: undefined, json: undefined, text: undefined, response: res, threw, invalidResponse: true };
      }
      const text = await res.text();
      let json;
      try { json = text ? JSON.parse(text) : undefined; } catch { json = undefined; }
      return { status: res.status, json, text, headers: res.headers, response: res, threw };
    },
  };

  env._loaded.set(name, fn);

  // functions.invoke(name) with handler 'real' dispatches here, keeping the caller's identity.
  env.realInvoker = async (target, payload, scope) => {
    const other = await loadFunction(target, env, { fresh: false });
    const caller = scope.userId ? { id: scope.userId } : null;
    return other.call(payload, { user: caller });
  };

  return fn;
}
