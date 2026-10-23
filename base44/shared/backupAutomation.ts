// Shared pieces of the unattended backup automation: the policy record, the audit trail,
// the S3 lifecycle rules that hold 30 daily and 12 monthly recovery points, the
// "unusually small" check and the administrator alert.
//
// Nothing here reads secrets or talks to S3 directly - the calling function owns the AWS
// client and passes what it needs; this module only shapes policy, audit and message data.
import {
  BACKUP_ENTITY_NAMES,
  DRIVER_CRON,
  DRIVER_INTERVAL_MINUTES,
  RETENTION_DAILY_DAYS,
  RETENTION_MONTHLY_DAYS,
  SCHEDULE_CRON,
  SCHEDULE_LABEL,
  SCHEDULE_TIMEZONE,
} from './backupPlan.ts';
import { retryWithBackoff } from './retryWithBackoff.ts';

const nowIso = () => new Date().toISOString();

/** A run in one of these states is in flight and must not be joined by a second run. */
export const ACTIVE_RUN_STATUSES = ['exporting', 'exported', 'verifying'];

/** How long a monthly copy may work per tick, and how much of the bucket a storage read may walk. */
export const MONTHLY_COPY_BUDGET_MS = 60000;
export const STORAGE_LIST_MAX_PAGES = 120;
export const STORAGE_REFRESH_MS = 6 * 60 * 60 * 1000;
export const LIFECYCLE_RECHECK_MS = 24 * 60 * 60 * 1000;

/** The lifecycle rules this automation owns; anything else in the bucket is preserved. */
export const DAILY_RULE_ID = 'tricoast-os-backup-daily';
export const MONTHLY_RULE_ID = 'tricoast-os-backup-monthly';
export const OUR_LIFECYCLE_IDS = [DAILY_RULE_ID, MONTHLY_RULE_ID];

export const BACKUP_POLICY_DEFAULTS = {
  enabled: true,
  schedule_cron: SCHEDULE_CRON,
  schedule_label: SCHEDULE_LABEL,
  schedule_timezone: SCHEDULE_TIMEZONE,
  driver_cron: DRIVER_CRON,
  driver_interval_minutes: DRIVER_INTERVAL_MINUTES,
  daily_retention_days: RETENTION_DAILY_DAYS,
  monthly_retention_days: RETENTION_MONTHLY_DAYS,
  lifecycle_status: 'pending',
  lifecycle_rules: [],
  notify_on_failure: true,
  small_backup_threshold_pct: 80,
  monthly_snapshot_count: 0,
  plan_entity_count: BACKUP_ENTITY_NAMES.length,
  plan_entities: BACKUP_ENTITY_NAMES,
  plan_recorded_at: nowIso(),
  notes: [],
  updated_at: nowIso(),
};

// ---------------------------------------------------------------- policy record

/** The newest policy record, created from the defaults the first time it is needed. */
export async function loadBackupPolicy(base44) {
  // Reads are retried: the platform limits entity traffic per minute, and a throttled
  // read must not fail the whole backup pass.
  const page = await retryWithBackoff(() =>
    base44.asServiceRole.entities.BackupPolicy.filter({}, { sort: '-updated_date', limit: 1 })
  );
  const existing = (page.items || [])[0];
  if (existing) return existing;

  const created = await base44.asServiceRole.entities.BackupPolicy.create({ ...BACKUP_POLICY_DEFAULTS });
  const again = await retryWithBackoff(() =>
    base44.asServiceRole.entities.BackupPolicy.filter({}, { sort: '-updated_date', limit: 1 })
  );
  return (again.items || [])[0] || created;
}

export async function saveBackupPolicy(base44, policy, patch) {
  const merged = { ...patch, updated_at: nowIso() };
  const saved = await retryWithBackoff(() => base44.asServiceRole.entities.BackupPolicy.update(policy.id, merged));
  Object.assign(policy, merged);
  return saved;
}

/**
 * Reconciles the policy's "latest run" fields from the actual run records, so the dashboard
 * reflects a verified run even when it finished outside runScheduledBackup (a manual Backup
 * Now). The run's own `trigger` field is the source of truth for Manual vs Scheduled: this
 * only copies status, timing and record totals, never the trigger, so a manual run is never
 * mislabelled as scheduled. `last_success_at` / `last_records` / `last_verified` follow the
 * latest completed-and-verified run (cleared when none exists); `last_run_id` / `last_status`
 * follow the latest terminal run of any kind, so an incomplete run is shown as such.
 */
