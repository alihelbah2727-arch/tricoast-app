import { inBackupReadWindow } from '../../shared/backupTrafficWindow.ts';
// TriCoast OS - unattended database backup driver.
//
// The nightly schedule ('start') begins a run; a 5-minute schedule ('tick') advances
// whichever run is in flight by exactly one bounded step - one export slice, or the
// verification step - so the job never competes with normal OS traffic. Only one run can
// be in flight at a time, an interrupted run resumes from its saved cursor (no part file
// is ever rewritten), the daily folder stays until a monthly recovery point exists,
// and administrators are emailed when a run fails, is incomplete or is unusually small.
// The nightly start always creates that night's run first: a monthly recovery point copy that
// is still in progress is advanced on the driver passes, never at the expense of the night.
// Every step is written to BackupAuditLog.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import {
  BACKUP_ENTITY_NAMES,
  RETENTION_MONTHLY_DAYS,
  RETENTION_DAILY_DAYS,
  STALE_RUN_MS,
  localDateIso,
  monthKeyFor,
  monthlyPrefixFor,
} from '../../shared/backupPlan.ts';
import {
  readAwsConfig,
  createS3Client,
  headBucket,
  listObjectsPage,
  copyObject,
  getBucketLifecycle,
  putBucketLifecycle,
} from '../../shared/s3BackupClient.ts';
import { retryWithBackoff } from '../../shared/retryWithBackoff.ts';
import {
  ACTIVE_RUN_STATUSES,
  LIFECYCLE_RECHECK_MS,
  MONTHLY_COPY_BUDGET_MS,
  STORAGE_LIST_MAX_PAGES,
  STORAGE_REFRESH_MS,
  backupLifecycleRules,
  describeLifecycleRules,
  desiredLifecycleSignature,
  isUnusuallySmall,
  lifecycleRuleLabels,
  loadBackupPolicy,
  mergeLifecycleRules,
  ourLifecycleSignature,
  reconcilePolicyFromLatestRun,
  saveBackupPolicy,
  sendBackupAlert,
  writeBackupAudit,
} from '../../shared/backupAutomation.ts';

const PIPELINE_FUNCTION = 'backupDatabaseToS3';
const TERMINAL_STATUSES = ['completed', 'partial', 'failed'];
const nowIso = () => new Date().toISOString();

// ---------------------------------------------------------------- pipeline access

function unpack(response: any) {
  return response && response.data ? response.data : response;
}

async function invokePipeline(base44, payload) {
  const data = unpack(await base44.functions.invoke(PIPELINE_FUNCTION, payload));
  if (!data || data.error) throw new Error(String((data && data.error) || 'The backup step returned no result'));
  return data;
}

// Every bookkeeping read/write below is retried: the platform enforces a per-minute entity
// budget, and a throttled read used to escape as a 500 - failing the driver's scheduled pass
// even though the run itself was fine and carried on from its saved cursor.
async function listRuns(base44, limit = 10) {
  const page = await retryWithBackoff(() =>
    base44.asServiceRole.entities.BackupRun.filter({}, { sort: '-created_date', limit })
  );
  return page.items || [];
}

function findActiveRun(runs) {
  return runs.find((run) => ACTIVE_RUN_STATUSES.includes(run.status)) || null;
}

function isStale(run) {
  const last = Date.parse(run.updated_date || run.started_at || '');
  return Number.isFinite(last) ? Date.now() - last > STALE_RUN_MS : false;
}

/** Matches the pipeline's own per-entity retry limit. */
const MAX_ENTITY_ATTEMPTS = 4;

/** True once every entity is settled, so only attachments and verification are left. */
function exportSettled(run) {
  const progress = run.entity_progress || [];
  if (!progress.length) return false;
  return progress.every(
    (entry) =>
      entry.status === 'completed' ||
      (entry.status === 'failed' && Number(entry.attempts || 0) >= MAX_ENTITY_ATTEMPTS)
  );
}

// ---------------------------------------------------------------- driving a run

