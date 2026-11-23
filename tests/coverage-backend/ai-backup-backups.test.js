// Database backups to S3, the nightly driver, recovery testing and the restore drill.
//
// Functions covered: backupDatabaseToS3, runScheduledBackup, testBackupRecovery, runRestoreDrill
//   (plus base44/shared/s3BackupClient.ts, backupAutomation.ts, backupPlan.ts, restoreDrill.ts).
// Finding IDs: D24 (no restore path; backups need a logged-in admin; CalendarMeeting and
//   MeetingRsvp missing from the plan; User export capped at 500), A2 (scheduled jobs that
//   require a logged-in admin). NEW-BK-1: recovery test reports "passed" for a backup with
//   duplicate record ids.
//
// Plain English: a backup must copy every record to S3 exactly, prove it by re-listing the
// bucket, and only then call itself "verified". The nightly driver must start one run per
// night, keep a monthly copy, never expire daily backups before a monthly copy exists, keep
// other people's bucket rules, and email the admins. The recovery test and restore drill must
// only read the backup and never write business data. S3 is an in-memory fake
// (ai-backup-fakeS3.js); the 1-second pacing sleeps are made instant.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadFunction, setup, useHarness } from './_helpers.js';
import { S3_SECRETS, fastSleeps, installFakeS3 } from './ai-backup-fakeS3.js';

useHarness();
let undoSleeps;
beforeEach(() => { undoSleeps = fastSleeps(); });
afterEach(() => { undoSleeps(); vi.useRealTimers(); });

const IN_WINDOW = '2026-11-17T08:00:00.000Z'; // 03:00 Toronto, inside the 02:00-07:00 backup window
const OUT_WINDOW = '2026-11-17T15:00:00.000Z'; // 10:00 Toronto
const freeze = (iso = IN_WINDOW) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(iso)); };

const admin = { id: 'u-admin', email: 'admin@example.test', full_name: 'Test Admin', role: 'admin' };
const admin2 = { id: 'u-admin2', email: 'Admin2@Example.test', role: 'admin' };
const rep = { id: 'u-rep', email: 'rep@example.test', role: 'user' };
const businessData = () => ({
  Lead: [{ id: 'lead-1', customer_name: 'Pat Example', status: 'Sold', phone: '+15555550100' }, { id: 'lead-2', customer_name: 'Sam Sample', status: 'New' }],
  Quote: [{ id: 'quote-1', lead_id: 'lead-1', quote_number: 'TC-9001', total: 22600, status: 'Sold' }],
  ServiceLineItem: [{ id: 'sli-1', quote_id: 'quote-1', line_item_name: 'Demolition', total_price: 1500 }],
  Customer: [{ id: 'cust-1', name: 'Pat Example' }],
});

async function backupEnv({ data = businessData(), user = admin, users = [admin2, rep], secrets = S3_SECRETS, extra = {} } = {}) {
  const { env, fn } = await setup('backupDatabaseToS3', { user, users, secrets, data: { ...data, ...extra }, functions: { backupDatabaseToS3: 'real' } });
  const s3 = installFakeS3(env);
  return { env, fn, s3 };
}
async function manualBackup(env) {
  const fn = await loadFunction('backupDatabaseToS3', env);
  const started = await fn.call({ action: 'start' });
  const runId = started.json.run.id;
  await fn.call({ action: 'process', run_id: runId });
  const fin = await fn.call({ action: 'finalize', run_id: runId });
  return { runId, started, fin, run: fin.json.run };
}
const partKey = (prefix, entity, n = 1) => `${prefix}entities/${entity}/part-${String(n).padStart(4, '0')}.json`;
const nonBackupWrites = (env, allowed) => env.writes().filter((w) => !allowed.includes(w.entity));

