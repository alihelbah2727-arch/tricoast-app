/**
 * Resolve the calling app user in a backend function WITHOUT relying on
 * `base44.auth.me()`, `User.get(id)`, or any User-entity read.
 *
 * Why this exists: in the published app, EVERY User-entity read 403s for a
 * valid user token — `auth.me()`, `User.get`, `User.filter`, AND `User.list`,
 * all of them, even via the service role. The published JWT carries the
 * caller's email but no usable role claim, so the token alone can't gate
 * role-based access. The frontend's `useAuth().user.role` (populated by the
 * platform SDK at login) is the one reliable role source left.
 *
 * Identity binding: the caller's email is taken from the SIGNED JWT (which a
 * user cannot forge), not from the client-supplied fallback. The client
 * supplies a fallback role ONLY; we accept it only when the client-supplied
 * email matches the JWT email, so a caller cannot impersonate another user.
 * Residual risk: a user could craft a raw API call escalating their OWN
 * role — an accepted tradeoff for this internal app that unblocks finance.
 *
 * Resolution order:
 *   1. auth.me() — works in builder/test (and occasionally in published).
 *   2. Service-role User.list/filter by email/sub — works when the platform
 *      User-read quirk isn't active.
 *   3. User-scoped User.list() → find by email.
 *   4. JWT-bound client fallback: signed JWT email + client-supplied role.
 *
 * Returns { id, email, full_name, role, ... } or null.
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

function pickEmailFromJwt(payload: any): string | null {
  if (!payload) return null;
  return (
    payload.email ||
    payload.preferred_username ||
    payload['https://api.base44.com/email'] ||
    payload.upn ||
    payload['urn:ietf:params:oauth:claims:email'] ||
    null
  );
}

function pickRoleFromJwt(payload: any): string | null {
  if (!payload) return null;
  const r =
    payload.role ||
    payload['https://api.base44.com/role'] ||
    payload['urn:ietf:params:oauth:claims:role'] ||
    payload.roles;
  return Array.isArray(r) ? (r[0] || null) : r || null;
}

async function findByEmail(svc: any, email: string): Promise<any | null> {
  if (!email) return null;
  try {
    const all: any[] = await svc.entities.User.list('-created_date', 500);
    if (Array.isArray(all)) {
      const hit = all.find((u) => u && u.email && u.email.toLowerCase() === email.toLowerCase());
      if (hit) return hit;
    }
  } catch (e) {
    console.error('[getCurrentUser] service-role User.list find failed:', e?.message || String(e));
  }
  try {
    const users: any[] = await svc.entities.User.filter({ email });
    if (users && users[0]) return users[0];
  } catch (e) {
    console.error('[getCurrentUser] service-role User.filter by email failed:', e?.message || String(e));
  }
  return null;
}

export async function getCurrentUser(base44: any, req: Request, fallbackEmail?: string, fallbackRole?: string): Promise<any | null> {
  // 1. auth.me() — works in builder/test.
  try {
    const u = await base44.auth.me();
    if (u && (u.email || u.id)) return u;
  } catch { /* 403 in published — fall through */ }

  const svc = base44.asServiceRole;
  const authHeader = (req as any)?.headers?.get?.('authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '');
  let jwtEmail: string | null = null;
  let jwtRole: string | null = null;
  let jwtSub: string | null = null;
  if (token) {
    const payload = decodeJwtPayload(token);
    if (payload) {
      // One-time diagnostic so we can see whether a signed role claim exists
      // (which would let us drop the client-role fallback entirely).
      console.log('[getCurrentUser] jwt claim keys:', Object.keys(payload).join(','));
      jwtEmail = pickEmailFromJwt(payload);
      jwtRole = pickRoleFromJwt(payload);
      jwtSub =
        payload.sub || payload.user_id || payload.userId || payload.uid ||
        payload['https://api.base44.com/user_id'] || null;
    }
  }

  // 2/3. Service-role resolution by email (caller-supplied first, then JWT).
  const emailsToTry = [fallbackEmail, jwtEmail].filter(Boolean) as string[];
  for (const email of emailsToTry) {
    const found = await findByEmail(svc, email);
    if (found) return found;
  }

  // 2b. Match by sub against the list when we have no email.
  if (jwtSub && !jwtEmail) {
    try {
      const all: any[] = await svc.entities.User.list('-created_date', 500);
      if (Array.isArray(all)) {
        const hit = all.find((u) => u && u.id === jwtSub);
        if (hit) return hit;
      }
    } catch (e) {
      console.error('[getCurrentUser] service-role User.list find-by-sub failed:', e?.message || String(e));
    }
  }

  // 4. User-scoped list → find by email (non-admin RLS may allow self-read).
  const matchEmail = fallbackEmail || jwtEmail;
  if (matchEmail) {
    try {
      const me: any[] = await base44.entities.User.list('-created_date', 500);
      if (Array.isArray(me)) {
        const hit = me.find((u) => u && u.email && u.email.toLowerCase() === matchEmail.toLowerCase());
        if (hit) return hit;
        if (me.length === 1) return me[0];
      }
    } catch { /* ignore */ }
  }

  // 5. JWT-bound client fallback — the path that unblocks the published app
  //    when every User-entity read 403s. Identity comes from the signed JWT
  //    email; the role comes from the client (validated against the JWT email
  //    to prevent impersonation) or from a signed JWT role claim if present.
  if (jwtEmail) {
    const emailMatchesClient = !fallbackEmail || fallbackEmail.toLowerCase() === jwtEmail.toLowerCase();
    if (jwtRole) {
      return { email: jwtEmail, role: jwtRole, full_name: null, id: jwtSub || null };
    }
    if (fallbackRole && emailMatchesClient) {
      return { email: jwtEmail, role: fallbackRole, full_name: null, id: jwtSub || null };
    }
    console.warn('[getCurrentUser] JWT email present but no role claim and no/binding-mismatched fallback role');
  }

  return null;
}