export async function reconcilePolicyFromLatestRun(base44, policy) {
  const latestPage = await retryWithBackoff(() =>
    base44.asServiceRole.entities.BackupRun.filter({}, { sort: '-created_date', limit: 1 })
  );
  const latest = (latestPage.items || [])[0] || null;
  if (!latest) return { patch: {}, reconciled: false, latestTerminal: null, latestVerified: null };
  if (!['completed', 'partial', 'failed'].includes(latest.status)) {
    return { patch: {}, reconciled: false, latestTerminal: null, latestVerified: null };
  }

  const verifiedPage = await retryWithBackoff(() =>
    base44.asServiceRole.entities.BackupRun.filter({ status: 'completed', verified: true }, { sort: '-created_date', limit: 1 })
  );
  const latestVerified = (verifiedPage.items || [])[0] || null;

  const patch: Record<string, unknown> = {
    last_run_id: latest.id,
    last_status: latest.status,
    last_run_started_at: latest.started_at || null,
    last_duration_ms: latest.duration_ms || 0,
  };
  if (latestVerified) {
    patch.last_success_at = latestVerified.completed_at || latestVerified.updated_date || nowIso();
    patch.last_records = latestVerified.exported_records || 0;
    patch.last_verified = true;
    patch.next_action =
      (latestVerified.trigger === 'scheduled' ? 'Scheduled' : 'Manual') + ' backup verified ' + latestVerified.run_date;
  } else {
    patch.last_success_at = null;
    patch.last_records = 0;
    patch.last_verified = false;
    patch.next_action =
      'Latest run is ' + latest.status + ' (' + (latest.trigger === 'scheduled' ? 'scheduled' : 'manual') +
      '); no verified recovery point yet';
  }

  const reconciled = policy.last_run_id !== latest.id || policy.last_status !== latest.status;
  return { patch, reconciled, latestTerminal: latest, latestVerified };
}

// ---------------------------------------------------------------- audit trail

/**
 * Appends one audit entry. An audit write must never break a backup, so a failure is
 * reported on the console and ignored - the run record itself still carries the outcome.
 */
export async function writeBackupAudit(base44, event, { severity = 'info', message, run_id = '', month_key = '', detail = {}, actor_email = '' } = {}) {
  try {
    await base44.asServiceRole.entities.BackupAuditLog.create({
      at: nowIso(),
      event,
      severity,
      message,
      run_id,
      month_key,
      detail,
      actor_email,
    });
  } catch (error: any) {
    console.warn('Backup audit write failed (' + event + '): ' + String((error && error.message) || error));
  }
}

// ---------------------------------------------------------------- lifecycle rules

function dailyRuleXml(days: number) {
  return (
    '<Rule><ID>' + DAILY_RULE_ID + '</ID>' +
    '<Filter><Prefix>backups/daily/</Prefix></Filter>' +
    '<Status>Enabled</Status>' +
    '<Expiration><Days>' + days + '</Days></Expiration>' +
    '</Rule>'
  );
}

function monthlyRuleXml(days: number) {
  return (
    '<Rule><ID>' + MONTHLY_RULE_ID + '</ID>' +
    '<Filter><Prefix>backups/monthly/</Prefix></Filter>' +
    '<Status>Enabled</Status>' +
    '<Expiration><Days>' + days + '</Days></Expiration>' +
    '</Rule>'
  );
}

/**
 * The rules to write: the monthly point always, the 30-day daily expiry only once a
 * monthly recovery point actually exists - so the daily set is never expired while it is
 * the only valid backup.
 */
export function backupLifecycleRules({ includeDailyRule, dailyDays = RETENTION_DAILY_DAYS, monthlyDays = RETENTION_MONTHLY_DAYS }) {
  const rules = [];
  if (includeDailyRule) rules.push(dailyRuleXml(dailyDays));
  rules.push(monthlyRuleXml(monthlyDays));
  return rules.join('');
}

