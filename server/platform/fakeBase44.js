// "Fake Base44": an in-process stand-in for the Base44 backend SDK
// (npm:@base44/sdk createClientFromRequest) so the Deno functions under
// base44/functions can run under vitest.
//
// Call shapes mirror @base44/sdk 0.8.x (node_modules/@base44/sdk/dist/modules):
//   entities.X.list(sort, limit, skip, fields)   -> Record[]
//   entities.X.list({ sort, limit, cursor, fields, distinct }) -> { items, next_cursor, has_more }
//   entities.X.filter(query, sort, limit, skip, fields) -> Record[]
//   entities.X.filter(query, { ...page options })       -> { items, next_cursor, has_more }
//   entities.X.get(id) / create(data) / update(id, data) / delete(id)
//   entities.X.deleteMany(query)       -> { success, deleted }
//   entities.X.bulkCreate(rows)        -> Record[]
//   entities.X.bulkUpdate([{id,...}])  -> Record[]
//   entities.X.updateMany(query, ops)  -> { success, updated, has_more }
//   entities.X.count(query)            -> number
//   auth.me() / isAuthenticated() / updateMe(data) / updatePassword(...)
//   functions.invoke(name, payload)    -> axios-style { data, status, headers } (functions use a
//                                         non-intercepted axios client in the real SDK)
//   integrations.<Pkg>.<Endpoint>(data) -> endpoint result
//   asServiceRole.{entities, integrations, functions, connectors, agents}
//
// The data layer is a pluggable store (memoryStore.js documents the interface),
// so the same client can later run against Postgres.
//
// ASSUMPTIONS about the real platform (each one configurable):
//   * auth.me() with no session rejects with a 401 Base44Error (the SDK does a
//     GET /entities/User/me; anonymous gets 401). authMissing: 'null' makes it resolve null.
//   * get/update/delete of a missing id reject with a 404 Base44Error (missingGet: 'null' to resolve null).
//   * Server-managed fields (id, created_date, updated_date, created_by, created_by_id)
//     are set by the server; client-supplied values for them are ignored.
//   * Unknown entity names reject with 404 (strictEntities: false to allow anything).
//   * Array-form list/filter has no implicit row cap unless defaultLimit is set.
//   * Entity access rules (RLS) are NOT enforced for user-scope calls; every call is
//     logged with its role ('user' | 'anonymous' | 'service') so tests can assert on it.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMemoryStore, newId } from '../store/memoryStore.js';
import { applyUpdate, project, matchesQuery, sortRecords } from '../store/query.js';
import { createFetchStub } from './fetchStub.js';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export class Base44Error extends Error {
  constructor(message, status, code, data) {
    super(message);
    this.name = 'Base44Error';
    this.status = status;
    this.code = code;
    this.data = data;
    this.response = { status, data: data ?? { detail: message } };
  }
}

const SERVER_FIELDS = ['id', 'created_date', 'updated_date', 'created_by', 'created_by_id'];
const stripServerFields = (data) => {
  const out = { ...(data || {}) };
  for (const f of SERVER_FIELDS) delete out[f];
  return out;
};

let declaredEntities = null;
function getDeclaredEntities() {
  if (!declaredEntities) {
    const dir = path.join(REPO_ROOT, 'base44/entities');
    declaredEntities = new Set(
      fs.readdirSync(dir).filter((f) => f.endsWith('.jsonc')).map((f) => f.replace(/\.jsonc$/, '')),
    );
    declaredEntities.add('User');
  }
  return declaredEntities;
}

function stripOperators(query, ops) {
  if (!query || typeof query !== 'object') return query;
  const out = {};
  for (const [k, v] of Object.entries(query)) {
    if (k === '$and' || k === '$or' || k === '$nor') {
      out[k] = v.map((q) => stripOperators(q, ops));
    } else if (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).some((op) => ops.has(op))) {
      const kept = Object.fromEntries(Object.entries(v).filter(([op]) => !ops.has(op)));
      if (Object.keys(kept).length) out[k] = kept;
    } else {
      out[k] = v;
    }
  }
  return out;
}

