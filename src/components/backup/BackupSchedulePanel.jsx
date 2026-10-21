import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { CalendarClock, CheckCircle2, Layers, BellRing } from 'lucide-react';
import { formatBytes, formatDuration } from '@/lib/backupFormat';

const BACKUP_TIMEZONE = 'America/Toronto';
const BACKUP_HOUR = 2;

function timezoneOffsetMs(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const value = {};
  parts.forEach((part) => {
    value[part.type] = part.value;
  });
  const asUtc = Date.UTC(
    Number(value.year),
    Number(value.month) - 1,
    Number(value.day),
    Number(value.hour) % 24,
    Number(value.minute),
    Number(value.second)
  );
  return asUtc - date.getTime();
}

/** The next 2:00 AM in the company's timezone, expressed as an instant. */
function nextBackupRun() {
  const now = new Date();
  let offset = timezoneOffsetMs(now, BACKUP_TIMEZONE);
  const wall = new Date(now.getTime() + offset);
  let target = Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate(), BACKUP_HOUR, 0, 0);
  if (target <= wall.getTime()) target += 24 * 60 * 60 * 1000;
  let instant = target - offset;
  // Re-read the offset at the candidate instant so a daylight saving change lands right.
  offset = timezoneOffsetMs(new Date(instant), BACKUP_TIMEZONE);
  instant = target - offset;
  return new Date(instant);
}

function Metric({ label, value, hint }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold">{value}</p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export default function BackupSchedulePanel() {
  const policyQuery = useQuery({
    queryKey: ['backupPolicy'],
    queryFn: async () => {
      const page = await base44.entities.BackupPolicy.filter({}, { sort: '-updated_date', limit: 1 });
      return (page.items || [])[0] || null;
    },
    refetchInterval: 60000,
  });

  const lastSuccessQuery = useQuery({
    queryKey: ['backupLastSuccess'],
    queryFn: async () => {
      const page = await base44.entities.BackupRun.filter(
        { status: 'completed', verified: true },
        { sort: '-created_date', limit: 1 }
      );
      return (page.items || [])[0] || null;
    },
    refetchInterval: 60000,
  });

  const latestRunQuery = useQuery({
    queryKey: ['backupLatestRun'],
    queryFn: async () => {
      const page = await base44.entities.BackupRun.filter({}, { sort: '-created_date', limit: 1 });
      return (page.items || [])[0] || null;
    },
    refetchInterval: 60000,
  });

  const monthlyQuery = useQuery({
    queryKey: ['backupMonthlyPoints'],
    queryFn: async () => {
      const page = await base44.entities.MonthlyBackup.filter(
        { status: 'completed', verified: true },
        { sort: '-created_date', limit: 12 }
      );
      return page.items || [];
    },
    refetchInterval: 60000,
  });

  const policy = policyQuery.data;
  const lastSuccess = lastSuccessQuery.data;
  const latestRun = latestRunQuery.data;
  const monthlyPoints = monthlyQuery.data || [];
  const nextRun = nextBackupRun();
  const lifecycleOk = policy?.lifecycle_status === 'applied';

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2">
            <CalendarClock className="w-5 h-5 text-primary" />
            Automatic backup
          </CardTitle>
          <p className="text-sm text-muted-foreground mt-1">
            {policy?.schedule_label || 'Every day at 2:00 AM America/Toronto'} · driver every{' '}
            {policy?.driver_interval_minutes || 5} minutes
          </p>
        </div>
        <Badge className={policy?.enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}>
          {policy?.enabled ? 'Schedule active' : 'Not started yet'}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <Metric label="Next scheduled backup" value={nextRun.toLocaleString()} hint="2:00 AM Toronto" />
          <Metric
            label="Last successful backup"
            value={lastSuccess?.completed_at ? new Date(lastSuccess.completed_at).toLocaleString() : '—'}
            hint={
              lastSuccess
                ? (lastSuccess.trigger === 'scheduled' ? 'Scheduled' : 'Manual') + ' · Backup day ' + lastSuccess.run_date
                : 'No verified run yet'
            }
          />
          <Metric
            label="Duration"
            value={lastSuccess?.duration_ms ? formatDuration(lastSuccess.duration_ms) : policy?.last_duration_ms ? formatDuration(policy.last_duration_ms) : '—'}
            hint={policy?.last_status ? 'Last run: ' + policy.last_status : undefined}
          />
          <Metric
            label="Storage usage"
            value={policy?.storage_bytes ? formatBytes(policy.storage_bytes) : '—'}
            hint={
              policy?.storage_objects
                ? policy.storage_objects.toLocaleString() + ' files · listed ' +
                  (policy.storage_listed_at ? new Date(policy.storage_listed_at).toLocaleString() : '')
                : 'Measured every few hours'
            }
          />
          <Metric
            label="Verification"
            value={latestRun?.verified ? 'Verified' : 'Not verified'}
            hint={
              latestRun
                ? (latestRun.trigger === 'scheduled' ? 'Scheduled' : 'Manual') +
                  ' · Data sets: ' + (latestRun.entities_completed || 0) + ' / ' + (latestRun.entity_total || 0)
                : undefined
            }
          />
          <Metric
            label="Recovery points"
            value={(policy?.daily_retention_days || 30) + ' daily · ' + monthlyPoints.length + ' monthly'}
            hint={(policy?.monthly_retention_days || 365) + ' day monthly window'}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge className={lifecycleOk ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}>
            <Layers className="w-3 h-3 mr-1" />
            {lifecycleOk
              ? 'Retention in force'
              : policy?.lifecycle_status === 'error'
                ? 'Retention not applied'
                : policy?.lifecycle_status === 'deferred'
                  ? 'Monthly rule only'
                  : 'Retention pending'}
          </Badge>
          <span>
            {policy?.lifecycle_rules?.length
              ? policy.lifecycle_rules.join(' · ')
              : policy?.lifecycle_status === 'error'
                ? policy?.notes?.[0] || 'The retention policy could not be read or written with the backup credentials.'
                : 'Lifecycle rules are written once a monthly recovery point exists, so the only backup is never expired.'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge className="bg-blue-100 text-blue-800">
            <BellRing className="w-3 h-3 mr-1" />
            Admin alerts on
          </Badge>
          <span>
            Administrators are emailed when a run fails, finishes without verification, or holds well under{' '}
            {policy?.small_backup_threshold_pct || 80}% of the recent average.
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>
            {policy?.plan_entity_count || 0} data sets in the plan
            {policy?.next_action ? ' · ' + policy.next_action : ''}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}