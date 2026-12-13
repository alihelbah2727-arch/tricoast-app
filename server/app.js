// The Stage 1 local Base44 API: the subset of the Base44 REST API that
// @base44/sdk 0.8.63 (the front end) calls, backed by an entity store
// (Postgres in normal use) and the in-process platform in server/platform.
//
//   createLocalServer(options) -> { server, env, runner, outbox, listen(port, host), close() }
//
// Request flow: HTTP -> route -> env.clientFor(caller).entities / auth /
// integrations, or -> the real base44/functions/<name>/entry.ts handler. Both
// paths share one store, so a function's writes are what the next GET returns.

import http from 'node:http';
import fs from 'node:fs';
import { createFakeBase44, Base44Error } from './platform/fakeBase44.js';
import { activate } from './platform/context.js';
import { createFunctionRunner } from './runtime/functions.js';
import { createIntegrationHandlers, readUpload } from './integrations.js';
import { createOutbox } from './outbox.js';
import { entityDefaults } from './schemas.js';
import { authorizeEntityAccess, describeRlsStatus, createRlsRules } from './rls.js';
import { attachRealtime, notifyingStore } from './realtime.js';

const BIG_BODY = 256 * 1024;
let localWork = null; // { at, leads: {email: n}, quotes: {email: n} } for the local "view as" list
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const MAX_BODY = 50 * 1024 * 1024;

class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new HttpError(413, 'Request body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function parseJson(buf) {
  if (!buf || !buf.length) return undefined;
  try { return JSON.parse(buf.toString('utf8')); } catch { throw new HttpError(400, 'Invalid JSON body'); }
}

