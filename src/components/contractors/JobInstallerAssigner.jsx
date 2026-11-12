import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Users, ChevronDown, ChevronUp, Save, Loader2, CheckCircle2,
  Send, Eye, ArrowLeft, Printer
} from 'lucide-react';
import { toast } from 'sonner';
import { buildTradeScopeHtml } from '@/lib/buildTradeScopeHtml';
import { scopePricingOptions, pricingOptionsLabel } from '@/lib/installerPricingModes';
import { tradeItemsFor, generalLabourScopeItems } from '@/lib/installerScopeItems';
import { useTradeInstallerPricing } from '@/lib/useTradeInstallerPricing';
import InstallerScopePreviewDialog from '@/components/contractors/InstallerScopePreviewDialog';

const ALL_TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

const TRADE_COLORS = {
  Labour:     { bg: 'bg-slate-50', border: 'border-slate-200', text: 'text-slate-700', dot: 'bg-slate-500', badge: 'bg-slate-100 text-slate-700 border-slate-300' },
  Plumbing:   { bg: 'bg-blue-50',  border: 'border-blue-200',  text: 'text-blue-700',  dot: 'bg-blue-500',  badge: 'bg-blue-100 text-blue-700 border-blue-300' },
  Electrical: { bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700', dot: 'bg-amber-500', badge: 'bg-amber-100 text-amber-700 border-amber-300' },
  HVAC:       { bg: 'bg-emerald-50',border: 'border-emerald-200',text: 'text-emerald-700',dot: 'bg-emerald-500',badge: 'bg-emerald-100 text-emerald-700 border-emerald-300' },
};

function SendScopeToInstallerDialog({ open, onClose, trade, quote, serviceLines, installerName, installerOptions, options }) {
  const [step, setStep] = useState('form');
  const [previewHtml, setPreviewHtml] = useState('');
  const [recipientType, setRecipientType] = useState('installer');
  const [manualEmail, setManualEmail] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  // Get installer contact info if available
  const installerContact = installerOptions.find(i => i.name === installerName);

  // The document carries exactly the pricing options scheduling selected for
  // this trade, so what the installer receives matches the preview.
  const buildHtml = () => {
    const pricing = scopePricingOptions(options);
    return buildTradeScopeHtml(quote, tradeItemsFor(serviceLines, trade), trade, {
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
    const toEmail = recipientType === 'installer'
      ? installerContact?.email
      : manualEmail;

    if (!toEmail || !toEmail.includes('@')) {
      toast.error('Please enter a valid email address');
      return;
    }

    setSending(true);
    try {
      const htmlContent = buildHtml();
      const response = await base44.functions.invoke('sendScopePDF', {
        quoteId: quote.id,
        trade,
        toEmail,
        attachQuotePdf: false,
        photoAttachments: [],
        htmlContent,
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
              {/* Recipient */}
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

              {/* Pricing scheduling chose for this trade */}
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">What the installer sees</Label>
                <p className="text-sm font-medium text-foreground">{pricingOptionsLabel(options)}</p>
                <p className="text-[11px] text-muted-foreground">Set by scheduling when this trade was assigned.</p>
              </div>

              {/* Message */}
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

export default function JobInstallerAssigner({ quote, assignedTrades, resolvedSubcontractor }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [sendDialog, setSendDialog] = useState(null); // { trade }
  const [previewTrade, setPreviewTrade] = useState(null);
  // Pricing options scheduling saved for each trade on this job.
  const { byTrade: tradePricing } = useTradeInstallerPricing(quote?.id, { enabled: open });

  // Build installer list from the subcontractor record
  const installerOptions = useMemo(() => {
    const list = [];
    if (resolvedSubcontractor?.installer_name) {
      list.push({ name: resolvedSubcontractor.installer_name, phone: resolvedSubcontractor.installer_phone || '', email: resolvedSubcontractor.installer_email || '' });
    }
    (resolvedSubcontractor?.installers || []).forEach(i => {
      if (i.name && !list.find(x => x.name === i.name)) {
        list.push({ name: i.name, trade: i.trade, phone: i.phone || '', email: i.email || '' });
      }
    });
    return list;
  }, [resolvedSubcontractor]);

  const { data: serviceLines = [] } = useQuery({
    queryKey: ['installer-assigner-lines', quote.id],
    queryFn: () => base44.entities.ServiceLineItem.filter({ quote_id: quote.id }),
    enabled: open && !!quote.id,
    staleTime: 60000,
  });

  const [assignments, setAssignments] = useState(() => quote.job_installers || {});

  const handleSave = async () => {
    setSaving(true);
    await base44.entities.Quote.update(quote.id, { job_installers: assignments });
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
    toast.success('Installer assignments saved');
  };

  const hasChanges = JSON.stringify(assignments) !== JSON.stringify(quote.job_installers || {});

  if (installerOptions.length === 0) return null;

  const tradesToShow = ALL_TRADES.filter(t => assignedTrades.includes(t));
  if (tradesToShow.length === 0) return null;

  const assignedCount = tradesToShow.filter(t => assignments[t]).length;

  return (
    <div className="border-t">
      <button
        className="w-full px-5 py-3 flex items-center justify-between hover:bg-muted/20 transition-colors"
        onClick={() => setOpen(o => !o)}
      >
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-orange-500" />
          <span className="text-sm font-semibold text-orange-800">Assign Installers & Send Scope</span>
          {assignedCount > 0 && (
            <span className="text-xs bg-orange-100 text-orange-700 border border-orange-200 rounded-full px-2 py-0.5 font-semibold">
              {assignedCount}/{tradesToShow.length} assigned
            </span>
          )}
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>

      {open && (
        <div className="px-5 pb-5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {tradesToShow.map(trade => {
              const colors = TRADE_COLORS[trade] || TRADE_COLORS['Labour'];
              const assigned = assignments[trade];
              const options = installerOptions.filter(i => !i.trade || i.trade === trade || trade === 'Labour');

              return (
                <div key={trade} className={`rounded-xl border p-3.5 ${colors.bg} ${colors.border}`}>
                  {/* Trade header */}
                  <div className="flex items-center gap-2 mb-3">
                    <span className={`w-2 h-2 rounded-full ${colors.dot}`} />
                    <span className={`text-xs font-bold uppercase tracking-wide ${colors.text}`}>{trade}</span>
                    {assigned && (
                      <span className={`ml-auto text-xs px-2 py-0.5 rounded-full border font-medium ${colors.badge}`}>
                        <CheckCircle2 className="w-3 h-3 inline mr-1" />
                        {assigned}
                      </span>
                    )}
                  </div>

                  {/* Installer picker */}
                  <select
                    value={assignments[trade] || ''}
                    onChange={e => setAssignments(prev => ({ ...prev, [trade]: e.target.value }))}
                    className="w-full text-sm border border-input rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-1 focus:ring-ring mb-3"
                  >
                    <option value="">— Not assigned —</option>
                    {options.map(i => (
                      <option key={i.name} value={i.name}>
                        {i.name}{i.phone ? ` · ${i.phone}` : ''}
                      </option>
                    ))}
                  </select>

                  {/* Preview the document first, then send it */}
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      className={`flex-1 gap-1.5 text-xs h-7 ${colors.border} ${colors.text} bg-white hover:opacity-80`}
                      onClick={() => setPreviewTrade(trade)}
                    >
                      <Eye className="w-3 h-3" />
                      Preview
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className={`flex-1 gap-1.5 text-xs h-7 ${colors.border} ${colors.text} bg-white hover:opacity-80`}
                      onClick={() => setSendDialog({ trade })}
                    >
                      <Send className="w-3 h-3" />
                      Send
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          {hasChanges && (
            <Button size="sm" onClick={handleSave} disabled={saving} className="gap-1.5">
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : saved ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
              {saving ? 'Saving...' : saved ? 'Saved!' : 'Save Assignments'}
            </Button>
          )}

          {!hasChanges && assignedCount > 0 && (
            <p className="text-xs text-muted-foreground">Assignments saved ✓</p>
          )}
        </div>
      )}

      {/* Preview the document before it goes to the installer */}
      {previewTrade && (
        <InstallerScopePreviewDialog
          open
          onClose={() => setPreviewTrade(null)}
          quote={quote}
          trade={previewTrade}
          options={tradePricing[previewTrade]?.pricing_options || tradePricing[previewTrade]?.pricing_mode}
          installerName={assignments[previewTrade] || ''}
        />
      )}

      {/* Send Scope Dialog */}
      {sendDialog && (
        <SendScopeToInstallerDialog
          open={!!sendDialog}
          onClose={() => setSendDialog(null)}
          trade={sendDialog.trade}
          quote={quote}
          serviceLines={serviceLines}
          installerName={assignments[sendDialog.trade] || ''}
          installerOptions={installerOptions}
          options={tradePricing[sendDialog.trade]?.pricing_options || tradePricing[sendDialog.trade]?.pricing_mode}
        />
      )}
    </div>
  );
}