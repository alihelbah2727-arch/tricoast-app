/**
 * Security finding S10 (and related) — backend functions that use service
 * (admin) database access without checking who is calling.
 *
 * Every base44/functions/<name>/entry.ts is an HTTP endpoint. `asServiceRole`
 * (or createClient({ serviceRoleKey: true })) bypasses all entity rls rules.
 * A function that does that must first establish who is calling:
 *   - a signed-in user:    base44.auth.me() / base44.auth.isAuthenticated()
 *   - a signed webhook:     svix signature (Resend), Stripe constructEvent,
 *                           verifyVapiWebhook(...)
 *   - a shared secret:      Deno.env.get('<..SECRET..|..IMPORT_KEY..>') compared
 *                           to a header, or an Authorization header check
 * This is a STATIC classification (comment-stripped source, regex). It proves
 * a check is referenced, not that it is enforced correctly — a function that
 * calls auth.me() but ignores the result still counts as "checks". So the
 * offender list is a floor, not a ceiling.
 *
 * Examples verified by reading the code: sendEmail (sends arbitrary email
 * from the company domain with no caller check), resendInboundWebhook (no
 * svix verification), submitCustomerSignature (marks any quote Sold given
 * its id).
 *
 * Convention: it.fails = confirmed defect, assertion states the CORRECT
 * behaviour. When fixed, change it.fails to it.
 */
import { describe, it, expect } from 'vitest';
import { listFunctionEntries } from './lib/securitySource.js';

// Endpoints that are deliberately public AND protect themselves another way
// (e.g. an unguessable share token validated server-side). Add a function here
// only after reviewing it, with a one-line reason. Empty on purpose.
const PUBLIC_ALLOW_LIST = [
  // 'exampleFunction', // reason: validates share_token against Quote.share_token
];

const SERVICE_ACCESS = /\basServiceRole\b|serviceRoleKey\s*:\s*true/;
const CALLER_CHECKS = [
  ['auth.me', /\bauth\.me\s*\(/],
  ['auth.isAuthenticated', /\bauth\.isAuthenticated\s*\(/],
  ['vapi-webhook-verify', /\bverifyVapiWebhook\s*\(/],
  ['svix-signature', /svix-signature/i],
  ['stripe-constructEvent', /\bconstructEvent(Async)?\s*\(/],
  ['env-secret', /Deno\.env\.get\(\s*['"`][A-Z0-9_]*(SECRET|IMPORT_KEY|WEBHOOK_KEY)[A-Z0-9_]*['"`]\s*\)/],
  ['authorization-header', /headers\.get\(\s*['"`]authorization['"`]\s*\)/i],
];

const fns = listFunctionEntries().map((e) => {
  const checks = CALLER_CHECKS.filter(([, re]) => re.test(e.src)).map(([k]) => k);
  return { name: e.name, service: SERVICE_ACCESS.test(e.src), checks };
});
const serviceNoCheck = fns.filter((f) => f.service && f.checks.length === 0 && !PUBLIC_ALLOW_LIST.includes(f.name)).map((f) => f.name);
const noCheckAtAll = fns.filter((f) => f.checks.length === 0).map((f) => f.name);

describe('S10 backend function caller checks (static)', () => {
  it('classifier sanity: known-guarded and known-unguarded functions classify as expected', () => {
    const get = (n) => fns.find((f) => f.name === n);
    expect(get('adminUpdateUser').checks).toContain('auth.me');
    expect(get('sendEmail').service).toBe(true);
    expect(get('sendEmail').checks).toEqual([]);
    expect(get('resendInboundWebhook').checks).toEqual([]);
  });

  it('allow-list entries are real functions', () => {
    const names = new Set(fns.map((f) => f.name));
    expect(PUBLIC_ALLOW_LIST.filter((n) => !names.has(n))).toEqual([]);
  });

  it('characterization: counts at time of writing (2026-11-21)', () => {
    const summary = {
      functions: fns.length,
      usingServiceAccess: fns.filter((f) => f.service).length,
      serviceAccessWithNoCallerCheck: serviceNoCheck.length,
      noCallerCheckAtAll: noCheckAtAll.length,
    };
    // If this changes, update the numbers — serviceAccessWithNoCallerCheck
    // should only ever go down.
    // lab-fix-trial: 255 -> 254 only because generateLeadNumber's service read moved to shared/leadNumber.ts (its login check is unchanged)
    expect(summary).toEqual({ functions: 286, usingServiceAccess: 254, serviceAccessWithNoCallerCheck: 91, noCallerCheckAtAll: 98 });
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S10: every function using service access checks its caller', () => {
    expect(serviceNoCheck, `Functions using asServiceRole with no caller check (${serviceNoCheck.length}):\n${serviceNoCheck.join('\n')}`).toEqual([]);
  });
});
