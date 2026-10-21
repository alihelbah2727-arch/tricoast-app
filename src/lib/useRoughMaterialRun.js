import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import {
  conversationState,
  continuationText,
  shouldAutoContinue,
} from '@/lib/roughMaterialRunClient';

/**
 * Owns one rough materials generation run for a quote.
 *
 * Starting a run creates the conversation the advisor works in, registers the run against it
 * so it is tracked durably, and lets the advisor start working. After that this hook watches
 * the advisor's turns and continues them automatically whenever a turn ends before
 * saveRoughMaterials has been called: the list keeps building until it is saved, with no
 * "continue" for anybody to type. Progress is reported to the run record on every pass, so the
 * panel can be closed and reopened, and the server closes the run out as soon as a saved list
 * exists.
 */
export function useRoughMaterialRun({ quote, onCompleted } = {}) {
  const queryClient = useQueryClient();
  const [run, setRun] = useState(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const conversationRef = useRef(null);
  const attemptsRef = useRef(0);
  const continuingRef = useRef(false);
  const notifiedRef = useRef(null);
  const completedRef = useRef(onCompleted);
  completedRef.current = onCompleted;

  const openConversation = async (conversationId) => {
    if (!conversationId) return null;
    try {
      const conversation = await base44.agents.getConversation(conversationId);
      conversationRef.current = conversation;
      return conversation;
    } catch {
      // A run started automatically: its stream belongs to the automation, not to this panel.
      return null;
    }
  };

  // Re-attach to a run already in flight (dialog reopened, page reloaded).
  useEffect(() => {
    if (!quote?.id) return;
    let alive = true;
    (async () => {
      try {
        const runs = await base44.entities.RoughMaterialRun.filter({ quote_id: quote.id }, '-created_date', 5);
        const active = (runs || []).find((r) => r.status === 'running');
        if (!alive || !active) return;
        setRun(active);
        attemptsRef.current = active.continuations || 0;
        await openConversation(active.conversation_id);
      } catch {
        /* progress view only — never block generation on a read */
      }
    })();
    return () => { alive = false; };
  }, [quote?.id]);

  // One pass: continue the advisor if its turn ended, report progress, then re-read the run.
  useEffect(() => {
    if (!run?.id || run.status !== 'running') return;
    const runId = run.id;
    const quoteNumber = run.quote_number || quote?.quote_number;
    let cancelled = false;

    const pass = async () => {
      if (cancelled) return;
      let reported = null;
      const conversation = conversationRef.current;

      if (conversation) {
        const fresh = await base44.agents.getConversation(conversation.id).catch(() => conversation);
        if (cancelled) return;
        conversationRef.current = fresh;
        const state = conversationState(fresh);
        reported = {
          stage: state.stage,
          stage_label: state.stage_label,
          progress_pct: state.progress_pct,
          tools_completed: state.tools,
          price_lookups: state.lookups,
          continuations: attemptsRef.current,
        };

        // The whole point: a turn that ended before the list was saved is continued here,
        // automatically, instead of waiting for somebody to type "continue".
        if (!continuingRef.current && shouldAutoContinue(state, attemptsRef.current)) {
          continuingRef.current = true;
          attemptsRef.current += 1;
          reported.continuations = attemptsRef.current;
          // Not awaited: the advisor answers as it works, and the stream shows it.
          base44.agents
            .addMessage(fresh, { role: 'user', content: continuationText(quoteNumber, attemptsRef.current) })
            .catch(() => {})
            .finally(() => { continuingRef.current = false; });
        }
      }

      try {
        await base44.functions.invoke('watchRoughMaterialRun', { run_id: runId, progress: reported });
      } catch {
        /* bookkeeping only — the panel keeps its own view either way */
      }
      if (cancelled) return;

      const latest = await base44.entities.RoughMaterialRun.get(runId).catch(() => null);
      if (!latest || cancelled) return;
      setRun(latest);

      if (latest.status === 'completed') {
        if (notifiedRef.current !== latest.id) {
          notifiedRef.current = latest.id;
          queryClient.invalidateQueries({ queryKey: ['roughMaterialLists'] });
          queryClient.invalidateQueries({ queryKey: ['roughMaterialItems'] });
          completedRef.current?.(latest);
        }
      } else if (latest.status === 'failed') {
        setError(latest.error || 'Generation stopped before the list was saved.');
      }
    };

    pass();
    const interval = setInterval(pass, 6000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [run?.id, run?.status, run?.quote_number, quote?.quote_number, queryClient]);

  const start = async (source = 'manual', quoteOverride = null) => {
    const target = quoteOverride || quote;
    if (!target?.id || starting) return null;
    setStarting(true);
    setError('');
    notifiedRef.current = null;
    attemptsRef.current = 0;
    try {
      // The conversation is created here, so the advisor's stream belongs to this panel — which
      // is also what lets this panel keep the run going.
      const conversation = await base44.agents.createConversation({
        agent_name: 'rough_materials_advisor',
        metadata: { name: `${target.customer_name || target.quote_number || 'Quote'} Rough Materials List` },
      });
      conversationRef.current = conversation;

      const res = await base44.functions.invoke('generateRoughMaterialsOnP1', {
        quote_id: target.id,
        source,
        conversation_id: conversation.id,
      });
      const data = res?.data || {};
      const runId = data.run_id;
      if (!runId) throw new Error(data.error || 'Generation did not start');

      if (data.kickoff_prompt) {
        // Not awaited: the advisor works while the stream below shows what it is doing.
        base44.agents
          .addMessage(conversation, { role: 'user', content: data.kickoff_prompt })
          .catch(() => {});
      }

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

  /** Continue right now, for a run that has gone quiet (Resume). */
  const resume = async () => {
    const id = run?.id;
    if (!id || starting) return null;
    setStarting(true);
    setError('');
    try {
      const conversation = conversationRef.current || (await openConversation(run.conversation_id));
      if (conversation) {
        attemptsRef.current += 1;
        base44.agents
          .addMessage(conversation, {
            role: 'user',
            content: continuationText(run.quote_number || quote?.quote_number, attemptsRef.current),
          })
          .catch(() => {});
      } else {
        // Not this panel's conversation to read (started automatically) — ask the server to step it.
        await base44.functions.invoke('watchRoughMaterialRun', { run_id: id, force: true }).catch(() => {});
      }
      const latest = await base44.entities.RoughMaterialRun.get(id).catch(() => null);
      if (latest) setRun(latest);
      return latest;
    } catch (e) {
      setError(e?.message || 'Failed to resume generation');
      return null;
    } finally {
      setStarting(false);
    }
  };

  return { run, starting, error, start, resume, setError, running: run?.status === 'running' };
}