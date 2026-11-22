/**
 * Coverage: base44/shared/backupAutomation.ts, backupPlan.ts (folder/key helpers, schedule
 * constants), backupTrafficWindow.ts.
 * Findings: D24 (backups) — confirmed parts: User export capped at 500 rows
 * (USER_ENTITY_READ_LIMIT), alerts depend on an admin user existing (resolveAdminEmails
 * returns [] -> alert is only audited, never sent). Plan coverage drift (CalendarMeeting /
 * MeetingRsvp missing) is pinned by the existing tests/backupPlan.test.js — not repeated.
 *
 * Plain English: the backup automation keeps one policy record, an audit trail, S3
 * retention rules (30 days daily, 365 days monthly — the daily expiry is only written once
 * a monthly copy exists, so the only backup is never expired), a "suspiciously small"
 * check and an admin alert email. These tests use the fake Base44 to check each piece with
 * real dates (Toronto time, including the UTC-midnight edge) and real numbers.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createFakeBase44, deactivate } from '../harness/index.js';
import {
  ACTIVE_RUN_STATUSES,
  BACKUP_POLICY_DEFAULTS,
  DAILY_RULE_ID,
  MONTHLY_RULE_ID,
  loadBackupPolicy,
  saveBackupPolicy,
  reconcilePolicyFromLatestRun,
  writeBackupAudit,
  backupLifecycleRules,
  lifecycleRuleLabels,
  ourLifecycleSignature,
  desiredLifecycleSignature,
  describeLifecycleRules,
  mergeLifecycleRules,
  isUnusuallySmall,
  resolveAdminEmails,
  alertVariables,
  sendBackupAlert,
} from '../../base44/shared/backupAutomation.ts';
import {
  localDateIso,
  monthKeyFor,
  runPrefixFor,
  monthlyPrefixFor,
  entityPartKey,
  manifestKeyFor,
  USER_ENTITY_READ_LIMIT,
  RETENTION_DAILY_DAYS,
  RETENTION_MONTHLY_DAYS,
  SCHEDULE_LABEL,
  BACKUP_ENTITY_NAMES,
} from '../../base44/shared/backupPlan.ts';
import { inBackupReadWindow } from '../../base44/shared/backupTrafficWindow.ts';

afterEach(() => { deactivate(); vi.restoreAllMocks(); });

const svcOf = (opts) => {
  const env = createFakeBase44(opts);
  return { env, base44: env.client };
};

describe('backupPlan folder helpers (Toronto local date, D6-style UTC edge)', () => {
  it('03:30 UTC on Nov 21 is still Nov 20 in Toronto (EST, UTC-5)', () => {
    expect(localDateIso(new Date('2026-11-21T03:30:00Z'))).toBe('2026-11-20');
    expect(localDateIso(new Date('2026-11-21T05:00:00Z'))).toBe('2026-11-21');
  });

  it('summer offset is UTC-4: 03:59 UTC Jul 1 is Jun 30', () => {
    expect(localDateIso(new Date('2026-07-01T03:59:00Z'))).toBe('2026-06-30');
    expect(localDateIso(new Date('2026-07-01T04:00:00Z'))).toBe('2026-07-01');
  });

  it('monthKeyFor rolls back across a month boundary at UTC midnight', () => {
    expect(monthKeyFor(new Date('2026-12-01T02:00:00Z'))).toBe('2026-11');
    expect(monthKeyFor(new Date('2027-01-01T04:59:00Z'))).toBe('2026-12');
  });

  it('keys follow the documented S3 layout with zero-padded part numbers', () => {
    const prefix = runPrefixFor('2026-11-21', '20261121T070000Z');
    expect(prefix).toBe('backups/daily/2026-11-21/run-20261121T070000Z/');
    expect(monthlyPrefixFor('2026-11', 'S')).toBe('backups/monthly/2026-11/run-S/');
    expect(entityPartKey(prefix, 'Quote', 7)).toBe('backups/daily/2026-11-21/run-20261121T070000Z/entities/Quote/part-0007.json');
    expect(entityPartKey('p/', 'Lead', 12345)).toBe('p/entities/Lead/part-12345.json');
    expect(manifestKeyFor(prefix)).toBe(prefix + 'manifest.json');
  });

  it('D24 confirmed: the User export is capped at 500 rows; retention is 30 / 365 days', () => {
    expect(USER_ENTITY_READ_LIMIT).toBe(500);
    expect(RETENTION_DAILY_DAYS).toBe(30);
    expect(RETENTION_MONTHLY_DAYS).toBe(365);
    expect(BACKUP_ENTITY_NAMES).toContain('User');
  });
});

describe('inBackupReadWindow (Toronto 02:00-07:00)', () => {
  it.each([
    ['2026-11-21T06:59:00Z', false], // 01:59 EST
    ['2026-11-21T07:00:00Z', true], // 02:00 EST
    ['2026-11-21T11:59:00Z', true], // 06:59 EST
    ['2026-11-21T12:00:00Z', false], // 07:00 EST
    ['2026-07-15T06:00:00Z', true], // 02:00 EDT
    ['2026-07-15T05:59:00Z', false], // 01:59 EDT
    ['2026-07-15T11:00:00Z', false], // 07:00 EDT
  ])('%s -> %s', (iso, expected) => {
    expect(inBackupReadWindow(new Date(iso))).toBe(expected);
  });
});

describe('policy record', () => {
  it('defaults mirror the plan', () => {
    expect(BACKUP_POLICY_DEFAULTS).toMatchObject({
      enabled: true, schedule_cron: '0 2 * * *', schedule_timezone: 'America/Toronto',
      daily_retention_days: 30, monthly_retention_days: 365, small_backup_threshold_pct: 80,
      lifecycle_status: 'pending', plan_entity_count: BACKUP_ENTITY_NAMES.length,
    });
    expect(ACTIVE_RUN_STATUSES).toEqual(['exporting', 'exported', 'verifying']);
  });

  it('creates the policy from defaults the first time, then reuses it', async () => {
    const { env, base44 } = svcOf({});
    const first = await loadBackupPolicy(base44);
    expect(first).toMatchObject({ enabled: true, schedule_cron: '0 2 * * *' });
    const again = await loadBackupPolicy(base44);
    expect(again.id).toBe(first.id);
    expect(await env.store.find('BackupPolicy', {})).toHaveLength(1);
  });

  it('returns the newest existing policy', async () => {
    const { base44 } = svcOf({ data: { BackupPolicy: [
      { id: 'old', enabled: false, updated_date: '2026-01-01T00:00:00Z' },
      { id: 'new', enabled: true, updated_date: '2026-11-01T00:00:00Z' },
    ] } });
    expect((await loadBackupPolicy(base44)).id).toBe('new');
  });

  it('saveBackupPolicy writes the patch with updated_at and mutates the in-memory policy', async () => {
    const { env, base44 } = svcOf({ data: { BackupPolicy: [{ id: 'p1', enabled: true }] } });
    const policy = { id: 'p1', enabled: true };
    await saveBackupPolicy(base44, policy, { enabled: false });
    expect(policy.enabled).toBe(false);
    expect(policy.updated_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect((await env.store.get('BackupPolicy', 'p1')).enabled).toBe(false);
  });
});

describe('reconcilePolicyFromLatestRun', () => {
  const run = (id, created, extra) => ({ id, created_date: created, ...extra });

  it('no runs, or a run still in flight -> nothing to reconcile', async () => {
    const none = svcOf({});
    expect(await reconcilePolicyFromLatestRun(none.base44, {})).toEqual({ patch: {}, reconciled: false, latestTerminal: null, latestVerified: null });
    const inflight = svcOf({ data: { BackupRun: [run('r1', '2026-11-21T07:00:00Z', { status: 'exporting' })] } });
    expect((await reconcilePolicyFromLatestRun(inflight.base44, {})).reconciled).toBe(false);
  });

  it('manual verified run is labelled Manual, never Scheduled', async () => {
    const { base44 } = svcOf({ data: { BackupRun: [
      run('r1', '2026-11-20T07:00:00Z', { status: 'completed', verified: true, trigger: 'manual', run_date: '2026-11-20',
        completed_at: '2026-11-20T07:20:00Z', exported_records: 12345, started_at: '2026-11-20T07:00:00Z', duration_ms: 1200000 }),
    ] } });
    const out = await reconcilePolicyFromLatestRun(base44, { last_run_id: 'r1', last_status: 'completed' });
    expect(out.patch).toEqual({
      last_run_id: 'r1', last_status: 'completed', last_run_started_at: '2026-11-20T07:00:00Z', last_duration_ms: 1200000,
      last_success_at: '2026-11-20T07:20:00Z', last_records: 12345, last_verified: true,
      next_action: 'Manual backup verified 2026-11-20',
    });
    expect(out.reconciled).toBe(false);
  });

  it('latest failed run with an older verified scheduled run: status follows the latest, success the verified', async () => {
    const { base44 } = svcOf({ data: { BackupRun: [
      run('ok', '2026-11-19T07:00:00Z', { status: 'completed', verified: true, trigger: 'scheduled', run_date: '2026-11-19', exported_records: 900 }),
      run('bad', '2026-11-20T07:00:00Z', { status: 'failed', trigger: 'scheduled' }),
    ] } });
    const out = await reconcilePolicyFromLatestRun(base44, { last_run_id: 'ok', last_status: 'completed' });
    expect(out.patch).toMatchObject({ last_run_id: 'bad', last_status: 'failed', last_records: 900, last_verified: true,
      next_action: 'Scheduled backup verified 2026-11-19', last_run_started_at: null, last_duration_ms: 0 });
    expect(out.reconciled).toBe(true);
    expect(out.latestVerified.id).toBe('ok');
  });

  it('no verified run at all clears last_success_at and explains why', async () => {
    const { base44 } = svcOf({ data: { BackupRun: [run('p', '2026-11-20T07:00:00Z', { status: 'partial', trigger: 'scheduled' })] } });
    const out = await reconcilePolicyFromLatestRun(base44, {});
    expect(out.patch).toMatchObject({ last_success_at: null, last_records: 0, last_verified: false,
      next_action: 'Latest run is partial (scheduled); no verified recovery point yet' });
  });
});

describe('audit trail', () => {
  it('writes one entry with defaults', async () => {
    const { env, base44 } = svcOf({});
    await writeBackupAudit(base44, 'run_started', { message: 'hello', run_id: 'r1' });
    const rows = await env.store.find('BackupAuditLog', {});
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ event: 'run_started', severity: 'info', message: 'hello', run_id: 'r1', month_key: '', actor_email: '', detail: {} });
  });

  it('a failing audit write never throws', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const base44 = { asServiceRole: { entities: { BackupAuditLog: { create: async () => { throw new Error('quota'); } } } } };
    await expect(writeBackupAudit(base44, 'x', { message: 'm' })).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith('Backup audit write failed (x): quota');
  });
});

describe('lifecycle rules', () => {
  const daily = `<Rule><ID>${DAILY_RULE_ID}</ID><Filter><Prefix>backups/daily/</Prefix></Filter><Status>Enabled</Status><Expiration><Days>30</Days></Expiration></Rule>`;
  const monthly = `<Rule><ID>${MONTHLY_RULE_ID}</ID><Filter><Prefix>backups/monthly/</Prefix></Filter><Status>Enabled</Status><Expiration><Days>365</Days></Expiration></Rule>`;
  const foreign = '<Rule><ID>someone-else</ID><Filter><Prefix>logs/</Prefix></Filter><Status>Enabled</Status><Expiration><Days>7</Days></Expiration></Rule>';

  it('daily expiry only once a monthly point exists', () => {
    expect(backupLifecycleRules({ includeDailyRule: false })).toBe(monthly);
    expect(backupLifecycleRules({ includeDailyRule: true })).toBe(daily + monthly);
    expect(backupLifecycleRules({ includeDailyRule: true, dailyDays: 10, monthlyDays: 400 })).toContain('<Days>10</Days>');
  });

  it('labels say what is in force', () => {
    expect(lifecycleRuleLabels({ includeDailyRule: true })).toEqual([
      'Monthly recovery points kept 365 days (backups/monthly/)',
      'Daily backups kept 30 days (backups/daily/)',
    ]);
    expect(lifecycleRuleLabels({ includeDailyRule: false })[1]).toBe('Daily expiry not applied yet: the daily set stays until a monthly recovery point exists');
  });

  it('signatures ignore foreign rules and rule order', () => {
    expect(ourLifecycleSignature(foreign + monthly + daily)).toBe(
      `${DAILY_RULE_ID}|backups/daily/|30;${MONTHLY_RULE_ID}|backups/monthly/|365`,
    );
    expect(desiredLifecycleSignature({ includeDailyRule: true })).toBe(ourLifecycleSignature(monthly + daily));
    expect(desiredLifecycleSignature({ includeDailyRule: false })).not.toBe(ourLifecycleSignature(daily + monthly));
    expect(ourLifecycleSignature('')).toBe('');
  });

  it('describeLifecycleRules reports only our rules with days as numbers', () => {
    expect(describeLifecycleRules(foreign + daily + monthly.replace('Enabled', 'Disabled'))).toEqual([
      { id: DAILY_RULE_ID, prefix: 'backups/daily/', days: 30, status: 'Enabled' },
      { id: MONTHLY_RULE_ID, prefix: 'backups/monthly/', days: 365, status: 'Disabled' },
    ]);
  });

  it('mergeLifecycleRules keeps other owners\' rules and replaces ours', () => {
    const stale = daily.replace('<Days>30</Days>', '<Days>5</Days>');
    const merged = mergeLifecycleRules(foreign + stale, monthly);
    expect(merged).toBe(monthly + foreign);
  });
});

describe('isUnusuallySmall (threshold 80% of recent verified average)', () => {
  const verified = (id, n, created) => ({ id, status: 'completed', verified: true, exported_records: n, created_date: created });

  it('needs at least 3 prior verified runs with records', async () => {
    const { base44 } = svcOf({ data: { BackupRun: [verified('a', 1000, '2026-11-01'), verified('b', 1000, '2026-11-02')] } });
    expect(await isUnusuallySmall(base44, { id: 'now', exported_records: 1 })).toBe(false);
  });

  it('average 1,000 -> 799 is small, 800 is not; the run itself is excluded from the average', async () => {
    const { base44 } = svcOf({ data: { BackupRun: [
      verified('a', 900, '2026-11-01'), verified('b', 1000, '2026-11-02'), verified('c', 1100, '2026-11-03'),
      verified('zero', 0, '2026-11-04'), verified('now', 10, '2026-11-05'),
    ] } });
    expect(await isUnusuallySmall(base44, { id: 'now', exported_records: 799 })).toBe(true);
    expect(await isUnusuallySmall(base44, { id: 'now', exported_records: 800 })).toBe(false);
    expect(await isUnusuallySmall(base44, { id: 'now', exported_records: 499 }, 50)).toBe(true);
    expect(await isUnusuallySmall(base44, { id: 'now' }, 50)).toBe(true);
  });
});

describe('admin alert', () => {
  it('resolveAdminEmails: admins only, trimmed, lower-cased, de-duplicated, capped', async () => {
    const { base44 } = svcOf({ users: [
      { email: ' Boss@Example.test ', role: 'admin' }, { email: 'boss@example.test', role: 'admin' },
      { email: 'rep@example.test', role: 'user' }, { role: 'admin' },
      { email: 'b@example.test', role: 'admin' }, { email: 'c@example.test', role: 'admin' },
    ] });
    const all = await resolveAdminEmails(base44);
    expect(all.sort()).toEqual(['b@example.test', 'boss@example.test', 'c@example.test']);
    expect(await resolveAdminEmails(base44, 2)).toHaveLength(2);
  });

  it('alertVariables formats Toronto times, durations, sizes and counts', () => {
    const v = alertVariables('failed', {
      status: 'failed', started_at: '2026-11-21T07:00:00Z', completed_at: '2026-11-21T07:01:05Z', duration_ms: 65000,
      entities_completed: 120, entity_total: 124, exported_records: 1234567, file_count: 1500, exported_bytes: 5 * 1024 * 1024,
      failed_entities: ['Quote', 'Lead'], prefix: 'backups/daily/2026-11-21/run-x/',
    });
    expect(v).toMatchObject({
      alert_label: 'backup failed',
      run_status: 'failed',
      run_duration: '1 min 5 s',
      run_entities: '120 of 124',
      run_records: '1,234,567',
      run_files: '1,500',
      run_size: '5.0 MB',
      run_unexported: 'Quote, Lead',
      run_prefix: 'backups/daily/2026-11-21/run-x/',
    });
    expect(v.run_started).toMatch(/2:00.*a\.m\..*\(Toronto\)$/);
    expect(v.run_started).toContain('Nov 21, 2026');
    expect(v.run_action).toContain('2:00 AM');
  });

  it.each([
    ['small', 'backup is unusually small', 'far fewer records'],
    ['success', 'backup verified', 'valid recovery point'],
    ['partial', 'backup incomplete', 'not a recovery point yet'],
  ])('kind %s -> label %s', (kind, label, reasonBit) => {
    const v = alertVariables(kind, {});
    expect(v.alert_label).toBe(label);
    expect(v.alert_reason).toContain(reasonBit);
    expect(v).toMatchObject({ run_status: 'unknown', run_started: 'not recorded', run_finished: 'not recorded', run_duration: 'not recorded',
      run_entities: '0 of 0', run_records: '0', run_size: '0 B', run_unexported: 'none', run_prefix: 'not recorded' });
  });

  it('size and duration units', () => {
    const size = (b) => alertVariables('success', { exported_bytes: b }).run_size;
    expect(size(1023)).toBe('1023 B');
    expect(size(1536)).toBe('1.5 KB');
    expect(size(3 * 1024 ** 3)).toBe('3.00 GB');
    const dur = (ms) => alertVariables('success', { duration_ms: ms }).run_duration;
    expect(dur(400)).toBe('not recorded'); // rounds to 0 s
    expect(dur(59_400)).toBe('59 seconds');
    expect(dur(3_600_000)).toBe('60 min 0 s');
    expect(alertVariables('success', { started_at: 'garbage' }).run_started).toBe('garbage');
  });

  it('CURRENT BEHAVIOUR: the alert text hard-codes "2:00 AM" rather than the configured schedule label', () => {
    expect(SCHEDULE_LABEL).toBe('Every day at 2:00 AM America/Toronto');
    expect(alertVariables('success', {}).run_action).toBe('No action is required. The next scheduled run starts again at 2:00 AM.');
  });

  it('D24 confirmed: with no admin user the alert is never emailed, only audited', async () => {
    const { env, base44 } = svcOf({ users: [{ email: 'rep@example.test', role: 'user' }] });
    expect(await sendBackupAlert(base44, 'failed', { id: 'r1' })).toEqual({ sent: false, reason: 'no_recipients' });
    const audit = await env.store.find('BackupAuditLog', {});
    expect(audit[0]).toMatchObject({ event: 'notification_skipped', severity: 'warning', run_id: 'r1' });
    expect(env.log.filter((e) => e.type === 'integration')).toHaveLength(0);
  });

  it('emails each admin through the BackupAlert template and audits the outcome', async () => {
    const { env, base44 } = svcOf({ users: [{ email: 'a@example.test', role: 'admin' }, { email: 'b@example.test', role: 'admin' }] });
    const out = await sendBackupAlert(base44, 'success', { id: 'r2', status: 'completed' });
    expect(out).toMatchObject({ sent: true, sent_count: 2 });
    const sends = env.log.filter((e) => e.type === 'integration' && e.endpoint === 'SendEmail');
    expect(sends.map((s) => s.args.to).sort()).toEqual(['a@example.test', 'b@example.test']);
    expect(sends[0].args).toMatchObject({ template_name: 'BackupAlert', variables: expect.objectContaining({ alert_label: 'backup verified' }) });
    const audit = (await env.store.find('BackupAuditLog', {}))[0];
    expect(audit).toMatchObject({ event: 'notification_sent', severity: 'info',
      message: 'Administrators were emailed that the backup verified (2 of 2 recipient(s))' });
  });

  it('partial delivery is a warning; total failure is an error', async () => {
    let n = 0;
    const partial = svcOf({
      users: [{ email: 'a@example.test', role: 'admin' }, { email: 'b@example.test', role: 'admin' }],
      integrations: { SendEmail: () => { n += 1; if (n === 1) throw new Error('bounce'); return { success: true }; } },
    });
    expect(await sendBackupAlert(partial.base44, 'small', { id: 'r3' })).toMatchObject({ sent: true, sent_count: 1 });
    const pAudit = (await partial.env.store.find('BackupAuditLog', {}))[0];
    expect(pAudit.severity).toBe('warning');
    expect(pAudit.message).toMatch(/\(1 of 2 recipient\(s\)\) — 1 failed$/);
    deactivate();

    const none = svcOf({ users: [{ email: 'a@example.test', role: 'admin' }], integrations: { SendEmail: () => { throw new Error('down'); } } });
    const out = await sendBackupAlert(none.base44, 'failed', { id: 'r4' });
    expect(out).toEqual({ sent: false, error: 'a@example.test: down' });
    expect((await none.env.store.find('BackupAuditLog', {}))[0]).toMatchObject({ event: 'notification_failed', severity: 'error' });
  });
});