async function driveRun(base44, config, policy, run, user) {
  let current = run;

  if (current.status === 'exporting') {
    const step = await invokePipeline(base44, { action: 'process', run_id: current.id });
    current = step.run || current;
  }

  if (current.status === 'exported' || current.status === 'verifying') {
    const step = await invokePipeline(base44, { action: 'finalize', run_id: current.id });
    current = step.run || current;
  }

  if (TERMINAL_STATUSES.includes(current.status)) {
    await finishRun(base44, config, policy, current, user, run.trigger === 'scheduled' ? 'scheduled' : 'manual');
  } else {
    await saveBackupPolicy(base44, policy, {
      last_run_id: current.id,
      last_status: current.status,
      last_run_started_at: current.started_at,
      last_duration_ms: current.duration_ms || 0,
      last_records: current.exported_records || 0,
      last_verified: false,
      next_action: 'Exporting ' + (current.entities_completed || 0) + ' of ' + (current.entity_total || 0) + ' data sets',
    });
  }

  const progress = current.entity_progress || [];
  return {
    mode: 'run',
    run_id: current.id,
    status: current.status,
    verified: !!current.verified,
    entities_completed: current.entities_completed || 0,
    entity_total: current.entity_total || 0,
    records: current.exported_records || 0,
    files: current.file_count || 0,
    remaining: progress.filter((entry) => entry.status === 'pending' || entry.status === 'in_progress').length,
  };
}

/**
 * What happens once a run reaches its final state: the audit entry, the completeness
 * check against the data set plan, the administrator alert when it is not a verified
 * recovery point, the monthly recovery point and keeping the retention rules in force.
 */
async function finishRun(base44, config, policy, run, user, trigger) {
  const planCount = BACKUP_ENTITY_NAMES.length;
  const verified = !!run.verified;
  const complete =
    run.status === 'completed' &&
    verified &&
    Number(run.entities_completed || 0) === Number(run.entity_total || 0) &&
    Number(run.entity_total || 0) === planCount;

  await writeBackupAudit(base44, run.status === 'completed' ? 'run_completed' : run.status === 'partial' ? 'run_partial' : 'run_failed', {
    severity: complete ? 'info' : 'warning',
    message: complete
      ? 'Verified backup finished: ' + run.entities_completed + ' data sets, ' + Number(run.exported_records || 0).toLocaleString('en-CA') + ' records'
      : 'Backup finished without full verification (status ' + run.status + ', ' + (run.entities_failed || 0) + ' data set(s) unexported)',
    run_id: run.id,
    actor_email: user.email,
    detail: {
      trigger,
      verified,
      entity_total: run.entity_total,
      entities_completed: run.entities_completed,
      entities_failed: run.entities_failed,
      failed_entities: run.failed_entities || [],
      count_mismatches: run.count_mismatches,
      records: run.exported_records,
      files: run.file_count,
      bytes: run.exported_bytes,
      missing_objects: run.missing_object_count,
      size_mismatches: run.size_mismatch_count,
      prefix: run.prefix,
      duration_ms: run.duration_ms,
    },
  });

  if (Number(run.entity_total || 0) !== planCount) {
    await writeBackupAudit(base44, 'plan_incomplete', {
      severity: 'warning',
      message: 'This run covered ' + run.entity_total + ' data sets while the plan lists ' + planCount,
      run_id: run.id,
      actor_email: user.email,
      detail: { entity_total: run.entity_total, plan_entity_count: planCount },
    });
  }

  const small = complete ? await isUnusuallySmall(base44, run, policy.small_backup_threshold_pct) : false;
  let successNotified = false;

  if (!complete) {
    await writeBackupAudit(base44, 'backup_incomplete_alert', {
      severity: 'warning',
      message: 'Administrators were notified that this run is not a verified recovery point',
      run_id: run.id,
      actor_email: user.email,
    });
    await sendBackupAlert(base44, run.status === 'failed' ? 'failed' : 'incomplete', run);
  } else if (small) {
    await writeBackupAudit(base44, 'small_backup_detected', {
      severity: 'warning',
      message:
        'The verified backup holds ' + Number(run.exported_records || 0).toLocaleString('en-CA') +
        ' records, far below the recent average',
      run_id: run.id,
      actor_email: user.email,
      detail: { records: run.exported_records, threshold_pct: policy.small_backup_threshold_pct },
    });
    await sendBackupAlert(base44, 'small', run);
  } else if (policy.last_success_notified_run_id !== run.id) {
    await writeBackupAudit(base44, 'backup_success_alert', {
      severity: 'info',
      message: 'Administrators were notified that this run is a verified recovery point',
      run_id: run.id,
      actor_email: user.email,
    });
    await sendBackupAlert(base44, 'success', run);
    successNotified = true;
  }

  const patch: Record<string, unknown> = {
    last_run_id: run.id,
    last_status: run.status,
    last_run_started_at: run.started_at,
    last_duration_ms: run.duration_ms || 0,
    last_records: run.exported_records || 0,
    last_verified: verified,
    plan_entity_count: planCount,
    plan_entities: BACKUP_ENTITY_NAMES,
    plan_recorded_at: nowIso(),
    next_action: complete
      ? 'Verified ' + run.run_date + ' backup finished in ' + Math.round((run.duration_ms || 0) / 60000) + ' min'
      : 'Last run did not verify; the next schedule starts again at 2:00 AM',
  };
  if (complete) patch.last_success_at = run.completed_at || nowIso();
  if (successNotified) patch.last_success_notified_run_id = run.id;
  if (Number(policy.plan_entity_count || 0) !== planCount) {
    await writeBackupAudit(base44, 'plan_changed', {
      severity: 'info',
      message: 'The backup plan now covers ' + planCount + ' data sets (was ' + (policy.plan_entity_count || 0) + ')',
      run_id: run.id,
      actor_email: user.email,
      detail: {
        plan_entity_count: planCount,
        previous: policy.plan_entity_count || 0,
        added: BACKUP_ENTITY_NAMES.filter((n) => !(policy.plan_entities || []).includes(n)),
      },
    });
  }
  await saveBackupPolicy(base44, policy, patch);

  if (complete) await startMonthlyPoint(base44, run, user);
  await ensureRetention(base44, config, policy, user);
}

