import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { History, Loader2, AlertTriangle } from 'lucide-react';
import { toast } from '@/components/ui/use-toast';

export default function ActivityHistoryBackfillPanel() {
  const [running, setRunning] = useState(false);
  const [dryRunResult, setDryRunResult] = useState(null);
  const [runResult, setRunResult] = useState(null);

  const handleDryRun = async () => {
    setRunning(true);
    setDryRunResult(null);
    try {
      const res = await base44.functions.invoke('backfillQuoteActivityHistory', { dry_run: true, limit: 500 });
      setDryRunResult(res.data);
      toast({ title: 'Dry run complete', description: res.data?.message });
    } catch (e) {
      toast({ variant: 'destructive', title: 'Dry run failed', description: e.message });
    } finally {
      setRunning(false);
    }
  };

  const handleRun = async () => {
    setRunning(true);
    setRunResult(null);
    try {
      const res = await base44.functions.invoke('backfillQuoteActivityHistory', { dry_run: false, limit: 500 });
      setRunResult(res.data);
      toast({ title: 'Backfill complete', description: res.data?.message });
    } catch (e) {
      toast({ variant: 'destructive', title: 'Backfill failed', description: e.message });
    } finally {
      setRunning(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <History className="w-5 h-5" />
          Quote Activity History Backfill
        </CardTitle>
        <CardDescription>
          Reconstructs missing quote activity log entries from timestamp fields on existing quotes
          (created date, sold date, send dates, signature dates, scheduling dates, archival dates).
          Entries are marked as "reconstructed" so they're distinguishable from live-captured events.
          Safe to run multiple times — skips quotes that already have the relevant entries.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex gap-2">
          <Button variant="outline" onClick={handleDryRun} disabled={running} className="gap-2">
            {running && !dryRunResult ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            Dry Run (preview)
          </Button>
          <Button onClick={handleRun} disabled={running} className="gap-2">
            {running ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            Run Backfill
          </Button>
        </div>

        {dryRunResult && (
          <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
            <strong>Dry run:</strong> {dryRunResult.message}
          </div>
        )}
        {runResult && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            <strong>Done:</strong> {runResult.message}
            {runResult.has_more && (
              <p className="mt-1 text-xs flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" />
                More quotes remain — run again to continue backfilling.
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}