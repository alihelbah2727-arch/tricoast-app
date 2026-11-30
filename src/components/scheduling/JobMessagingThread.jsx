import React, { useState, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { MessageSquare, Send, Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import { RecipientChips } from '@/components/shared/JobMessageRecipients';
import { formatPersonName } from '@/lib/displayName';

const SCHEDULING_ROLES = ['admin', 'scheduling', 'project_manager'];

function roleBadge(role) {
  if (SCHEDULING_ROLES.includes(role)) return { label: 'Scheduling', cls: 'bg-blue-100 text-blue-700' };
  return { label: 'Contractor', cls: 'bg-amber-100 text-amber-700' };
}

export default function JobMessagingThread({ quoteId, quoteNumber }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const scrollRef = useRef(null);

  const { data: messages = [], isLoading } = useQuery({
    queryKey: ['job-messages', quoteId],
    queryFn: () => base44.entities.JobMessage.filter({ quote_id: quoteId }, 'created_date', 100),
    enabled: !!quoteId,
    refetchInterval: 20000,
  });

  useEffect(() => {
    // Scroll only within the thread's own box so opening the drawer
    // doesn't jump the entire drawer body down to the messages.
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages]);

  const handleSend = async () => {
    if (!text.trim()) return;
    setSaving(true);
    await base44.entities.JobMessage.create({
      quote_id: quoteId,
      quote_number: quoteNumber || '',
      text: text.trim(),
      author_name: user?.full_name || user?.email || 'Scheduling',
      author_email: user?.email || '',
      author_role: user?.role || 'scheduling',
    });
    setText('');
    setSaving(false);
    queryClient.invalidateQueries({ queryKey: ['job-messages', quoteId] });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2 mb-1">
        <MessageSquare className="w-4 h-4 text-violet-500" />
        <span className="text-sm font-semibold text-violet-800">Job Messages</span>
        {messages.length > 0 && (
          <span className="text-xs bg-violet-100 text-violet-700 border border-violet-200 rounded-full px-2 py-0.5 font-semibold">
            {messages.length}
          </span>
        )}
        <span className="text-xs text-muted-foreground">· Visible to contractor</span>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="space-y-2 max-h-64 overflow-y-auto pr-1 py-1 border rounded-xl p-3 bg-muted/20">
        {isLoading ? (
          <div className="flex justify-center py-4"><Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /></div>
        ) : messages.length === 0 ? (
          <p className="text-xs text-muted-foreground italic text-center py-4">No messages yet. Send one to notify the contractor.</p>
        ) : (
          messages.map((msg) => {
            const isMe = msg.author_email === user?.email;
            const badge = roleBadge(msg.author_role);
            return (
              <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                <div className={`max-w-[85%] rounded-xl px-3 py-2 text-sm leading-relaxed ${isMe ? 'bg-violet-600 text-white rounded-br-sm' : 'bg-white text-foreground rounded-bl-sm border border-border'}`}>
                  {msg.text}
                </div>
                <div className={`flex items-center gap-1.5 mt-0.5 px-1 ${isMe ? 'flex-row-reverse' : 'flex-row'}`}>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${badge.cls}`}>{badge.label}</span>
                  <span className="text-[10px] text-muted-foreground">
                    {formatPersonName(msg.author_name) || msg.author_email}
                    {msg.created_date ? ` · ${format(new Date(msg.created_date), 'MMM d, h:mm a')}` : ''}
                  </span>
                  <RecipientChips recipients={msg.recipients} />
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Input */}
      <div className="flex gap-2">
        <input
          type="text"
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && !e.shiftKey && handleSend()}
          placeholder="Message contractor..."
          className="flex-1 text-sm border border-input rounded-lg px-3 py-2 bg-background focus:outline-none focus:ring-1 focus:ring-ring"
        />
        <Button
          size="sm"
          onClick={handleSend}
          disabled={saving || !text.trim()}
          className="bg-violet-600 hover:bg-violet-700 text-white shrink-0"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
        </Button>
      </div>
    </div>
  );
}