// ---------------------------------------------------------------- monthly recovery point

async function startMonthlyPoint(base44, run, user) {
  const monthKey = monthKeyFor();
  const existing = await retryWithBackoff(() =>
    base44.asServiceRole.entities.MonthlyBackup.filter({ month_key: monthKey })
  );
  const settled = existing.find((job) => job.status === 'completed' || job.status === 'copying');
  if (settled) return settled;

  // A month whose copy failed is retried against the newest verified run, so a temporary
  // storage permission or network problem never costs the month its recovery point.
  const failed = existing.find((job) => job.status === 'failed');
  if (failed) {
    // Resuming the same source picks the copy up where it stopped - every key below it is
    // already in the month folder. A different source starts a clean month folder instead.
    const sameSource = failed.source_run_id === run.id && failed.source_prefix === run.prefix;
    const retried = await base44.asServiceRole.entities.MonthlyBackup.update(failed.id, {
      status: 'copying',
      source_run_id: run.id,
      source_prefix: run.prefix,
      target_prefix: sameSource
        ? failed.target_prefix
        : monthlyPrefixFor(monthKey, String(run.started_at || nowIso()).replace(/[:.]/g, '-')),
      last_key: sameSource ? failed.last_key || '' : '',
      objects_copied: sameSource ? Number(failed.objects_copied || 0) : 0,
      bytes_copied: sameSource ? Number(failed.bytes_copied || 0) : 0,
      verified: false,
      error: '',
      attempts: Number(failed.attempts || 1) + 1,
      started_at: sameSource ? failed.started_at : nowIso(),
      completed_at: null,
    });
    await writeBackupAudit(base44, 'monthly_snapshot_retry', {
      severity: 'info',
      message: 'Retrying the ' + monthKey + ' monthly recovery point against the newest verified run',
      run_id: run.id,
      month_key: monthKey,
      actor_email: user.email,
      detail: { previous_error: failed.error || '', source_prefix: run.prefix },
    });
    return retried;
  }

  const job = await base44.asServiceRole.entities.MonthlyBackup.create({
    month_key: monthKey,
    status: 'copying',
    source_run_id: run.id,
    source_prefix: run.prefix,
    target_prefix: monthlyPrefixFor(monthKey, String(run.started_at || nowIso()).replace(/[:.]/g, '-')),
    last_key: '',
    objects_copied: 0,
    bytes_copied: 0,
    attempts: 1,
    started_at: nowIso(),
  });

  await writeBackupAudit(base44, 'monthly_snapshot_started', {
    severity: 'info',
    message: 'Copying the verified run into the ' + monthKey + ' monthly recovery point',
    run_id: run.id,
    month_key: monthKey,
    actor_email: user.email,
    detail: { source_prefix: run.prefix, target_prefix: job.target_prefix },
  });
  return job;
}

async function findCopyingJob(base44) {
  const page = await retryWithBackoff(() =>
    base44.asServiceRole.entities.MonthlyBackup.filter({}, { sort: '-created_date', limit: 12 })
  );
  return (page.items || []).find((job) => job.status === 'copying') || null;
}

async function countVerifiedMonthlyPoints(base44) {
  return await retryWithBackoff(() =>
    base44.asServiceRole.entities.MonthlyBackup.count({ status: 'completed', verified: true })
  );
}

