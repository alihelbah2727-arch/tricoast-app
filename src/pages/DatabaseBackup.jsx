import React, { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { ShieldAlert, Loader2 } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { useDatabaseBackup } from '@/lib/useDatabaseBackup';
import BackupSchedulePanel from '@/components/backup/BackupSchedulePanel';
import BackupStatusPanel from '@/components/backup/BackupStatusPanel';
import BackupHistoryTable from '@/components/backup/BackupHistoryTable';
import BackupEntityTable from '@/components/backup/BackupEntityTable';
import BackupAuditLogCard from '@/components/backup/BackupAuditLogCard';
import RecoveryTestingPanel from '@/components/backup/RecoveryTestingPanel';
import RestoreRecoveryPanel from '@/components/backup/restore/RestoreRecoveryPanel';
import SystemOverviewBriefing from '@/components/backup/SystemOverviewBriefing';

export default function DatabaseBackup() {
  const { user, isLoadingAuth } = useAuth();
  const isAdmin = user?.role === 'admin';
  const { runs, isLoadingRuns, running, phase, liveRun, startBackup } = useDatabaseBackup(isAdmin);
  const [selectedRunId, setSelectedRunId] = useState(null);

  if (isLoadingAuth) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="w-7 h-7 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="p-6">
        <Card>
          <CardContent className="flex items-start gap-3 py-6">
            <ShieldAlert className="w-5 h-5 text-amber-600 mt-0.5" />
            <div>
              <p className="font-medium">Administrators only</p>
              <p className="text-sm text-muted-foreground">
                Database backups are restricted to administrators.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const activeRun = liveRun || runs[0] || null;
  const selectedRun = selectedRunId
    ? runs.find((run) => run.id === selectedRunId) || (liveRun?.id === selectedRunId ? liveRun : null)
    : activeRun;

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-7xl mx-auto">
      <SystemOverviewBriefing />
      <BackupSchedulePanel />
      <BackupStatusPanel run={activeRun} running={running} phase={phase} onStart={startBackup} />
      {selectedRun ? <BackupEntityTable run={selectedRun} /> : null}
      <BackupHistoryTable
        runs={runs}
        selectedRunId={selectedRun?.id || null}
        onSelect={setSelectedRunId}
      />
      <RecoveryTestingPanel runs={runs} />
      <RestoreRecoveryPanel />
      <BackupAuditLogCard />
      {isLoadingRuns ? (
        <p className="text-xs text-muted-foreground">Loading backup history…</p>
      ) : null}
    </div>
  );
}