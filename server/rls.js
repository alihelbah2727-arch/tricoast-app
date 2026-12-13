// Entity access control for the local server.
//
// The `rls` rules declared in base44/entities/*.jsonc are enforced here when the
// server is started with rule enforcement on (LOCAL_RLS=1, which `npm run dev:local`
// sets). Each rule is turned into a query for the person asking:
//   - reads (list / filter / count / aggregate) only return records the rule lets them read
//   - get of a record they may not read answers "not found"
//   - create / update / delete of a record the rule does not cover is refused (403)
// Service-role calls from backend functions bypass the rules, as on the platform.
//
// This is a reading of the rule files, not Base44's own engine. Known unknowns:
//   - what the platform answers for a refused read (here: not found) or write (here: 403)
//   - entities with no `rls` block (User, ServiceLineItem, MaterialLineItem) are left open
//   - text is compared exactly, including upper and lower case
// The Test Lab does not switch this on, so its test results are unchanged.

import { loadEntitySchemas } from './schemas.js';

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

const NOBODY = Symbol('no user value');
const fill = (value, user) => {
  if (typeof value !== 'string' || !value.includes('{{')) return value;
  const whole = value.match(/^\{\{user\.(\w+)\}\}$/);
  if (!whole) return value.replace(/\{\{user\.(\w+)\}\}/g, (_, f) => (user?.[f] ?? ''));
  const v = user?.[whole[1]];
  return v === undefined || v === null || v === '' ? NOBODY : v;
};

/**
 * Turn one rule into what it means for this user:
 *   true  = everything allowed, false = nothing allowed, or a query that picks the allowed records.
 */
export function compileRule(rule, user) {
  if (rule === true || rule === undefined || rule === null) return true;
  if (rule === false) return false;
  if (typeof rule !== 'object') return false;
  const parts = [];
  for (const [key, value] of Object.entries(rule)) {
    if (key === '$or' || key === '$and') {
      const subs = (Array.isArray(value) ? value : []).map((r) => compileRule(r, user));
      if (key === '$or') {
        if (subs.some((s) => s === true)) continue;            // this part allows everything
        const qs = subs.filter((s) => s !== false);
        if (!qs.length) return false;
        parts.push(qs.length === 1 ? qs[0] : { $or: qs });
      } else {
        if (subs.some((s) => s === false)) return false;
        parts.push(...subs.filter((s) => s !== true));
      }
      continue;
    }
    if (key === 'user_condition') {
      const ok = Object.entries(value || {}).every(([f, want]) => {
        const have = user?.[f];
        if (want && typeof want === 'object') {
          if (Array.isArray(want.$in)) return want.$in.includes(have);
          if ('$exists' in want) return (have !== undefined && have !== null) === Boolean(want.$exists);
          return false;
        }
        return have === want;
      });
      if (!ok) return false;
      continue;
    }
    // a condition on the record: "data.field" is a field of the record, anything else a top-level column
    const field = key.startsWith('data.') ? key.slice(5) : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const out = {};
      for (const [op, arg] of Object.entries(value)) {
        if (op === '$in') out.$in = (Array.isArray(arg) ? arg : []).map((a) => fill(a, user)).filter((a) => a !== NOBODY);
        else out[op] = fill(arg, user);
      }
      if (Object.values(out).includes(NOBODY)) return false;
      parts.push({ [field]: out });
    } else {
      const v = fill(value, user);
      if (v === NOBODY) return false;                          // "{{user.email}}" with nobody signed in
      parts.push({ [field]: v });
    }
  }
  if (!parts.length) return true;
  return parts.length === 1 ? parts[0] : { $and: parts };
}

/** rules(entity, op, user) -> true | false | query, for op in read / create / update / delete. */
export function createRlsRules() {
  const schemas = loadEntitySchemas();
  return (entity, op, user) => {
    const rls = schemas.get(entity)?.rls;
    if (!rls || !(op in rls)) return true;                     // no rule declared: open, as before
    return compileRule(rls[op], user);
  };
}

export function describeRlsStatus(on) {
  return on
    ? 'ON: entity access rules (base44/entities/*.jsonc "rls") are enforced for signed-in users; backend functions using the service role bypass them. A reading of the rule files, not Base44\'s own engine.'
    : 'OFF: entity access rules are NOT enforced; any signed-in user can read/write every entity. Loopback only. Start with LOCAL_RLS=1 to enforce them.';
}