/** Lists a whole prefix, used to verify a completed monthly copy. */
async function measurePrefix(s3, config, prefix) {
  let token = '';
  let objects = 0;
  let bytes = 0;
  let hasManifest = false;
  for (let page = 0; page < 20; page++) {
    const listed = await listObjectsPage(s3, config, prefix, token);
    if (!listed.ok) return { ok: false, error: listed.error };
    for (const object of listed.objects) {
      objects += 1;
      bytes += object.size;
      if (object.key === prefix + 'manifest.json') hasManifest = true;
    }
    token = listed.next_token;
    if (!listed.is_truncated || !token) return { ok: true, objects, bytes, hasManifest };
  }
  return { ok: true, objects, bytes, hasManifest };
}

/**
 * Copies the source run into the month folder, up to a fixed budget per tick. The source
 * listing is key-ordered and the last copied key is stored, so a pass never copies a file
 * twice and an interrupted copy simply continues where it stopped.
 */
async function advanceMonthly(base44, config, policy, job, user) {
  const s3 = createS3Client(config);
  const deadline = Date.now() + MONTHLY_COPY_BUDGET_MS;
  let objects = Number(job.objects_copied || 0);
  let bytes = Number(job.bytes_copied || 0);
  let lastKey = job.last_key || '';
  let token = '';
  let listingDone = false;
  let failure = '';

  while (Date.now() < deadline && !listingDone) {
    const listed = await listObjectsPage(s3, config, job.source_prefix, token);
    if (!listed.ok) {
      failure = listed.error;
      break;
    }
    let pageFinished = true;
    for (const object of listed.objects) {
      if (object.key <= lastKey) continue;
      const target = job.target_prefix + object.key.slice(String(job.source_prefix).length);
      const copy = await copyObject(s3, config, object.key, target);
      if (!copy.ok) {
        failure = copy.error;
        break;
      }
      lastKey = object.key;
      objects += 1;
      bytes += object.size;
      if (Date.now() >= deadline) {
        pageFinished = false;
        break;
      }
    }
    if (failure) break;
    token = listed.next_token;
    // The listing counts as walked only when every page was processed to its end: a page cut
    // short by the time budget must never be mistaken for the end of the source run.
    if (pageFinished && (!listed.is_truncated || !token)) listingDone = true;
    if (!pageFinished) break;
  }

  if (failure) {
    await base44.asServiceRole.entities.MonthlyBackup.update(job.id, {
      status: 'failed',
      objects_copied: objects,
      bytes_copied: bytes,
      last_key: lastKey,
      error: failure,
      completed_at: nowIso(),
    });
    await writeBackupAudit(base44, 'monthly_snapshot_failed', {
      severity: 'error',
      message: 'The ' + job.month_key + ' monthly recovery point could not be copied: ' + failure,
      run_id: job.source_run_id,
      month_key: job.month_key,
      actor_email: user.email,
      detail: { objects_copied: objects, bytes_copied: bytes, target_prefix: job.target_prefix },
    });
    await saveBackupPolicy(base44, policy, {
      monthly_last_month_key: job.month_key,
      notes: ['The ' + job.month_key + ' monthly recovery point failed: ' + failure],
    });
    return { mode: 'monthly', status: 'failed', month_key: job.month_key, objects_copied: objects, error: failure };
  }

  if (!listingDone) {
    await base44.asServiceRole.entities.MonthlyBackup.update(job.id, {
      objects_copied: objects,
      bytes_copied: bytes,
      last_key: lastKey,
      attempts: Number(job.attempts || 1),
    });
    await saveBackupPolicy(base44, policy, {
      monthly_last_month_key: job.month_key,
      next_action: 'Copying the ' + job.month_key + ' monthly recovery point (' + objects + ' files so far)',
    });
    return { mode: 'monthly', status: 'copying', month_key: job.month_key, objects_copied: objects, bytes_copied: bytes };
  }

  // Verified against the source run's own listing rather than a running count: keys are copied
  // in order and an interrupted or overlapping pass simply continues, so the recovery point is
  // judged by what it actually holds.
  const source = await measurePrefix(s3, config, job.source_prefix);
  const target = await measurePrefix(s3, config, job.target_prefix);
  const storedObjects = target.ok ? target.objects : objects;
  const storedBytes = target.ok ? target.bytes : bytes;
  const verified =
    source.ok && target.ok && storedObjects === source.objects && storedBytes === source.bytes && target.hasManifest;

  await base44.asServiceRole.entities.MonthlyBackup.update(job.id, {
    status: verified ? 'completed' : 'failed',
    verified,
    objects_copied: storedObjects,
    bytes_copied: storedBytes,
    objects_verified: target.ok ? target.objects : 0,
    object_mismatch_count: source.ok && target.ok ? Math.abs(source.objects - target.objects) : storedObjects,
    byte_mismatch: source.ok && target.ok ? source.bytes !== target.bytes : true,
    manifest_copied: target.ok ? target.hasManifest : false,
    last_key: lastKey,
    completed_at: nowIso(),
    error: verified ? '' : 'The copied set did not match the source run',
  });

  await writeBackupAudit(base44, verified ? 'monthly_snapshot_completed' : 'monthly_snapshot_failed', {
    severity: verified ? 'info' : 'error',
    message: verified
      ? 'Monthly recovery point for ' + job.month_key + ' verified: ' + storedObjects + ' files, ' + storedBytes + ' bytes'
      : 'The ' + job.month_key + ' monthly recovery point did not verify against the source run (' +
        storedObjects + ' of ' + (source.ok ? source.objects : 0) + ' files)',
    run_id: job.source_run_id,
    month_key: job.month_key,
    actor_email: user.email,
    detail: {
      objects_copied: storedObjects,
      bytes_copied: storedBytes,
      source_objects: source.ok ? source.objects : null,
      objects_found: target.ok ? target.objects : null,
      manifest: target.ok ? target.hasManifest : false,
    },
  });

  if (verified) {
    await saveBackupPolicy(base44, policy, {
      monthly_last_month_key: job.month_key,
      monthly_snapshot_count: await countVerifiedMonthlyPoints(base44),
      next_action: 'Monthly recovery point for ' + job.month_key + ' verified',
    });
    await ensureRetention(base44, config, policy, user);
  }

  return { mode: 'monthly', status: verified ? 'completed' : 'failed', month_key: job.month_key, objects_copied: objects, bytes_copied: bytes };
}

