import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { MessageSquarePlus, Send } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/lib/AuthContext';
import { useAllUsers } from '@/lib/useAllUsers';
import MentionTextarea from '@/components/quote/MentionTextarea';
import { addQuoteComment } from '@/lib/quoteDiscussion';

/**
 * Compact "send a note straight to the internal discussion" action: writes a
 * QuoteComment on the job and notifies the discussion participants.
 */
export default function SendDiscussionNoteDialog({ quoteId, quoteLabel, open, onClose }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { data: allUsers = [] } = useAllUsers();
  const [note, setNote] = useState('');
  const [mentions, setMentions] = useState([]);
  const [sending, setSending] = useState(false);

  const send = async () => {
    const trimmed = note.trim();
    if (!trimmed || sending) return;
    setSending(true);
    try {
      await addQuoteComment({ quoteId, user, message: trimmed, mentionedEmails: mentions });
      queryClient.invalidateQueries({ queryKey: ['quoteComments', quoteId] });
      queryClient.invalidateQueries({ queryKey: ['quoteComments-tree', quoteId] });
      toast.success('Note added to the internal discussion');
      setNote('');
      setMentions([]);
      onClose();
    } catch {
      toast.error('Failed to add the note');
    }
    setSending(false);
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageSquarePlus className="w-4 h-4 text-primary" />
            Add Discussion Note
          </DialogTitle>
          <p className="text-xs text-muted-foreground">
            Posts to the job's internal discussion{quoteLabel ? ` for ${quoteLabel}` : ''}. Use @ to mention a teammate.
          </p>
        </DialogHeader>

        <MentionTextarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(); }}
          placeholder="Write a note for the internal discussion… (Ctrl+Enter to send)"
          className="text-sm min-h-[110px]"
          users={allUsers}
          onMentionsChange={setMentions}
        />

        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={sending}>Cancel</Button>
          <Button size="sm" className="gap-1.5" onClick={send} disabled={!note.trim() || sending}>
            <Send className="w-3.5 h-3.5" /> {sending ? 'Sending…' : 'Send Note'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}