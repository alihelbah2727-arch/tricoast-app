import React, { useState, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { MessageSquare, Send, Loader2, ChevronDown, ChevronUp, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { RecipientPicker, RecipientChips } from '@/components/shared/JobMessageRecipients';
import { formatPersonName } from '@/lib/displayName';

const SCHEDULING_ROLES = ['admin', 'scheduling', 'project_manager'];

function roleBadge(role) {
  if (SCHEDULING_ROLES.includes(role)) return { label: 'Scheduling', cls: 'bg-blue-100 text-blue-700' };
  return { label: 'Contractor', cls: 'bg-amber-100 text-amber-700' };
}

export default function JobNotesThread({ quoteId, quoteNumber, defaultOpen = false, open: openProp, onOpenChange }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isControlled = openProp !== undefined;
  const open = isControlled ? openProp : internalOpen;
  const setOpen = (next) => {
    const value = typeof next === 'function' ? next(open) : next;
    if (isControlled) onOpenChange?.(value);
    else setInternalOpen(value);
  };
  const [text, setText] = useState('');
  const [recipients, setRecipients] = useState(['Scheduling']);
  const [saving, setSaving] = useState(false);
  const bottomRef = useRef(null);

  const { data: messages = [], isLoading } = useQuery({
    queryKey: ['job-messages', quoteId],
    queryFn: () => base44.entities.JobMessage.filter({ quote_id: quoteId }, 'created_date', 100),
    enabled: !!quoteId && open,
    refetchInterval: open ? 15000 : false,
  });

  useEffect(() => {
    if (open && bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open]);

  const handleSend = async () => {
    if (!text.trim() || recipients.length === 0) return;
    setSaving(true);
    await base44.entities.JobMessage.create({
      quote_id: quoteId,
      quote_number: quoteNumber || '',
      text: text.trim(),
      recipients,
      author_name: user?.full_name || user?.email || 'User',
      author_email: user?.email || '',
      author_role: user?.role || 'subcontractor',
    });
    setText('');
    setSaving(false);
    queryClient.invalidateQueries({ queryKey: ['job-messages', quoteId] });
  };

  const unreadCount = messages.length;

  return (
    <div className="border-t">
      <button
        className="w-full px-5 py-3 flex items-center justify-between hover:bg-muted/20 transition-colors"
        onClick={() => setOpen(o => !o)}
      >
        <div className="flex items-center gap-2 flex-1">
          <MessageSquare className="w-4 h-4 text-violet-500" />
          <span className="text-sm font-semibold text-violet-800">Job Messages</span>
          {unreadCount > 0 && (
            <span className="text-xs bg-violet-100 text-violet-700 border border-violet-200 rounded-full px-2 py-0.5 font-semibold">
              {unreadCount}
            </span>
          )}
          <span className="text-xs text-muted-foreground">· Send to Scheduling, Purchasing or Escalations</span>
          <Link
            to="/scheduling"
            onClick={e => e.stopPropagation()}
            className="ml-1 inline-flex items-center gap-1 text-xs text-violet-600 hover:text-violet-800 hover:underline"
          >
            <ExternalLink className="w-3 h-3" /> View in Scheduling
          </Link>
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>

      {open && (
        <div className="px-5 pb-4 space-y-3">
          {/* Message list */}
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1 py-1">
            {isLoading ? (
              <div className="flex justify-center py-6"><Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /></div>
            ) : messages.length === 0 ? (
              <p className="text-xs text-muted-foreground italic text-center py-4">No messages yet. Start the conversation below.</p>
            ) : (
              messages.map((msg) => {
                const isMe = msg.author_email === user?.email;
                const badge = roleBadge(msg.author_role);
                return (
                  <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                    <div className={`max-w-[80%] rounded-xl px-3 py-2 text-sm leading-relaxed ${isMe ? 'bg-violet-600 text-white rounded-br-sm' : 'bg-muted text-foreground rounded-bl-sm'}`}>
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
            <div ref={bottomRef} />
          </div>

          {/* Input */}
          <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-2.5">
            <RecipientPicker value={recipients} onChange={setRecipients} disabled={saving} />
            <div className="flex gap-2">
              <input
                type="text"
                value={text}
                onChange={e => setText(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && !e.shiftKey && handleSend()}
                placeholder={recipients.length === 0 ? 'Choose who to message...' : 'Write your message...'}
                className="flex-1 text-sm border border-input rounded-lg px-3 py-2 bg-background focus:outline-none focus:ring-1 focus:ring-ring"
              />
              <Button
                size="sm"
                onClick={handleSend}
                disabled={saving || !text.trim() || recipients.length === 0}
                className="bg-violet-600 hover:bg-violet-700 text-white shrink-0"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              </Button>
            </div>
            {recipients.length === 0 && (
              <p className="text-[10px] text-amber-700">Pick at least one team to send this message.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}