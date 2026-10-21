import React, { useEffect, useState } from 'react';
import { Progress } from '@/components/ui/progress';
import { Button } from '@/components/ui/button';
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';

const elapsedLabel = (seconds) => {
  const s = Math.max(0, Math.round(seconds || 0));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
};

/**
 * Live progress for a rough materials generation run: which stage the advisor is in,
 * how many SKUs have been priced, and how many times the run has been continued
 * automatically. Failure offers a retry; nothing here resumes the run itself.
 */
export default function RoughMaterialRunProgress({ run, onRetry, retrying }) {
  const [now, setNow] = useState(Date.now());
  const running = run?.status === 'running';
  const failed = run?.status === 'failed';
  const completed = run?.status === 'completed';

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);

  if (!run) return null;

  const startedMs = Date.parse(run.started_at || '') || now;
  const seconds = Math.round((now - startedMs) / 1000);
  const pct = Math.max(0, Math.min(100, Math.round(run.progress_pct || 0)));
  const lastBeatMs = Date.parse(run.updated_at || '') || startedMs;
  // A live run is touched every few seconds. A long silence means the worker driving it
  // was interrupted, so offer the user a resume instead of showing a frozen bar.
  const stalled = running && now - lastBeatMs > 120_000;

  return (
    <div className="rounded-lg border bg-amber-50/40 px-3 py-2.5 space-y-2">
      <div className="flex items-center gap-2 text-xs">
        {running && <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600 shrink-0" />}
        {failed && <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />}
        {completed && <CheckCircle2 className="w-3.5 h-3.5 text-green-600 shrink-0" />}
        <span className="font-medium truncate">
          {running ? (run.stage_label || 'Generating rough materials') : failed ? 'Generation stopped' : 'Rough materials complete'}
        </span>
        <span className="ml-auto tabular-nums text-muted-foreground shrink-0">{elapsedLabel(seconds)}</span>
      </div>

      <Progress value={completed ? 100 : pct} className="h-1.5" />

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
        <span className="tabular-nums">{completed ? 100 : pct}% complete</span>
        {run.list_item_count > 0 && <span>{run.list_item_count} items saved</span>}
        {run.price_lookups > 0 && <span>{run.price_lookups} SKUs priced</span>}
        {run.tools_completed > 0 && <span>{run.tools_completed} steps run</span>}
        {run.continuations > 0 && (
          <span className="text-amber-700 font-medium">auto-continued {run.continuations}×</span>
        )}
      </div>

      {running && !stalled && (
        <p className="text-[11px] text-muted-foreground/80">
          Runs on its own to the end — you can close this and check back later.
        </p>
      )}
      {running && stalled && onRetry && (
        <Button size="sm" variant="outline" className="gap-1.5 h-7 text-xs" onClick={onRetry} disabled={retrying}>
          {retrying ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />} Resume generation
        </Button>
      )}
      {failed && run.error && <p className="text-[11px] text-red-600">{run.error}</p>}
      {failed && onRetry && (
        <Button size="sm" variant="outline" className="gap-1.5 h-7 text-xs" onClick={onRetry} disabled={retrying}>
          {retrying ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />} Retry generation
        </Button>
      )}
    </div>
  );
}