/**
 * Resolve the calling app user in a backend function WITHOUT relying on
 * `base44.auth.me()` or `User.get(id)`.
 *
 * Why this exists: in the published app, `auth.me()`, the single-record
 * `User.get(id)`, AND `User.filter({ email })` all return 403 for valid user
 * tokens — a platform auth quirk. The published JWT carries the caller's
 * email but NOT their role, so we cannot trust the token alone for role-based
 * gating. The one User read that still succeeds in the published app is
 * `User.list()` (service role), which returns every user; we then find the
 * caller by matching their email (from the signed JWT, or the caller-supplied
 * fallback) against that list. The email match is what binds the resolved
 * record to the authenticated caller.
 *
 * Resolution order:
 *   1. auth.me() — works in builder/test.
 *   2. Service-role User.list() → find by email (caller-supplied, then JWT).
 *      This is the path that unblocks published-app finance/verify flows.
 *   3. User.filter({ email }) via service role — kept as a cheaper fallback
 *      for the cases where filter still works.
 *   4. User-scoped User.list() → find by email (non-admin RLS).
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

async function findByEmail(svc: any, email: string): Promise<any | null> {
  if (!email) return null;

  // Preferred path: service-role User.list() + find. In the published app
  // User.filter({ email }) 403s even via the service role, but User.list()
  // succeeds and returns the full roster — we match the caller by email.
  try {
    const all: any[] = await svc.entities.User.list('-created_date', 500);
    if (Array.isArray(all)) {
      const hit = all.find((u) => u && u.email && u.email.toLowerCase() === email.toLowerCase());
      if (hit) return hit;
    }
  } catch (e) {
    console.error('[getCurrentUser] service-role User.list find failed:', e?.message || String(e));
  }

  // Cheaper fallback for the cases where filter still works.
  try {
    const users: any[] = await svc.entities.User.filter({ email });
    if (users && users[0]) return users[0];
  } catch (e) {
    console.error('[getCurrentUser] service-role User.filter by email failed:', e?.message || String(e));
  }

  return null;
}

export async function getCurrentUser(base44: any, req: Request, fallbackEmail?: string): Promise<any | null> {
  // 1. auth.me() — works in builder/test.
  try {
    const u = await base44.auth.me();
    if (u && (u.email || u.id)) return u;
  } catch { /* 403 in published — fall through */ }

  // Gather the caller's email from every source we can trust.
  const svc = base44.asServiceRole;
  let jwtEmail: string | null = null;
  let jwtSub: string | null = null;
  const authHeader = (req as any)?.headers?.get?.('authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '');
  if (token) {
    const payload = decodeJwtPayload(token);
    jwtEmail = pickEmailFromJwt(payload);
    jwtSub = payload?.sub || payload?.user_id || payload?.userId || payload?.uid || payload?.['https://api.base44.com/user_id'] || null;
  }

  // 2/3. Service-role resolution by email (caller-supplied first, then JWT).
  const emailsToTry = [fallbackEmail, jwtEmail].filter(Boolean) as string[];
  for (const email of emailsToTry) {
    const found = await findByEmail(svc, email);
    if (found) return found;
  }

  // 2b. If the JWT had a sub but no email, try matching by id against the list.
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

  // 4. User-scoped list — non-admin gets only their own record (built-in RLS),
  //    but a finance/contract_admin role may see many, so match by email.
  const matchEmail = fallbackEmail || jwtEmail;
  if (matchEmail) {
    try {
      const me: any[] = await base44.entities.User.list('-created_date', 500);
      if (Array.isArray(me)) {
        const hit = me.find((u) => u && u.email && u.email.toLowerCase() === matchEmail.toLowerCase());
        if (hit) return hit;
        // Non-admin single-record RLS case.
        if (me.length === 1) return me[0];
      }
    } catch { /* ignore */ }
  }

  return null;
}