// ---------------------------------------------------------------- retention

/**
 * Keeps the retention rules in force. The 30-day daily expiry is only written once a
 * verified monthly recovery point exists, and rules the bucket already had are preserved,
 * so no backup is ever expired while it is the only one that exists.
 */
async function ensureRetention(base44, config, policy, user) {
  const s3 = createS3Client(config);
  const monthlyPoints = await countVerifiedMonthlyPoints(base44);
  const includeDailyRule = monthlyPoints > 0;
  const options = { includeDailyRule, dailyDays: RETENTION_DAILY_DAYS, monthlyDays: RETENTION_MONTHLY_DAYS };

  const current = await getBucketLifecycle(s3, config);
  if (!current.ok) {
    await writeBackupAudit(base44, 'retention_check_failed', {
      severity: 'warning',
      message: 'The bucket lifecycle configuration could not be read: ' + current.error,
      actor_email: user.email,
    });
    await saveBackupPolicy(base44, policy, {
      lifecycle_status: 'error',
      lifecycle_checked_at: nowIso(),
      notes: ['Lifecycle read failed: ' + current.error],
    });
    return { applied: false, error: current.error };
  }

  if (ourLifecycleSignature(current.xml) === desiredLifecycleSignature(options)) {
    await saveBackupPolicy(base44, policy, {
      lifecycle_status: includeDailyRule ? 'applied' : 'deferred',
      lifecycle_rules: lifecycleRuleLabels(options),
      lifecycle_checked_at: nowIso(),
    });
    return { applied: true, unchanged: true, includeDailyRule, stored: describeLifecycleRules(current.xml) };
  }

  const written = await putBucketLifecycle(s3, config, mergeLifecycleRules(current.xml, backupLifecycleRules(options)));
  if (!written.ok) {
    await writeBackupAudit(base44, 'retention_apply_failed', {
      severity: 'error',
      message: 'The retention rules could not be written: ' + written.error,
      actor_email: user.email,
    });
    await saveBackupPolicy(base44, policy, {
      lifecycle_status: 'error',
      lifecycle_checked_at: nowIso(),
      notes: ['Lifecycle write failed: ' + written.error],
    });
    return { applied: false, error: written.error };
  }

  // Read the configuration straight back, so what is reported everywhere is what S3 stores.
  const confirmed = await getBucketLifecycle(s3, config);
  const stored = confirmed.ok ? describeLifecycleRules(confirmed.xml) : [];
  const inForce = confirmed.ok && ourLifecycleSignature(confirmed.xml) === desiredLifecycleSignature(options);
  if (!inForce) {
    await writeBackupAudit(base44, 'retention_apply_failed', {
      severity: 'error',
      message:
        'The retention rules were written but the bucket did not confirm them: ' +
        (confirmed.ok ? 'the stored configuration differs' : confirmed.error),
      actor_email: user.email,
      detail: { stored_rules: stored },
    });
    await saveBackupPolicy(base44, policy, {
      lifecycle_status: 'error',
      lifecycle_checked_at: nowIso(),
      notes: ['The retention write was not confirmed by S3'],
    });
    return { applied: false, error: 'The bucket did not confirm the retention rules', stored };
  }

  await writeBackupAudit(base44, includeDailyRule ? 'retention_applied' : 'retention_deferred', {
    severity: 'info',
    message: includeDailyRule
      ? 'Retention in force: daily backups kept ' + RETENTION_DAILY_DAYS + ' days, monthly recovery points kept ' + RETENTION_MONTHLY_DAYS + ' days'
      : 'Retention set for monthly recovery points only: the daily folders stay until the first monthly point exists',
    actor_email: user.email,
    detail: { include_daily_rule: includeDailyRule, verified_monthly_points: monthlyPoints, stored_rules: stored },
  });
  await saveBackupPolicy(base44, policy, {
    lifecycle_status: includeDailyRule ? 'applied' : 'deferred',
    lifecycle_rules: lifecycleRuleLabels(options),
    lifecycle_checked_at: nowIso(),
    lifecycle_applied_at: nowIso(),
  });
  return { applied: true, includeDailyRule, stored };
}

