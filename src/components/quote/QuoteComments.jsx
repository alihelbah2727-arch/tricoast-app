import React, { useState, useRef, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useAllUsers } from '@/lib/useAllUsers';
import { Button } from '@/components/ui/button';
import { MessageSquare, Send, Trash2, Lock, Eye } from 'lucide-react';
import { format } from 'date-fns';
import MentionTextarea from '@/components/quote/MentionTextarea';
import { addQuoteComment } from '@/lib/quoteDiscussion';
import { formatPersonName } from '@/lib/displayName';

// Who can see a comment. The customer's quote page shows comments whose
// author_role is 'customer' (written by the customer) or 'consultant'
// (a staff message sent to the customer). Everything else is staff only.
function commentAudience(c) {
  if (c.author_role === 'customer') return { key: 'from-customer', label: 'Customer', tone: 'bg-sky-100 text-sky-700', title: 'Written by the customer on their quote page' };
  if (c.author_role === 'consultant') return { key: 'to-customer', label: 'Sent to customer', tone: 'bg-emerald-100 text-emerald-700', title: 'The customer can see this on their quote page' };
  return { key: 'staff', label: 'Staff only', tone: 'bg-slate-100 text-slate-600', title: 'Only staff can see this' };
}

const AUDIENCE_OPTIONS = [
  { value: 'staff', label: 'Staff note', icon: Lock, hint: 'Only staff see this. People already in this discussion and anyone you @mention are notified.' },
  { value: 'customer', label: 'Message the customer', icon: Eye, hint: 'The customer sees this on their quote page the next time they open their link. They are not sent an email or text about it.' },
];

export default function QuoteComments({ quoteId }) {
  const { user } = useAuth();
  const [message, setMessage] = useState('');
  const [mentionedEmails, setMentionedEmails] = useState([]);
  const [audience, setAudience] = useState('staff');
  const queryClient = useQueryClient();
  const bottomRef = useRef(null);

  // Workspace-wide list (admin fallback to the service-role listAllUsers helper)
  // so non-admins can @mention any user, not just themselves.
  const { data: allUsers = [] } = useAllUsers();

  const { data: comments = [], isLoading } = useQuery({
    queryKey: ['quoteComments', quoteId],
    queryFn: () => base44.entities.QuoteComment.filter({ quote_id: quoteId }, 'created_date', 200),
    enabled: !!quoteId,
  });

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [comments.length]);

  const addMutation = useMutation({
    mutationFn: (msg) => addQuoteComment({ quoteId, user, message: msg, mentionedEmails, audience }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['quoteComments', quoteId] });
      setMessage('');
      setMentionedEmails([]);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.QuoteComment.delete(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['quoteComments', quoteId] }),
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed) return;
    addMutation.mutate(trimmed);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      handleSubmit(e);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Comments list */}
      {isLoading ? (
        <div className="flex justify-center py-6">
          <div className="w-6 h-6 border-2 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : comments.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground text-sm">
          <MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-30" />
          No comments yet. Leave a note for the team or a message for the customer.
        </div>
      ) : (
        <div className="space-y-4 max-h-96 overflow-y-auto pr-1">
          {comments.map((c) => {
            const isMe = c.author_email === user?.email;
            return (
              <div key={c.id} className={`flex gap-3 ${isMe ? 'flex-row-reverse' : ''}`}>
                {/* Avatar */}
                <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center shrink-0 text-xs font-bold text-secondary-foreground">
                  {(c.author_name || c.author_email || '?')[0].toUpperCase()}
                </div>

                <div className={`flex-1 max-w-[80%] ${isMe ? 'items-end' : 'items-start'} flex flex-col gap-1`}>
                  <div className={`flex items-center gap-2 ${isMe ? 'flex-row-reverse' : ''}`}>
                    <span className="text-xs font-semibold text-foreground">
                      {isMe ? 'You' : (formatPersonName(c.author_name) || c.author_email)}
                    </span>
                    {(() => {
                      const a = commentAudience(c);
                      return (
                        <span className={`shrink-0 whitespace-nowrap text-xs px-1.5 py-0.5 rounded-full font-medium ${a.tone}`} title={a.title} data-testid="comment-audience">
                          {a.label}
                        </span>
                      );
                    })()}
                    <span className="text-xs text-muted-foreground">
                      {c.created_date ? format(new Date(c.created_date), 'MMM d, h:mm a') : ''}
                    </span>
                  </div>

                  <div className={`relative group rounded-xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                    commentAudience(c).key !== 'staff'
                      ? `bg-emerald-50 text-foreground border border-emerald-200 ${isMe ? 'rounded-tr-none' : 'rounded-tl-none'}`
                      : isMe
                        ? 'bg-secondary text-secondary-foreground rounded-tr-none'
                        : 'bg-muted text-foreground rounded-tl-none'
                  }`}>
                    {c.message.split(/(@\S+)/g).map((part, i) =>
                      /^@\S+/.test(part)
                        ? <span key={i} className="font-semibold text-primary">{part}</span>
                        : part
                    )}
                    {isMe && (
                      <button
                        onClick={() => deleteMutation.mutate(c.id)}
                        title="Delete"
                        className="absolute -top-2 -right-2 opacity-0 group-hover:opacity-100 transition-opacity bg-background border border-border rounded-full p-1 text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>
      )}

      {/* Input */}
      <form onSubmit={handleSubmit} className="flex flex-col gap-2 border-t pt-4">
        <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Who sees this" data-testid="comment-audience-choice">
          {AUDIENCE_OPTIONS.map((o) => {
            const Icon = o.icon;
            const on = audience === o.value;
            return (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setAudience(o.value)}
                title={o.hint}
                className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                  on
                    ? (o.value === 'customer' ? 'border-emerald-300 bg-emerald-100 text-emerald-800' : 'border-border bg-secondary text-secondary-foreground')
                    : 'border-border bg-transparent text-muted-foreground hover:bg-muted'
                }`}
              >
                <Icon className="h-3 w-3" /> {o.label}
              </button>
            );
          })}
        </div>
        <p className={`text-xs ${audience === 'customer' ? 'text-emerald-700' : 'text-muted-foreground'}`} data-testid="comment-audience-hint">
          {AUDIENCE_OPTIONS.find(o => o.value === audience).hint}
        </p>
        <div className="flex gap-2 items-end">
        <MentionTextarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={audience === 'customer'
            ? 'Write to the customer… (Ctrl+Enter to send)'
            : 'Add a staff note… (Ctrl+Enter to send, @ to mention)'}
          className="text-sm min-h-[72px]"
          users={allUsers}
          onMentionsChange={setMentionedEmails}
        />
        <Button
          type="submit"
          size="icon"
          disabled={!message.trim() || addMutation.isPending}
          className="h-10 w-10 shrink-0"
        >
          <Send className="w-4 h-4" />
        </Button>
        </div>
      </form>
    </div>
  );
}