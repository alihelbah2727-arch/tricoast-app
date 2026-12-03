import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  isAdmin,
  resolveApprover,
  findPendingSignoff,
  duplicateSignoffError,
  buildSignoffRecord,
  parseDecision,
  validateDecision,
  validateNudge,
  signoffSubject,
  buildSignoffEmail,
} from '../base44/shared/qaSignoff.ts';
import { escapeHtml, buildQaEmailHtml } from '../base44/shared/qaEmail.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8');

// ── fixtures ────────────────────────────────────────────────────────────────
const testCase = (over = {}) => ({
  id: 'case-1',
  test_id: 'TC-0148',
  title: 'Contractor escalation appears in the contractor issues view',
  module: 'Escalations',
  priority: 'High',
  environment: 'Staging',
  release: '1.4.0',
  description: 'Contractor issues need their own lens.',
  expected_result: 'Listed in the filtered view and the weekly summary.',
  steps: [{ step: 'Open the contractor issues tab.', expected: 'The escalation is listed.' }],
  last_result: 'Pass',
  last_run_at: '2026-11-30T10:00:00.000Z',
  ...over,
});

const admin = { email: 'Ali@TriCoastRenos.com', full_name: 'Ali', role: 'admin' };
const manager = { email: 'Manager@TriCoastRenos.com', name: 'Test Manager', full_name: 'Test Manager', role: 'user' };
const NOW = new Date('2026-12-02T04:23:42.002Z');

const record = (over = {}) =>
  buildSignoffRecord({
    testCase: testCase(),
    settings: { default_environment: 'Staging', release: '1.4.0', app_version: '1.4.0' },
    approver: admin,
    requestedBy: manager,
    note: '  Please review before the release.  ',
    now: NOW,
    ...over,
  });

// ── who may review ──────────────────────────────────────────────────────────
describe('QA sign-off — reviewer must be an admin', () => {
  it('accepts the admin role regardless of casing', () => {
    expect(isAdmin({ role: 'admin' })).toBe(true);
    expect(isAdmin({ role: 'Admin' })).toBe(true);
    expect(isAdmin({ role: ' ADMIN ' })).toBe(false); // roles are stored clean
    expect(isAdmin({ role: 'user' })).toBe(false);
    expect(isAdmin({})).toBe(false);
    expect(isAdmin(null)).toBe(false);
  });

  it('rejects a blank reviewer before looking anybody up', () => {
    const result = resolveApprover([admin], '   ');
    expect(result.status).toBe(400);
    expect(result.error).toBe('Choose the admin who should review this test.');
  });

  it('rejects an address that is not an app user', () => {
    const result = resolveApprover([admin], 'nobody@tricoastrenos.com');
    expect(result.status).toBe(400);
    expect(result.error).toBe('That reviewer could not be found.');
  });

  it('refuses a real user who is not an admin', () => {
    const result = resolveApprover([admin, manager], manager.email);
    expect(result.status).toBe(400);
    expect(result.error).toBe('Sign-off must go to an admin.');
  });

  it('finds the admin case-insensitively and returns the stored user', () => {
    const result = resolveApprover([manager, admin], '  ali@tricoastrenos.com ');
    expect(result.error).toBeUndefined();
    expect(result.approver.full_name).toBe('Ali');
  });

  it('survives a missing or malformed user list', () => {
    expect(resolveApprover(null, admin.email).status).toBe(400);
    expect(resolveApprover(undefined, admin.email).status).toBe(400);
  });
});

// ── one open request per test ───────────────────────────────────────────────
describe('QA sign-off — no duplicate open requests', () => {
  it('finds the pending request among decided ones', () => {
    const pending = findPendingSignoff([
      { id: 'a', status: 'Approved' },
      { id: 'b', status: 'Pending' },
      { id: 'c', status: 'Rejected' },
    ]);
    expect(pending.id).toBe('b');
  });

  it('returns null when nothing is open', () => {
    expect(findPendingSignoff([{ status: 'Approved' }])).toBe(null);
    expect(findPendingSignoff([])).toBe(null);
    expect(findPendingSignoff(null)).toBe(null);
  });

  it('names the admin already holding the request', () => {
    expect(duplicateSignoffError({ approver_name: 'Ali', approver_email: 'ali@x.com' })).toBe(
      'This test is already awaiting sign-off from Ali.'
    );
    expect(duplicateSignoffError({ approver_name: '', approver_email: 'ali@x.com' })).toBe(
      'This test is already awaiting sign-off from ali@x.com.'
    );
    expect(duplicateSignoffError({})).toBe('This test is already awaiting sign-off from an admin.');
  });
});

