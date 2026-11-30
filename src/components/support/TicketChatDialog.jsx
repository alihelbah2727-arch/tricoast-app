import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, Send, MessagesSquare } from 'lucide-react';
import { formatPersonName } from '@/lib/displayName';

/**
 * Live chat attached to one support ticket. The ticket's original message is the
 * first bubble; every reply (email reply or chat message) follows it. Admins and
 * the requestor both read and write the same thread.
 */
export default function TicketChatDialog({ ticket, reporterName, reporterEmail, open, onOpenChange }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);
  const isAdmin = user?.role === 'admin';

  const { data: messages = [], isLoading } = useQuery({
    queryKey: ['support-ticket-messages', ticket?.id],
    queryFn: () => base44.entities.SupportTicketMessage.filter({ ticket_id: ticket.id }, 'created_date', 200),
    enabled: !!ticket?.id && open,
  });

  useEffect(() => {
    if (!ticket?.id || !open) return;
    const unsubscribe = base44.entities.SupportTicketMessage.subscribe(() => {
      queryClient.invalidateQueries({ queryKey: ['support-ticket-messages', ticket.id] });
    });
    return unsubscribe;
  }, [ticket?.id, open, queryClient]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  const send = async () => {
    const body = text.trim();
    if (!body || sending || !ticket?.id) return;
    setSending(true);
    try {
      await base44.entities.SupportTicketMessage.create({
        ticket_id: ticket.id,
        reporter_email: reporterEmail,
        reporter_name: reporterName,
        author_email: user.email,
        author_name: formatPersonName(user.full_name) || user.email,
        author_role: isAdmin ? 'admin' : 'reporter',
        body,
        source: 'chat',
      });
      setText('');
      queryClient.invalidateQueries({ queryKey: ['support-ticket-messages', ticket.id] });
    } finally {
      setSending(false);
    }
  };

  const bubble = (key, authorLabel, body, mine, meta) => (
    <div key={key} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm ${mine ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'}`}>
        <p className={`text-[11px] font-semibold mb-1 ${mine ? 'text-primary-foreground/80' : 'text-muted-foreground'}`}>
          {authorLabel}{meta ? ` · ${meta}` : ''}
        </p>
        <p className="whitespace-pre-wrap break-words">{body}</p>
      </div>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessagesSquare className="w-4 h-4 text-primary" />
            Chat with {reporterName || reporterEmail || 'requestor'}
          </DialogTitle>
        </DialogHeader>

        <div className="h-[45vh] overflow-y-auto space-y-3 pr-1">
          {ticket?.message && bubble(
            'original',
            reporterName || reporterEmail || 'Requestor',
            ticket.message,
            false,
            ticket.created_date ? new Date(ticket.created_date).toLocaleString('en-CA') : null,
          )}
          {isLoading ? (
            <div className="flex justify-center py-6"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>
          ) : (
            messages.map((m) => bubble(
              m.id,
              m.author_name || m.author_email,
              m.body,
              m.author_email === user?.email,
              m.created_date ? new Date(m.created_date).toLocaleString('en-CA') : null,
            ))
          )}
          <div ref={bottomRef} />
        </div>

        <div className="flex items-end gap-2">
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Write a message…"
            rows={2}
            className="resize-none"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
          />
          <Button onClick={send} disabled={!text.trim() || sending} className="gap-2">
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}