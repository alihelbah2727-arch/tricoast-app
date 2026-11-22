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