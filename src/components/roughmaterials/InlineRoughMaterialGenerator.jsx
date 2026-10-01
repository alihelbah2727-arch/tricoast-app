import React, { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Hammer, Loader2, Sparkles, Send } from 'lucide-react';
import { toast } from 'sonner';
import MessageBubble from '@/components/agent/MessageBubble';

const AGENT_NAME = 'rough_materials_advisor';

/**
 * Lets a project manager generate a rough materials list for a quote directly
 * from within their rough materials panel, without navigating to the advisor
 * page. Creates an agent conversation, kicks off the generation, and surfaces
 * the live agent message stream (tool calls, lookups, status) while polling
 * until the saved RoughMaterialList appears.
 */
export default function InlineRoughMaterialGenerator({ quote, onGenerated }) {
  const queryClient = useQueryClient();
  const [generating, setGenerating] = useState(false);
  const [messages, setMessages] = useState([]);
  const [error, setError] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [convId, setConvId] = useState(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const convRef = useRef(null);
  const genStartRef = useRef(null);
  const pollRef = useRef(null);
  const timerRef = useRef(null);
  const streamRef = useRef(null);

  // Tick an elapsed-seconds counter while generating.
  useEffect(() => {
    if (!generating) return;
    timerRef.current = setInterval(() => {
      if (genStartRef.current) setElapsed(Math.floor((Date.now() - genStartRef.current) / 1000));
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [generating]);

  // Auto-scroll the stream to the latest message.
  useEffect(() => {
    streamRef.current?.scrollTo({ top: streamRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  // Clean up polling on unmount.
  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, []);

  // Subscribe to the conversation while generating to surface the live stream.
  useEffect(() => {
    if (!generating || !convId) return;
    const unsub = base44.agents.subscribeToConversation(convId, (data) => {
      setMessages(data.messages || []);
      queryClient.invalidateQueries({ queryKey: ['roughMaterialLists', quote?.quote_number] });
    });
    return unsub;
  }, [generating, convId, quote?.quote_number]);

  const stopTimers = () => {
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
  };

  const generate = async () => {
    if (!quote?.quote_number) return;
    setGenerating(true);
    setError('');
    setMessages([]);
    setElapsed(0);
    setConvId(null);
    genStartRef.current = Date.now();
    try {
      const conv = await base44.agents.createConversation({
        agent_name: AGENT_NAME,
        metadata: { name: `${quote.quote_number} Rough Materials` },
      });
      convRef.current = conv;
      setConvId(conv.id);
      await base44.agents.addMessage(conv, {
        role: 'user',
        content: `Generate rough materials for quote ${quote.quote_number}, renovation type: ${quote.renovation_type || 'N/A'}`,
      });

      // Poll for the newly-saved list. The advisor runs end-to-end and calls
      // saveRoughMaterials when done; we detect completion by a new list appearing.
      pollRef.current = setInterval(async () => {
        try {
          const lists = await base44.entities.RoughMaterialList.filter({ quote_number: quote.quote_number });
          const since = genStartRef.current - 5000;
          const fresh = lists
            .filter((r) => new Date(r.created_date).getTime() >= since)
            .sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
          if (fresh.length) {
            stopTimers();
            const newest = fresh[0];
            const duration = Math.max(1, Math.round((new Date(newest.created_date).getTime() - genStartRef.current) / 1000));
            base44.functions
              .invoke('recordRoughMaterialGenerationTime', { list_id: newest.id, duration_seconds: duration })
              .catch(() => {});
            queryClient.invalidateQueries({ queryKey: ['roughMaterialLists', quote?.quote_number] });
            setGenerating(false);
            toast.success('Rough materials generated');
            onGenerated?.(newest);
          }
        } catch {
          /* keep polling */
        }
      }, 4000);
    } catch (e) {
      stopTimers();
      setGenerating(false);
      setError(e?.message || 'Failed to start generation');
      toast.error('Failed to generate rough materials');
    }
  };

  const sendMessage = async () => {
    const msg = input.trim();
    if (!msg || sending || !convRef.current) return;
    setSending(true);
    setInput('');
    try {
      await base44.agents.addMessage(convRef.current, { role: 'user', content: msg });
    } catch (e) {
      toast.error(e?.message || 'Failed to send message');
    }
    setSending(false);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col items-center text-center pt-4">
        <div className="w-12 h-12 rounded-xl bg-amber-100 flex items-center justify-center">
          {generating ? <Loader2 className="w-6 h-6 text-amber-600 animate-spin" /> : <Hammer className="w-6 h-6 text-amber-600" />}
        </div>
        <p className="text-sm font-medium text-muted-foreground mt-2">
          {generating ? `Generating rough materials… ${elapsed}s` : 'No rough materials generated yet for this job.'}
        </p>
        {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
        {!generating && !error && (
          <Button
            variant="outline"
            size="sm"
            className="gap-2 border-amber-300 text-amber-700 hover:bg-amber-50 mt-2"
            onClick={generate}
          >
            <Sparkles className="w-4 h-4" /> Generate Rough Materials
          </Button>
        )}
      </div>

      {generating && (
        <div
          ref={streamRef}
          className="border rounded-lg bg-muted/20 p-3 max-h-[40vh] overflow-y-auto space-y-3"
        >
          {messages.length === 0 ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground py-6 justify-center">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Starting the advisor and reading the scope…
            </div>
          ) : (
            messages.map((msg, i) => <MessageBubble key={i} message={msg} />)
          )}
        </div>
      )}

      {generating && (
        <p className="text-[11px] text-muted-foreground/70 text-center px-6">
          This usually takes 1–3 minutes — the advisor reads the scope, interprets photos/drawings, looks up live Home Depot prices, validates, then saves. You can close this dialog and check back later; the list will appear here when ready.
        </p>
      )}

      {generating && convId && (
        <div className="border-t pt-2 flex gap-2 items-end">
          <Textarea
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type a message to the advisor — e.g. “continue”"
            className="resize-none text-xs min-h-[38px] max-h-28"
            rows={1}
          />
          <Button onClick={sendMessage} disabled={sending || !input.trim()} size="icon" className="shrink-0 h-9 w-9">
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </Button>
        </div>
      )}
    </div>
  );
}