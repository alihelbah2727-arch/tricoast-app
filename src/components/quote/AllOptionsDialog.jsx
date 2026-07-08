import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Loader2, Send, FileText, Eye, ArrowLeft } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { buildTradeScopeHtml } from '@/lib/buildTradeScopeHtml';

export default function AllOptionsDialog({ open, onOpenChange, trade, quoteId, contractors, items, quote }) {
  const [sending, setSending] = useState(false);
  const [step, setStep] = useState('form');
  const [previewHtmls, setPreviewHtmls] = useState({});
  const [recipientType, setRecipientType] = useState('contractor');
  const [selectedContractorId, setSelectedContractorId] = useState('');
  const [manualEmail, setManualEmail] = useState('');
  const [selectedAttachmentIds, setSelectedAttachmentIds] = useState(new Set());
  const [attachments, setAttachments] = useState([]);

  useEffect(() => {
    if (open && quoteId) {
      base44.entities.QuoteAttachment.filter({ quote_id: quoteId }).then(setAttachments);
    }
  }, [open, quoteId]);

  const OPTIONS = [
    { key: 'totals_mgmt', label: 'Totals & Mgmt Fee', config: { priceMode: 'full', showLineAmounts: false, showTotals: true, hideMgmtFee: false } },
    { key: 'totals_only', label: 'Totals Only', config: { priceMode: 'full', showLineAmounts: false, showTotals: true, hideMgmtFee: true } },
    { key: 'mgmt_only', label: 'Mgmt Fee Only', config: { priceMode: 'mgmt_only', showLineAmounts: false, showTotals: true, hideMgmtFee: false } },
  ];

  const generatePreview = (config) => {
    return buildTradeScopeHtml(quote, items, trade, {
      showPrices: config.priceMode === 'full',
      showMgmtFeeOnly: config.priceMode === 'mgmt_only',
      showLineAmounts: config.showLineAmounts,
      showTotals: config.showTotals,
      hideMgmtFeeFromItems: config.hideMgmtFee ?? false,
      mgmtFeeEnabled: quote?.management_fee_enabled,
      contractor: null,
      contractorAssignedAt: null,
    });
  };

  const handlePreview = () => {
    const previews = {};
    OPTIONS.forEach(opt => {
      previews[opt.key] = generatePreview(opt.config);
    });
    setPreviewHtmls(previews);
    setStep('preview');
  };

  const handleSend = async () => {
    const toEmail = recipientType === 'contractor' ? contractors.find(c => c.id === selectedContractorId)?.email : manualEmail;

    if (!toEmail || !toEmail.includes('@')) {
      toast.error('Please provide a valid email address');
      return;
    }

    setSending(true);
    try {
      const selectedUrls = attachments
        .filter(a => selectedAttachmentIds.has(a.id))
        .map(a => ({ url: a.file_url, name: a.file_name, type: a.file_type || 'image/jpeg' }));

      const sendPromises = OPTIONS.map(async (opt) => {
        const htmlContent = generatePreview(opt.config);
        const subject = `${quote?.quote_number} - ${trade} Scope (${opt.label})`;
        
        return base44.functions.invoke('sendScopePDF', {
          quoteId,
          trade,
          toEmail,
          attachQuotePdf: false,
          photoAttachments: selectedUrls,
          htmlContent,
          subject,
        });
      });

      const results = await Promise.all(sendPromises);
      const successCount = results.filter(r => r.data?.success).length;

      if (successCount > 0) {
        toast.success(`Sent ${successCount} scope option(s) to ${toEmail}`);
        onOpenChange(false);
      } else {
        toast.error('Failed to send some scope options');
      }
    } catch (error) {
      toast.error('Failed to send scope options');
      console.error(error);
    } finally {
      setSending(false);
    }
  };

  const handleOpenChange = (newOpen) => {
    if (!newOpen) {
      setRecipientType('contractor');
      setSelectedContractorId('');
      setManualEmail('');
      setSelectedAttachmentIds(new Set());
      setStep('form');
      setPreviewHtmls({});
    }
    onOpenChange(newOpen);
  };

  const tradeContractors = contractors.filter(c => c.trade === trade || c.trade === 'All' || c.trade === 'Multiple');
  const selectedContractor = tradeContractors.find(c => c.id === selectedContractorId);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className={`flex flex-col ${step === 'preview' ? 'max-w-5xl max-h-[90vh]' : 'max-w-md max-h-[85vh]'}`}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {step === 'preview' && (
              <button onClick={() => setStep('form')} className="text-muted-foreground hover:text-foreground transition-colors mr-1">
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            {step === 'preview' ? `Preview – ${trade} Scope (All Options)` : `Send ${trade} Scope - All Options`}
          </DialogTitle>
        </DialogHeader>

        {step === 'preview' && (
          <>
            <div className="flex-1 overflow-y-auto space-y-4" style={{ minHeight: '60vh' }}>
              {OPTIONS.map((opt) => (
                <div key={opt.key} className="border rounded-lg overflow-hidden">
                  <div className="bg-muted/50 px-4 py-2 border-b">
                    <h3 className="text-sm font-semibold">{opt.label}</h3>
                  </div>
                  <iframe srcDoc={previewHtmls[opt.key]} className="w-full" style={{ height: '400px' }} title={opt.label} />
                </div>
              ))}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setStep('form')}><ArrowLeft className="w-4 h-4 mr-1.5" />Back</Button>
              <Button onClick={handleSend} disabled={sending} className="gap-2">
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {sending ? 'Sending...' : 'Send All Options'}
              </Button>
            </DialogFooter>
          </>
        )}

        {step === 'form' && (
          <>
            <div className="space-y-4 overflow-y-auto flex-1 pr-1">
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                <p className="text-xs text-blue-800">
                  This will send <strong>three separate emails</strong> to the recipient, each showing the scope with different pricing visibility:
                </p>
                <ul className="text-xs text-blue-700 mt-2 space-y-1 list-disc list-inside">
                  <li>Totals & Mgmt Fee (full pricing with line items)</li>
                  <li>Totals Only (line amounts hidden)</li>
                  <li>Mgmt Fee Only (management fee only)</li>
                </ul>
              </div>

              <div>
                <Label className="text-xs text-muted-foreground mb-2 block">Send to</Label>
                <Select value={recipientType} onValueChange={setRecipientType}>
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="contractor">Assigned Contractor</SelectItem>
                    <SelectItem value="manual">Manual Email</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {recipientType === 'contractor' && (
                <div>
                  <Label className="text-xs text-muted-foreground mb-2 block">Contractor</Label>
                  {tradeContractors.length === 0 ? (
                    <div className="text-sm text-muted-foreground p-3 bg-muted/30 rounded-md">
                      No contractors available for {trade}
                    </div>
                  ) : (
                    <Select value={selectedContractorId} onValueChange={setSelectedContractorId}>
                      <SelectTrigger className="h-9">
                        <SelectValue placeholder="Select contractor" />
                      </SelectTrigger>
                      <SelectContent>
                        {tradeContractors.map(c => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.name} ({c.email})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
              )}

              {recipientType === 'manual' && (
                <div>
                  <Label className="text-xs text-muted-foreground mb-2 block">Email Address</Label>
                  <Input
                    type="email"
                    value={manualEmail}
                    onChange={e => setManualEmail(e.target.value)}
                    placeholder="contractor@example.com"
                    className="h-9 text-sm"
                  />
                </div>
              )}

              {attachments && attachments.length > 0 && (
                <div className="bg-muted/30 rounded-lg p-3 space-y-2 border border-border/50">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-foreground">Attach Photos &amp; Files</p>
                    {selectedAttachmentIds.size > 0 && (
                      <span className="text-xs text-primary font-medium">{selectedAttachmentIds.size} selected</span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {attachments.map(att => {
                      const isImage = att.file_type?.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|svg|heic|heif)$/i.test(att.file_name || '');
                      const isPdf = att.file_type === 'application/pdf' || /\.pdf$/i.test(att.file_name || '');
                      const checked = selectedAttachmentIds.has(att.id);
                      return (
                        <div
                          key={att.id}
                          onClick={() => setSelectedAttachmentIds(prev => {
                            const next = new Set(prev);
                            checked ? next.delete(att.id) : next.add(att.id);
                            return next;
                          })}
                          className={`relative cursor-pointer rounded-lg border-2 overflow-hidden transition-all ${checked ? 'border-primary' : 'border-border'}`}
                        >
                          {isImage ? (
                            <img src={att.file_url} alt={att.file_name} className="w-full h-20 object-cover" />
                          ) : (
                            <div className="w-full h-20 bg-muted flex flex-col items-center justify-center gap-1">
                              <FileText className="w-6 h-6 text-muted-foreground" />
                              <span className="text-[10px] text-muted-foreground">{isPdf ? 'PDF' : 'File'}</span>
                            </div>
                          )}
                          <div className={`absolute inset-0 transition-colors ${checked ? 'bg-primary/10' : ''}`} />
                          <div className="absolute top-1.5 left-1.5">
                            <Checkbox checked={checked} onCheckedChange={() => {}} onClick={e => e.stopPropagation()} />
                          </div>
                          {att.trade && (
                            <span className="absolute top-1.5 right-1.5 text-[9px] bg-black/50 text-white px-1 py-0.5 rounded font-medium">
                              {att.trade}
                            </span>
                          )}
                          <div className="px-2 py-1 bg-background/90 text-xs truncate">{att.file_name}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => handleOpenChange(false)}>Cancel</Button>
              <Button variant="outline" onClick={handlePreview} className="gap-2">
                <Eye className="w-4 h-4" /> Preview All
              </Button>
              <Button
                onClick={handleSend}
                disabled={
                  sending ||
                  (recipientType === 'contractor' && !selectedContractorId) ||
                  (recipientType === 'manual' && !manualEmail)
                }
                className="gap-2"
              >
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {sending ? 'Sending...' : 'Send All Options'}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}