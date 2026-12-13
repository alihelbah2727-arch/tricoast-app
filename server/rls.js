// Entity access control hook for the local server.
//
// TODO(RLS): enforce the `rls` rules declared in base44/entities/*.jsonc. Today
// every signed-in user can read and write every entity (the same as a Base44 app
// with no rules), so do NOT expose this server beyond 127.0.0.1. The planned
// shape: compile each entity's rls into (a) a query fragment ANDed into
// list/filter/count/aggregate and (b) a per-record predicate for get / update /
// delete, evaluated with the caller's User record; service-role calls from
// functions bypass it, as on the platform.

/**
 * @param {object} o
 * @param {object|null} o.user   the caller's User record (null = anonymous)
 * @param {string} o.entity
 * @param {string} o.method      HTTP method
 * @param {string} o.op          first path segment after the entity ('' | id | 'count' | 'bulk' ...)
 * @param {boolean} [o.allowAnonymous]
 * @returns {{ allow: boolean, status?: number, reason?: string }}
 */
export function authorizeEntityAccess({ user, entity, op, allowAnonymous }) {
  if (entity === 'User' && op === 'me') return { allow: true }; // auth.me answers 401 itself
  if (!user && !allowAnonymous) {
    return { allow: false, status: 401, reason: 'You must be logged in to access this resource' };
  }
  return { allow: true };
}

export function describeRlsStatus() {
  return 'TODO: entity access rules (base44/entities/*.jsonc "rls") are NOT enforced; any signed-in user can read/write every entity. Loopback only.';
}