// ── the snapshot the admin signs off ────────────────────────────────────────
describe('QA sign-off — submission snapshot', () => {
  it('freezes the test as it was submitted', () => {
    const row = record();
    expect(row.test_case_id).toBe('case-1');
    expect(row.test_id).toBe('TC-0148');
    expect(row.title).toBe('Contractor escalation appears in the contractor issues view');
    expect(row.module).toBe('Escalations');
    expect(row.priority).toBe('High');
    expect(row.environment).toBe('Staging');
    expect(row.release).toBe('1.4.0');
    expect(row.app_version).toBe('1.4.0');
    expect(row.expected_result).toBe('Listed in the filtered view and the weekly summary.');
    expect(row.steps).toHaveLength(1);
    expect(row.last_result).toBe('Pass');
  });

  it('opens as Pending with no decision recorded', () => {
    const row = record();
    expect(row.status).toBe('Pending');
    expect(row.decision_notes).toBe('');
  });

  it('normalises both addresses and trims the note', () => {
    const row = record();
    expect(row.requested_by_email).toBe('manager@tricoastrenos.com');
    expect(row.approver_email).toBe('ali@tricoastrenos.com');
    expect(row.request_note).toBe('Please review before the release.');
    expect(row.requested_at).toBe('2026-12-02T04:23:42.002Z');
  });

  it('falls back to the QA settings for environment, release and version', () => {
    const row = record({
      testCase: testCase({ environment: '', release: '' }),
      settings: { default_environment: 'Production', release: '1.5.0', app_version: '1.5.0' },
    });
    expect(row.environment).toBe('Production');
    expect(row.release).toBe('1.5.0');
    expect(row.app_version).toBe('1.5.0');
  });

  it('defaults a blank test instead of storing empty values', () => {
    const row = buildSignoffRecord({
      testCase: { id: 'case-9', title: '', steps: 'not-an-array' },
      settings: {},
      approver: admin,
      requestedBy: { email: 'X@Y.com' },
      now: NOW,
    });
    expect(row.title).toBe('Untitled test');
    expect(row.priority).toBe('Medium');
    expect(row.environment).toBe('Staging');
    expect(row.steps).toEqual([]);
    expect(row.requested_by_name).toBe('X@Y.com');
  });
});

// ── the decision ────────────────────────────────────────────────────────────
describe('QA sign-off — decision rules', () => {
  it('only accepts the two real decisions', () => {
    expect(parseDecision('Approved')).toBe('Approved');
    expect(parseDecision('Rejected')).toBe('Rejected');
    expect(parseDecision('approved')).toBe('');
    expect(parseDecision('Pending')).toBe('');
    expect(parseDecision('')).toBe('');
    expect(parseDecision(undefined)).toBe('');
  });

  it('lets an admin decide a pending request', () => {
    const check = validateDecision({ user: admin, signoff: { status: 'Pending' }, decision: 'Approved' });
    expect(check.ok).toBe(true);
    expect(check.decision).toBe('Approved');
  });

  it('refuses a non-admin, even with a valid request', () => {
    const check = validateDecision({ user: manager, signoff: { status: 'Pending' }, decision: 'Approved' });
    expect(check.status).toBe(403);
    expect(check.error).toBe('Only an admin can decide a QA sign-off.');
  });

  it('refuses a missing request', () => {
    const check = validateDecision({ user: admin, signoff: null, decision: 'Approved' });
    expect(check.status).toBe(404);
    expect(check.error).toBe('Sign-off request not found');
  });

  it('refuses an unknown decision', () => {
    const check = validateDecision({ user: admin, signoff: { status: 'Pending' }, decision: 'Maybe' });
    expect(check.status).toBe(400);
    expect(check.error).toBe('decision must be Approved or Rejected');
  });

  it('decides a request only once', () => {
    const approved = validateDecision({ user: admin, signoff: { status: 'Approved' }, decision: 'Rejected' });
    expect(approved.status).toBe(409);
    expect(approved.error).toBe('This sign-off has already been approved.');

    const rejected = validateDecision({ user: admin, signoff: { status: 'Rejected' }, decision: 'Approved' });
    expect(rejected.status).toBe(409);
    expect(rejected.error).toBe('This sign-off has already been rejected.');
  });
});