const USER_TOKEN_PREFIX = 'fake-user-token:';

// Default results for Core integrations when a test has not configured one.
const INTEGRATION_DEFAULTS = {
  SendEmail: () => ({ success: true }),
  InvokeLLM: () => '',
  UploadFile: (args) => ({ file_url: `https://fake-files.test/${newId()}/${args?.file?.name || 'file'}` }),
  UploadPublicFile: (args) => ({ file_url: `https://fake-files.test/${newId()}/${args?.file?.name || 'file'}` }),
  UploadPrivateFile: () => ({ file_uri: `private://fake/${newId()}` }),
  CreateFileSignedUrl: (args) => ({ signed_url: `https://fake-files.test/signed/${encodeURIComponent(args?.file_uri || '')}` }),
  ExtractDataFromUploadedFile: () => ({ status: 'success', output: null }),
  GenerateImage: () => ({ url: 'https://fake-files.test/image.png' }),
  SendSMS: () => ({ success: true }),
};

const INTERNAL_PROPS = new Set(['then', 'toJSON', 'constructor', 'asymmetricMatch', 'nodeType', '$$typeof']);

// Accessing something the fake does not implement fails loudly with the path,
// instead of a vague "cannot read properties of undefined" deep in a function.
function guarded(obj, label) {
  return new Proxy(obj, {
    get(target, prop, receiver) {
      if (typeof prop === 'symbol' || prop in target || INTERNAL_PROPS.has(prop) || prop.startsWith('_')) {
        return Reflect.get(target, prop, receiver);
      }
      throw new Error(`fakeBase44: ${label}.${String(prop)} is not implemented by the harness`);
    },
  });
}

// ---- aggregate() in JS: groupBy / dateBucket / count / sum / avg / min / max /
// countDistinct / having / sort / limit, as documented in the SDK 0.8.63 types.
const listOf = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
function bucketDate(value, unit) {
  if (value == null) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const iso = d.toISOString();
  if (unit === 'year') return iso.slice(0, 4);
  if (unit === 'month') return iso.slice(0, 7);
  if (unit === 'week') {
    const day = (d.getUTCDay() + 6) % 7; // Monday-based week
    const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day));
    return monday.toISOString().slice(0, 10);
  }
  return iso.slice(0, 10);
}
export function aggregateRows(records, spec = {}) {
  const groupBy = listOf(spec.groupBy);
  const bucket = spec.dateBucket;
  const groups = new Map();
  for (const r of records) {
    const keyObj = {};
    for (const g of groupBy) keyObj[g] = r[g] ?? null;
    if (bucket?.field) keyObj[bucket.field] = bucketDate(r[bucket.field], bucket.unit);
    const k = JSON.stringify(keyObj);
    if (!groups.has(k)) groups.set(k, { keyObj, rows: [] });
    groups.get(k).rows.push(r);
  }
  if (!groupBy.length && !bucket && !groups.size) groups.set('{}', { keyObj: {}, rows: [] });
  const nums = (rows, f) => rows.map((x) => x[f]).filter((v) => typeof v === 'number' && Number.isFinite(v));
  let out = [...groups.values()].map(({ keyObj, rows }) => {
    const row = { ...keyObj };
    if (spec.count !== false) row.count = rows.length;
    for (const f of listOf(spec.sum)) row[`sum_${f}`] = nums(rows, f).reduce((a, b) => a + b, 0);
    for (const f of listOf(spec.avg)) { const n = nums(rows, f); row[`avg_${f}`] = n.length ? n.reduce((a, b) => a + b, 0) / n.length : null; }
    for (const f of listOf(spec.min)) { const n = nums(rows, f); row[`min_${f}`] = n.length ? Math.min(...n) : null; }
    for (const f of listOf(spec.max)) { const n = nums(rows, f); row[`max_${f}`] = n.length ? Math.max(...n) : null; }
    if (spec.countDistinct) {
      row[`count_distinct_${spec.countDistinct}`] = new Set(rows.map((x) => JSON.stringify(x[spec.countDistinct] ?? null))).size;
    }
    return row;
  });
  if (spec.having) out = out.filter((row) => matchesQuery(row, spec.having));
  if (spec.sort) out = sortRecords(out, spec.sort);
  const limit = Math.min(Number(spec.limit) || 1000, 1000);
  return { rows: out.slice(0, limit), truncated: out.length > limit };
}

