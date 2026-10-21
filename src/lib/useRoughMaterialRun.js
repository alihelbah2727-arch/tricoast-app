import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

/**
 * Follows the rough materials generation run for a quote.
 *
 * Generation is driven by the platform, not by this page: starting a run returns
 * immediately, and short steps keep continuing the advisor until the list is saved.
 * This hook re-attaches to a run already in flight, polls the run record for progress,
 * asks for a step while the dialog is open (so a stalled turn resumes within a minute or
 * two), and surfaces completion or failure. Nothing here holds a request open, which is
 * why closing the dialog is safe — the scheduled sweep carries the run to the end.
 */
export function useRoughMaterialRun({ quote, onCompleted } = {}) {
  const queryClient = useQueryClient();
  const [run, setRun] = useState(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const completedRef = useRef(onCompleted);
  const notifiedRef = useRef(null);
  const tickingRef = useRef(false);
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
        return;
      }
      if (fresh.status === 'failed') {
        setError(fresh.error || 'Generation stopped before the list was saved.');
        return;
      }

      // Keep the run stepping while this view is open: one short step continues the advisor
      // if its turn ended before the list was saved. The scheduled sweep does the same when
      // nobody has the dialog open, so a run always finishes.
      const lastBeat = Date.parse(fresh.updated_at || fresh.started_at || '') || 0;
      if (Date.now() - lastBeat > 25000 && !tickingRef.current) {
        tickingRef.current = true;
        try {
          await base44.functions.invoke('watchRoughMaterialRun', { run_id: id });
        } catch {
          /* the scheduled sweep retries; a progress view must never fail the page */
        } finally {
          tickingRef.current = false;
        }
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

  /** One immediate step, for a run that has gone quiet (Resume). */
  const resume = async () => {
    const id = run?.id;
    if (!id || starting) return null;
    setStarting(true);
    setError('');
    try {
      await base44.functions.invoke('watchRoughMaterialRun', { run_id: id, force: true });
      const fresh = await base44.entities.RoughMaterialRun.get(id);
      setRun(fresh);
      return fresh;
    } catch (e) {
      setError(e?.message || 'Failed to resume generation');
      return null;
    } finally {
      setStarting(false);
    }
  };

  return { run, starting, error, start, resume, setError, running: run?.status === 'running' };
}