describe('backupDatabaseToS3', () => {
  it('a manual start/process/finalize run copies every record to S3, verifies it against the listing and writes only its own run record', async () => {
    freeze();
    const { env, s3 } = await backupEnv();
    const { started, fin, run } = await manualBackup(env);

    expect(started.json).toMatchObject({ bucket: 'tc-backups-test', region: 'ca-central-1' });
    expect(started.json.prefix).toMatch(/^backups\/daily\/2026-11-17\/run-2026-11-17T08-00-00-000Z\/$/);
    const prefix = run.prefix;
    expect(run).toMatchObject({ status: 'completed', verified: true, trigger: 'manual', triggered_by_email: 'admin@example.test', triggered_by_name: 'Test Admin', entity_total: 121, entities_completed: 121, entities_failed: 0, missing_object_count: 0, size_mismatch_count: 0, count_mismatches: 0 });
    // Records go to S3 exactly as stored: ids, links and values preserved.
    const leadPart = s3.json(partKey(prefix, 'Lead'));
    expect(leadPart).toMatchObject({ entity: 'Lead', part: 1, record_count: 2 });
    expect(leadPart.records.map((r) => r.id).sort()).toEqual(['lead-1', 'lead-2']);
    expect(s3.json(partKey(prefix, 'Quote')).records[0]).toMatchObject({ id: 'quote-1', lead_id: 'lead-1', total: 22600, quote_number: 'TC-9001' });
    // 3 users, read once (the User entity has no paging/count).
    expect(s3.json(partKey(prefix, 'User')).records).toHaveLength(3);
    // Empty entities produce no part file; the manifest describes the whole run.
    expect(s3.keys(prefix + 'entities/AICallQueue/')).toEqual([]);
    const manifest = s3.json(prefix + 'manifest.json');
    expect(manifest.verification_status).toBe('verified');
    expect(manifest.totals).toMatchObject({ entities: 121, entities_verified: 121, records: 2 + 1 + 1 + 1 + 3, objects: run.file_count + 1 });
    expect(manifest.entities.find((e) => e.name === 'User')).toMatchObject({ completeness: 'single_capped_read', expected_records: null, count_ok: null });
    expect(manifest.entities.find((e) => e.name === 'Lead')).toMatchObject({ expected_records: 2, records: 2, count_ok: true, count_drift: 0, parts: 1, verified: true });
    expect(run.file_count).toBe(5);
    expect(run.objects_found).toBe(5); // listed before the manifest is written
    expect(fin.json.unexported_entities).toEqual([]);
    expect(nonBackupWrites(env, ['BackupRun'])).toEqual([]);
  });

  it('verification fails a run when an uploaded part is missing or has the wrong size', async () => {
    freeze();
    const { env, s3 } = await backupEnv();
    const fn = await loadFunction('backupDatabaseToS3', env);
    const runId = (await fn.call({ action: 'start' })).json.run.id;
    await fn.call({ action: 'process', run_id: runId });
    const prefix = env.records('BackupRun')[0].prefix;
    s3.objects.delete(partKey(prefix, 'Lead'));
    s3.put(partKey(prefix, 'Quote'), '{"truncated":');
    const fin = await fn.call({ action: 'finalize', run_id: runId });
    expect(fin.json.run).toMatchObject({ status: 'partial', verified: false, missing_object_count: 1, size_mismatch_count: 1 });
    expect(fin.json.verification.missing_objects).toEqual([partKey(prefix, 'Lead')]);
    expect(fin.json.verification.size_mismatches).toEqual([partKey(prefix, 'Quote')]);
    expect(s3.json(prefix + 'manifest.json').verification_status).toBe('incomplete');
    // finalize is idempotent once terminal
    expect((await fn.call({ action: 'finalize', run_id: runId })).json).toMatchObject({ done: true, run: { status: 'partial' } });
  });

  it('a record count higher than what was read (data missed) blocks verification for that entity', async () => {
    freeze();
    const { env } = await backupEnv();
    const realCount = env.store.count.bind(env.store);
    env.store.count = async (entity, q) => (entity === 'Lead' ? 5 : realCount(entity, q));
    const { run } = await manualBackup(env);
    expect(run).toMatchObject({ status: 'partial', verified: false, count_mismatches: 1 });
    expect(run.entity_progress.find((e) => e.name === 'Lead')).toMatchObject({ count_ok: false, count_drift: -3, verified: false });
  });

  it('an entity that cannot be read is retried on later slices (4 attempts), then reported as unexported and the run is partial', async () => {
    freeze();
    const { env } = await backupEnv();
    const realFind = env.store.find.bind(env.store);
    env.store.find = async (entity, o) => { if (entity === 'Customer') throw new Error('database unavailable'); return realFind(entity, o); };
    const fn = await loadFunction('backupDatabaseToS3', env);
    const runId = (await fn.call({ action: 'start' })).json.run.id;
    let step = await fn.call({ action: 'process', run_id: runId });
    expect(step.json).toMatchObject({ done: false, run: { status: 'exporting', entities_failed: 1, failed_entities: ['Customer'] } });
    expect((await fn.call({ action: 'finalize', run_id: runId })).status).toBe(409); // retries left
    for (let i = 0; i < 3; i++) step = await fn.call({ action: 'process', run_id: runId });
    const cust = step.json.run.entity_progress.find((e) => e.name === 'Customer');
    expect(cust).toMatchObject({ status: 'failed', attempts: 4, error: 'database unavailable' });
    expect(step.json).toMatchObject({ done: true, run: { status: 'exported' } });
    const fin = await fn.call({ action: 'finalize', run_id: runId });
    expect(fin.json.run).toMatchObject({ status: 'partial', verified: false, failed_entities: ['Customer'] });
    expect(fin.json.unexported_entities).toEqual([{ name: 'Customer', error: 'database unavailable' }]);
  });

  it('an S3 permission error on upload fails that entity with the S3 message', async () => {
    freeze();
    const { env, fn, s3 } = await backupEnv();
    s3.faults.push((req, { key }) => (req.method === 'PUT' && key.includes('/entities/Quote/') ? { status: 403, body: '<Error><Code>AccessDenied</Code><Message>Access Denied</Message></Error>' } : undefined));
    const runId = (await fn.call({ action: 'start' })).json.run.id;
    const step = await fn.call({ action: 'process', run_id: runId });
    const q = step.json.run.entity_progress.find((e) => e.name === 'Quote');
    expect(q.status).toBe('failed');
    expect(q.error).toMatch(/^Upload failed for backups\/daily\/.*entities\/Quote\/part-0001\.json - AccessDenied: Access Denied$/);
  });

  it('refuses to start when the bucket is unreachable or AWS secrets are missing; only admins may run it', async () => {
    freeze();
    let { env, fn, s3 } = await backupEnv();
    s3.faults.push((req) => (req.method === 'HEAD' ? { status: 403, body: '' } : undefined));
    let res = await fn.call({ action: 'start' });
    expect(res.status).toBe(502);
    expect(res.json).toMatchObject({ step: 'verify_bucket', bucket: 'tc-backups-test' });
    expect(env.records('BackupRun')).toEqual([]);

    ({ env, fn } = await backupEnv({ secrets: { AWS_ACCESS_KEY_ID: 'x', AWS_REGION: 'garbage' } }));
    res = await fn.call({ action: 'start' });
    expect(res.status).toBe(500);
    expect(res.json.error).toBe('Missing AWS configuration secret(s): AWS_SECRET_ACCESS_KEY, AWS_S3_BACKUP_BUCKET');
    expect(env.fetchCalls()).toEqual([]);

    ({ env, fn } = await backupEnv({ user: rep, users: [] }));
    expect((await fn.call({ action: 'start' })).status).toBe(403);
    expect(env.writes()).toEqual([]);
  });

  it('get returns the latest run; process/finalize need a run id; unknown actions are rejected', async () => {
    freeze();
    const { fn } = await backupEnv({ extra: { BackupRun: [{ id: 'old-run', status: 'completed', prefix: 'backups/daily/x/' }] } });
    expect((await fn.call({})).json.run.id).toBe('old-run');
    expect((await fn.call({ action: 'get', run_id: 'nope' })).json.run).toBeNull();
    expect((await fn.call({ action: 'process' })).status).toBe(400);
    expect((await fn.call({ action: 'finalize' })).status).toBe(400);
    expect((await fn.call({ action: 'process', run_id: 'nope' })).status).toBe(404);
    expect((await fn.call({ action: 'wipe' })).status).toBe(400);
    expect((await fn.call({ action: 'process', run_id: 'old-run' })).json).toMatchObject({ done: true });
  });

  it('scheduled runs do not read the database outside 02:00-07:00 Toronto', async () => {
    freeze(OUT_WINDOW);
    const { env, fn } = await backupEnv();
    const runId = (await fn.call({ action: 'start', trigger: 'scheduled' })).json.run.id;
    const res = await fn.call({ action: 'process', run_id: runId });
    expect(res.json).toMatchObject({ done: false, paused: true });
    expect(env.calls((e) => e.type === 'entity' && e.op === 'list' && e.entity === 'Lead')).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D24: calendar meetings are included in a verified backup', async () => {
    freeze();
    const { env, s3 } = await backupEnv({ extra: { CalendarMeeting: [{ id: 'mtg-1', title: 'Weekly sales meeting' }] } });
    const { run } = await manualBackup(env);
    expect(run.verified).toBe(true);
    expect(s3.keys(run.prefix + 'entities/CalendarMeeting/')).toHaveLength(1);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D24: a backup that could only export 500 of 501 users is not reported as verified', async () => {
    freeze();
    const many = Array.from({ length: 500 }, (_, i) => ({ id: `u-${i}`, email: `user${i}@example.test`, role: 'user' }));
    const { env, s3 } = await backupEnv({ users: many });
    const { run } = await manualBackup(env);
    const exported = s3.json(partKey(run.prefix, 'User')).records.length;
    expect(exported === 501 || run.verified === false).toBe(true);
  });
});

