import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useAllUsers } from '@/lib/useAllUsers';
import { Button } from '@/components/ui/button';
import { Send, X, CornerUpLeft } from 'lucide-react';
import MentionTextarea from '@/components/quote/MentionTextarea';

/**
 * Inline in-thread reply for a Messages notification.
 * Creates a QuoteComment on the related quote and notifies the original
 * commenter + any @mentioned users (mirroring QuoteComments.jsx behavior).
 */
export default function MessageInlineReply({ quoteId, parentAuthorEmail, onSubmitted }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [mentionedEmails, setMentionedEmails] = useState([]);
  const [sending, setSending] = useState(false);
  const { data: allUsers = [] } = useAllUsers();

  const reset = () => {
    setMessage('');
    setMentionedEmails([]);
    setOpen(false);
  };

  const submit = async (e) => {
    e?.preventDefault();
    const trimmed = message.trim();
    if (!trimmed || !quoteId || sending) return;
    setSending(true);
    try {
      await base44.entities.QuoteComment.create({
        quote_id: quoteId,
        author_email: user.email,
        author_name: user.full_name || user.email,
        author_role: user.role || 'user',
        message: trimmed,
        mentioned_emails: mentionedEmails,
      });

      const authorName = user.full_name || user.email;
      const link = `${window.location.origin}/quote/${quoteId}`;
      const recipients = new Set();
      if (parentAuthorEmail && parentAuthorEmail !== user.email) recipients.add(parentAuthorEmail);
      for (const email of mentionedEmails) if (email !== user.email) recipients.add(email);

      for (const email of recipients) {
        const mentioned = mentionedEmails.includes(email);
        try {
          await base44.entities.Notification.create({
            user_email: email,
            quote_id: quoteId,
            type: mentioned ? 'mention' : 'comment',
            mentioned_by_email: user.email,
            mentioned_by_name: authorName,
            message: mentioned ? trimmed.slice(0, 200) : `${authorName} commented: ${trimmed.slice(0, 150)}`,
            read: false,
          });
        } catch (err) {
          console.error('Failed to create reply notification:', err);
        }
        try {
          await base44.functions.invoke('sendEmail', {
            to: email,
            subject: mentioned ? 'You were mentioned in a job discussion' : 'New comment on a job discussion',
            body: `${authorName} ${mentioned ? 'mentioned you' : 'added a comment'} on a job discussion:\n\n"${trimmed}"\n\nView and reply in Tri Coast OS:\n${link}`,
            sent_by_email: user.email,
            from_name: authorName,
          });
        } catch (err) {
          console.error('Reply notification email failed:', err);
        }
      }

      queryClient.invalidateQueries({ queryKey: ['quoteComments', quoteId] });
      reset();
      onSubmitted?.();
    } finally {
      setSending(false);
    }
  };

  if (!quoteId) return null;

  if (!open) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        className="mt-1 -ml-1 h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
      >
        <CornerUpLeft className="w-3.5 h-3.5 mr-1" /> Reply
      </Button>
    );
  }

  return (
    <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="mt-2 flex gap-2 items-end">
      <MentionTextarea
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        placeholder="Reply in thread… (Ctrl+Enter to send, @ to mention)"
        className="text-sm min-h-[60px] flex-1"
        users={allUsers}
        onMentionsChange={setMentionedEmails}
      />
      <div className="flex gap-1 shrink-0">
        <Button type="submit" size="icon" disabled={!message.trim() || sending} className="h-9 w-9">
          <Send className="w-4 h-4" />
        </Button>
        <Button type="button" size="icon" variant="ghost" onClick={reset} className="h-9 w-9">
          <X className="w-4 h-4" />
        </Button>
      </div>
    </form>
  );
}