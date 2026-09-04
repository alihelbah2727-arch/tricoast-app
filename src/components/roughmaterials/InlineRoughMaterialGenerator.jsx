import React, { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Hammer, Loader2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';

const AGENT_NAME = 'rough_materials_advisor';

/**
 * Lets a project manager generate a rough materials list for a quote directly
 * from within their rough materials panel, without navigating to the advisor
 * page. Creates an agent conversation, kicks off the generation, and polls
 * until the saved RoughMaterialList appears — surfacing the advisor's latest
 * status message as progress.
 */
export default function InlineRoughMaterialGenerator({ quote, onGenerated }) {
  const queryClient = useQueryClient();
  const [generating, setGenerating] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const convRef = useRef(null);
  const genStartRef = useRef(null);
  const pollRef = useRef(null);

  // Surface the advisor's latest message as a progress indicator while generating.
  useEffect(() => {
    if (!generating || !convRef.current?.id) return;
    const unsub = base44.agents.subscribeToConversation(convRef.current.id, (data) => {
      const msgs = data.messages || [];
      const lastAgent = [...msgs].reverse().find((m) => m.role === 'assistant');
      if (lastAgent?.content) setStatus(String(lastAgent.content).slice(0, 240));
      queryClient.invalidateQueries({ queryKey: ['roughMaterialLists', quote?.quote_number] });
    });
    return unsub;
  }, [generating, quote?.quote_number]);

  // Clean up polling on unmount.
  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, []);

  const generate = async () => {
    if (!quote?.quote_number) return;
    setGenerating(true);
    setError('');
    setStatus('Starting the Rough Materials Advisor…');
    genStartRef.current = Date.now();
    try {
      const conv = await base44.agents.createConversation({
        agent_name: AGENT_NAME,
        metadata: { name: `${quote.quote_number} Rough Materials` },
      });
      convRef.current = conv;
      await base44.agents.addMessage(conv, {
        role: 'user',
        content: `Generate rough materials for quote ${quote.quote_number}, renovation type: ${quote.renovation_type || 'N/A'}`,
      });

      // Poll for the newly-saved list. The advisor runs end-to-end and calls
      // saveRoughMaterials when done; we detect that by a new list appearing.
      pollRef.current = setInterval(async () => {
        try {
          const lists = await base44.entities.RoughMaterialList.filter({ quote_number: quote.quote_number });
          const since = genStartRef.current - 5000;
          const fresh = lists
            .filter((r) => new Date(r.created_date).getTime() >= since)
            .sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
          if (fresh.length) {
            clearInterval(pollRef.current);
            pollRef.current = null;
            const newest = fresh[0];
            const duration = Math.max(1, Math.round((new Date(newest.created_date).getTime() - genStartRef.current) / 1000));
            base44.functions
              .invoke('recordRoughMaterialGenerationTime', { list_id: newest.id, duration_seconds: duration })
              .catch(() => {});
            queryClient.invalidateQueries({ queryKey: ['roughMaterialLists', quote?.quote_number] });
            setGenerating(false);
            setStatus('');
            toast.success('Rough materials generated');
            onGenerated?.(newest);
          }
        } catch {
          /* keep polling */
        }
      }, 4000);
    } catch (e) {
      setGenerating(false);
      setError(e?.message || 'Failed to start generation');
      toast.error('Failed to generate rough materials');
    }
  };

  return (
    <div className="text-center py-12 space-y-3">
      <div className="w-12 h-12 rounded-xl bg-amber-100 flex items-center justify-center mx-auto">
        {generating ? <Loader2 className="w-6 h-6 text-amber-600 animate-spin" /> : <Hammer className="w-6 h-6 text-amber-600" />}
      </div>
      <p className="text-sm font-medium text-muted-foreground">
        {generating ? 'Generating rough materials…' : 'No rough materials generated yet for this job.'}
      </p>
      {generating && status && (
        <p className="text-xs text-muted-foreground/80 max-w-md mx-auto line-clamp-3 whitespace-pre-wrap">{status}</p>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
      <Button
        variant="outline"
        size="sm"
        className="gap-2 border-amber-300 text-amber-700 hover:bg-amber-50"
        onClick={generate}
        disabled={generating}
      >
        {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
        {generating ? 'Generating…' : 'Generate Rough Materials'}
      </Button>
      <p className="text-[11px] text-muted-foreground/70 px-6">
        {generating
          ? 'This usually takes 1–3 minutes. You can close this dialog and check back later — the list will appear here when ready.'
          : 'The advisor analyzes the scope, drawings, and photos to build the list automatically.'}
      </p>
    </div>
  );
}