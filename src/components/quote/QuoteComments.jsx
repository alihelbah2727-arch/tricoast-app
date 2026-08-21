import React, { useState, useRef, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useAllUsers } from '@/lib/useAllUsers';
import { Button } from '@/components/ui/button';
import { MessageSquare, Send, Trash2 } from 'lucide-react';
import { format } from 'date-fns';
import MentionTextarea from '@/components/quote/MentionTextarea';

const ROLE_COLORS = {
  admin:      'bg-purple-100 text-purple-700',
  estimator:  'bg-blue-100 text-blue-700',
  scheduling: 'bg-teal-100 text-teal-700',
  user:       'bg-slate-100 text-slate-600',
};

export default function QuoteComments({ quoteId }) {
  const { user } = useAuth();
  const [message, setMessage] = useState('');
  const [mentionedEmails, setMentionedEmails] = useState([]);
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
    mutationFn: async (msg) => {
      const comment = await base44.entities.QuoteComment.create({
        quote_id: quoteId,
        author_email: user.email,
        author_name: user.full_name || user.email,
        author_role: user.role || 'user',
        message: msg,
        mentioned_emails: mentionedEmails,
      });
      // Notify every participant in this discussion (prior commenters + anyone @mentioned),
      // excluding the current author. @mentions use the 'mention' type; other participants
      // get a 'comment' notification so they see new activity in the bell.
      const participants = new Set(
        comments.filter(c => c.author_email && c.author_email !== user.email).map(c => c.author_email)
      );
      for (const email of mentionedEmails) {
        if (email !== user.email) participants.add(email);
      }
      const isMention = (email) => mentionedEmails.includes(email);
      const authorName = user.full_name || user.email;
      const link = `${window.location.origin}/quote/${quoteId}`;
      const sendNotificationEmail = async (email) => {
        const mentioned = isMention(email);
        const subject = mentioned
          ? 'You were mentioned in a job discussion'
          : 'New comment on a job discussion';
        const body = `${authorName} ${mentioned ? 'mentioned you' : 'added a comment'} on a job discussion:\n\n"${msg}"\n\nView and reply in Tri Coast OS:\n${link}`;
        try {
          await base44.functions.invoke('sendEmail', {
            to: email,
            subject,
            body,
            sent_by_email: user.email,
            from_name: authorName,
          });
        } catch (e) {
          console.error('Failed to send comment notification email:', e);
        }
      };
      for (const email of participants) {
        await base44.entities.Notification.create({
          user_email: email,
          quote_id: quoteId,
          type: isMention(email) ? 'mention' : 'comment',
          mentioned_by_email: user.email,
          mentioned_by_name: authorName,
          message: isMention(email)
            ? msg.slice(0, 200)
            : `${authorName} commented: ${msg.slice(0, 150)}`,
          read: false,
        });
        await sendNotificationEmail(email);
      }
      return comment;
    },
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
          No comments yet. Start the discussion.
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
                      {isMe ? 'You' : (c.author_name || c.author_email)}
                    </span>
                    {c.author_role && (
                      <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${ROLE_COLORS[c.author_role] || ROLE_COLORS.user}`}>
                        {c.author_role}
                      </span>
                    )}
                    <span className="text-xs text-muted-foreground">
                      {c.created_date ? format(new Date(c.created_date), 'MMM d, h:mm a') : ''}
                    </span>
                  </div>

                  <div className={`relative group rounded-xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                    isMe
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
                        className="absolute -top-2 -right-2 opacity-0 group-hover:opacity-100 transition-opacity bg-white border border-border rounded-full p-1 text-destructive hover:bg-destructive/10"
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
      <form onSubmit={handleSubmit} className="flex gap-2 items-end border-t pt-4">
        <MentionTextarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Add a comment… (Ctrl+Enter to send, @ to mention)"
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
      </form>
    </div>
  );
}