export function lifecycleRuleLabels({ includeDailyRule, dailyDays = RETENTION_DAILY_DAYS, monthlyDays = RETENTION_MONTHLY_DAYS }) {
  const labels = ['Monthly recovery points kept ' + monthlyDays + ' days (backups/monthly/)'];
  labels.push(
    includeDailyRule
      ? 'Daily backups kept ' + dailyDays + ' days (backups/daily/)'
      : 'Daily expiry not applied yet: the daily set stays until a monthly recovery point exists'
  );
  return labels;
}

/** A comparable signature of the rules this automation owns, ignoring any others. */
export function ourLifecycleSignature(xml: string) {
  const blocks = xml.match(/<Rule>[\s\S]*?<\/Rule>/g) || [];
  return blocks
    .map((block) => {
      const id = (block.match(/<ID>([\s\S]*?)<\/ID>/) || [])[1] || '';
      if (!OUR_LIFECYCLE_IDS.includes(id)) return '';
      const prefix = (block.match(/<Prefix>([\s\S]*?)<\/Prefix>/) || [])[1] || '';
      const days = (block.match(/<Expiration>[\s\S]*?<Days>([\s\S]*?)<\/Days>/) || [])[1] || '';
      return id + '|' + prefix + '|' + days;
    })
    .filter(Boolean)
    .sort()
    .join(';');
}

export function desiredLifecycleSignature(options: { includeDailyRule: boolean; dailyDays?: number; monthlyDays?: number }) {
  return ourLifecycleSignature(backupLifecycleRules(options));
}

/**
 * The retention rules actually stored in the bucket, read back from S3's own configuration -
 * this is what the dashboard reports as being in force.
 */
export function describeLifecycleRules(xml: string) {
  const blocks = xml.match(/<Rule>[\s\S]*?<\/Rule>/g) || [];
  return blocks
    .map((block) => {
      const id = (block.match(/<ID>([\s\S]*?)<\/ID>/) || [])[1] || '';
      if (!OUR_LIFECYCLE_IDS.includes(id)) return null;
      const prefix = (block.match(/<Prefix>([\s\S]*?)<\/Prefix>/) || [])[1] || '';
      const days = Number((block.match(/<Expiration>[\s\S]*?<Days>([\s\S]*?)<\/Days>/) || [])[1] || 0);
      const status = (block.match(/<Status>([\s\S]*?)<\/Status>/) || [])[1] || '';
      return { id, prefix, days, status };
    })
    .filter(Boolean);
}

/**
 * Our rules plus every rule the bucket already had, so writing retention never removes a
 * lifecycle policy somebody else set on the same bucket.
 */
export function mergeLifecycleRules(existingXml: string, ourRulesXml: string) {
  const blocks = (existingXml.match(/<Rule>[\s\S]*?<\/Rule>/g) || []).filter((block) => {
    const id = (block.match(/<ID>([\s\S]*?)<\/ID>/) || [])[1] || '';
    return !OUR_LIFECYCLE_IDS.includes(id);
  });
  return ourRulesXml + blocks.join('');
}

// ---------------------------------------------------------------- signals and alerts

/**
 * A verified run holding far fewer records than recent runs is worth a look: it usually
 * means reads were refused and recorded as unexported data sets.
 */
export async function isUnusuallySmall(base44, run, thresholdPct = 80) {
  const page = await retryWithBackoff(() =>
    base44.asServiceRole.entities.BackupRun.filter({ status: 'completed', verified: true }, { sort: '-created_date', limit: 8 })
  );
  const prior = (page.items || []).filter((entry) => entry.id !== run.id && Number(entry.exported_records) > 0);
  if (prior.length < 3) return false;
  const average = prior.reduce((sum, entry) => sum + Number(entry.exported_records || 0), 0) / prior.length;
  return Number(run.exported_records || 0) < average * (Number(thresholdPct) / 100);
}

export async function resolveAdminEmails(base44, limit = 10) {
  const users = await retryWithBackoff(() => base44.asServiceRole.entities.User.list());
  const emails = (Array.isArray(users) ? users : [])
    .filter((entry) => entry && entry.role === 'admin' && entry.email)
    .map((entry) => String(entry.email).trim().toLowerCase());
  return [...new Set(emails)].slice(0, limit);
}

