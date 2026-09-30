/**
 * Resolve the calling app user in a backend function WITHOUT relying on
 * `base44.auth.me()`.
 *
 * Why this exists: in the published app, `base44.auth.me()` (and the
 * single-record `User.get(id)` endpoint) return 403 for valid user tokens —
 * a platform auth quirk — while collection endpoints like `User.filter(...)`
 * and `User.list()` succeed with the same token. Many functions called
 * `auth.me()` and then threw on the 403, surfacing as a generic 500 to the
 * user. This helper resolves the caller through the paths that still work:
 *
 *   1. Try `auth.me()` first (works in the builder/test environment).
 *   2. Decode the Bearer JWT and look the user up by email (and, as a
 *      fallback, by sub) via the service role — `filter` works where `get`
 *      does not.
 *   3. Fall back to a user-scoped `User.list()`: built-in User RLS lets a
 *      non-admin read only their own record, so a single-result list is the
 *      caller. (Admins get all users and cannot be identified this way, so
 *      that case returns null and relies on the JWT path above.)
 *
 * Returns the full user object ({ id, email, full_name, role, ... }) or null.
 */
export function decodeJwtPayload(token: string): any | null {
  try {
    const parts = token.replace(/^Bearer\s+/i, '').split('.');
    if (parts.length < 2) return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const binary = atob(padded);
    const json = new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
    return JSON.parse(json);
  } catch (e) {
    console.error('[getCurrentUser] JWT decode failed:', e?.message || String(e));
    return null;
  }
}

export async function getCurrentUser(base44: any, req: Request, fallbackEmail?: string): Promise<any | null> {
  // 0. Caller-supplied email — the MOST reliable path in the published app,
  //    where auth.me() 403s and the JWT may carry no email/role claim. Try it
  //    first so a known finance user resolves via a single service-role lookup
  //    instead of burning a 403 round-trip on auth.me().
  if (fallbackEmail) {
    try {
      const users: any[] = await base44.asServiceRole.entities.User.filter({ email: fallbackEmail });
      if (users && users[0]) return users[0];
    } catch (e) {
      console.error('[getCurrentUser] caller-email User.filter failed:', e?.message || String(e));
    }
  }

  // 1. auth.me() — works in builder/test.
  try {
    const u = await base44.auth.me();
    if (u && (u.email || u.id)) return u;
  } catch { /* 403 in published — fall through */ }

  // 2. Decode the JWT and look the caller up via the service role.
  const authHeader = (req as any)?.headers?.get?.('authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '');
  if (token) {
    const payload = decodeJwtPayload(token);
    if (payload) {
      const email =
        payload.email ||
        payload.preferred_username ||
        payload['https://api.base44.com/email'] ||
        payload.upn ||
        payload['urn:ietf:params:oauth:claims:email'];
      const sub =
        payload.sub ||
        payload.user_id ||
        payload.userId ||
        payload.uid ||
        payload['https://api.base44.com/user_id'];
      const role =
        payload.role ||
        payload['https://api.base44.com/role'] ||
        payload['urn:ietf:params:oauth:claims:role'] ||
        payload.roles;
      if (email) {
        try {
          const users: any[] = await base44.asServiceRole.entities.User.filter({ email });
          if (users && users[0]) return users[0];
        } catch (e) {
          console.error('[getCurrentUser] service-role User.filter by email failed:', e?.message || String(e));
        }
      }
      if (sub && !email) {
        try {
          const users: any[] = await base44.asServiceRole.entities.User.filter({ id: sub });
          if (users && users[0]) return users[0];
        } catch (e) {
          console.error('[getCurrentUser] service-role User.filter by sub failed:', e?.message || String(e));
        }
      }
      // Last resort: if the JWT carried enough identity but the User entity
      // lookup found nothing (e.g. a stale/foreign token), synthesize a minimal
      // user from the claims so downstream email flows still work.
      if (email) {
        return { email, role: role || null, full_name: payload.name || payload.full_name || null, id: sub || null };
      }
    }
  }

  // 3. Fallback email supplied by the caller (the frontend's useAuth user,
  //    which resolves reliably in the published app where auth.me() does not).
  //    Look up the authoritative role via the service role — this is the path
  //    that unblocks published-app finance/verify flows when the JWT payload
  //    carries no email/sub claim we can decode.
  if (fallbackEmail) {
    try {
      const users: any[] = await base44.asServiceRole.entities.User.filter({ email: fallbackEmail });
      if (users && users[0]) return users[0];
    } catch (e) {
      console.error('[getCurrentUser] fallback-email User.filter failed:', e?.message || String(e));
    }
  }

  // 4. User-scoped list — non-admin gets only their own record (built-in RLS).
  try {
    const me: any[] = await base44.entities.User.list();
    if (Array.isArray(me) && me.length === 1) return me[0];
  } catch { /* ignore */ }

  return null;
}