// ---------------------------------------------------------------- storage + plan

async function measureStorage(config) {
  const s3 = createS3Client(config);
  let token = '';
  let objects = 0;
  let bytes = 0;
  let dailyBytes = 0;
  let monthlyBytes = 0;

  for (let page = 0; page < STORAGE_LIST_MAX_PAGES; page++) {
    const listed = await listObjectsPage(s3, config, 'backups/', token);
    if (!listed.ok) return { ok: false, error: listed.error };
    for (const object of listed.objects) {
      objects += 1;
      bytes += object.size;
      if (object.key.startsWith('backups/monthly/')) monthlyBytes += object.size;
      else dailyBytes += object.size;
    }
    token = listed.next_token;
    if (!listed.is_truncated || !token) return { ok: true, objects, bytes, dailyBytes, monthlyBytes, partial: false };
  }
  return { ok: true, objects, bytes, dailyBytes, monthlyBytes, partial: true };
}

/**
 * Begins the month's recovery point from the newest verified run when the month has no record
 * at all yet, so a month is never skipped because its run finished before the copy could start.
 * A month whose copy already failed is left to the next verified run, not retried every pass.
 */
async function pickUpMonthlyPoint(base44, user) {
  const monthKey = monthKeyFor();
  const monthJobs = await retryWithBackoff(() =>
    base44.asServiceRole.entities.MonthlyBackup.filter({ month_key: monthKey }, { limit: 12 })
  );
  const records = monthJobs.items || [];
  if (records.some((job) => job.status === 'completed' || job.status === 'copying')) return null;
  if (records.length) {
    // A failed copy is retried by the next verified run, and here on the next driver pass.
    const lastAttempt = Math.max(...records.map((job) => Date.parse(job.completed_at || job.updated_date || '') || 0));
    if (Date.now() - lastAttempt < 5 * 60 * 1000) return null;
  }

  const runs = await retryWithBackoff(() =>
    base44.asServiceRole.entities.BackupRun.filter({ status: 'completed', verified: true }, { sort: '-created_date', limit: 6 })
  );
  const run = (runs.items || []).find((entry) => String(entry.run_date || '').startsWith(monthKey));
  if (!run) return null;

  return await startMonthlyPoint(base44, run, user);
}

