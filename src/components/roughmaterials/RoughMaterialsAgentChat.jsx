import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Send, Loader2, Bot, User, Sparkles, Info } from 'lucide-react';
import { toast } from 'sonner';

/**
 * PM ⇄ Rough Materials Advisor chat for one saved rough materials list.
 * The PM can ask questions or give instructions; the "Ongoing guidance" scope
 * also saves the message as standing guidance the advisor applies to future
 * lists. Chatting never edits the list itself.
 */
export default function RoughMaterialsAgentChat({ quote, listId, itemCount = 0, total = 0, lowCount = 0 }) {
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [scope, setScope] = useState('current');
  const [sending, setSending] = useState(false);
  const scrollRef = useRef(null);

  const { data: messages = [], isLoading } = useQuery({
    queryKey: ['roughMaterialAgentChat', listId],
    queryFn: async () => {
      const rows = await base44.entities.RoughMaterialAgentChat.filter({ list_id: listId }, '-created_date', 30);
      return [...rows].reverse();
    },
    enabled: !!listId,
  });

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, sending]);

  const send = async () => {
    const message = text.trim();
    if (!message || sending) return;
    setSending(true);
    setText('');
    try {
      await base44.functions.invoke('rmAgentChat', { list_id: listId, message, scope });
      queryClient.invalidateQueries({ queryKey: ['roughMaterialAgentChat', listId] });
      queryClient.invalidateQueries({ queryKey: ['roughMaterialAgentGuidance', listId] });
    } catch (e) {
      setText(message);
      toast.error(e?.response?.data?.error || e?.message || 'The RM Agent could not reply');
    }
    setSending(false);
  };

  const contextChip = `${itemCount} items${total > 0 ? ` · $${total.toFixed(2)}` : ''}${lowCount > 0 ? ` · ${lowCount} low` : ''}`;

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
          <Bot className="w-3.5 h-3.5 text-amber-600" /> RM Agent
        </p>
        <span className="text-[11px] text-muted-foreground bg-muted/60 rounded-full px-2 py-0.5">{contextChip}</span>
      </div>

      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto rounded-lg border bg-muted/20 p-3 space-y-3">
        {isLoading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
          </div>
        ) : messages.length === 0 ? (
          <div className="text-xs text-muted-foreground leading-relaxed">
            <p className="font-medium text-foreground mb-1">Ask the RM Agent about this list</p>
            <p>Questions about quantities, missing materials or flags are answered from the {quote?.renovation_type || 'job'} scope and the list above.</p>
          </div>
        ) : (
          messages.map(m => (
            <div key={m.id} className={`flex gap-2 ${m.role === 'pm' ? 'justify-end' : 'justify-start'}`}>
              {m.role === 'agent' && (
                <span className="shrink-0 w-6 h-6 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mt-0.5">
                  <Sparkles className="w-3.5 h-3.5" />
                </span>
              )}
              <div className={`max-w-[85%] rounded-lg px-3 py-2 text-xs whitespace-pre-wrap leading-relaxed ${
                m.role === 'pm'
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-card border text-foreground'
              }`}>
                {m.message}
                {m.role === 'pm' && m.scope === 'guidance' && (
                  <span className="block mt-1 text-[10px] uppercase tracking-wide opacity-80">Saved as ongoing guidance</span>
                )}
              </div>
              {m.role === 'pm' && (
                <span className="shrink-0 w-6 h-6 rounded-full bg-muted text-muted-foreground flex items-center justify-center mt-0.5">
                  <User className="w-3.5 h-3.5" />
                </span>
              )}
            </div>
          ))
        )}
        {sending && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-3.5 h-3.5 animate-spin" /> The RM Agent is reviewing the list…
          </div>
        )}
      </div>

      <div className="mt-3 space-y-2">
        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-md border p-0.5 bg-muted/40">
            <button
              onClick={() => setScope('current')}
              className={`text-[11px] px-2 py-1 rounded ${scope === 'current' ? 'bg-card shadow-sm font-medium' : 'text-muted-foreground'}`}
            >
              This list
            </button>
            <button
              onClick={() => setScope('guidance')}
              className={`text-[11px] px-2 py-1 rounded ${scope === 'guidance' ? 'bg-card shadow-sm font-medium text-amber-700' : 'text-muted-foreground'}`}
            >
              Ongoing guidance
            </button>
          </div>
          <span className="text-[11px] text-muted-foreground flex items-center gap-1">
            <Info className="w-3 h-3 shrink-0" />
            {scope === 'current' ? 'Applies to this list only' : 'Also applied to future lists'}
          </span>
        </div>

        <Textarea
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(); }}
          rows={3}
          placeholder={scope === 'guidance'
            ? 'e.g. Always add 1 extra tube of adhesive for tub-to-shower conversions…'
            : 'e.g. Why is the DensShield quantity so high, and what would you cut?'}
          className="text-xs resize-none"
        />
        <div className="flex items-center justify-between">
          <span className="text-[10px] text-muted-foreground">⌘/Ctrl + Enter to send · chat never edits the list</span>
          <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={send} disabled={sending || !text.trim()}>
            {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />} Send
          </Button>
        </div>
      </div>
    </div>
  );
}