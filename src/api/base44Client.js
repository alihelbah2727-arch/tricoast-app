import { createClient } from '@base44/sdk';
import { appParams } from '@/lib/app-params';
import { isReadOnly } from '@/lib/readOnlyModeState';

const { appId, token, functionsVersion, appBaseUrl } = appParams;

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

const wrapEntity = (entity) =>
  new Proxy(entity, {
    get(target, method) {
      const val = target[method];
      if (typeof val !== 'function') return val;
      if (WRITE_METHODS.has(method)) {
        return function (...args) {
          if (isReadOnly()) {
            return Promise.reject(
              new Error(
                'The system is in Read-Only Mode — create / update / delete actions are suspended. Contact an admin to disable.'
              )
            );
          }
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
    return wrapEntity(e);
  },
});

export const base44 = new Proxy(originalBase44, {
  get(target, prop) {
    if (prop === 'entities') return wrappedEntities;
    return target[prop];
  },
});