/** Keeps the dashboard's summary fresh while no run needs the driver. */
async function refreshPolicy(base44, config, policy, user) {
  const patch: Record<string, unknown> = {};
  const planCount = BACKUP_ENTITY_NAMES.length;

  if (Number(policy.plan_entity_count || 0) !== planCount) {
    await writeBackupAudit(base44, 'plan_changed', {
      severity: 'info',
      message: 'The backup plan now covers ' + planCount + ' data sets (was ' + (policy.plan_entity_count || 0) + ')',
      actor_email: user.email,
      detail: { plan_entity_count: planCount, previous: policy.plan_entity_count || 0 },
    });
    patch.plan_entity_count = planCount;
    patch.plan_entities = BACKUP_ENTITY_NAMES;
    patch.plan_recorded_at = nowIso();
  }

  const storageDue = !policy.storage_listed_at || Date.now() - Date.parse(policy.storage_listed_at) > STORAGE_REFRESH_MS;
  if (storageDue) {
    const usage = await measureStorage(config);
    if (usage.ok) {
      patch.storage_objects = usage.objects;
      patch.storage_bytes = usage.bytes;
      patch.storage_daily_bytes = usage.dailyBytes;
      patch.storage_monthly_bytes = usage.monthlyBytes;
      patch.storage_listed_at = nowIso();
    }
  }

  patch.monthly_snapshot_count = await countVerifiedMonthlyPoints(base44);

  const rec = await reconcilePolicyFromLatestRun(base44, policy);
  if (rec.reconciled) Object.assign(patch, rec.patch);

  if (Object.keys(patch).length) await saveBackupPolicy(base44, policy, patch);

  if (rec.reconciled && rec.latestTerminal) {
    await writeBackupAudit(base44, 'policy_reconciled', {
      severity: 'info',
      message:
        'Backup policy updated from the latest ' +
        (rec.latestTerminal.trigger === 'scheduled' ? 'scheduled' : 'manual') +
        ' run (' + rec.latestTerminal.status + ', ' + rec.latestTerminal.run_date + ')',
      run_id: rec.latestTerminal.id,
      actor_email: user.email,
      detail: {
        last_run_id: rec.latestTerminal.id,
        last_status: rec.latestTerminal.status,
        trigger: rec.latestTerminal.trigger,
        has_verified: !!rec.latestVerified,
      },
    });
  }

  const monthlyJob = await pickUpMonthlyPoint(base44, user);

  // 'deferred' and 'pending' are re-checked on every idle pass so the daily expiry starts
  // the moment the first monthly recovery point exists; an error backs off to once a day.
  const lifecycleDue =
    !policy.lifecycle_checked_at ||
    ['pending', 'deferred'].includes(String(policy.lifecycle_status)) ||
    Date.now() - Date.parse(policy.lifecycle_checked_at) > LIFECYCLE_RECHECK_MS;
  const retention = lifecycleDue ? await ensureRetention(base44, config, policy, user) : null;

  return {
    mode: 'idle',
    storage_objects: policy.storage_objects || 0,
    storage_bytes: policy.storage_bytes || 0,
    monthly_snapshot_count: policy.monthly_snapshot_count || 0,
    monthly_job: monthlyJob ? monthlyJob.status : null,
    plan_entity_count: planCount,
    retention: retention
      ? { applied: !!retention.applied, stored: retention.stored || null, error: retention.error || null }
      : null,
  };
}

// ---------------------------------------------------------------- start / tick

/**
 * The run already started for a given local backup date, if any. A run closed as failed or
 * incomplete does not count, so the nightly trigger can still start a fresh one for that date.
 */
async function findRunForDate(base44, runDate) {
  const page = await retryWithBackoff(() =>
    base44.asServiceRole.entities.BackupRun.filter({ run_date: runDate }, { sort: '-created_date', limit: 5 })
  );
  const records = Array.isArray(page) ? page : page.items || [];
  return records.find((run) => !['failed', 'partial'].includes(String(run.status))) || null;
}

async function startScheduledRun(base44, config, policy, user) {
  const s3 = createS3Client(config);
  const reachable = await headBucket(s3, config);
  if (!reachable.ok) {
    await writeBackupAudit(base44, 'backup_config_unreachable', {
      severity: 'error',
      message: 'The nightly backup could not start: the bucket is not reachable (' + reachable.error + ')',
      actor_email: user.email,
    });
    return { mode: 'start', status: 'blocked', error: reachable.error };
  }

  const started = await invokePipeline(base44, { action: 'start', trigger: 'scheduled' });
  const run = started.run;
  await writeBackupAudit(base44, 'run_started', {
    severity: 'info',
    message: 'Nightly backup started: ' + (run.entity_total || 0) + ' data sets to export',
    run_id: run.id,
    actor_email: user.email,
    detail: { trigger: 'scheduled', prefix: run.prefix, run_date: run.run_date },
  });
  await saveBackupPolicy(base44, policy, {
    last_run_id: run.id,
    last_status: run.status,
    last_run_started_at: run.started_at,
    last_verified: false,
    next_action: 'Nightly backup started',
  });
  return await driveRun(base44, config, policy, run, user);
}