describe('runScheduledBackup (nightly driver)', () => {
  const driverEnv = async (o = {}) => {
    const r = await backupEnv(o);
    return { ...r, drv: await loadFunction('runScheduledBackup', r.env) };
  };
  const audits = (env) => env.records('BackupAuditLog').map((a) => a.event);
  const policy = (env) => env.records('BackupPolicy')[0];

  it('nightly start: runs a verified backup, emails every admin, starts the monthly copy and sets retention without expiring daily backups yet', async () => {
    freeze();
    const { env, s3, drv } = await driverEnv();
    const otherRule = '<Rule><ID>someone-elses-rule</ID><Filter><Prefix>logs/</Prefix></Filter><Status>Enabled</Status><Expiration><Days>7</Days></Expiration></Rule>';
    s3.lifecycle = `<LifecycleConfiguration>${otherRule}</LifecycleConfiguration>`;
    const res = await drv.call({ mode: 'start' });
    expect(res.json).toMatchObject({ ok: true, mode: 'run', status: 'completed', verified: true, entities_completed: 121, entity_total: 121, remaining: 0 });

    const [run] = env.records('BackupRun');
    expect(run).toMatchObject({ trigger: 'scheduled', triggered_by_name: 'Scheduled nightly job', run_date: '2026-11-17', verified: true });
    expect(audits(env)).toEqual(expect.arrayContaining(['run_started', 'run_completed', 'backup_success_alert', 'notification_sent', 'monthly_snapshot_started', 'retention_deferred']));
    expect(audits(env)).not.toContain('plan_incomplete');

    const mails = env.integrationCalls('SendEmail').map((c) => c.args);
    expect(mails.map((m) => m.to).sort()).toEqual(['admin2@example.test', 'admin@example.test']); // admins only, lower-cased, not the rep
    expect(mails[0]).toMatchObject({ template_name: 'BackupAlert', variables: { alert_label: 'backup verified', run_status: 'completed', run_entities: '121 of 121', run_records: '9' } }); // 8 business/user records + the run_started audit entry

    expect(env.records('MonthlyBackup')[0]).toMatchObject({ month_key: '2026-11', status: 'copying', source_run_id: run.id, source_prefix: run.prefix, attempts: 1 });
    // No monthly point verified yet: only the monthly rule is written; the other team's rule is kept.
    expect(s3.lifecycle).toContain('<ID>tricoast-os-backup-monthly</ID>');
    expect(s3.lifecycle).toContain('<Days>365</Days>');
    expect(s3.lifecycle).not.toContain('tricoast-os-backup-daily');
    expect(s3.lifecycle).toContain(otherRule);
    expect(policy(env)).toMatchObject({ last_run_id: run.id, last_status: 'completed', last_verified: true, last_success_notified_run_id: run.id, lifecycle_status: 'deferred', plan_entity_count: 121 });

    // --- next 5-minute tick: the monthly copy is made and verified, then daily expiry switches on.
    const tick = await drv.call({ mode: 'tick' });
    expect(tick.json).toMatchObject({ ok: true, mode: 'monthly', status: 'completed', month_key: '2026-11', objects_copied: 7 }); // Lead, Quote, ServiceLineItem, Customer, User, BackupAuditLog parts + manifest
    const monthly = env.records('MonthlyBackup')[0];
    expect(monthly).toMatchObject({ status: 'completed', verified: true, objects_copied: 7, manifest_copied: true, object_mismatch_count: 0, byte_mismatch: false });
    const monthlyKeys = s3.keys(monthly.target_prefix);
    expect(monthlyKeys).toHaveLength(7);
    expect(monthly.target_prefix).toMatch(/^backups\/monthly\/2026-11\/run-/);
    expect(s3.objects.get(monthly.target_prefix + 'manifest.json')).toBe(s3.objects.get(run.prefix + 'manifest.json'));
    expect(s3.lifecycle).toContain('<ID>tricoast-os-backup-daily</ID><Filter><Prefix>backups/daily/</Prefix></Filter><Status>Enabled</Status><Expiration><Days>30</Days></Expiration>');
    expect(s3.lifecycle).toContain(otherRule);
    expect(audits(env)).toEqual(expect.arrayContaining(['monthly_snapshot_completed', 'retention_applied']));
    expect(policy(env)).toMatchObject({ lifecycle_status: 'applied', monthly_snapshot_count: 1 });

    // --- the nightly trigger firing again the same night does not start a second run.
    const again = await drv.call({ mode: 'start' });
    expect(again.json.ok).toBe(true);
    expect(env.records('BackupRun')).toHaveLength(1);
    expect(audits(env)).toContain('start_already_ran');
    // Only the pipeline's own records were written: no business data touched.
    expect(nonBackupWrites(env, ['BackupRun', 'BackupPolicy', 'BackupAuditLog', 'MonthlyBackup'])).toEqual([]);
  });

  it('a run stuck for over 2 hours is closed as incomplete (admins alerted) so tonight\'s backup still starts', async () => {
    freeze();
    const threeHoursAgo = new Date(Date.parse(IN_WINDOW) - 3 * 3600_000).toISOString();
    const { env, drv } = await driverEnv({ extra: { BackupRun: [{ id: 'stale', status: 'exporting', trigger: 'scheduled', run_date: '2026-11-16', updated_date: threeHoursAgo, created_date: threeHoursAgo, entities_completed: 10, entity_total: 121 }] } });
    const res = await drv.call({ mode: 'start' });
    expect(res.json.status).toBe('completed');
    const stale = env.records('BackupRun').find((r) => r.id === 'stale');
    expect(stale.status).toBe('partial');
    expect(stale.notes).toEqual(['The nightly job replaced this run: it made no progress for over 2 hours.']);
    expect(audits(env)).toContain('stale_run_abandoned');
    const labels = env.integrationCalls('SendEmail').map((c) => c.args.variables.alert_label);
    expect(labels).toContain('backup incomplete');
    expect(labels).toContain('backup verified');
  });

  it('a verified backup far smaller than recent ones is flagged and admins get a "small" alert instead of success', async () => {
    freeze();
    const prior = [1, 2, 3].map((i) => ({ id: `prior-${i}`, status: 'completed', verified: true, exported_records: 1000, run_date: `2026-11-1${i}`, trigger: 'scheduled', created_date: `2026-11-1${i}T08:00:00.000Z` }));
    const { env, drv } = await driverEnv({ extra: { BackupRun: prior, MonthlyBackup: [{ id: 'm', month_key: '2026-11', status: 'completed', verified: true }] } });
    await drv.call({ mode: 'start' });
    expect(audits(env)).toContain('small_backup_detected');
    expect(audits(env)).not.toContain('backup_success_alert');
    expect(env.integrationCalls('SendEmail').map((c) => c.args.variables.alert_label)).toEqual(['backup is unusually small', 'backup is unusually small']);
  });

  it('a failing monthly copy is recorded as failed with the S3 error; an unreadable lifecycle is reported, not guessed', async () => {
    freeze();
    const { env, s3, drv } = await driverEnv();
    await drv.call({ mode: 'start' });
    s3.faults.push((req) => (req.headers['x-amz-copy-source'] ? { status: 403, body: '<Error><Code>AccessDenied</Code><Message>no copy</Message></Error>' } : undefined));
    const tick = await drv.call({ mode: 'tick' });
    expect(tick.json).toMatchObject({ mode: 'monthly', status: 'failed', error: 'AccessDenied: no copy' });
    expect(env.records('MonthlyBackup')[0]).toMatchObject({ status: 'failed', error: 'AccessDenied: no copy' });
    expect(audits(env)).toContain('monthly_snapshot_failed');
    expect(policy(env).notes).toEqual(['The 2026-11 monthly recovery point failed: AccessDenied: no copy']);

    // Idle pass with a broken lifecycle read (just after the failure, so the month is not retried yet).
    s3.faults.push((req, { url }) => (url.search === '?lifecycle' ? { status: 500, body: '<Error><Code>InternalError</Code><Message>try later</Message></Error>' } : undefined));
    const idle = await drv.call({ mode: 'tick' });
    expect(idle.json).toMatchObject({ mode: 'idle', monthly_job: null, retention: { applied: false, error: 'InternalError: try later' } });
    expect(audits(env)).toContain('retention_check_failed');
    expect(policy(env).lifecycle_status).toBe('error');
  });

  it('a failed monthly copy is retried against the newest verified run on the next nightly backup', async () => {
    freeze();
    const { env, drv } = await driverEnv({ extra: { MonthlyBackup: [{ id: 'm-failed', month_key: '2026-11', status: 'failed', attempts: 1, error: 'boom', source_run_id: 'older', source_prefix: 'backups/daily/2026-11-01/run-x/' }] } });
    await drv.call({ mode: 'start' });
    const [run] = env.records('BackupRun');
    expect(env.records('MonthlyBackup')[0]).toMatchObject({ id: 'm-failed', status: 'copying', attempts: 2, source_run_id: run.id, last_key: '', objects_copied: 0 });
    expect(audits(env)).toContain('monthly_snapshot_retry');
  });

  it('when the bucket is unreachable the nightly start is blocked and audited; no run is created', async () => {
    freeze();
    const { env, s3, drv } = await driverEnv();
    s3.faults.push((req) => (req.method === 'HEAD' ? { status: 404, body: '<Error><Code>NoSuchBucket</Code><Message>gone</Message></Error>' } : undefined));
    const res = await drv.call({ mode: 'start' });
    expect(res.json).toMatchObject({ mode: 'start', status: 'blocked', error: 'NoSuchBucket: gone' });
    expect(env.records('BackupRun')).toEqual([]);
    expect(audits(env)).toContain('backup_config_unreachable');
  });

  it('a pipeline step error on an active run is audited and retried next pass (ok: false)', async () => {
    freeze();
    const { env, drv } = await driverEnv({ extra: { BackupRun: [{ id: 'active', status: 'exporting', trigger: 'manual', entity_progress: [] }] } });
    env.onInvoke('backupDatabaseToS3', () => ({ error: 'slice crashed' }));
    const res = await drv.call({ mode: 'tick' });
    expect(res.json).toMatchObject({ ok: false, mode: 'run', run_id: 'active', error: 'slice crashed' });
    expect(audits(env)).toEqual(['step_failed']);
    expect(policy(env).next_action).toBe('Retrying after a failed step: slice crashed');
  });

  it('outside the backup window the driver does nothing; without AWS secrets it audits the misconfiguration; non-admins are refused', async () => {
    freeze(OUT_WINDOW);
    let { env, drv } = await driverEnv();
    expect((await drv.call({ mode: 'start' })).json).toMatchObject({ mode: 'paused' });
    expect(env.records('BackupRun')).toEqual([]);

    freeze();
    ({ env, drv } = await driverEnv({ secrets: {} }));
    const res = await drv.call({ mode: 'start' });
    expect(res.status).toBe(500);
    expect(env.records('BackupAuditLog')).toEqual([expect.objectContaining({ event: 'backup_config_missing', severity: 'error', actor_email: 'admin@example.test' })]);

    ({ env, drv } = await driverEnv({ user: rep, users: [] }));
    expect((await drv.call({ mode: 'start' })).status).toBe(403);
    expect(env.writes()).toEqual([]);
  });

  // A2 / D24 (needs live test): IF the schedule runs with no user, the backup never runs and
  // no one is told. Passing documents that behaviour; it does not prove the platform does this.
  it('A2/D24 risk: a scheduled pass with no logged-in user is refused, writes nothing and alerts no one', async () => {
    freeze();
    const { env, drv } = await driverEnv();
    const res = await drv.call({ mode: 'start' }, { anonymous: true });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(env.writes()).toEqual([]);
    expect(env.emails()).toEqual([]);
  });

  // When fixed, change it.fails to it
  // The nightly schedule runs as the admin who created it. If that person is later
  // demoted, tonight's backup is refused. Correct behaviour: the refusal is recorded
  // and the remaining admins are told, so backups don't stop unnoticed.
  it.fails('KNOWN BUG D24: when the schedule owner is no longer an admin, the refused backup is audited and admins are alerted', async () => {
    freeze();
    const { env, drv } = await driverEnv({ user: { ...admin, role: 'user' }, users: [admin2] });
    const res = await drv.call({ mode: 'start' });
    expect(res.status).toBe(403);
    expect(audits(env).length + env.emails().length).toBeGreaterThan(0);
  });

  // When fixed, change it.fails to it
  // Backups save each attachment's link, not the file. If the file store is lost or
  // a file is deleted, the backup can't bring it back.
  it.fails('KNOWN BUG D24: a verified backup contains the uploaded files themselves, not just their links', async () => {
    freeze();
    const { env, s3 } = await backupEnv({ extra: { QuoteAttachment: [{ id: 'att-1', quote_id: 'quote-1', file_name: 'scope.pdf', file_url: 'https://files.example.test/scope.pdf' }] } });
    const { run } = await manualBackup(env);
    const nonRecordObjects = s3.keys(run.prefix).filter((k) => !k.includes('/entities/') && !k.endsWith('manifest.json'));
    expect(nonRecordObjects.length).toBeGreaterThan(0);
  });

  // When fixed, change it.fails to it
  // A scheduled run still exporting at 07:00 pauses ("resumes at 02:00"). At 02:00 the
  // nightly start sees no progress for 19 hours, closes it as incomplete and starts over,
  // so a backup that needs more than one night's window never finishes. The live run on
  // Nov 22, 2026 took 4 h 8 min of the 5-hour window (Live System Log L14).
  it.fails('KNOWN BUG NEW-BK-2: a backup paused by the 07:00 cut-off is resumed the next night, not thrown away', async () => {
    freeze('2026-11-17T07:00:00.000Z'); // 02:00 Toronto
    const lastNight = '2026-11-16T11:59:00.000Z'; // 06:59 Toronto, just before the pause
    const { env, drv } = await driverEnv({ extra: { BackupRun: [{ id: 'paused', status: 'exporting', trigger: 'scheduled', run_date: '2026-11-16', started_at: '2026-11-16T07:00:00.000Z', updated_date: lastNight, created_date: lastNight, entities_completed: 100, entity_total: 121 }] } });
    await drv.call({ mode: 'start' });
    expect(env.records('BackupRun').find((r) => r.id === 'paused').status).not.toBe('partial');
  });

  it.todo('D24: a verified backup can be restored into a separate test app, keeping record ids so customer links still work');
});

