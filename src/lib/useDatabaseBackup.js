import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

export const BACKUP_RUNS_KEY = ['backupRuns'];

/**
 * Drives a database backup run from the Database Backup dashboard.
 *
 * The backend exports inside a fixed time budget per call, so a full run is a loop of
 * 'process' calls followed by a single 'finalize'. Progress is kept in the run record,
 * which means a backup left unfinished (browser closed, slice interrupted) is resumed
 * from its saved cursor instead of starting over. No production record is touched.
 */
export function useDatabaseBackup(enabled = true) {
  const queryClient = useQueryClient();
  const [running, setRunning] = useState(false);
  const [phase, setPhase] = useState('');
  const [liveRun, setLiveRun] = useState(null);

  const runsQuery = useQuery({
    queryKey: BACKUP_RUNS_KEY,
    enabled,
    queryFn: async () => {
      const page = await base44.entities.BackupRun.filter({}, { sort: '-created_date', limit: 20 });
      return page.items || [];
    },
    refetchInterval: running ? 5000 : false,
  });

  const startBackup = useCallback(async () => {
    setRunning(true);
    setPhase('Starting backup');
    try {
      const runs = runsQuery.data || [];
      const unfinished = runs.find((entry) => entry.status === 'exporting' || entry.status === 'exported' || entry.status === 'verifying');
      const needsResume =
        unfinished &&
        (unfinished.status === 'exported' ||
          unfinished.status === 'verifying' ||
          (unfinished.entity_progress || []).some(
            (entity) => entity.status === 'pending' || entity.status === 'in_progress'
          ));

      let run;
      if (needsResume) {
        run = unfinished;
        setPhase('Resuming previous backup');
      } else {
        const started = await base44.functions.invoke('backupDatabaseToS3', { action: 'start' });
        run = started.data?.run;
      }
      if (!run) throw new Error('The backup could not be started');
      setLiveRun(run);

      let previousRecords = -1;
      let stalledSlices = 0;

      for (let slice = 0; slice < 60 && run.status === 'exporting'; slice++) {
        const entitiesDone = (run.entity_progress || []).every(
          (entity) => entity.status === 'completed' || entity.status === 'failed'
        );
        setPhase(entitiesDone ? 'Copying attachments into the backup' : 'Exporting entity data');
        const processed = await base44.functions.invoke('backupDatabaseToS3', { action: 'process', run_id: run.id });
        if (processed.data?.run) {
          run = processed.data.run;
          setLiveRun(run);
        }
        if (run.status !== 'exporting') break;
        // Records stop growing once the export is settled and attachments are being copied, so
        // progress is measured on both, otherwise archiving would look like a stall.
        const progressMark =
          (run.exported_records || 0) + ':' + (run.archived_file_count || 0) + ':' + (run.file_archive?.status || '');
        stalledSlices = progressMark === previousRecords ? stalledSlices + 1 : 0;
        previousRecords = progressMark;
        if (stalledSlices >= 2) throw new Error('The backup stopped making progress — review the failed entities below');
      }

      if (run.status === 'exported' || run.status === 'verifying') {
        setPhase('Writing manifest and verifying uploads');
        const finalized = await base44.functions.invoke('backupDatabaseToS3', { action: 'finalize', run_id: run.id });
        if (finalized.data?.run) {
          run = finalized.data.run;
          setLiveRun(run);
        }
      }

      setLiveRun(run);
      if (run.status === 'completed') toast.success('Backup completed and fully verified');
      else if (run.status === 'partial') toast.error('Backup finished but some entities could not be exported');
      else toast.error('Backup did not complete — see the run details below');
      queryClient.invalidateQueries({ queryKey: BACKUP_RUNS_KEY });
    } catch (error) {
      const message = error?.response?.data?.error || error?.message || 'Backup failed';
      toast.error(message);
    } finally {
      setPhase('');
      setRunning(false);
    }
  }, [queryClient, runsQuery.data]);

  return {
    runs: runsQuery.data || [],
    isLoadingRuns: runsQuery.isLoading,
    running,
    phase,
    liveRun,
    startBackup,
    refetchRuns: runsQuery.refetch,
  };
}