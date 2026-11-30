import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useAllUsers } from '@/lib/useAllUsers';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Send, Search } from 'lucide-react';
import MentionTextarea from '@/components/quote/MentionTextarea';
import { formatPersonName } from '@/lib/displayName';

/**
 * Compose a new internal message that opens a discussion thread on a quote/job.
 * Creates a QuoteComment and notifies + emails any @mentioned users.
 */
export default function NewMessageComposer({ open, onOpenChange, onSubmitted }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { data: allUsers = [] } = useAllUsers();
  const [quoteSearch, setQuoteSearch] = useState('');
  const [selectedQuote, setSelectedQuote] = useState(null);
  const [message, setMessage] = useState('');
  const [mentionedEmails, setMentionedEmails] = useState([]);
  const [sending, setSending] = useState(false);

  const { data: quotes = [], isLoading: quotesLoading } = useQuery({
    queryKey: ['composer-quotes'],
    queryFn: () => base44.entities.Quote.list('-updated_date', 200),
  });

  const filteredQuotes = useMemo(() => {
    const q = quoteSearch.trim().toLowerCase();
    if (!q) return quotes.slice(0, 8);
    return quotes
      .filter(
        (qt) =>
          (qt.customer_name || '').toLowerCase().includes(q) ||
          (qt.quote_number || '').toLowerCase().includes(q) ||
          (qt.sales_rep_name || '').toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [quotes, quoteSearch]);

  const reset = () => {
    setQuoteSearch('');
    setSelectedQuote(null);
    setMessage('');
    setMentionedEmails([]);
  };

  const submit = async (e) => {
    e?.preventDefault();
    const trimmed = message.trim();
    if (!trimmed || !selectedQuote || sending) return;
    setSending(true);
    try {
      await base44.entities.QuoteComment.create({
        quote_id: selectedQuote.id,
        author_email: user.email,
        author_name: user.full_name || user.email,
        author_role: user.role || 'user',
        message: trimmed,
        mentioned_emails: mentionedEmails,
      });

      const authorName = user.full_name || user.email;
      const link = `${window.location.origin}/quote/${selectedQuote.id}`;
      for (const email of mentionedEmails) {
        if (email === user.email) continue;
        try {
          await base44.entities.Notification.create({
            user_email: email,
            quote_id: selectedQuote.id,
            quote_number: selectedQuote.quote_number,
            type: 'mention',
            mentioned_by_email: user.email,
            mentioned_by_name: authorName,
            message: trimmed.slice(0, 200),
            read: false,
          });
        } catch (err) {
          console.error('Failed to create mention notification:', err);
        }
        try {
          await base44.functions.invoke('sendEmail', {
            to: email,
            subject: 'You were mentioned in a job discussion',
            body: `${authorName} mentioned you on a job discussion for ${selectedQuote.customer_name}:\n\n"${trimmed}"\n\nView and reply in Tri Coast OS:\n${link}`,
            sent_by_email: user.email,
            from_name: authorName,
          });
        } catch (err) {
          console.error('Mention email failed:', err);
        }
      }

      queryClient.invalidateQueries({ queryKey: ['quoteComments', selectedQuote.id] });
      reset();
      onOpenChange?.(false);
      onSubmitted?.();
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange?.(v); if (!v) reset(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New message</DialogTitle>
          <DialogDescription>
            Start an internal discussion thread on a job. @mention teammates to notify them.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-4">
          {/* Quote picker */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Job / Quote</label>
            {selectedQuote ? (
              <div className="flex items-center justify-between rounded-lg border px-3 py-2 bg-muted/30">
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{selectedQuote.customer_name}</p>
                  <p className="text-xs text-muted-foreground">
                    {selectedQuote.quote_number || 'No quote #'} · {formatPersonName(selectedQuote.sales_rep_name) || 'Unassigned'}
                  </p>
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={() => { setSelectedQuote(null); setQuoteSearch(''); }} className="h-7 text-xs shrink-0">
                  Change
                </Button>
              </div>
            ) : (
              <div className="relative">
                <Search className="w-4 h-4 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  value={quoteSearch}
                  onChange={(e) => setQuoteSearch(e.target.value)}
                  placeholder="Search by customer, quote #, or rep…"
                  className="pl-8"
                  autoFocus
                />
                {quoteSearch && (
                  <div className="absolute z-50 top-full mt-1 left-0 right-0 bg-background border rounded-lg shadow-lg max-h-64 overflow-y-auto">
                    {quotesLoading ? (
                      <div className="px-3 py-2 text-xs text-muted-foreground">Loading jobs…</div>
                    ) : filteredQuotes.length === 0 ? (
                      <div className="px-3 py-2 text-xs text-muted-foreground">No jobs found</div>
                    ) : (
                      filteredQuotes.map((qt) => (
                        <button
                          key={qt.id}
                          type="button"
                          onClick={() => { setSelectedQuote(qt); setQuoteSearch(''); }}
                          className="w-full text-left px-3 py-2 hover:bg-muted text-sm"
                        >
                          <p className="font-medium truncate">{qt.customer_name}</p>
                          <p className="text-xs text-muted-foreground">{qt.quote_number || 'No quote #'} · {formatPersonName(qt.sales_rep_name) || 'Unassigned'}</p>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Message */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Message</label>
            <MentionTextarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write a message… type @ to mention a teammate"
              className="min-h-[110px]"
              users={allUsers}
              onMentionsChange={setMentionedEmails}
            />
            {mentionedEmails.length > 0 && (
              <p className="text-xs text-muted-foreground mt-1">
                Notifying: {mentionedEmails.join(', ')}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange?.(false)} disabled={sending}>
              Cancel
            </Button>
            <Button type="submit" disabled={!message.trim() || !selectedQuote || sending} className="gap-1.5">
              <Send className="w-4 h-4" /> {sending ? 'Sending…' : 'Send'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}