describe('testBackupRecovery (dry run)', () => {
  const recoveryEnv = async (o) => {
    const r = await backupEnv(o);
    return { ...r, rec: await loadFunction('testBackupRecovery', r.env) };
  };
  // A hand-built backup: every plan entity is listed, only the given ones have records.
  const craft = async (s3, prefix, parts) => {
    const { BACKUP_ENTITY_NAMES } = await import('../../base44/shared/backupPlan.ts');
    const entities = BACKUP_ENTITY_NAMES.map((name) => {
      const recs = parts[name];
      if (recs) s3.put(partKey(prefix, name), { entity: name, part: 1, record_count: recs.length, records: recs });
      return { name, status: 'completed', verified: true, parts: recs ? 1 : 0, records: recs ? recs.length : 0 };
    });
    s3.put(prefix + 'manifest.json', { backup: { prefix }, totals: {}, entities, verification_status: 'verified' });
  };

  it('validates a real backup read-only: broken links from live business records are critical, from logs historical; never "recoverable"', async () => {
    freeze();
    const data = businessData();
    data.Quote.push({ id: 'quote-orphan', lead_id: 'lead-deleted', total: 500 });
    data.AICallLog = [{ id: 'log-1', lead_id: 'lead-gone' }];
    const { env, rec } = await recoveryEnv({ data });
    const { runId } = await manualBackup(env);
    const res = await rec.call({ run_id: runId });
    expect(res.json).toMatchObject({ ok: true, status: 'warning' });
    const rep_ = res.json.report;
    expect(rep_).toMatchObject({ missing_entities: [], ids_valid: true, ids_unique: true, critical_count: 1, historical_count: 1, critical_affected_records: 1, record_total: 10 });
    expect(rep_.reference_groups).toEqual(expect.arrayContaining([
      expect.objectContaining({ from_entity: 'Quote', field: 'lead_id', to_entity: 'Lead', classification: 'critical', count: 1, sample_values: ['lead-deleted'] }),
      expect.objectContaining({ from_entity: 'AICallLog', field: 'lead_id', to_entity: 'Lead', classification: 'historical', count: 1 }),
    ]));
    const [record] = env.records('RecoveryTest');
    expect(record).toMatchObject({ run_id: runId, status: 'warning', recoverable: false, isolated_restore_tested: false, tested_by_email: 'admin@example.test', manifest_valid: true });
    expect(record.restore_requirements[0]).toMatch(/Never restore into the production app/);
    expect(env.records('BackupAuditLog').map((a) => a.event)).toEqual(['recovery_test_warning']);
    // The dry run only reads S3: no PUTs.
    const before = env.fetchCalls().length;
    await rec.call({ run_id: runId });
    expect(env.fetchCalls().slice(before).every((c) => c.method === 'GET')).toBe(true);
    expect(nonBackupWrites(env, ['BackupRun', 'RecoveryTest', 'BackupAuditLog'])).toEqual([]);
  });

  it('fails a backup whose manifest is missing, or whose part file is corrupt or disagrees with the manifest', async () => {
    freeze();
    const { env, s3, rec } = await recoveryEnv();
    let res = await rec.call({ prefix: 'backups/daily/none/' });
    expect(res.json).toMatchObject({ ok: false, status: 'failed', manifest_status: 'not_found' });
    expect(env.records('RecoveryTest')[0]).toMatchObject({ status: 'failed', manifest_valid: false, recoverable: false });

    await craft(s3, 'backups/daily/c/', { Lead: [{ id: 'l1' }] });
    s3.put(partKey('backups/daily/c/', 'Lead'), '{not json');
    res = await rec.call({ prefix: 'backups/daily/c/' });
    expect(res.json.status).toBe('failed');
    expect(res.json.report.corrupt_json).toBe(true);

    await craft(s3, 'backups/daily/m/', { Lead: [{ id: 'l1' }, { id: 'l2' }] });
    const man = s3.json('backups/daily/m/manifest.json');
    man.entities.find((e) => e.name === 'Lead').records = 3;
    s3.put('backups/daily/m/manifest.json', man);
    res = await rec.call({ prefix: 'backups/daily/m/' });
    expect(res.json.status).toBe('failed');
    expect(res.json.report.count_mismatches).toEqual([{ entity: 'Lead', manifest_count: 3, part_count: 2 }]);

    s3.put('backups/daily/bad/manifest.json', '{"backup":{}}');
    res = await rec.call({ prefix: 'backups/daily/bad/' });
    expect(res.json.manifest_status).toBe('missing_fields');
  });

  it('only verified completed runs can be tested; a run or prefix is required; admins only', async () => {
    freeze();
    let { env, rec } = await recoveryEnv({ extra: { BackupRun: [{ id: 'p', status: 'partial', verified: false }] } });
    expect((await rec.call({ run_id: 'p' })).status).toBe(409);
    expect((await rec.call({ run_id: 'missing' })).status).toBe(404);
    expect((await rec.call({})).status).toBe(400);
    expect(env.records('RecoveryTest')).toEqual([]);
    ({ env, rec } = await recoveryEnv({ user: rep, users: [] }));
    expect((await rec.call({ prefix: 'backups/x/' })).status).toBe(403);
  });

  // When fixed, change it.fails to it
  it.fails('NEW-BK-1: a backup with duplicate record ids inside one entity does not pass the recovery test', async () => {
    freeze();
    const { s3, rec } = await recoveryEnv();
    await craft(s3, 'backups/daily/dup/', { Quote: [{ id: 'q1', total: 100 }, { id: 'q1', total: 999 }] });
    const res = await rec.call({ prefix: 'backups/daily/dup/' });
    expect(res.json.report.duplicate_id_count).toBe(1);
    expect(res.json.status).toBe('failed');
  });
});