function formatInstant(value) {
  if (!value) return 'not recorded';
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: SCHEDULE_TIMEZONE,
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(value)) + ' (Toronto)';
  } catch (e) {
    return String(value);
  }
}

function formatDurationText(ms) {
  const seconds = Math.round((Number(ms) || 0) / 1000);
  if (!seconds) return 'not recorded';
  if (seconds < 60) return seconds + ' seconds';
  const minutes = Math.floor(seconds / 60);
  return minutes + ' min ' + (seconds % 60) + ' s';
}

function formatBytesText(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return value + ' B';
  if (value < 1024 * 1024) return (value / 1024).toFixed(1) + ' KB';
  if (value < 1024 * 1024 * 1024) return (value / (1024 * 1024)).toFixed(1) + ' MB';
  return (value / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
}

/** The values the BackupAlert email is filled with. */
export function alertVariables(kind, run) {
  const label = kind === 'failed' ? 'backup failed' : kind === 'small' ? 'backup is unusually small' : kind === 'success' ? 'backup verified' : 'backup incomplete';
  const reason =
    kind === 'failed'
      ? 'The scheduled database backup did not produce a recovery point.'
      : kind === 'small'
        ? 'The backup completed and verified, but it holds far fewer records than the recent average.'
        : kind === 'success'
          ? 'The scheduled database backup completed and every data set was verified against the storage listing, so it is a valid recovery point.'
          : 'The scheduled database backup finished without full verification, so it is not a recovery point yet.';
  const action =
    kind === 'failed'
      ? 'The next scheduled run starts again at 2:00 AM. If this repeats, review the run detail and the automation state on the dashboard.'
      : kind === 'success'
        ? 'No action is required. The next scheduled run starts again at 2:00 AM.'
        : 'Open the dashboard to review the run. Unverified data sets are retried by the next run, and every run keeps its own folder.';

  return {
    alert_label: label,
    alert_reason: reason,
    run_action: action,
    run_status: String(run.status || 'unknown'),
    run_started: formatInstant(run.started_at),
    run_finished: formatInstant(run.completed_at),
    run_duration: formatDurationText(run.duration_ms),
    run_entities: (run.entities_completed || 0) + ' of ' + (run.entity_total || 0),
    run_records: Number(run.exported_records || 0).toLocaleString('en-CA'),
    run_files: Number(run.file_count || 0).toLocaleString('en-CA'),
    run_size: formatBytesText(run.exported_bytes),
    run_unexported: (run.failed_entities || []).length ? (run.failed_entities || []).join(', ') : 'none',
    run_prefix: run.prefix || 'not recorded',
  };
}

/**
 * Emails every administrator through the designed BackupAlert template. Sending is
 * best-effort: the audit trail records what happened either way.
 */
export async function sendBackupAlert(base44, kind, run) {
  const recipients = await resolveAdminEmails(base44);
  if (!recipients.length) {
    await writeBackupAudit(base44, 'notification_skipped', {
      severity: 'warning',
      message: 'No administrator email address was available for the backup alert',
      run_id: run.id,
    });
    return { sent: false, reason: 'no_recipients' };
  }

  const variables = alertVariables(kind, run);
  // SendEmail accepts a single address only, so one message is sent per administrator.
  let sent = 0;
  const failures: string[] = [];
  for (const recipient of recipients) {
    try {
      await base44.integrations.Core.SendEmail({ to: recipient, template_name: 'BackupAlert', variables });
      sent += 1;
    } catch (error: any) {
      failures.push(recipient + ': ' + String((error && error.message) || error));
    }
  }

  if (sent === 0) {
    await writeBackupAudit(base44, 'notification_failed', {
      severity: 'error',
      message: 'The backup alert could not be sent to any administrator: ' + failures.join('; '),
      run_id: run.id,
      detail: { recipients, failures },
    });
    return { sent: false, error: failures.join('; ') };
  }

  await writeBackupAudit(base44, 'notification_sent', {
    severity: failures.length ? 'warning' : 'info',
    message:
      'Administrators were emailed that the ' + variables.alert_label +
      ' (' + sent + ' of ' + recipients.length + ' recipient(s))' +
      (failures.length ? ' — ' + failures.length + ' failed' : ''),
    run_id: run.id,
    detail: { kind, recipients, sent, failures },
  });
  return { sent: true, recipients, sent_count: sent };
}