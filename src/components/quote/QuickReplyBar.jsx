import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Loader2, Zap, Send, PenLine } from 'lucide-react';

const QUICK_REPLIES = [
  {
    label: 'Estimate Received',
    subject: 'Estimate Received — Thank You',
    body: 'Hi {customerName},\n\nThank you for your email. We have received your message and our team is reviewing the details. We will get back to you shortly with next steps.\n\nBest regards,\n{repName}',
  },
  {
    label: 'Follow-up Requested',
    subject: 'Following Up on Your Quote',
    body: 'Hi {customerName},\n\nJust following up on your renovation quote. Please let us know if you have any questions or if you would like to move forward. We are happy to help!\n\nBest regards,\n{repName}',
  },
  {
    label: 'Will Call You Back',
    subject: 'We Will Call You Back',
    body: 'Hi {customerName},\n\nThank you for reaching out. We have received your message and will call you back shortly to discuss your project in detail.\n\nBest regards,\n{repName}',
  },
  {
    label: 'Ready to Schedule',
    subject: 'Ready to Schedule Your Project',
    body: 'Hi {customerName},\n\nYour project is ready to be scheduled! Please let us know your preferred start date and we will do our best to accommodate.\n\nBest regards,\n{repName}',
  },
];

export default function QuickReplyBar({ quoteId, quoteNumber, onSent, quote: quoteProp = null }) {
  const [selectedReply, setSelectedReply] = useState(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [fetchedQuote, setFetchedQuote] = useState(null);

  // We need the customer email/name and rep name. The page above already holds
  // the quote record (['quote', id]) and passes it down, so this only reads the
  // record when it is rendered standalone without one — a quote page no longer
  // issues a second, filtered read of the same record just to show a reply bar.
  useEffect(() => {
    let active = true;
    async function loadQuote() {
      if (!quoteId || quoteProp) return;
      try {
        const quotes = await base44.entities.Quote.filter({ id: quoteId }, null, 1);
        if (active) setFetchedQuote(quotes[0] || null);
      } catch (_) {}
    }
    loadQuote();
    return () => { active = false; };
  }, [quoteId, quoteProp]);

  const quote = quoteProp || fetchedQuote;

  const openReply = (reply) => {
    const customerName = quote?.customer_name || '';
    const repName = quote?.sales_rep_name || '';
    const prefix = quoteNumber ? `Re: ${quoteNumber} — ` : 'Re: ';
    setSubject(prefix + reply.subject);
    setBody(reply.body
      .replace(/\{customerName\}/g, customerName || 'there')
      .replace(/\{repName\}/g, repName || 'Tri Coast Renovations'));
    setSelectedReply(reply);
  };

  const openCustomReply = () => {
    const prefix = quoteNumber ? `Re: ${quoteNumber} — ` : 'Re: ';
    setSubject(prefix);
    setBody('');
    setSelectedReply({ label: 'Custom Reply', custom: true });
  };

  const handleSend = async () => {
    if (!quote?.customer_email) {
      toast.error('No customer email found on this quote.');
      return;
    }
    setSending(true);
    try {
      const res = await base44.functions.invoke('sendQuoteEmail', {
        recipients: [quote.customer_email],
        subject,
        body,
        quote_id: quoteId,
        quote_number: quoteNumber,
        customer_name: quote.customer_name || '',
      });
      const data = res?.data || {};
      if (data.scheduled_email_id) {
        toast.success('Reply queued', { description: `Sending to the customer in ${data.delay_seconds || 45} seconds — cancel it from Email Logs if needed.` });
      } else {
        toast.success('Quick reply sent', { description: subject });
      }
      setSelectedReply(null);
      onSent?.();
    } catch (e) {
      toast.error('Failed to send reply', { description: e.message });
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div className="flex items-center gap-2 flex-wrap mb-4">
        <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5 shrink-0">
          <Zap className="w-3.5 h-3.5" /> Quick Reply:
        </span>
        {QUICK_REPLIES.map((reply) => (
          <Button
            key={reply.label}
            variant="outline"
            size="sm"
            className="h-7 text-xs gap-1.5"
            onClick={() => openReply(reply)}
          >
            {reply.label}
          </Button>
        ))}
        <Button
          variant="outline"
          size="sm"
          className="h-7 text-xs gap-1.5 border-primary/40 text-primary hover:bg-primary/5"
          onClick={openCustomReply}
        >
          <PenLine className="w-3.5 h-3.5" /> Custom Reply
        </Button>
      </div>

      <Dialog open={!!selectedReply} onOpenChange={(open) => !open && setSelectedReply(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {selectedReply?.custom
                ? <PenLine className="w-4 h-4 text-primary" />
                : <Zap className="w-4 h-4 text-primary" />}
              {selectedReply?.custom ? 'Custom Reply' : `Quick Reply: ${selectedReply?.label}`}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs font-medium">To</Label>
              <Input value={quote?.customer_email || ''} disabled className="text-sm mt-1" />
            </div>
            <div>
              <Label className="text-xs font-medium">Subject</Label>
              <Input value={subject} onChange={(e) => setSubject(e.target.value)} className="text-sm mt-1" />
            </div>
            <div>
              <Label className="text-xs font-medium">Message</Label>
              <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={6} className="text-sm mt-1" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectedReply(null)}>Cancel</Button>
            <Button onClick={handleSend} disabled={sending}>
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Send Reply
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}