/**
 * @param {object} [opts]
 * @param {object|null} [opts.user]      The logged-in user for env.client / default loadFunction calls.
 *                                       Needs at least { email, role }; id is generated if absent.
 * @param {object[]} [opts.users]        Extra User records.
 * @param {Record<string, object[]>} [opts.data]  Seed records per entity.
 * @param {Record<string, string>} [opts.secrets] Backed into both Deno.env.get and base44:runtime secrets.get.
 * @param {Record<string, string>} [opts.env]     Extra env vars (Deno.env.get) that are not secrets.
 * @param {object} [opts.store]          A store implementing the memoryStore interface.
 * @param {'throw'|'null'} [opts.authMissing]
 * @param {'throw'|'null'} [opts.missingGet]
 * @param {boolean} [opts.strictEntities]
 * @param {number} [opts.defaultLimit]
 * @param {() => Date} [opts.now]
 * @param {Record<string, Function|any>} [opts.integrations]  'SendEmail' or 'Core.SendEmail' -> fn(args, ctx) or value
 * @param {Record<string, Function|'real'>} [opts.functions]   name -> fn(payload, ctx) returning data, or 'real'
 * @param {Record<string, object>} [opts.connectors]           type -> { accessToken, ... }
 * @param {{ ignoreOperators?: string[] }} [opts.quirks]  simulate suspected platform quirks
 * @param {{ match: string|RegExp|Function, respond: Function|object }[]} [opts.fetch]  network responders
 *
 * Options used by the Stage 1 local server (server/index.js); tests rarely need them:
 * @param {number} [opts.maxLog]           keep only the newest N call-log entries (default: unlimited)
 * @param {(token: string) => (string|null)} [opts.resolveToken]
 *        map a bearer token that is not a fake-user-token to a User id (null = no user); synchronous
 * @param {boolean} [opts.allowFakeTokens] accept 'fake-user-token:<id>' bearer tokens (default true)
 * @param {Function|'real'} [opts.defaultFunctionHandler]  used for functions.invoke(name) with no
 *        entry in opts.functions (default: resolve {} as before)
 * @param {(entity: string) => object|null} [opts.entityDefaults]  schema defaults applied on create
 */
