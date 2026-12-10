import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Send, Eye, ArrowLeft, Printer, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { buildTradeScopeHtml } from '@/lib/buildTradeScopeHtml';
import { scopePricingOptions, pricingOptionsLabel } from '@/lib/installerPricingModes';
import { tradeItemsFor, generalLabourScopeItems } from '@/lib/installerScopeItems';
import { applyInstallerPayToItems } from '@/lib/installerScopePricing';
import { useQuery } from '@tanstack/react-query';

export default function SendScopeToInstallerDialog({
  open,
  onClose,
  trade,
  quote,
  serviceLines,
  installerName,
  installerOptions,
  options,
}) {
  const [step, setStep] = useState('form');
  const [previewHtml, setPreviewHtml] = useState('');
  const [recipientType, setRecipientType] = useState('installer');
  const [manualEmail, setManualEmail] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const installerContact = installerOptions.find(i => i.name === installerName);

  // What the subcontractor set this installer's pay at on each line. The
  // emailed document carries those amounts, never the trade's whole payout.
  const { data: payAllocations = [] } = useQuery({
    queryKey: ['installer-pay-allocations', quote?.id, trade, installerName],
    queryFn: () => base44.entities.InstallerPayAllocation.filter({ quote_id: quote.id, trade }, null, 500),
    enabled: !!open && !!quote?.id && !!trade,
    staleTime: 15000,
  });

  // The document carries exactly the pricing options shown on the trade card,
  // so what the installer receives matches the preview.
  const buildHtml = () => {
    const pricing = scopePricingOptions(options);
    const items = applyInstallerPayToItems(tradeItemsFor(serviceLines, trade), trade, payAllocations, installerName);
    return buildTradeScopeHtml(quote, items, trade, {
      ...pricing,
      generalLabourItems: pricing.includeGeneralLabour ? generalLabourScopeItems(serviceLines, trade) : [],
      mgmtFeeEnabled: quote.management_fee_enabled ?? false,
      contractor: installerName ? { name: installerName, email: '', phone: '' } : null,
    });
  };

  const handlePreview = () => {
    setPreviewHtml(buildHtml());
    setStep('preview');
  };

  const handleSend = async () => {
    const toEmail = recipientType === 'installer' ? installerContact?.email : manualEmail;
    if (!toEmail || !toEmail.includes('@')) {
      toast.error('Please enter a valid email address');
      return;
    }
    setSending(true);
    try {
      const response = await base44.functions.invoke('sendScopePDF', {
        quoteId: quote.id,
        trade,
        toEmail,
        attachQuotePdf: false,
        photoAttachments: [],
        htmlContent: buildHtml(),
        message: message.trim(),
      });
      if (response.data?.success) {
        toast.success(`${trade} scope sent to ${toEmail}`);
        onClose();
      } else {
        toast.error(response.data?.error || 'Failed to send scope');
      }
    } catch {
      toast.error('Failed to send scope');
    } finally {
      setSending(false);
    }
  };

  const handleClose = () => {
    setStep('form');
    setPreviewHtml('');
    setManualEmail('');
    setMessage('');
    setRecipientType('installer');
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={v => !v && handleClose()}>
      <DialogContent className={`flex flex-col ${step === 'preview' ? 'max-w-3xl max-h-[90vh]' : 'max-w-sm max-h-[85vh]'}`}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-sm">
            {step === 'preview' && (
              <button onClick={() => setStep('form')} className="text-muted-foreground hover:text-foreground mr-1">
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            {step === 'preview' ? `Preview – ${trade} Scope` : `Send ${trade} Scope to Installer`}
          </DialogTitle>
        </DialogHeader>

        {step === 'preview' && (
          <>
            <div className="flex-1 border rounded-lg overflow-hidden" style={{ minHeight: '60vh' }}>
              <iframe srcDoc={previewHtml} className="w-full h-full" style={{ minHeight: '60vh' }} title="Scope Preview" />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setStep('form')}><ArrowLeft className="w-4 h-4 mr-1" />Back</Button>
              <Button variant="outline" className="gap-2" onClick={() => {
                const win = window.open('', '_blank');
                win.document.write(previewHtml);
                win.document.close();
                win.focus();
                win.print();
              }}>
                <Printer className="w-4 h-4" /> Print
              </Button>
              <Button onClick={handleSend} disabled={sending} className="gap-2">
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {sending ? 'Sending...' : 'Send'}
              </Button>
            </DialogFooter>
          </>
        )}

        {step === 'form' && (
          <>
            <div className="space-y-4 overflow-y-auto flex-1 pr-1">
              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground">Send to</Label>
                <Select value={recipientType} onValueChange={setRecipientType}>
                  <SelectTrigger className="h-9 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="installer">Assigned Installer{installerName ? ` (${installerName})` : ''}</SelectItem>
                    <SelectItem value="manual">Manual Email</SelectItem>
                  </SelectContent>
                </Select>
                {recipientType === 'installer' && installerContact?.email && (
                  <p className="text-xs text-muted-foreground pl-1">{installerContact.email}</p>
                )}
                {recipientType === 'installer' && !installerContact?.email && installerName && (
                  <p className="text-xs text-amber-600 pl-1">No email on file for {installerName}</p>
                )}
                {recipientType === 'manual' && (
                  <Input
                    type="email"
                    value={manualEmail}
                    onChange={e => setManualEmail(e.target.value)}
                    placeholder="installer@example.com"
                    className="h-9 text-sm"
                  />
                )}
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">What the installer sees</Label>
                <p className="text-sm font-medium text-foreground">{pricingOptionsLabel(options)}</p>
              </div>

              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground">Message (optional)</Label>
                <Textarea
                  value={message}
                  onChange={e => setMessage(e.target.value)}
                  placeholder="Add a note..."
                  className="text-sm min-h-[70px] resize-none"
                />
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" size="sm" onClick={handleClose}>Cancel</Button>
              <Button variant="outline" size="sm" className="gap-1.5" onClick={handlePreview}>
                <Eye className="w-3.5 h-3.5" /> Preview
              </Button>
              <Button
                size="sm"
                className="gap-1.5"
                disabled={
                  sending ||
                  (recipientType === 'installer' && !installerContact?.email) ||
                  (recipientType === 'manual' && !manualEmail)
                }
                onClick={handleSend}
              >
                {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                {sending ? 'Sending...' : 'Send Scope'}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}