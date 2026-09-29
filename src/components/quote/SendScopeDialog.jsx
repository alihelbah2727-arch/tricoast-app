import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Combobox } from '@/components/ui/combobox';
import { Loader2, Send, FileText, Eye, ArrowLeft, Printer, EyeOff, Check } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import SignatureManagerDialog from '@/components/settings/SignatureManagerDialog';
import EmailToInput from '@/components/ui/EmailToInput';
import { useRecentToEmails } from '@/lib/useRecentToEmails';
import { getSubcontractorEmail, getSubcontractorAllEmails, getSubcontractorAllContacts } from '@/lib/subcontractorContact';

const OTHER_TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

const EXTRA_TRADE_MODES = [
  { label: 'Totals & Mgmt Fee', priceMode: 'full', showLineAmounts: true, showTotals: true },
  { label: 'Totals Only', priceMode: 'full', showLineAmounts: false, showTotals: true },
  { label: 'Mgmt Fee Only', priceMode: 'mgmt_only', showLineAmounts: false, showTotals: true },
];

export default function SendScopeDialog({ open, onOpenChange, trade, quoteId, contractors, showAllContractors, getScopeHtml, getExtraScopeHtml, priceMode, hideMgmtFeeFromItems, attachQuotePdf, showLineAmounts, onShowLineAmountsChange, showTotals, onSent, versionOptions, selectedVersion, onVersionChange }) {
  const [sending, setSending] = useState(false);
  const [step, setStep] = useState('form'); // 'form' | 'preview'
  const [previewHtml, setPreviewHtml] = useState('');
  const [recipientType, setRecipientType] = useState('contractor'); // 'contractor' or 'manual'
  const [selectedContractorId, setSelectedContractorId] = useState('');
  const [manualEmail, setManualEmail] = useState('');
  const [message, setMessage] = useState('');
  const [ccEmails, setCcEmails] = useState('');
  const [selectedAttachmentIds, setSelectedAttachmentIds] = useState(new Set());
  // Extra trade scopes to append: { [trade]: priceMode config label }
  const [extraTrades, setExtraTrades] = useState({});
  const { recent: recentTo, record: recordTo } = useRecentToEmails();

  const { data: attachments = [] } = useQuery({
    queryKey: ['attachments', quoteId],
    queryFn: () => base44.entities.QuoteAttachment.filter({ quote_id: quoteId }),
    enabled: !!quoteId && open,
  });

  const photoAttachments = attachments; // all attachments across the quote

  const toggleAttachment = (id) => {
    setSelectedAttachmentIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  // Always pull from the full Subcontractor entity list (passed in via the
  // contractors prop) — every active subcontractor is eligible to receive a
  // scope, regardless of the trade being sent.
  const tradeContractors = (contractors || []).filter(c => c.is_active !== false);
  const passedSelectedContractor = tradeContractors.find(c => c.id === selectedContractorId);

  // The passed-in contractor list can be a slim projection (e.g. the
  // scheduling slide panel's batched data) that omits the `contacts` array,
  // which would make the fan-out preview and the actual send resolve only the
  // legacy primary email. Fetch the full record for the selected contractor
  // so every contact on the profile is enumerated and reached.
  const { data: fetchedContractor } = useQuery({
    queryKey: ['subcontractor-full', selectedContractorId],
    queryFn: () => base44.entities.Subcontractor.get(selectedContractorId),
    enabled: !!selectedContractorId && open,
    staleTime: 60_000,
  });
  const selectedContractor = fetchedContractor || passedSelectedContractor;

  const handleSend = async () => {
    // Collect recipients. For a subcontractor, fan the scope out to every
    // contact on their profile (not just the legacy primary email). For a
    // manual entry, parse comma/semicolon-separated addresses.
    const allEmails = recipientType === 'contractor'
      ? getSubcontractorAllEmails(selectedContractor)
      : manualEmail.trim().split(/[,;]/).map(e => e.trim()).filter(e => e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));

    if (allEmails.length === 0) {
      toast.error('Please provide a valid email address');
      return;
    }
    const toEmailDisplay = allEmails.join(', ');
    recordTo(allEmails);

    setSending(true);
    try {
      const selectedUrls = attachments
        .filter(a => selectedAttachmentIds.has(a.id))
        .map(a => ({ url: a.file_url, name: a.file_name, type: a.file_type || 'image/jpeg' }));

      const htmlContent = buildCombinedHtml();

      const response = await base44.functions.invoke('sendScopePDF', {
        quoteId,
        trade,
        toEmails: allEmails,
        attachQuotePdf: attachQuotePdf ?? false,
        photoAttachments: selectedUrls,
        htmlContent,
        message: message.trim(),
        ccEmails: ccEmails.trim(),
      });

      if (response.data.success) {
        const count = response.data.sentCount || allEmails.length;
        toast.success(count === 1 ? `Scope sent to ${allEmails[0]}` : `Scope sent to ${count} contacts`);
        onSent?.({ toEmail: toEmailDisplay, trade });
        onOpenChange(false);
      } else {
        toast.error(response.data.error || 'Failed to send scope');
      }
    } catch (error) {
      toast.error('Failed to send scope');
      console.error(error);
    } finally {
      setSending(false);
    }
  };

  const handlePreview = () => {
    const html = buildCombinedHtml();
    setPreviewHtml(html);
    setStep('preview');
  };

  const handleOpenChange = (newOpen) => {
    if (!newOpen) {
      setRecipientType('contractor');
      setSelectedContractorId('');
      setManualEmail('');
      setMessage('');
      setCcEmails('');
      setSelectedAttachmentIds(new Set());
      setStep('form');
      setPreviewHtml('');
      setExtraTrades({});
    }
    onOpenChange(newOpen);
  };

  const buildCombinedHtml = () => {
    const mainHtml = getScopeHtml();
    const extraHtmlParts = Object.entries(extraTrades).map(([extraTrade, modeCfg]) => {
      if (!getExtraScopeHtml) return '';
      // When the main scope hides line amounts, hide them on the appended
      // other-trade scopes too — otherwise per-line totals leak to the
      // contractor even though the main scope was sent without them.
      const effectiveCfg = showLineAmounts ? modeCfg : { ...modeCfg, showLineAmounts: false };
      return getExtraScopeHtml(extraTrade, effectiveCfg);
    });
    // Combine: wrap each in a page-break div, join together
    if (extraHtmlParts.length === 0) return mainHtml;
    const extras = extraHtmlParts.join('<div style="page-break-before:always"></div>');
    return mainHtml + '<div style="page-break-before:always"></div>' + extras;
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className={`flex flex-col ${step === 'preview' ? 'max-w-3xl max-h-[90vh]' : 'max-w-md max-h-[85vh]'}`}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {step === 'preview' && (
              <button onClick={() => setStep('form')} className="text-muted-foreground hover:text-foreground transition-colors mr-1">
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            {step === 'preview' ? `Preview – ${trade} Scope` : `Send ${trade} Scope of Work`}
          </DialogTitle>
        </DialogHeader>

        {step === 'preview' && (
          <>
            <div className="flex-1 border border-border rounded-lg overflow-hidden" style={{ minHeight: '60vh' }}>
              <iframe srcDoc={previewHtml} className="w-full h-full" style={{ minHeight: '60vh' }} title="Scope Preview" />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setStep('form')}><ArrowLeft className="w-4 h-4 mr-1.5" />Back</Button>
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
                {sending ? 'Sending...' : 'Send Scope'}
              </Button>
            </DialogFooter>
          </>
        )}

        {step === 'form' && (<>
        <div className="space-y-4 overflow-y-auto flex-1 pr-1">
          {/* Recipient Selection */}
          <div>
            <Label className="text-xs text-muted-foreground mb-2 block">Send to</Label>
            <Select value={recipientType} onValueChange={setRecipientType}>
              <SelectTrigger className="h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="contractor">Assigned Subcontractor</SelectItem>
                <SelectItem value="manual">Manual Email</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Contractor Selection */}
          {recipientType === 'contractor' && (
            <div>
              <Label className="text-xs text-muted-foreground mb-2 block">Subcontractor</Label>
              {tradeContractors.length === 0 ? (
                <div className="text-sm text-muted-foreground p-3 bg-muted/30 rounded-md">
                  No subcontractors available
                </div>
              ) : (
                <Combobox
                  value={selectedContractorId}
                  onValueChange={setSelectedContractorId}
                  placeholder="Select subcontractor"
                  searchPlaceholder="Search subcontractors..."
                  emptyText="No subcontractors found."
                  options={tradeContractors.map(c => ({ value: c.id, label: `${c.name}${getSubcontractorEmail(c) ? ` (${getSubcontractorEmail(c)})` : ''}` }))}
                />
              )}
              {selectedContractor && (() => {
                const contacts = getSubcontractorAllContacts(selectedContractor);
                if (contacts.length === 0) {
                  return (
                    <p className="text-[11px] text-amber-600 mt-1.5">
                      No contact emails on this subcontractor's profile.
                    </p>
                  );
                }
                return (
                  <div className="mt-2 rounded-md border border-border/60 bg-muted/20 p-2 space-y-1">
                    <p className="text-[11px] font-semibold text-muted-foreground">
                      Will send to {contacts.length} {contacts.length === 1 ? 'contact' : 'contacts'}:
                    </p>
                    <ul className="space-y-1 max-h-28 overflow-y-auto">
                      {contacts.map((ct, i) => (
                        <li key={i} className="flex items-start gap-2 text-xs">
                          <Check className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" />
                          <span className="text-foreground">
                            {ct.name && <span className="font-medium">{ct.name} </span>}
                            <span className="text-muted-foreground">{'<'}{ct.email}{'>'}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Manual Email */}
          {recipientType === 'manual' && (
            <div>
              <Label className="text-xs text-muted-foreground mb-2 block">Email Address</Label>
              <EmailToInput
                multiple={false}
                value={manualEmail}
                onChange={setManualEmail}
                recent={recentTo}
                placeholder="contractor@example.com"
                inputClassName="h-9 text-sm"
              />
            </div>
          )}

          {/* CC recipients */}
          <div>
            <Label className="text-xs text-muted-foreground mb-2 block">CC (optional)</Label>
            <Input
              type="text"
              value={ccEmails}
              onChange={e => setCcEmails(e.target.value)}
              placeholder="email@example.com, email2@example.com"
              className="h-9 text-sm"
            />
            <p className="text-[11px] text-muted-foreground mt-1">Separate multiple addresses with commas. You'll also be CC'd automatically.</p>
          </div>

          {/* Message */}
          <div>
            <Label className="text-xs text-muted-foreground mb-2 block">Message (optional)</Label>
            <Textarea
              value={message}
              onChange={e => setMessage(e.target.value)}
              placeholder="Add a note to include in the email body..."
              className="text-sm min-h-[80px] resize-none"
            />
            <div className="flex items-center justify-end mt-1.5">
              <SignatureManagerDialog onInsert={({ plainText }) => {
                setMessage((prev) => prev && prev.includes(plainText)
                  ? prev
                  : (prev ? prev + (prev.endsWith('\n') ? '\n' : '\n\n') + plainText : plainText));
              }} />
            </div>
          </div>

          {/* Active send settings summary */}
          <div className="bg-muted/30 rounded-lg p-3 border border-border/50 space-y-2">
            <p className="text-xs font-semibold text-foreground mb-1">Output Settings</p>
            {versionOptions && versionOptions.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] text-muted-foreground">PDF Type</p>
                <div className="space-y-1">
                  {versionOptions.map(opt => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => onVersionChange?.(opt.label)}
                      className={`flex items-center justify-between text-xs px-2.5 py-1.5 rounded-md border w-full transition-colors ${
                        selectedVersion === opt.label
                          ? 'bg-blue-50 text-blue-700 border-blue-300'
                          : 'bg-background text-muted-foreground border-border hover:bg-muted/60'
                      }`}
                    >
                      <span className="font-medium">{opt.label}</span>
                      {selectedVersion === opt.label && <Check className="w-3.5 h-3.5" />}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              Prices: <span className="text-foreground font-medium">
                {priceMode === 'full' ? 'Full prices' : priceMode === 'mgmt_only' ? 'Mgmt fee only' : 'Hidden'}
              </span>
              {priceMode === 'full' && hideMgmtFeeFromItems && <span className="ml-1 text-muted-foreground">(MGMT hidden per item)</span>}
              {priceMode !== 'none' && <span className="ml-1 text-muted-foreground">· Totals: {showTotals ? 'on' : 'off'}</span>}
            </p>
            {attachQuotePdf && (
              <p className="text-xs text-muted-foreground">Quote PDF attached</p>
            )}
            {onShowLineAmountsChange && !versionOptions && (
              <button
                onClick={() => onShowLineAmountsChange(v => !v)}
                className={`flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md border w-full transition-colors ${
                  showLineAmounts
                    ? 'bg-blue-50 text-blue-700 border-blue-300'
                    : 'bg-muted/30 text-muted-foreground border-border hover:bg-muted/60'
                }`}
              >
                {showLineAmounts ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                Line amounts: {showLineAmounts ? 'Shown' : 'Hidden'}
              </button>
            )}
          </div>

          {/* Extra trade scopes to include */}
          {getExtraScopeHtml && (
            <div className="bg-muted/30 rounded-lg p-3 space-y-2 border border-border/50">
              <p className="text-xs font-semibold text-foreground">Include Other Trade Scopes</p>
              <p className="text-xs text-muted-foreground">Appended after the {trade} scope in the email.</p>
              <div className="space-y-2">
                {OTHER_TRADES.filter(t => t !== trade).map(t => {
                  const checked = !!extraTrades[t];
                  const modeCfg = extraTrades[t] || EXTRA_TRADE_MODES[0];
                  return (
                    <div key={t} className="space-y-1">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={val => {
                            setExtraTrades(prev => {
                              const next = { ...prev };
                              if (val) next[t] = EXTRA_TRADE_MODES[0];
                              else delete next[t];
                              return next;
                            });
                          }}
                        />
                        <span className="text-xs font-medium">{t}</span>
                      </label>
                      {checked && (
                        <div className="ml-6">
                          <Select
                            value={modeCfg.label}
                            onValueChange={val => {
                              const cfg = EXTRA_TRADE_MODES.find(m => m.label === val) || EXTRA_TRADE_MODES[0];
                              setExtraTrades(prev => ({ ...prev, [t]: cfg }));
                            }}
                          >
                            <SelectTrigger className="h-7 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {EXTRA_TRADE_MODES.map(m => (
                                <SelectItem key={m.label} value={m.label}>{m.label}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Photo / File Attachments */}
          {photoAttachments.length > 0 && (
            <div className="bg-muted/30 rounded-lg p-3 space-y-2 border border-border/50">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-foreground">Attach Photos &amp; Files</p>
                <div className="flex items-center gap-3">
                  {selectedAttachmentIds.size > 0 && (
                    <span className="text-xs text-primary font-medium">{selectedAttachmentIds.size} selected</span>
                  )}
                  {photoAttachments.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedAttachmentIds(prev => {
                        if (prev.size === photoAttachments.length) return new Set();
                        return new Set(photoAttachments.map(a => a.id));
                      })}
                      className="text-xs text-primary hover:underline font-medium"
                    >
                      {selectedAttachmentIds.size === photoAttachments.length ? 'Clear all' : 'Select all'}
                    </button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {photoAttachments.map(att => {
                  const isImage = att.file_type?.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|svg|heic|heif)$/i.test(att.file_name || '');
                  const isPdf = att.file_type === 'application/pdf' || /\.pdf$/i.test(att.file_name || '');
                  const checked = selectedAttachmentIds.has(att.id);
                  return (
                    <div
                      key={att.id}
                      onClick={() => toggleAttachment(att.id)}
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
                        <Checkbox checked={checked} onCheckedChange={() => toggleAttachment(att.id)} onClick={e => e.stopPropagation()} />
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
            <Eye className="w-4 h-4" /> Preview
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
            {sending ? 'Sending...' : 'Send Scope'}
          </Button>
        </DialogFooter>
        </>)}
      </DialogContent>
    </Dialog>
  );
}