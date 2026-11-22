import { createClient } from '@base44/sdk';
import { appParams } from '@/lib/app-params';
import { isReadOnly } from '@/lib/readOnlyModeState';
import { runEntityRead, stableArgsKey } from '@/lib/entityReadRetry';
import { installRequestMonitor } from '@/lib/requestMonitor';

const { appId, token, functionsVersion, appBaseUrl } = appParams;

// Expose the entity-traffic snapshot for on-site checks (`__tricoastRequests()`).
installRequestMonitor();

//Create a client with authentication required
const originalBase44 = createClient({
  appId,
  token,
  functionsVersion,
  serverUrl: '',
  requiresAuth: false,
  appBaseUrl,
});

// --- Read-Only Mode enforcement ---------------------------------------------
// When read-only mode is active, the SDK's entity write methods are wrapped
// to throw. Reads (list, filter, get, schema, subscribe) are passed through
// untouched. The flag is kept in sync by useReadOnlyMode() (polls the backend
// every 30s) — so it stays accurate without an extra round-trip per write.
const WRITE_METHODS = new Set([
  'create',
  'update',
  'delete',
  'bulkCreate',
  'bulkUpdate',
  'updateMany',
  'deleteMany',
]);

// Read methods that go through the shared read gateway (concurrency cap,
// in-flight dedupe, rate-limit retry with Retry-After + jitter, and traffic
// counting). Without this a read that hit the platform's per-minute traffic
// limit ("app entity traffic volume limit exceeded") failed, the query was left
// with no data, and the screen showed its empty state until a reload.
const READ_METHODS = new Set([
  'list',
  'filter',
  'get',
  'count',
  'aggregate',
  'distinct',
]);

const wrapEntity = (entity, entityName) =>
  new Proxy(entity, {
    get(target, method) {
      const val = target[method];
      if (typeof val !== 'function') return val;
      if (READ_METHODS.has(method)) {
        return function (...args) {
          // Same entity, same operation and same arguments → one request,
          // shared by every caller waiting on it.
          const argsKey = stableArgsKey(args);
          return runEntityRead({
            entity: entityName,
            operation: method,
            key: argsKey,
            read: () => val.apply(target, args),
          });
        };
      }
      if (WRITE_METHODS.has(method)) {
        return function (...args) {
          if (isReadOnly()) {
            return Promise.reject(
              new Error(
                'The system is in Read-Only Mode — create / update / delete actions are suspended. Contact an admin to disable.'
              )
            );
          }
          // Writes are never retried or deduped: repeating a write is not safe.
          return val.apply(target, args);
        };
      }
      return val.bind(target);
    },
  });

const wrappedEntities = new Proxy(originalBase44.entities, {
  get(target, entityName) {
    const e = target[entityName];
    if (!e || typeof e !== 'object') return e;
    return wrapEntity(e, entityName);
  },
});

export const base44 = new Proxy(originalBase44, {
  get(target, prop) {
    if (prop === 'entities') return wrappedEntities;
    return target[prop];
  },
});