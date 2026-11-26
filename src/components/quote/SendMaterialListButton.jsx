import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Loader2, Send } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import SendEmailDialog from '@/components/quote/SendEmailDialog';
import { getLatestSentVersionUrl } from '@/lib/quoteVersionLink';

export default function SendMaterialListButton({ quoteId, quote, hidePrices }) {
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);

  const customerEmail = quote?.customer_email || '';

  const handleSend = async (emails, message, _attachments = [], cc = [], sms = {}) => {
    if (!emails || emails.length === 0) return;
    setSending(true);
    try {
      const [primary, ...extra] = emails;
      const res = await base44.functions.invoke('sendMaterialListEmail', {
        quoteId,
        toEmail: primary,
        extraEmails: extra,
        cc,
        message,
        hidePrices,
        sendSms: sms.sendSms,
        smsPhones: sms.smsPhones,
        sms_link: await getLatestSentVersionUrl(quoteId),
      });
      const data = res?.data || res;
      if (!data || data.error) throw new Error(data?.error || 'Failed to send');

      // Surface per-number SMS delivery outcomes as toasts (mirrors Quote/Contract SMS reporting)
      const smsResults = data.sms_results || [];
      smsResults.forEach(r => {
        if (r.success) toast.success(`SMS delivered to ${r.to}`);
        else toast.error(`SMS failed to ${r.to}: ${r.error || 'unknown error'}`);
      });

      const sentTo = `Material list sent to ${emails.join(', ')}`;
      toast.success(sms.sendSms && smsResults.length > 0 ? `${sentTo} (+${smsResults.length} SMS)` : sentTo);
      setOpen(false);
    } catch (e) {
      toast.error(e.message || 'Failed to send material list');
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="gap-1.5 text-xs h-7"
        disabled={!quoteId || quoteId === 'new' || !customerEmail}
        onClick={() => setOpen(true)}
        title={!customerEmail ? 'Customer email required' : 'Send the finish material list to the customer'}
      >
        {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
        Send to Customer
      </Button>
      {open && (
        <SendEmailDialog
          open={open}
          onClose={() => setOpen(false)}
          onSend={handleSend}
          sending={sending}
          title="Send Material List to Customer"
          primaryEmail={customerEmail}
          type="materials"
          quoteData={quote || {}}
          attachments={[]}
        />
      )}
    </>
  );
}