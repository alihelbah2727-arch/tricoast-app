// Shared display helpers for the Database Backup dashboard.

export const BACKUP_STATUS_META = {
  exporting: { label: 'Exporting', className: 'bg-blue-100 text-blue-800' },
  exported: { label: 'Ready to verify', className: 'bg-indigo-100 text-indigo-800' },
  verifying: { label: 'Verifying', className: 'bg-indigo-100 text-indigo-800' },
  completed: { label: 'Completed', className: 'bg-emerald-100 text-emerald-800' },
  partial: { label: 'Partial', className: 'bg-amber-100 text-amber-800' },
  failed: { label: 'Failed', className: 'bg-red-100 text-red-800' },
  pending: { label: 'Pending', className: 'bg-muted text-muted-foreground' },
  in_progress: { label: 'In progress', className: 'bg-blue-100 text-blue-800' },
};

export function backupStatusMeta(status) {
  return BACKUP_STATUS_META[status] || { label: status || 'Unknown', className: 'bg-muted text-muted-foreground' };
}

export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return value + ' B';
  if (value < 1024 * 1024) return (value / 1024).toFixed(1) + ' KB';
  if (value < 1024 * 1024 * 1024) return (value / (1024 * 1024)).toFixed(1) + ' MB';
  return (value / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
}

export function formatDuration(ms) {
  const seconds = Math.round((Number(ms) || 0) / 1000);
  if (seconds < 60) return seconds + 's';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return minutes + 'm ' + rest + 's';
}

/**
 * One percentage and one sentence describing how far a run has got.
 *
 * A run moves through three stages: exporting entity data (the bulk of the work, 0-80%),
 * copying the attachments those records point at (80-100%), then verifying every uploaded
 * object against the bucket listing (95-100%). The number therefore only reaches 100% when
 * the run is finished, and it never moves backwards within a stage.
 */
export function backupRunProgress(run) {
  if (!run) return { percent: 0, stage: 'none', label: 'Not started', detail: 'No backup has run yet' };

  const progress = Array.isArray(run.entity_progress) ? run.entity_progress : [];
  const total = progress.length || Number(run.entity_total || 0);
  const settled = progress.filter(
    (entity) => entity.status === 'completed' || entity.status === 'failed'
  ).length;
  const archive = run.file_archive || {};
  const refs = Number(archive.refs_found || 0);
  const archived = Number(run.archived_file_count || archive.archived || 0);
  const status = run.status || '';
  const entitiesText = settled + ' of ' + total + ' data sets';
  const attachmentsText = refs ? ' · ' + archived + ' of ' + refs + ' attachments' : '';

  if (status === 'completed' || status === 'partial' || status === 'failed') {
    return {
      percent: 100,
      stage: 'finished',
      label: backupStatusMeta(status).label,
      detail: entitiesText + attachmentsText,
    };
  }
  if (status === 'verifying') {
    return { percent: 95, stage: 'verifying', label: 'Verifying uploads', detail: entitiesText + attachmentsText };
  }
  if (status === 'exported') {
    return { percent: 90, stage: 'verifying', label: 'Ready to verify', detail: entitiesText + attachmentsText };
  }
  if (archive.status === 'archiving' || archive.status === 'complete') {
    const archivePercent = refs ? Math.min(100, Math.round((archived / refs) * 100)) : 0;
    return {
      percent: Math.min(99, 80 + Math.round(archivePercent * 0.2)),
      stage: 'attachments',
      label: 'Copying attachments',
      detail: archived + ' of ' + refs + ' files · ' + entitiesText,
    };
  }
  const exportPercent = total ? Math.round((settled / total) * 100) : 0;
  return {
    percent: Math.round(exportPercent * 0.8),
    stage: 'exporting',
    label: 'Exporting data',
    detail: entitiesText,
  };
}