// ── the alert the admin receives ────────────────────────────────────────────
describe('QA sign-off — alert email', () => {
  it('puts the test reference in the subject', () => {
    expect(signoffSubject(record())).toBe(
      'QA sign-off requested — [TC-0148] Contractor escalation appears in the contractor issues view'
    );
    expect(signoffSubject({ title: 'Untitled test' })).toBe('QA sign-off requested — Untitled test');
  });

  it('links the reviewer straight to Approvals and trims the origin', () => {
    const { html } = buildSignoffEmail({ record: record(), origin: 'https://tricoast-os.com/' });
    expect(html).toContain('href="https://tricoast-os.com/approvals"');
    expect(html).toContain('Review in Approvals');
  });

  it('shows the steps and the note from the test manager', () => {
    const { html } = buildSignoffEmail({ record: record(), origin: 'https://tricoast-os.com' });
    expect(html).toContain('Open the contractor issues tab.');
    expect(html).toContain('expected: The escalation is listed.');
    expect(html).toContain('Note from the test manager');
    expect(html).toContain('Please review before the release.');
    expect(html).toContain('Test Manager');
    expect(html).toContain('manager@tricoastrenos.com');
  });

  it('leaves the note section out when there is no note', () => {
    const row = record({ note: '' });
    const { html } = buildSignoffEmail({ record: row, origin: 'https://tricoast-os.com' });
    expect(html).not.toContain('Note from the test manager');
    expect(html).toContain('Pass');
  });

  it('reports a test that has not run yet', () => {
    const row = record({ testCase: testCase({ last_result: '', last_run_at: '' }) });
    const { html } = buildSignoffEmail({ record: row, origin: 'https://tricoast-os.com' });
    expect(html).toContain('Not run yet');
  });

  it('escapes the test text so markup can never reach the admin inbox', () => {
    const row = record({ testCase: testCase({ title: '<script>alert(1)</script>' }), note: '<b>hi</b>' });
    const { html } = buildSignoffEmail({ record: row, origin: 'https://tricoast-os.com' });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&lt;b&gt;hi&lt;/b&gt;');
  });
});

// ── the shared escaping helper every QA email relies on ─────────────────────
describe('QA email escaping', () => {
  it('escapes the characters that can break out of the email body', () => {
    expect(escapeHtml('<b>&"')).toBe('&lt;b&gt;&amp;&quot;');
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
  });

  it('escapes row values inside the email envelope', () => {
    const html = buildQaEmailHtml({ heading: 'H', rows: [['Test', '<img src=x onerror=alert(1)>']], linkHref: 'https://x/approvals' });
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });
});

// ── wiring: the functions and screens use these rules ───────────────────────
describe('QA sign-off — wiring', () => {
  const submit = read('base44/functions/submitQATestSignoff/entry.ts');
  const decide = read('base44/functions/decideQATestSignoff/entry.ts');
  const entity = JSON.parse(read('base44/entities/QATestSignoff.jsonc'));

  it('the submit function routes through the shared rules', () => {
    expect(submit).toContain('from \'../../shared/qaSignoff.ts\'');
    expect(submit).toContain('resolveApprover(');
    expect(submit).toContain('findPendingSignoff(');
    expect(submit).toContain('buildSignoffRecord(');
    expect(submit).toContain('buildSignoffEmail(');
    expect(submit).not.toContain('svc.QATestSignoff.create({');
  });

  it('the decide function routes through the shared rules', () => {
    expect(decide).toContain('from \'../../shared/qaSignoff.ts\'');
    expect(decide).toContain('validateDecision(');
  });

  it('only admins can write a sign-off request', () => {
    expect(entity.rls.create).toEqual({ user_condition: { role: 'admin' } });
    expect(entity.rls.update).toEqual({ user_condition: { role: 'admin' } });
    expect(entity.rls.delete).toEqual({ user_condition: { role: 'admin' } });
    const readRule = JSON.stringify(entity.rls.read);
    expect(readRule).toContain('data.approver_email');
    expect(readRule).toContain('data.requested_by_email');
    expect(readRule).toContain('"role":"admin"');
  });

  it('the Approvals page shows the sign-off queue and the test manager can send one', () => {
    const approvals = read('src/pages/Approvals.jsx');
    expect(approvals).toContain('QASignoffsTab');
    const managerTab = read('src/components/qa/QATestManagerTab.jsx');
    expect(managerTab).toContain('QASignoffDialog');
    expect(managerTab).toContain("disabled={latestSignoff[testCase.id]?.status === 'Pending'}");
  });
});

describe('QA sign-off — who may send a reminder', () => {
  const open = (over = {}) => ({
    status: 'Pending',
    requested_by_email: 'manager@tricoastrenos.com',
    approver_email: 'joe@tricoastrenos.com',
    ...over,
  });

  it('lets the test manager who submitted the request nudge', () => {
    const check = validateNudge({
      user: { email: 'manager@tricoastrenos.com', role: 'user' },
      signoff: open(),
    });
    expect(check.ok).toBe(true);
  });

  it('lets an admin nudge an open request they did not submit', () => {
    const check = validateNudge({
      user: { email: 'other@tricoastrenos.com', role: 'admin' },
      signoff: open(),
    });
    expect(check.ok).toBe(true);
  });

  it('still refuses a non-admin nudging somebody else request', () => {
    const check = validateNudge({
      user: { email: 'other@tricoastrenos.com', role: 'user' },
      signoff: open(),
    });
    expect(check.status).toBe(403);
  });

  it('refuses a nudge once the request has been decided', () => {
    const check = validateNudge({
      user: { email: 'other@tricoastrenos.com', role: 'admin' },
      signoff: open({ status: 'Approved' }),
    });
    expect(check.status).toBe(409);
  });
});