// Dev login for the local server.
//
// Any User record's email + the shared DEV_LOGIN_PASSWORD (repo/.env.local)
// logs in. Sessions are stateless HMAC-signed tokens (DEV_SESSION_SECRET) that
// expire after 7 days. The harness-style 'fake-user-token:<id>' tokens are also
// accepted unless LOCAL_STRICT_AUTH=1 (handled in the platform's clientFromRequest).
//
// Not a production auth system: no per-user passwords, no MFA, no lockout.

import crypto from 'node:crypto';

const PREFIX = 'tcdev';
const TTL_MS = 7 * 24 * 60 * 60 * 1000;

const b64 = (s) => Buffer.from(s).toString('base64url');
const unb64 = (s) => Buffer.from(s, 'base64url').toString('utf8');

export function createDevAuth({ password, secret, now = () => Date.now() }) {
  if (!password || !secret) throw new Error('createDevAuth: password and secret are required');
  const sign = (payload) => crypto.createHmac('sha256', secret).update(payload).digest('base64url');

  function mint(userId) {
    const payload = b64(JSON.stringify({ u: String(userId), iat: now() }));
    return `${PREFIX}.${payload}.${sign(payload)}`;
  }

  /** @returns {string|null} user id */
  function verify(token) {
    if (typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 3 || parts[0] !== PREFIX) return null;
    const expected = Buffer.from(sign(parts[1]));
    const given = Buffer.from(parts[2]);
    if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
    try {
      const { u, iat } = JSON.parse(unb64(parts[1]));
      if (typeof u !== 'string' || typeof iat !== 'number' || now() - iat > TTL_MS) return null;
      return u;
    } catch {
      return null;
    }
  }

  function checkPassword(candidate) {
    if (typeof candidate !== 'string') return false;
    const a = crypto.createHash('sha256').update(candidate).digest();
    const b = crypto.createHash('sha256').update(password).digest();
    return crypto.timingSafeEqual(a, b);
  }

  return { mint, verify, checkPassword };
}