async function tick(base44, config, policy, user, mode) {
  const runs = await listRuns(base44);
  let active = findActiveRun(runs);

  // Copying attachments and verifying uploads read no database records, so a run whose
  // export is finished keeps moving around the clock. Gating those passes on the read
  // window is what left a run's archive frozen from 07:00 until 02:00, after which it
  // looked stale enough for the nightly job to throw away.
  const carryOn = !!active && (active.status !== 'exporting' || exportSettled(active));
  if (!carryOn && !inBackupReadWindow()) return {
    mode: 'paused', reason: 'Scheduled bulk work resumes at 02:00 America/Toronto.',
  };

  // An in-flight run that has not moved for hours cannot be resumed by waiting, and it
  // must not block tonight's backup: it is reported as incomplete and replaced. A run
  // whose export finished is never replaced while it is still copying files.
  const archiveWedged = !!active && active.file_archive?.status === 'failed';
  const exportStalled = !!active && !exportSettled(active) && isStale(active);
  if (active && active.status === 'exporting' && mode === 'start' && (archiveWedged || exportStalled)) {
    const abandoned = await retryWithBackoff(() => base44.asServiceRole.entities.BackupRun.update(active.id, {
      status: 'partial',
      completed_at: nowIso(),
      notes: [
        ...(active.notes || []),
        archiveWedged
          ? 'The nightly job replaced this run: its attachment archive could not continue.'
          : 'The nightly job replaced this run: it made no progress for over 2 hours.',
      ],
    }));
    await writeBackupAudit(base44, 'stale_run_abandoned', {
      severity: 'warning',
      message: 'A run that stopped progressing was closed as incomplete so tonight\'s backup could start',
      run_id: active.id,
      actor_email: user.email,
      detail: { entities_completed: active.entities_completed, entity_total: active.entity_total, prefix: active.prefix },
    });
    await sendBackupAlert(base44, 'incomplete', abandoned || active);
    active = null;
  }

  if (active) {
    try {
      const result = await driveRun(base44, config, policy, active, user);
      return { ...result, trigger: active.trigger || 'manual' };
    } catch (error: any) {
      const message = String((error && error.message) || error);
      await writeBackupAudit(base44, 'step_failed', {
        severity: 'error',
        message: 'A backup step failed and will be retried on the next pass: ' + message,
        run_id: active.id,
        actor_email: user.email,
      });
      await saveBackupPolicy(base44, policy, { next_action: 'Retrying after a failed step: ' + message });
      return { mode: 'run', run_id: active.id, status: active.status, error: message };
    }
  }

  // The nightly trigger fires once a day, so it must always produce that night's run. A monthly
  // recovery-point copy waiting to be advanced is left to the later driver passes: advancing it
  // here spent the whole pass copying, and the night's backup was never created at all.
  if (mode === 'start') {
    const runDate = localDateIso();
    const alreadyStarted = await findRunForDate(base44, runDate);
    if (alreadyStarted) {
      await writeBackupAudit(base44, 'start_already_ran', {
        severity: 'info',
        message: 'The nightly backup for ' + runDate + ' was already started; this pass continues the work in flight',
        run_id: alreadyStarted.id,
        actor_email: user.email,
        detail: { run_date: runDate, status: alreadyStarted.status },
      });
    } else {
      try {
        return await startScheduledRun(base44, config, policy, user);
      } catch (error: any) {
        const message = String((error && error.message) || error);
        await writeBackupAudit(base44, 'run_start_failed', {
          severity: 'error',
          message: 'The nightly backup could not be started: ' + message,
          actor_email: user.email,
        });
        await saveBackupPolicy(base44, policy, { next_action: 'The last scheduled start failed: ' + message });
        return { mode: 'start', status: 'failed', error: message };
      }
    }
  }

  const copying = await findCopyingJob(base44);
  if (copying) {
    try {
      return await advanceMonthly(base44, config, policy, copying, user);
    } catch (error: any) {
      const message = String((error && error.message) || error);
      await writeBackupAudit(base44, 'step_failed', {
        severity: 'error',
        message: 'The monthly recovery point copy failed and will be retried: ' + message,
        month_key: copying.month_key,
        actor_email: user.email,
      });
      return { mode: 'monthly', status: 'error', month_key: copying.month_key, error: message };
    }
  }

  try {
    return await refreshPolicy(base44, config, policy, user);
  } catch (error: any) {
    return { mode: 'idle', error: String((error && error.message) || error) };
  }
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const mode = body.mode === 'start' ? 'start' : 'tick';

    const { config, missing } = readAwsConfig((name) => secrets.get(name));
    if (missing.length) {
      await writeBackupAudit(base44, 'backup_config_missing', {
        severity: 'error',
        message: 'AWS configuration is incomplete: ' + missing.join(', '),
        actor_email: user.email,
      });
      return Response.json({ error: 'Missing AWS configuration secret(s): ' + missing.join(', ') }, { status: 500 });
    }

    const policy = await loadBackupPolicy(base44);
    const result = await tick(base44, config, policy, user, mode);

    return Response.json({
      ok: !result.error,
      mode,
      ...result,
      policy: {
        lifecycle_status: policy.lifecycle_status,
        last_success_at: policy.last_success_at || null,
        monthly_snapshot_count: policy.monthly_snapshot_count || 0,
      },
    });
  } catch (error: any) {
    return Response.json({ error: String((error && error.message) || error) }, { status: 500 });
  }
}