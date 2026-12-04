import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { HardDriveDownload, Loader2, AlertTriangle } from 'lucide-react';
import { backupStatusMeta, formatBytes, formatDuration } from '@/lib/backupFormat';
import BackupRunProgress from '@/components/backup/BackupRunProgress';

function Metric({ label, value, hint }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold">{value}</p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export default function BackupStatusPanel({ run, running, phase, onStart }) {
  const progress = Array.isArray(run?.entity_progress) ? run.entity_progress : [];
  const total = progress.length || run?.entity_total || 0;
  const done = progress.filter((entity) => entity.status === 'completed' || entity.status === 'failed').length;
  const meta = backupStatusMeta(run?.status);
  const failedEntities = progress.filter((entity) => entity.status === 'failed');

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2">
            <HardDriveDownload className="w-5 h-5 text-primary" />
            Manual database backup
          </CardTitle>
          <p className="text-sm text-muted-foreground mt-1">
            Every entity is exported to JSON and uploaded to S3, then checked against the bucket listing.
          </p>
        </div>
        <Button onClick={onStart} disabled={running}>
          {running ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <HardDriveDownload className="w-4 h-4 mr-2" />}
          {running ? 'Backing up…' : 'Backup Now'}
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {!run ? (
          <p className="text-sm text-muted-foreground">
            No backup has been run yet. Choose Backup Now to export and verify the full database.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Badge className={meta.className}>{meta.label}</Badge>
              {run.trigger ? (
                <Badge className="bg-slate-100 text-slate-700">
                  {run.trigger === 'scheduled' ? 'Scheduled' : 'Manual'}
                </Badge>
              ) : null}
              <span className="text-sm text-muted-foreground">
                Started {run.started_at ? new Date(run.started_at).toLocaleString() : '—'}
                {run.completed_at ? ' · finished ' + new Date(run.completed_at).toLocaleString() : ''}
              </span>
              {run.verified ? (
                <Badge className="bg-emerald-100 text-emerald-800">Verified end to end</Badge>
              ) : (
                <Badge className="bg-amber-100 text-amber-800">Not verified</Badge>
              )}
            </div>

            {running ? (
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">{phase}</p>
                <BackupRunProgress run={run} />
              </div>
            ) : null}

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              <Metric label="Entities exported" value={done + ' / ' + total} />
              <Metric label="Records" value={(run.exported_records || 0).toLocaleString()} hint={(run.expected_records || 0).toLocaleString() + ' expected'} />
              <Metric label="Files uploaded" value={(run.file_count || 0).toLocaleString()} />
              <Metric label="Data size" value={formatBytes(run.exported_bytes)} />
              <Metric label="Objects verified" value={(run.objects_found || 0) + ' / ' + (run.objects_expected || 0)} />
              <Metric label="Duration" value={run.duration_ms ? formatDuration(run.duration_ms) : '—'} />
            </div>

            {run.file_archive?.refs_found || run.file_archive?.status === 'archiving' ? (
              <div className="rounded-lg border p-3">
                <p className="text-sm font-medium">
                  Attachments: {(run.archived_file_count || 0).toLocaleString()} of{' '}
                  {(run.file_archive?.refs_found || 0).toLocaleString()} copied
                  {run.file_archive?.refs_found
                    ? ' (' +
                      Math.min(
                        100,
                        Math.round(((run.archived_file_count || 0) / run.file_archive.refs_found) * 100)
                      ) +
                      '%)'
                    : ''}
                  {run.file_archive?.reused
                    ? ' · ' + run.file_archive.reused.toLocaleString() + ' reused'
                    : ''}
                  {run.archived_file_bytes ? ' · ' + formatBytes(run.archived_file_bytes) : ''}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Files referenced by the exported records are copied into the same backup folder
                  (files/objects), so a restore returns the attachments with the records that use them.
                </p>
                {run.archived_file_failed ? (
                  <p className="text-xs text-amber-800 mt-1">
                    {run.archived_file_failed} file(s) could not be copied — they are listed in the
                    manifest's files.failures.
                  </p>
                ) : null}
              </div>
            ) : null}

            {run.failed_entities?.length ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="flex items-center gap-2 text-sm font-medium text-amber-900">
                  <AlertTriangle className="w-4 h-4" />
                  {run.failed_entities.length} entity(ies) could not be exported completely
                </p>
                <ul className="mt-1 space-y-1">
                  {failedEntities.map((entity) => (
                    <li key={entity.name} className="text-xs text-amber-900">
                      <span className="font-medium">{entity.name}</span>
                      {entity.error ? ': ' + entity.error : ''}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {run.notes?.length ? (
              <div className="rounded-lg border p-3">
                {run.notes.map((note) => (
                  <p key={note} className="text-xs text-muted-foreground">
                    {note}
                  </p>
                ))}
              </div>
            ) : null}

            <div className="text-xs text-muted-foreground space-y-1">
              <p>Backup folder: {run.prefix || '—'}</p>
              <p>Manifest: {run.manifest_key || 'written during verification'}</p>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}