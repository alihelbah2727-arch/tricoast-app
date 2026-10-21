import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

/**
 * Follows the rough materials generation run for a quote.
 *
 * Generation is driven in the background by the platform: starting a run returns
 * immediately and a worker keeps nudging the advisor until the list is saved, so this
 * hook only has to (a) re-attach to a run that is already in flight, (b) poll the run
 * record for progress, and (c) surface completion or failure. Nothing here resumes the
 * advisor — that happens server-side, which is why closing the dialog is safe.
 */
export function useRoughMaterialRun({ quote, onCompleted } = {}) {
  const queryClient = useQueryClient();
  const [run, setRun] = useState(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const completedRef = useRef(onCompleted);
  const notifiedRef = useRef(null);
  completedRef.current = onCompleted;

  // Re-attach to a run already in flight for this quote (dialog reopened, page reloaded).
  useEffect(() => {
    if (!quote?.id) return;
    let alive = true;
    (async () => {
      try {
        const runs = await base44.entities.RoughMaterialRun.filter({ quote_id: quote.id }, '-created_date', 5);
        const active = (runs || []).find((r) => r.status === 'running');
        if (alive && active) setRun(active);
      } catch {
        /* progress view only — never block generation on a read */
      }
    })();
    return () => { alive = false; };
  }, [quote?.id]);

  // Poll the run while it is in flight: the record carries stage, counts and attempts.
  useEffect(() => {
    if (!run?.id || run.status !== 'running') return;
    const id = run.id;
    const interval = setInterval(async () => {
      let fresh = null;
      try {
        fresh = await base44.entities.RoughMaterialRun.get(id);
      } catch {
        return;
      }
      if (!fresh) return;
      setRun(fresh);
      if (fresh.status === 'completed') {
        if (notifiedRef.current !== fresh.id) {
          notifiedRef.current = fresh.id;
          queryClient.invalidateQueries({ queryKey: ['roughMaterialLists'] });
          queryClient.invalidateQueries({ queryKey: ['roughMaterialItems'] });
          completedRef.current?.(fresh);
        }
      } else if (fresh.status === 'failed') {
        setError(fresh.error || 'Generation stopped before the list was saved.');
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [run?.id, run?.status, queryClient]);

  const start = async (source = 'manual', quoteOverride = null) => {
    const target = quoteOverride || quote;
    if (!target?.id || starting) return null;
    setStarting(true);
    setError('');
    notifiedRef.current = null;
    try {
      const res = await base44.functions.invoke('generateRoughMaterialsOnP1', {
        quote_id: target.id,
        source,
      });
      const runId = res?.data?.run_id;
      if (!runId) throw new Error(res?.data?.error || 'Generation did not start');
      const record = await base44.entities.RoughMaterialRun.get(runId);
      setRun(record);
      return record;
    } catch (e) {
      setError(e?.message || 'Failed to start generation');
      return null;
    } finally {
      setStarting(false);
    }
  };

  return { run, starting, error, start, setError, running: run?.status === 'running' };
}