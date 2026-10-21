import React, { useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Hammer, Loader2, Send, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import MessageBubble from '@/components/agent/MessageBubble';
import RoughMaterialRunProgress from '@/components/roughmaterials/RoughMaterialRunProgress';
import { useRoughMaterialRun } from '@/lib/useRoughMaterialRun';

/**
 * Generates a rough materials list for a quote from inside the PM's rough materials
 * panel. Generation is driven in the background (see useRoughMaterialRun): the advisor
 * is continued automatically whenever a turn ends before the list is saved, so one
 * click finishes the job. This component only starts the run and shows its progress
 * and live message stream.
 */
export default function InlineRoughMaterialGenerator({ quote, onGenerated }) {
  const queryClient = useQueryClient();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const streamRef = useRef(null);
  const convRef = useRef(null);

  const { run, starting, error, start, resume, running } = useRoughMaterialRun({
    quote,
    onCompleted: (finished) => {
      queryClient.invalidateQueries({ queryKey: ['roughMaterialLists', quote?.quote_number] });
      toast.success(
        finished.list_item_count
          ? `Rough materials generated — ${finished.list_item_count} items`
          : 'Rough materials generated',
      );
      onGenerated?.(finished.list_id);
    },
  });

  // Load the run's conversation once, then let the live subscription update it.
  useEffect(() => {
    const conversationId = run?.conversation_id;
    if (!conversationId) return;
    let alive = true;
    (async () => {
      try {
        const conv = await base44.agents.getConversation(conversationId);
        if (!alive) return;
        convRef.current = conv;
        setMessages(conv.messages || []);
      } catch {
        /* the subscription below still fills the stream */
      }
    })();
    const unsub = base44.agents.subscribeToConversation(conversationId, (data) => {
      setMessages(data.messages || []);
    });
    return () => { alive = false; unsub(); };
  }, [run?.conversation_id]);

  useEffect(() => {
    streamRef.current?.scrollTo({ top: streamRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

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

  const busy = starting || running;

  return (
    <div className="space-y-3">
      <div className="flex flex-col items-center text-center pt-4">
        <div className="w-12 h-12 rounded-xl bg-amber-100 flex items-center justify-center">
          {busy ? <Loader2 className="w-6 h-6 text-amber-600 animate-spin" /> : <Hammer className="w-6 h-6 text-amber-600" />}
        </div>
        {!run && (
          <>
            <p className="text-sm font-medium text-muted-foreground mt-2">
              No rough materials generated yet for this job.
            </p>
            {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
            <Button
              variant="outline"
              size="sm"
              className="gap-2 border-amber-300 text-amber-700 hover:bg-amber-50 mt-2"
              onClick={() => start('inline')}
              disabled={starting}
            >
              {starting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {starting ? 'Starting…' : 'Generate Rough Materials'}
            </Button>
          </>
        )}
      </div>

      {run && (
        <RoughMaterialRunProgress
          run={run}
          retrying={starting}
          onRetry={() => (run.status === 'failed' ? start('inline') : resume())}
        />
      )}
      {run && error && <p className="text-xs text-red-600">{error}</p>}

      {run && (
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

      {run && (
        <div className="border-t pt-2 flex gap-2 items-end">
          <Textarea
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask the advisor a question about this list"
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