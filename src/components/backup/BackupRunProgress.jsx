import React from 'react';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import { backupRunProgress } from '@/lib/backupFormat';

/**
 * How far one backup run has got: export, attachments, verification. Shared by the run
 * summary and the history table so every place reads the same percentage.
 */
export default function BackupRunProgress({ run, className }) {
  const progress = backupRunProgress(run);

  return (
    <div className={cn('min-w-[11rem] space-y-1', className)}>
      <Progress value={progress.percent} className="h-2" />
      <p className="text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{progress.percent}%</span> · {progress.label}
      </p>
      <p className="text-xs text-muted-foreground">{progress.detail}</p>
    </div>
  );
}