// multipart/form-data -> plain object (Files kept as File; JSON-looking strings parsed,
// since the SDK JSON.stringify's object values into form fields).
async function parseMultipart(buf, contentType) {
  const form = await new Request('http://local/', { method: 'POST', headers: { 'content-type': contentType }, body: buf }).formData();
  const out = {};
  for (const [k, v] of form.entries()) {
    if (typeof v === 'string' && /^[[{]/.test(v.trim())) {
      try { out[k] = JSON.parse(v); continue; } catch { /* keep string */ }
    }
    out[k] = v;
  }
  return out;
}

const num = (v) => (v === undefined || v === null || v === '' ? undefined : Number(v));

/**
 * @param {object} o
 * @param {object} o.store          entity store (postgresStore in normal use)
 * @param {import('pg').Pool} [o.pool]   for dev_outbox (omit: outbox kept in memory)
 * @param {string} [o.schema]       Postgres schema of the outbox table
 * @param {ReturnType<import('./auth.js').createDevAuth>} o.auth
 * @param {string} [o.appId]
 * @param {string} [o.publicBaseUrl]  absolute URL the browser and functions reach this server at
 * @param {string} [o.uploadsDir]
 * @param {boolean} [o.allowFakeTokens]
 * @param {boolean} [o.allowAnonymousEntities]
 * @param {Record<string,string>} [o.secrets]   function secrets (Deno.env / base44:runtime)
 * @param {(line: string) => void} [o.log]
 */
export function createLocalServer(o) {
  const log = o.log || (() => {});
  const appId = o.appId || 'local';
  let publicBaseUrl = o.publicBaseUrl || 'http://127.0.0.1:8787';
  const outbox = createOutbox({ pool: o.pool, schema: o.schema, log });
  const fileUrl = (id, name) => `${publicBaseUrl}/api/apps/${appId}/files/${id}/${encodeURIComponent(name)}`;

  // Every store write is pushed to realtime subscribers (entities.X.subscribe).
  let realtime = null;
  const store = notifyingStore(o.store, (entity, type, record) => {
    realtime?.broadcast(`entities:${appId}:${entity}`, { type, data: record, id: record?.id, timestamp: new Date().toISOString() });
  });

  const enforceRls = o.enforceRls ?? process.env.LOCAL_RLS === '1';
  const env = createFakeBase44({
    appId,
    store,
    maxLog: 200,
    resolveToken: (t) => o.auth.verify(t),
    allowFakeTokens: o.allowFakeTokens !== false,
    defaultFunctionHandler: 'real',
    entityDefaults,
    secrets: o.secrets || {},
    env: { BASE44_APP_ID: appId, ...(o.envVars || {}) },
    integrations: createIntegrationHandlers({ outbox, fileUrl, uploadsDir: o.uploadsDir }),
    // access rules: only when asked for (o.enforceRls, or LOCAL_RLS=1 as `npm run dev:local` sets); the Test Lab leaves them off
    rls: enforceRls ? createRlsRules() : null,
  });
  activate(env);
  installNetworkGuard(env, outbox, log);
  log(`[rls] ${describeRlsStatus(enforceRls)}`);

  const runner = createFunctionRunner({
    env,
    tokenForUser: (id) => o.auth.mint(id),
    baseUrl: () => publicBaseUrl,
    log,
  });

  // ---------------------------------------------------------------- caller
  async function callerOf(req) {
    const header = req.headers.authorization;
    const fakeReq = { headers: new Headers(header !== undefined ? { Authorization: header } : {}) };
    let client;
    try {
      client = env.clientFromRequest(fakeReq);
    } catch (err) {
      throw new HttpError(401, err.message);
    }
    let user = null;
    if (header) {
      try { user = await client.auth.me(); } catch { user = null; }
    }
    return { client, user, authorization: header || null };
  }

  // --------------------------------------------------------------- entities
  async function entityRoute(req, url, entity, rest, caller) {
    const method = req.method;
    const qp = url.searchParams;
    const op = rest[0] ?? '';
    // Signed-in check here; the per-record access rules are applied inside the entity operations (server/rls.js).
    const access = authorizeEntityAccess({ user: caller.user, entity, method, op, allowAnonymous: o.allowAnonymousEntities });
    if (!access.allow) throw new HttpError(access.status || 403, access.reason);

    if (entity === 'User' && op === 'me') {
      if (method === 'GET') return caller.client.auth.me();
      if (method === 'PUT' || method === 'PATCH') return caller.client.auth.updateMe(parseJson(await readBody(req)) || {});
    }
    const E = caller.client.entities[entity];
    const query = qp.has('q') ? JSON.parse(qp.get('q')) : undefined;

    if (method === 'GET' && rest.length === 0) {
      const args = [qp.get('sort') || undefined, num(qp.get('limit')), num(qp.get('skip')), qp.get('fields') || undefined];
      return query !== undefined ? E.filter(query, ...args) : E.list(...args);
    }
    if (method === 'GET' && op === 'v2' && rest[1] === 'list') {
      const options = { limit: num(qp.get('limit')) || 100 };
      if (qp.get('cursor')) options.cursor = qp.get('cursor');
      if (qp.has('distinct')) options.distinct = qp.get('distinct');
      if (qp.get('sort')) options.sort = qp.get('sort');
      if (qp.get('fields')) options.fields = qp.get('fields');
      return E.filter(query, options);
    }
    if (method === 'GET' && op === 'count') return { count: await E.count(query) };
    if (method === 'GET' && rest.length === 1) return E.get(decodeURIComponent(op));
    const body = await readBody(req);
    if (method === 'POST' && rest.length === 0) return E.create(parseJson(body) || {});
    if (method === 'POST' && op === 'bulk') return E.bulkCreate(parseJson(body) || []);
    if (method === 'PUT' && op === 'bulk') return E.bulkUpdate(parseJson(body) || []);
    if (method === 'PATCH' && op === 'update-many') {
      const { query: q, data } = parseJson(body) || {};
      return E.updateMany(q, data);
    }
    if (method === 'POST' && op === 'aggregate') return E.aggregate(parseJson(body) || {});
    if (method === 'POST' && op === 'upsert') {
      const { records, key } = parseJson(body) || {};
      return E.upsert(records, { key });
    }
    if (method === 'POST' && op === 'import') throw new HttpError(501, 'Entity import is not available on the local server');
    if ((method === 'PUT' || method === 'PATCH') && rest.length === 1) return E.update(decodeURIComponent(op), parseJson(body) || {});
    if (method === 'DELETE' && rest.length === 1) return E.delete(decodeURIComponent(op));
    if (method === 'DELETE' && rest.length === 0) return E.deleteMany(parseJson(body) || {});
    throw new HttpError(404, `No entity route for ${method} ${url.pathname}`);
  }

  // ------------------------------------------------------------ integrations
  async function integrationRoute(req, pkg, endpoint, caller) {
    const ct = req.headers['content-type'] || '';
    const body = await readBody(req);
    const args = ct.startsWith('multipart/form-data') ? await parseMultipart(body, ct) : (parseJson(body) || {});
    if (pkg !== 'Core') {
      const id = await outbox.record({ kind: 'integration', name: `${pkg}.${endpoint}`, actor: caller.user?.email || 'anonymous', payload: args });
      return { success: false, local_outbox_id: id, message: `Integration ${pkg}.${endpoint} is not available on the local server` };
    }
    return caller.client.integrations.Core[endpoint](args);
  }

  // -------------------------------------------------------------------- auth
  async function login(req) {
    const { email, password } = parseJson(await readBody(req)) || {};
    if (!email || !o.auth.checkPassword(password)) throw new HttpError(401, 'Invalid email or password');
    const users = await o.store.find('User', { query: { email: String(email).trim().toLowerCase() } });
    const user = users[0] || (await o.store.find('User', {})).find((u) => String(u.email || '').toLowerCase() === String(email).trim().toLowerCase());
    if (!user) throw new HttpError(401, 'Invalid email or password');
    await outbox.record({ kind: 'auth', name: 'login', actor: user.email, payload: { user_id: user.id } });
    return { access_token: o.auth.mint(user.id), user };
  }

  const safeRedirect = (target, fallbackPath = '/') => {
    try {
      const u = new URL(target);
      if ((u.protocol === 'http:' || u.protocol === 'https:') && LOOPBACK.has(u.hostname)) return u;
    } catch { /* fall through */ }
    return new URL(fallbackPath, 'http://127.0.0.1:5173');
  };

  // ------------------------------------------------------------------ router
  async function route(req, res, url) {
    const parts = url.pathname.split('/').filter(Boolean);
    const send = (status, value, headers = {}) => sendJson(res, status, value, headers);

    if (url.pathname === '/health') return send(200, { ok: true, appId, store: o.store.kind });
    if (url.pathname === '/login' || (parts[0] === 'api' && parts[1] === 'apps' && parts[2] === 'auth' && parts[3]?.includes('login'))) {
      const from = safeRedirect(url.searchParams.get('from_url') || '');
      return redirect(res, `${from.origin}/login`);
    }
    if (parts[0] === 'api' && parts[1] === 'apps' && parts[2] === 'auth' && parts[3] === 'logout') {
      return redirect(res, safeRedirect(url.searchParams.get('from_url') || '').toString());
    }
    // Local only: sign in as any staff member of the database in use, to see the app as they do.
    if (o.dataSource && parts[0] === 'api' && parts[1] === 'apps' && (parts[2] === 'local-users' || parts[2] === 'local-sign-in-as')) {
      const origin = req.headers.origin;
      if (origin) { let ok = false; try { ok = LOOPBACK.has(new URL(origin).hostname); } catch { /* not a url */ } if (!ok) throw new HttpError(403, 'Local use only'); }
      const users = await o.store.find('User', {});
      if (parts[2] === 'local-users' && req.method === 'GET') {
        // How much work each person has, so someone with a full screen can be picked (kept 60 s).
        if (!localWork || Date.now() - localWork.at > 60000) {
          const tally = (rows, key) => { const m = {}; for (const r of rows) { const e = String(r[key] || '').toLowerCase(); if (e) m[e] = (m[e] || 0) + 1; } return m; };
          const [leads, quotes] = await Promise.all([o.store.find('Lead', {}), o.store.find('Quote', {})]);
          localWork = { at: Date.now(), leads: tally(leads, 'assigned_to_email'), quotes: tally(quotes, 'sales_rep_email') };
        }
        const mail = (u) => String(u.email || '').toLowerCase();
        return send(200, users.filter((u) => u.role !== 'service').map((u) => ({ id: u.id, name: u.full_name || u.email, role: u.role || 'user', region: u.region || '', mine: Boolean(u._local_login), leads: localWork.leads[mail(u)] || 0, quotes: localWork.quotes[mail(u)] || 0 })));
      }
      if (parts[2] === 'local-sign-in-as' && req.method === 'POST') {
        const id = (parseJson(await readBody(req)) || {}).id;
        const user = users.find((u) => u.id === id);
        if (!user) throw new HttpError(404, 'No such user');
        return send(200, { access_token: o.auth.mint(user.id) });
      }
      throw new HttpError(405, 'Method not allowed');
    }
    // Local only: which database the app shows (test data or the anonymised live copy).
    if (o.dataSource && parts[0] === 'api' && parts[1] === 'apps' && parts[2] === 'local-data-source') {
      const origin = req.headers.origin;
      if (origin) { let ok = false; try { ok = LOOPBACK.has(new URL(origin).hostname); } catch { /* not a url */ } if (!ok) throw new HttpError(403, 'Local use only'); }
      if (req.method === 'GET') return send(200, await o.dataSource.status());
      if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
      const want = (parseJson(await readBody(req)) || {}).source;
      let restart;
      try { restart = await o.dataSource.choose(want); } catch (err) { throw new HttpError(err.status || 400, err.message); }
      send(200, { ...(await o.dataSource.status()), restarting: restart });
      if (restart) o.dataSource.restart?.();
      return undefined;
    }
    if (parts[0] === 'api' && parts[1] === 'app-logs') {
      if (req.method !== 'GET') await readBody(req);
      return send(200, req.method === 'GET' ? [] : {});
    }
    if (parts[0] !== 'api' || parts[1] !== 'apps' || parts.length < 3) {
      return send(404, { message: `Not found: ${url.pathname}` });
    }
    // /api/apps/public/prod/public-settings/by-id/:id
    if (parts[2] === 'public') {
      if (parts[4] === 'public-settings') {
        return send(200, { id: appId, public_settings: { requires_auth: true, local_dev_server: true, app_name: 'Tri Coast OS (local)' } });
      }
      return send(404, { message: `Not found: ${url.pathname}` });
    }

    const [, , , section, ...rest] = parts; // parts[2] is the app id: any value accepted
    if (section === 'files' && req.method === 'GET') {
      const hit = readUpload(rest[0] || '', decodeURIComponent(rest[1] || ''), o.uploadsDir);
      if (!hit) return send(404, { message: 'File not found' });
      res.writeHead(200, { 'Content-Type': hit.type, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'private, max-age=3600' });
      return fs.createReadStream(hit.file).pipe(res);
    }
    if (section === 'analytics') {
      await readBody(req);
      return send(200, {});
    }
    if (section === 'auth') {
      if (rest[0] === 'login' && req.method === 'POST') return send(200, await login(req));
      const payload = parseJson(await readBody(req).catch(() => Buffer.alloc(0))) || {};
      await outbox.record({ kind: 'auth', name: rest.join('/'), payload: { email: payload.email || null } });
      return send(400, { message: `Auth action "${rest.join('/')}" is not available on the local server. Log in with a seeded user and DEV_LOGIN_PASSWORD.` });
    }
    if ((section === 'users' && rest[0] === 'invite-user') || (section === 'runtime' && rest[1] === 'invite-user')) {
      const caller = await callerOf(req);
      const payload = parseJson(await readBody(req)) || {};
      const id = await outbox.record({ kind: 'invite', name: 'invite-user', actor: caller.user?.email || 'anonymous', payload });
      return send(200, { success: true, local_outbox_id: id });
    }

    const caller = await callerOf(req);
    if (section === 'entities' && rest.length >= 1) {
      const result = await entityRoute(req, url, rest[0], rest.slice(1), caller);
      return send(200, result ?? null);
    }
    if (section === 'functions' && rest.length === 1 && req.method === 'POST') {
      const body = await readBody(req);
      const fnRes = await runner.call(rest[0], {
        authorization: caller.authorization,
        body,
        contentType: req.headers['content-type'] || 'application/json',
      });
      const headers = {};
      fnRes.headers.forEach((v, k) => {
        if (!['content-length', 'content-encoding', 'transfer-encoding', 'connection'].includes(k)) headers[k] = v;
      });
      const buf = Buffer.from(await fnRes.arrayBuffer());
      res.writeHead(fnRes.status, { ...corsHeaders(req), ...headers, 'Content-Length': buf.length });
      return res.end(buf);
    }
    if (section === 'integration-endpoints' && req.method === 'POST') {
      if (rest[0] === 'Core' && rest.length === 2) return send(200, await integrationRoute(req, 'Core', rest[1], caller));
      if (rest[0] === 'installable' && rest.length === 4) return send(200, await integrationRoute(req, rest[1], rest[3], caller));
    }
    if (section === 'agents' || section === 'connectors' || section === 'actors' || section === 'payments') {
      if (req.method !== 'GET') await readBody(req);
      return send(501, { message: `${section} are not available on the local server` });
    }
    log(`[http] not implemented: ${req.method} ${url.pathname}`);
    return send(404, { message: `Not implemented on the local server: ${req.method} ${url.pathname}` });
  }

  function corsHeaders(req) {
    const origin = req.headers.origin;
    if (!origin) return {};
    try {
      if (LOOPBACK.has(new URL(origin).hostname)) {
        return {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Credentials': 'true',
          'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] || '*',
          'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
          Vary: 'Origin',
        };
      }
    } catch { /* no CORS */ }
    return {};
  }

  function sendJson(res, status, value, headers = {}) {
    const body = Buffer.from(JSON.stringify(value === undefined ? null : value));
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length, ...corsHeaders(res.req), ...headers });
    if (body.length <= BIG_BODY) { res.end(body); return; }
    // Large answers go out in pieces, waiting for the connection to drain between them.
    let at = 0;
    const pump = () => {
      while (at < body.length) {
        const ok = res.write(body.subarray(at, at + BIG_BODY));
        at += BIG_BODY;
        if (!ok) { res.once('drain', pump); return; }
      }
      res.end();
    };
    pump();
  }
  function redirect(res, location) {
    res.writeHead(302, { Location: location, 'Content-Length': 0 });
    res.end();
  }

  const server = http.createServer(async (req, res) => {
    const started = Date.now();
    const url = new URL(req.url, 'http://127.0.0.1');
    res.on('finish', () => {
      if (o.logRequests !== false) log(`[http] ${req.method} ${url.pathname} ${res.statusCode} ${Date.now() - started}ms`);
    });
    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders(req));
      return res.end();
    }
    try {
      await route(req, res, url);
    } catch (err) {
      const status = err instanceof HttpError || err instanceof Base44Error ? (err.status || 500)
        : (typeof err?.status === 'number' ? err.status : (/^fakeBase44 (query|updateMany)/.test(err?.message) ? 400 : 500));
      if (status >= 500) log(`[http] ${req.method} ${url.pathname} failed: ${err?.stack || err}`);
      if (!res.headersSent) sendJson(res, status, { message: err?.message || 'Internal error', detail: err?.message || 'Internal error' });
      else res.end();
    }
  });

  realtime = attachRealtime(server, {
    verifyToken: (t) => Boolean(o.auth.verify(t)) || (o.allowFakeTokens !== false && t.startsWith('fake-user-token:')),
    log,
  });

  return {
    server,
    env,
    realtime,
    runner,
    outbox,
    async listen(port = 8787, host = '127.0.0.1') {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => { server.off('error', reject); resolve(); });
      });
      const addr = server.address();
      if (!o.publicBaseUrl) publicBaseUrl = `http://${host}:${addr.port}`;
      return addr;
    },
    async close() {
      realtime.close();
      await new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

// Block all outbound HTTP except loopback. Every blocked attempt is recorded in
// dev_outbox and answered by the platform's fake responders (fetchStub.js), so
// code that "sends" an email through Resend, dials Vapi, etc. sees a success
// response and nothing leaves the machine.
export function installNetworkGuard(env, outbox, log = () => {}) {
  const stub = env.fetch;
  // activate(env) saved the real fetch before replacing it with the stub.
  const realOriginal = globalThis[Symbol.for('tricoast.fakeBase44.originals')]?.fetch;
  if (!realOriginal) throw new Error('installNetworkGuard: call activate(env) first');
  const guarded = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url;
    let host = '';
    try { host = new URL(url).hostname; } catch { /* relative or invalid */ }
    if (LOOPBACK.has(host)) return realOriginal(input, init);
    const method = (init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    let bodyPreview = null;
    if (typeof init.body === 'string') bodyPreview = init.body.slice(0, 4000);
    await outbox.record({ kind: 'fetch', name: `${method} ${host || url}`, payload: { url: String(url).slice(0, 2000), method, body: bodyPreview } });
    log(`[network] blocked ${method} ${host || url} (recorded in dev_outbox)`);
    return stub(input, init);
  };
  globalThis.fetch = guarded;
  return guarded;
}