export function createFakeBase44(opts = {}) {
  const now = opts.now || (() => new Date());
  const nowIso = () => now().toISOString();
  const appId = opts.appId || 'fake-app-id';
  const authMissing = opts.authMissing || 'throw';
  const missingGet = opts.missingGet || 'throw';
  const strictEntities = opts.strictEntities !== false;
  // Simulate platform quirks the code base claims exist, e.g.
  // { ignoreOperators: ['$in'] }: conditions using those operators are dropped
  // before the store sees the query (so they match every record).
  const ignoredOps = new Set(opts.quirks?.ignoreOperators || []);
  const applyQuirks = (query) => (ignoredOps.size ? stripOperators(query, ignoredOps) : query);

  // ---- seed (users go into the User entity like on the real platform) ----
  const withMeta = (r) => ({
    created_date: nowIso(),
    updated_date: nowIso(),
    ...r,
    id: r.id ? String(r.id) : newId(),
  });
  const seed = {};
  for (const [entity, rows] of Object.entries(opts.data || {})) seed[entity] = rows.map(withMeta);
  const seedUsers = [...(opts.users || [])];
  let primaryUser = null;
  if (opts.user) {
    primaryUser = withMeta(opts.user);
    seedUsers.unshift(primaryUser);
  }
  if (seedUsers.length) {
    seed.User = [...(seed.User || []), ...seedUsers.map((u) => (u === primaryUser ? u : withMeta(u)))];
  }

  const store = opts.store || createMemoryStore(seed);
  const ready = opts.store
    ? Promise.all(Object.entries(seed).flatMap(([e, rows]) => rows.map((r) => store.insert(e, r))))
    : Promise.resolve();

  const log = [];
  let seq = 0;
  const maxLog = opts.maxLog || Infinity;
  const record = (entry) => {
    const e = { seq: ++seq, at: nowIso(), ...entry };
    log.push(e);
    if (log.length > maxLog) log.splice(0, log.length - maxLog);
    return e;
  };

  const secrets = { ...(opts.secrets || {}) };
  const envVars = { BASE44_APP_ID: appId, ...(opts.env || {}) };
  const integrationHandlers = { ...(opts.integrations || {}) };
  const functionHandlers = { ...(opts.functions || {}) };
  const connectorConfigs = { ...(opts.connectors || {}) };
  const background = [];

  const env = {
    appId,
    store,
    log,
    secrets,
    envVars,
    ready,
    background,
    fetch: null, // set below
    /** Set by loadFunction so functions.invoke(name) can dispatch to the real function. */
    realInvoker: null,
    get user() { return primaryUser; },
  };
  env.fetch = createFetchStub({ record, responders: opts.fetch });

  // ---------------------------------------------------------------- entities
  function entityHandler(entity, scope) {
    const { role, userId } = scope;
    const known = () => {
      if (strictEntities && !getDeclaredEntities().has(entity)) {
        throw new Base44Error(`Entity schema ${entity} not found`, 404);
      }
    };
    const actor = async () => (userId ? store.get('User', userId) : null);
    const logCall = (op, args, result) => record({ type: 'entity', op, entity, role, userId: userId || null, args, result });
    const notFound = (id) => new Base44Error(`Entity ${entity} with ID ${id} not found`, 404);

    // ---- access rules (opts.rls, see server/rls.js). Off unless given; the service role bypasses them.
    const rulesOn = Boolean(opts.rls) && role !== 'service';
    const ruleFor = async (op) => (rulesOn ? opts.rls(entity, op, await actor()) : true);
    const NOTHING = { id: { $in: [] } };
    /** The caller's query narrowed to the records the rule for `op` lets them touch. */
    const scoped = async (query, op = 'read') => {
      const r = await ruleFor(op);
      if (r === true) return query;
      const limit = r === false ? NOTHING : r;
      return query && Object.keys(query).length ? { $and: [query, limit] } : limit;
    };
    const allowed = async (op, row) => {
      const r = await ruleFor(op);
      return r === true ? true : r === false ? false : matchesQuery(row || {}, r);
    };
    const refuse = (op) => new Base44Error(`Permission denied: you are not allowed to ${op} this ${entity} record`, 403);
    const guardNew = async (data) => {
      if (!rulesOn) return;
      const me = await actor();
      if (!(await allowed('create', { ...data, created_by: me?.email ?? null, created_by_id: me?.id ?? null }))) throw refuse('create');
    };
    const guardExisting = async (op, id) => {
      if (!rulesOn) return;
      const row = await store.get(entity, id);
      if (row && !(await allowed(op, row))) throw refuse(op);
    };

    const readArray = async (rawQuery, sort, limit, skip, fields) => {
      const query = await scoped(applyQuirks(rawQuery));
      const rows = await store.find(entity, { query, sort: sort || '-created_date', limit: limit || opts.defaultLimit, skip });
      return fields ? rows.map((r) => project(r, fields)) : rows;
    };
    const readPage = async (options, rawQuery) => {
      const query = await scoped(applyQuirks(rawQuery));
      const limit = options.limit || 100;
      const offset = options.cursor ? Number(options.cursor) : 0;
      if ('distinct' in options) {
        const all = await store.find(entity, { query });
        const values = [...new Set(all.map((r) => r[options.distinct]).filter((v) => v !== undefined))].sort();
        const items = values.slice(offset, offset + limit);
        const more = offset + limit < values.length;
        return { items, next_cursor: more ? String(offset + limit) : null, has_more: more };
      }
      const all = await store.find(entity, { query, sort: options.sort || '-created_date' });
      const slice = all.slice(offset, offset + limit).map((r) => (options.fields ? project(r, options.fields) : r));
      const more = offset + limit < all.length;
      return { items: slice, next_cursor: more ? String(offset + limit) : null, has_more: more };
    };
    const isPage = (v) => typeof v === 'object' && v !== null;

    const doCreate = async (data) => {
      const me = await actor();
      const defaults = opts.entityDefaults ? opts.entityDefaults(entity) : null;
      const row = {
        ...(defaults ? structuredClone(defaults) : {}),
        ...stripServerFields(data),
        id: newId(),
        created_date: nowIso(),
        updated_date: nowIso(),
        created_by: me?.email ?? null,
        created_by_id: me?.id ?? null,
      };
      return store.insert(entity, row);
    };
    const doUpdate = async (id, data) => {
      const updated = await store.patch(entity, id, { ...stripServerFields(data), updated_date: nowIso() });
      if (!updated && missingGet === 'throw') throw notFound(id);
      return updated;
    };

    return {
      async list(...args) {
        known();
        const [sort, limit, skip, fields] = args;
        const result = isPage(sort) ? await readPage(sort) : await readArray(undefined, sort, limit, skip, fields);
        logCall('list', args, result);
        return result;
      },
      async filter(query, ...args) {
        known();
        const [sort, limit, skip, fields] = args;
        const result = isPage(sort) ? await readPage(sort, query) : await readArray(query, sort, limit, skip, fields);
        logCall('filter', [query, ...args], result);
        return result;
      },
      async get(id) {
        known();
        let row = await store.get(entity, id);
        // a record the caller may not read is answered as if it did not exist
        if (row && !(await allowed('read', row))) row = null;
        logCall('get', [id], row);
        if (!row && missingGet === 'throw') throw notFound(id);
        return row;
      },
      async create(data) {
        known();
        await guardNew(data);
        const row = await doCreate(data);
        logCall('create', [data], row);
        return row;
      },
      async update(id, data) {
        known();
        await guardExisting('update', id);
        const before = await store.get(entity, id);
        const row = await doUpdate(id, data);
        record({ type: 'entity', op: 'update', entity, role, userId: userId || null, args: [id, data], before, result: row });
        return row;
      },
      async delete(id) {
        known();
        await guardExisting('delete', id);
        const before = await store.get(entity, id);
        const ok = await store.remove(entity, id);
        record({ type: 'entity', op: 'delete', entity, role, userId: userId || null, args: [id], before, result: ok });
        if (!ok && missingGet === 'throw') throw notFound(id);
        return { success: ok };
      },
      async deleteMany(query) {
        known();
        const rows = await store.find(entity, { query: await scoped(applyQuirks(query), 'delete') });
        for (const r of rows) await store.remove(entity, r.id);
        const result = { success: true, deleted: rows.length };
        record({ type: 'entity', op: 'deleteMany', entity, role, userId: userId || null, args: [query], before: rows, result });
        return result;
      },
      async bulkCreate(rows) {
        known();
        const out = [];
        for (const r of rows || []) await guardNew(r);
        for (const r of rows || []) out.push(await doCreate(r));
        logCall('bulkCreate', [rows], out);
        return out;
      },
      async bulkUpdate(rows) {
        known();
        const out = [];
        for (const r of rows || []) {
          const { id, ...changes } = r;
          await guardExisting('update', id);
          out.push(await doUpdate(id, changes));
        }
        logCall('bulkUpdate', [rows], out);
        return out;
      },
      async updateMany(query, data) {
        known();
        const rows = await store.find(entity, { query: await scoped(applyQuirks(query), 'update') });
        for (const r of rows) {
          const next = applyUpdate(r, data);
          await store.patch(entity, r.id, { ...stripServerFields(next), updated_date: nowIso() });
        }
        const result = { success: true, updated: rows.length, has_more: false };
        record({ type: 'entity', op: 'updateMany', entity, role, userId: userId || null, args: [query, data], before: rows, result });
        return result;
      },
      async count(query) {
        known();
        const n = await store.count(entity, await scoped(applyQuirks(query)));
        logCall('count', [query], n);
        return n;
      },
      // aggregate(spec) -> { rows, truncated } (SDK 0.8.63 EntityAggregateSpec), computed in JS.
      async aggregate(spec = {}) {
        known();
        const rows = await store.find(entity, { query: await scoped(applyQuirks(spec.query)) });
        const result = aggregateRows(rows, spec);
        logCall('aggregate', [spec], result);
        return result;
      },
      // upsert(records, { key }) -> { created, updated, records }
      async upsert(rows, options = {}) {
        known();
        const keys = [].concat(options.key || []);
        if (!keys.length) throw new Base44Error('upsert needs a key', 400);
        const out = [];
        let created = 0;
        let updated = 0;
        for (const r of rows || []) {
          const match = Object.fromEntries(keys.map((k) => [k, r[k] ?? null]));
          const [existing] = await store.find(entity, { query: match, limit: 1 });
          if (existing) { await guardExisting('update', existing.id); out.push(await doUpdate(existing.id, r)); updated += 1; } else { await guardNew(r); out.push(await doCreate(r)); created += 1; }
        }
        const result = { created, updated, records: out };
        record({ type: 'entity', op: 'upsert', entity, role, userId: userId || null, args: [rows, options], result });
        return result;
      },
      subscribe() {
        return () => {};
      },
    };
  }

  const entitiesProxy = (scope) => new Proxy({}, {
    get(_t, name) {
      if (typeof name !== 'string' || name === 'then' || name.startsWith('_')) return undefined;
      return entityHandler(name, scope);
    },
  });

  // ------------------------------------------------------------ integrations
  const integrationsProxy = (scope) => new Proxy({}, {
    get(_t, pkg) {
      if (typeof pkg !== 'string' || pkg === 'then' || pkg.startsWith('_')) return undefined;
      return new Proxy({}, {
        get(_t2, endpoint) {
          if (typeof endpoint !== 'string' || endpoint === 'then' || endpoint.startsWith('_')) return undefined;
          return async (args) => {
            if (typeof args === 'string') {
              throw new Error(`Integration ${endpoint} must receive an object with named parameters, received: ${args}`);
            }
            const configured = integrationHandlers[`${pkg}.${endpoint}`] ?? integrationHandlers[endpoint];
            const entry = record({ type: 'integration', pkg, endpoint, role: scope.role, userId: scope.userId || null, args });
            let result;
            if (typeof configured === 'function') result = await configured(args, { env, scope });
            else if (configured !== undefined) result = structuredClone(configured);
            else if (INTEGRATION_DEFAULTS[endpoint]) result = INTEGRATION_DEFAULTS[endpoint](args);
            else result = {};
            entry.result = result;
            return result;
          };
        },
      });
    },
  });

  // --------------------------------------------------------------- functions
  const functionsModule = (scope) => guarded({
    async invoke(name, payload) {
      if (typeof payload === 'string') {
        throw new Error(`Function ${name} must receive an object with named parameters, received: ${payload}`);
      }
      const entry = record({ type: 'function', op: 'invoke', name, role: scope.role, userId: scope.userId || null, args: payload });
      const handler = functionHandlers[name] ?? opts.defaultFunctionHandler;
      let status = 200;
      let data = {};
      if (handler === 'real') {
        if (!env.realInvoker) throw new Error('fakeBase44: functions "real" dispatch needs loadFunction');
        const res = await env.realInvoker(name, payload, scope);
        status = res.status;
        data = res.json ?? res.text;
      } else if (typeof handler === 'function') {
        data = await handler(payload, { env, scope });
      } else if (handler !== undefined) {
        data = structuredClone(handler);
      }
      entry.result = { status, data };
      if (status >= 400) {
        throw new Base44Error(data?.error || `Request failed with status code ${status}`, status, undefined, data);
      }
      return { data, status, headers: {} };
    },
  }, 'functions');

  // -------------------------------------------------------------- connectors
  const connectorsModule = (scope) => guarded({
    async getConnection(type) {
      record({ type: 'connector', op: 'getConnection', connector: type, role: scope.role });
      return structuredClone(connectorConfigs[type] ?? { accessToken: `fake-${type}-token`, connectionConfig: {} });
    },
    async getCurrentAppUserConnection(connectorId) {
      record({ type: 'connector', op: 'getCurrentAppUserConnection', connector: connectorId, role: scope.role, userId: scope.userId || null });
      return structuredClone(connectorConfigs[connectorId] ?? { accessToken: `fake-${connectorId}-token`, connectionConfig: {} });
    },
  }, 'connectors');

  // ------------------------------------------------------------------ agents
  const conversations = new Map();
  const agentsModule = (scope) => guarded({
    async createConversation(data) {
      const conv = { id: newId(), messages: [], ...(data || {}) };
      conversations.set(conv.id, conv);
      record({ type: 'agent', op: 'createConversation', role: scope.role, args: data, result: conv });
      return structuredClone(conv);
    },
    async getConversation(id) {
      record({ type: 'agent', op: 'getConversation', role: scope.role, args: id });
      return structuredClone(conversations.get(id) || null);
    },
    async addMessage(conv, message) {
      const c = conversations.get(conv?.id || conv);
      if (c) c.messages.push(message);
      record({ type: 'agent', op: 'addMessage', role: scope.role, args: [conv?.id || conv, message] });
      return message;
    },
    async listConversations() {
      return [...conversations.values()].map((c) => structuredClone(c));
    },
  }, 'agents');

  // -------------------------------------------------------------------- auth
  const authModule = (scope) => guarded({
    async me() {
      const u = scope.userId ? await store.get('User', scope.userId) : null;
      record({ type: 'auth', op: 'me', role: scope.role, userId: scope.userId || null, result: u });
      if (!u) {
        if (authMissing === 'null') return null;
        throw new Base44Error(scope.badToken ? 'Invalid token' : 'You must be logged in to access this resource', 401);
      }
      return u;
    },
    async isAuthenticated() {
      return Boolean(scope.userId && (await store.get('User', scope.userId)));
    },
    async updateMe(data) {
      if (!scope.userId) throw new Base44Error('You must be logged in to access this resource', 401);
      const before = await store.get('User', scope.userId);
      const after = await store.patch('User', scope.userId, { ...stripServerFields(data), updated_date: nowIso() });
      record({ type: 'entity', op: 'update', entity: 'User', via: 'auth.updateMe', role: scope.role, userId: scope.userId, args: [scope.userId, data], before, result: after });
      return after;
    },
    async updatePassword(...args) {
      record({ type: 'auth', op: 'updatePassword', role: scope.role, userId: scope.userId || null, args: ['<redacted>'] });
      if (!scope.userId) throw new Base44Error('You must be logged in to access this resource', 401);
      return { success: true, args: args.length };
    },
    logout() {},
    redirectToLogin() {},
    setToken() {},
  }, 'auth');

  // ----------------------------------------------------------------- clients
  function buildClient({ userId = null, badToken = false } = {}) {
    const role = userId ? 'user' : 'anonymous';
    const userScope = { role, userId, badToken };
    const serviceScope = { role: 'service', userId, onBehalfOf: role };
    const asServiceRole = guarded({
      entities: entitiesProxy(serviceScope),
      integrations: integrationsProxy(serviceScope),
      functions: functionsModule(serviceScope),
      connectors: connectorsModule(serviceScope),
      agents: agentsModule(serviceScope),
    }, 'asServiceRole');
    return guarded({
      entities: entitiesProxy(userScope),
      integrations: integrationsProxy(userScope),
      functions: functionsModule(userScope),
      auth: authModule(userScope),
      agents: agentsModule(userScope),
      asServiceRole,
      appId,
    }, 'client');
  }

  env.clientFor = (user) => buildClient({ userId: user ? String(user.id) : null });
  env.client = buildClient({ userId: primaryUser?.id ?? null });
  env.anonymousClient = buildClient({});
  env.tokenFor = (user) => `${USER_TOKEN_PREFIX}${user.id}`;
  /** What createClientFromRequest does: map the Authorization header to a client. */
  env.clientFromRequest = (req) => {
    const header = req.headers.get('Authorization');
    if (header === null) return buildClient({});
    if (header === '' || !header.startsWith('Bearer ') || header.split(' ').length !== 2) {
      throw new Error('Invalid authorization header format. Expected "Bearer <token>"');
    }
    const token = header.split(' ')[1];
    if (opts.allowFakeTokens !== false && token.startsWith(USER_TOKEN_PREFIX)) {
      return buildClient({ userId: token.slice(USER_TOKEN_PREFIX.length) });
    }
    const resolved = opts.resolveToken ? opts.resolveToken(token) : null;
    if (resolved) return buildClient({ userId: String(resolved) });
    // A bearer token that is not a user session (e.g. a shared secret) gives no user.
    return buildClient({ badToken: true });
  };

  // ------------------------------------------------------- test-side helpers
  env.addUser = (u) => {
    const row = withMeta(u);
    if (store.kind === 'memory') {
      // memory store insert is effectively sync; keep the API simple for tests
      store.insert('User', row);
    } else {
      env.ready = Promise.all([env.ready, store.insert('User', row)]);
    }
    return row;
  };
  env.records = (entity) => store.dump(entity);
  env.calls = (pred = () => true) => log.filter(pred);
  env.writes = (entity) => log.filter((e) => e.type === 'entity'
    && ['create', 'update', 'delete', 'deleteMany', 'bulkCreate', 'bulkUpdate', 'updateMany'].includes(e.op)
    && (!entity || e.entity === entity));
  env.integrationCalls = (endpoint) => log.filter((e) => e.type === 'integration' && (!endpoint || e.endpoint === endpoint));
  env.functionCalls = (name) => log.filter((e) => e.type === 'function' && (!name || e.name === name));
  env.fetchCalls = (match) => env.fetch.calls(match);
  /** Every outbound email, whichever channel sent it, normalised to { via, to[], subject, body }. */
  env.emails = () => {
    const out = [];
    for (const e of log) {
      if (e.type === 'integration' && e.endpoint === 'SendEmail') {
        const to = Array.isArray(e.args?.to) ? e.args.to : [e.args?.to].filter(Boolean);
        out.push({ via: 'Core.SendEmail', role: e.role, to, subject: e.args?.subject, body: e.args?.body, raw: e.args });
      }
      if (e.type === 'fetch' && /api\.resend\.com\/emails/.test(e.url) && e.method === 'POST') {
        const b = e.json || {};
        const batch = Array.isArray(b) ? b : [b];
        for (const m of batch) {
          const to = Array.isArray(m.to) ? m.to : [m.to].filter(Boolean);
          out.push({ via: 'resend', to, cc: m.cc, subject: m.subject, body: m.html || m.text, raw: m });
        }
      }
      if (e.type === 'fetch' && /graph\.microsoft\.com\/.*sendMail/i.test(e.url)) {
        const m = e.json?.message || {};
        const to = (m.toRecipients || []).map((r) => r?.emailAddress?.address).filter(Boolean);
        out.push({ via: 'graph', to, subject: m.subject, body: m.body?.content, raw: e.json });
      }
    }
    return out;
  };
  env.onFetch = (match, respond) => env.fetch.on(match, respond);
  env.onInvoke = (name, handler) => { functionHandlers[name] = handler; };
  env.onIntegration = (name, handler) => { integrationHandlers[name] = handler; };
  env.setSecret = (k, v) => { secrets[k] = v; };
  env.waitUntil = (p) => {
    const tracked = Promise.resolve(p).catch((err) => record({ type: 'background-error', error: String(err?.message || err) }));
    background.push(tracked);
  };
  env.flush = async () => {
    while (background.length) await background.shift();
  };

  return env;
}