describe('runRestoreDrill (isolated, in memory)', () => {
  const drillEnv = async (o) => {
    const r = await backupEnv(o);
    return { ...r, drill: await loadFunction('runRestoreDrill', r.env) };
  };

  it('replays a sample restore in memory from a verified backup and writes only the drill record and audit entry', async () => {
    freeze();
    const { env, drill } = await drillEnv();
    const { run } = await manualBackup(env);
    const res = await drill.call({ prefix: run.prefix, run_id: run.id, confirmation: ' RESTORE TEST ', sample_size: 99 });
    expect(res.json).toMatchObject({ ok: true, status: 'passed' });
    const [d] = env.records('RestoreDrill');
    expect(d).toMatchObject({ mode: 'in_memory_simulation', production_writes: 0, confirmed: true, executed_by_email: 'admin@example.test', sample_size_per_entity: 25, ids_preserved: false, status: 'passed' });
    expect(d.records_sampled).toBe(5); // Customer 1 + Lead 2 + Quote 1 + ServiceLineItem 1
    expect(d.audit.map((a) => a.step)).toEqual(['confirmed', 'isolation', 'manifest', 'sample', 'validated']);
    expect(env.records('BackupAuditLog')[0]).toMatchObject({ event: 'restore_drill_passed', detail: { production_writes: 0 } });
    expect(nonBackupWrites(env, ['BackupRun', 'RestoreDrill', 'BackupAuditLog'])).toEqual([]);
  });

  it('never reads card-vault or credential entities even when asked to', async () => {
    freeze();
    const { env, drill } = await drillEnv({ extra: { CustomerCardVault: [{ id: 'card-1', last4: '4242' }] } });
    const { run } = await manualBackup(env);
    const before = env.fetchCalls().length;
    const res = await drill.call({ prefix: run.prefix, confirmation: 'RESTORE TEST', entities: ['CustomerCardVault', 'Lead'] });
    expect(res.json.ok).toBe(true);
    const read = env.fetchCalls().slice(before).map((c) => c.url);
    expect(read.some((u) => u.includes('CustomerCardVault'))).toBe(false);
    expect(read.some((u) => u.includes('/entities/Lead/'))).toBe(true);
  });

  it('refuses without the typed confirmation, refuses any production target, and refuses unverified backups', async () => {
    freeze();
    const { env, s3, drill } = await drillEnv();
    expect((await drill.call({ prefix: 'backups/daily/x/' })).status).toBe(400);
    const prod = await drill.call({ prefix: 'backups/daily/x/', confirmation: 'RESTORE TEST', target: 'production' });
    expect(prod.status).toBe(403);
    expect(prod.json.error).toBe('Production restore is not enabled. Only the isolated test restore is available.');
    expect((await drill.call({ prefix: 'other/x/', confirmation: 'RESTORE TEST' })).status).toBe(400);
    s3.put('backups/daily/u/manifest.json', { verification_status: 'incomplete', entities: [] });
    expect((await drill.call({ prefix: 'backups/daily/u/', confirmation: 'RESTORE TEST' })).status).toBe(409);
    expect((await drill.call({ prefix: 'backups/daily/none/', confirmation: 'RESTORE TEST' })).json.ok).toBe(false);
    s3.put('backups/daily/e/manifest.json', { verification_status: 'verified', entities: [{ name: 'Lead', records: 0 }] });
    expect((await drill.call({ prefix: 'backups/daily/e/', confirmation: 'RESTORE TEST' })).json.error).toBe('No restorable entities were selected.');
    expect(env.writes()).toEqual([]);
  });
});
