import React, { useState, useMemo, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Loader2, FileSignature, Send, Check, X, ArrowLeft, FileText, ExternalLink } from 'lucide-react';
import { buildContractHtmlForQuote } from '@/lib/buildContractHtmlForQuote';
import SendEmailDialog from '@/components/quote/SendEmailDialog';
import RepSignatureDialog from '@/components/quote/RepSignatureDialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';

const C = {
  slate: '#0f172a',
  white: '#ffffff',
  subtle: '#f8fafc',
  border: '#e2e8f0',
  emerald: '#10b981',
  textPrimary: '#0f172a',
  textSecondary: '#64748b',
};

/**
 * Inline contract review + send-for-signature view shown after an AFS add-on
 * is created or updated. Replaces the configurator content in place so the
 * user reviews the saved contract and sends it for signature without leaving
 * the panel context.
 *
 * Reuses the existing contract HTML builder + sendContractPDF backend flow +
 * SendEmailDialog + RepSignatureDialog — identical to QuotePreview's send.
 */
export default function AfsReviewAndSend({ addonId, onClose, onBackToConfig }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const iframeRef = useRef(null);

  const { data: quotes = [], isLoading: loadingQuote } = useQuery({
    queryKey: ['quote', addonId],
    queryFn: () => base44.entities.Quote.filter({ id: addonId }),
    enabled: !!addonId,
  });
  const quote = quotes[0];

  const { data: services = [], isLoading: loadingServices } = useQuery({
    queryKey: ['serviceLines', addonId],
    queryFn: () => base44.entities.ServiceLineItem.filter({ quote_id: addonId }),
    enabled: !!addonId,
  });

  const { data: materials = [], isLoading: loadingMaterials } = useQuery({
    queryKey: ['materialLines', addonId],
    queryFn: () => base44.entities.MaterialLineItem.filter({ quote_id: addonId }),
    enabled: !!addonId,
  });

  // Build the contract HTML for inline preview. Materials with source
  // 'AFS Archive' are excluded — same as QuotePreview — since the AFS
  // adjustment service lines are what the contract actually shows.
  const contractHtml = useMemo(() => {
    if (!quote) return '';
    const visibleMaterials = materials.filter((m) => m.source !== 'AFS Archive');
    const { html } = buildContractHtmlForQuote(quote, services, visibleMaterials, []);
    return html || '';
  }, [quote, services, materials]);

  const loading = loadingQuote || loadingServices || loadingMaterials;

  const [showSendDialog, setShowSendDialog] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [showRepSigDialog, setShowRepSigDialog] = useState(false);
  const [showRepSignFirst, setShowRepSignFirst] = useState(false);

  const handleSaveRepSignature = async (dataUrl, date) => {
    await base44.entities.Quote.update(addonId, { rep_signature: dataUrl, rep_signature_date: date });
    queryClient.invalidateQueries({ queryKey: ['quote', addonId] });
    setShowRepSigDialog(false);
    toast({ title: 'Signature saved' });
    setShowSendDialog(true);
  };

  const sendContract = async (recipients, customMessage, _attachments = [], cc = [], sms = {}) => {
    setShowSendDialog(false);
    setSending(true);
    const signingUrl = `${window.location.origin}/sign-contract/${addonId}`;
    const signingButtonHtml = `
      <div style="text-align:center; margin: 24px 0;">
        <a href="${signingUrl}" style="display:inline-block; padding:14px 32px; background:#F26522; color:white; text-decoration:none; border-radius:8px; font-weight:700; font-size:16px; letter-spacing:0.3px;">
          ✍️ Sign Your Contract
        </a>
      </div>`;
    try {
      const safeMessage = (customMessage || '').replace(/\n/g, '<br/>');
      const formattedCustomMessage = `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:#333;margin-bottom:24px;">${safeMessage}</div>`;
      const emailBody = `${formattedCustomMessage}${signingButtonHtml}`;
      await base44.functions.invoke('sendContractPDF', {
        to: recipients,
        subject: `Please Sign Your Contract – ${quote.renovation_type} – ${quote.quote_number}`,
        verbiage: emailBody,
        quoteNumber: quote.quote_number,
        quote_id: quote.id,
        customer_name: quote.customer_name,
        cc,
        send_sms: sms.sendSms,
        sms_phones: sms.smsPhones,
        sms_link: signingUrl,
      });
      if (!['Sold', 'Sold Paid in Full', 'Cancelled'].includes(quote.status)) {
        await base44.entities.Quote.update(addonId, { status: 'Sent' });
      }
      queryClient.invalidateQueries({ queryKey: ['quote', addonId] });
      setSent(true);
      toast({ title: `Contract sent to ${recipients.join(', ')}` });
    } catch (err) {
      const msg = err?.response?.data?.error || err?.message || 'Failed to send contract';
      toast({ title: msg, variant: 'destructive' });
    } finally {
      setSending(false);
    }
  };

  const handleSendClick = () => {
    if (!quote?.rep_signature) {
      setShowRepSignFirst(true);
      return;
    }
    setShowSendDialog(true);
  };

  const openContractInNewTab = () => {
    const w = window.open('', '_blank');
    w.document.write(contractHtml);
    w.document.close();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="w-6 h-6 animate-spin" style={{ color: C.textSecondary }} />
      </div>
    );
  }

  if (!quote) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 p-6">
        <p className="text-sm" style={{ color: C.textSecondary }}>AFS add-on not found.</p>
        <Button variant="outline" onClick={onClose}>Close</Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full" style={{ background: C.white }}>
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b shrink-0" style={{ borderColor: C.border, background: C.slate }}>
        <div className="min-w-0">
          <div className="text-[11px] uppercase tracking-[0.05em] font-semibold" style={{ color: '#94a3b8' }}>AFS Add-on — Review & Send</div>
          <div className="text-base font-semibold truncate" style={{ color: C.white }}>
            {quote.customer_name || '—'} · <span className="font-mono">{quote.quote_number}</span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button onClick={openContractInNewTab} className="w-8 h-8 flex items-center justify-center rounded-md" style={{ color: '#cbd5e1' }} title="Open contract in new tab">
            <ExternalLink className="w-4 h-4" />
          </button>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-md" style={{ color: '#cbd5e1' }} title="Close">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Success banner */}
      {sent && (
        <div className="flex items-center gap-2 px-5 py-2.5 border-b" style={{ borderColor: '#bbf7d0', background: '#f0fdf4' }}>
          <Check className="w-4 h-4 shrink-0" style={{ color: C.emerald }} />
          <span className="text-xs font-medium" style={{ color: '#15803d' }}>
            Contract sent for signature. The customer will receive an email with a signing link.
          </span>
        </div>
      )}

      {/* Contract preview iframe */}
      <div className="flex-1 overflow-hidden" style={{ background: C.subtle }}>
        <iframe
          ref={iframeRef}
          srcDoc={contractHtml}
          title="AFS Contract Preview"
          className="w-full h-full border-0 bg-white"
          sandbox="allow-same-origin"
        />
      </div>

      {/* Sticky action bar */}
      <div className="flex items-center gap-2 px-5 py-3 border-t shrink-0" style={{ borderColor: C.border, background: C.white }}>
        {onBackToConfig && (
          <Button variant="outline" onClick={onBackToConfig} className="gap-1.5" style={{ borderRadius: 6 }}>
            <ArrowLeft className="w-4 h-4" /> Back to Configurator
          </Button>
        )}
        <div className="flex-1" />
        <Button
          variant="outline"
          onClick={() => setShowRepSigDialog(true)}
          className="gap-1.5"
          style={{ borderRadius: 6 }}
          title={quote.rep_signature ? 'Update your signature' : 'Add your signature before sending'}
        >
          <FileSignature className="w-4 h-4" /> {quote.rep_signature ? 'Re-sign' : 'Sign'}
        </Button>
        <Button
          onClick={handleSendClick}
          disabled={sending || sent}
          className="gap-2"
          style={{ background: sent ? C.emerald : '#f26522', color: '#fff', borderRadius: 6 }}
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : sent ? <Check className="w-4 h-4" /> : <Send className="w-4 h-4" />}
          {sent ? 'Sent' : 'Send for Signature'}
        </Button>
      </div>

      {/* Rep Signature Dialog */}
      <RepSignatureDialog
        open={showRepSigDialog}
        onClose={() => setShowRepSigDialog(false)}
        onSave={handleSaveRepSignature}
        existingSignature={quote.rep_signature}
      />

      {/* Send Email Dialog */}
      <SendEmailDialog
        open={showSendDialog}
        onClose={() => setShowSendDialog(false)}
        onSend={sendContract}
        sending={sending}
        title="Send AFS Contract for Signature"
        primaryEmail={quote.customer_email}
        type="contract"
        quoteData={quote}
      />

      {/* Sign Before Sending prompt */}
      <Dialog open={showRepSignFirst} onOpenChange={setShowRepSignFirst}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileSignature className="w-5 h-5 text-primary" /> Sign Before Sending
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground py-2">
            You haven't signed this AFS contract yet. Please add your signature before sending it to the customer.
          </p>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setShowRepSignFirst(false)}>Cancel</Button>
            <Button onClick={() => { setShowRepSignFirst(false); setShowRepSigDialog(true); }}>
              <FileSignature className="w-4 h-4 mr-2" /> Sign Now
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}