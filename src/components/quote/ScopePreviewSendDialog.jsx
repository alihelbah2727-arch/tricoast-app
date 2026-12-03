import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Combobox } from '@/components/ui/combobox';
import { Loader2, Send, Eye, FileText } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { buildTradeScopeHtml } from '@/lib/buildTradeScopeHtml';
import { buildGeneralLabourScopeHtml } from '@/lib/buildGeneralLabourScope';
import ScheduleScopePreview from '@/components/quote/ScheduleScopePreview';
import { ChevronDown, ChevronRight, EyeOff } from 'lucide-react';
import RichMessageEditor from '@/components/ui/RichMessageEditor';
import { invokeErrorMessage } from '@/lib/invokeError';

// Same scope-version configuration the Schedule Job/Scopes panel uses for its
// per-trade Send Scopes section, so scheduling gets a consistent send flow from
// the per-card Preview button.
const SCOPE_VERSIONS = [
  { label: 'Totals & Mgmt Fee', showPrices: true,  showLineAmounts: true,  showTotals: true,  showMgmtFeeOnly: false, hideMgmtFeeFromItems: false },
  { label: 'Totals Only',       showPrices: true,  showLineAmounts: false, showTotals: true,  showMgmtFeeOnly: false, hideMgmtFeeFromItems: true },
  { label: 'Mgmt Fee Only',     showPrices: false, showLineAmounts: false, showTotals: true,  showMgmtFeeOnly: true,  hideMgmtFeeFromItems: false },
  { label: 'No Pricing',        showPrices: false, showLineAmounts: false, showTotals: false, showMgmtFeeOnly: false, hideMgmtFeeFromItems: false },
  { label: 'All Options',       all: true },
];

const OTHER_TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

export default function ScopePreviewSendDialog({ open, onOpenChange, trade, quote, items, allServiceLineItems, contractors, defaultContractorName, attachments = [], getTradeItems, onSent }) {
  const [selectedVersions, setSelectedVersions] = useState([SCOPE_VERSIONS[0].label]);
  const [recipientType, setRecipientType] = useState('contractor');
  const [contractorName, setContractorName] = useState(defaultContractorName || '');
  const [manualEmail, setManualEmail] = useState('');
  const [ccEmail, setCcEmail] = useState('');
  const [hideLineAmounts, setHideLineAmounts] = useState(false);
  const [includeGeneralLabour, setIncludeGeneralLabour] = useState(false);
  const [extraTrades, setExtraTrades] = useState({});
  const [includeHidden, setIncludeHidden] = useState(false);
  const [hiddenExpanded, setHiddenExpanded] = useState(false);
  const [previewHtml, setPreviewHtml] = useState('');
  const [previewing, setPreviewing] = useState(false);
  const [sending, setSending] = useState(false);
  const [selectedAttachmentIds, setSelectedAttachmentIds] = useState(new Set());
  const [selectedContactEmails, setSelectedContactEmails] = useState([]);
  const [message, setMessage] = useState('');

  const photoAttachments = attachments;

  const toggleAttachment = (id) => {
    setSelectedAttachmentIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  useEffect(() => {
    if (open) {
      setSelectedVersions([SCOPE_VERSIONS[0].label]);
      setRecipientType(defaultContractorName ? 'contractor' : 'manual');
      setContractorName(defaultContractorName || '');
      setManualEmail('');
      setCcEmail('');
      setHideLineAmounts(false);
      setIncludeGeneralLabour(false);
      setExtraTrades({});
      setIncludeHidden(false);
      setHiddenExpanded(false);
      setPreviewHtml('');
      setPreviewing(false);
      setSelectedAttachmentIds(new Set());
      setSelectedContactEmails([]);
      setMessage('');
    }
  }, [open, defaultContractorName]);

  const hiddenItems = items.filter(s => s.is_hidden_from_subcontractor && (s.line_item_name || s.description));

  const toggleVersion = (label) => {
    setSelectedVersions(prev =>
      prev.includes(label) ? prev.filter(l => l !== label) : [...prev, label]
    );
  };

  const versionLabel = selectedVersions.includes('All Options')
    ? 'All Options'
    : (selectedVersions.length > 0 ? selectedVersions.join(', ') : 'General Labour Only');

  // Pull every active subcontractor (regardless of trade) so the sender can
  // route the scope to any subcontractor, not just trade-matching ones.
  // Listed alphabetically by name so the sender can find a subcontractor quickly.
  const tradeContractors = contractors
    .filter(c => c.is_active !== false && !c.parent_subcontractor_id)
    .sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' }));
  const contractorObj = contractors.find(c => c.name === contractorName);
  // All email addresses on file for the selected subcontractor — pulled from the
  // Contacts section of the Subcontractor edit page (plus the legacy email field),
  // so the sender can route the scope to any of them.
  const contactEmails = contractorObj
    ? (() => {
        const seen = new Set();
        return [
          ...(contractorObj.contacts || []).map(c => c?.email),
          contractorObj.email,
        ]
          .map(e => String(e || '').trim())
          .filter(e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
          // One chip per address: the legacy email field often repeats a contact.
          .filter(e => {
            const key = e.toLowerCase();
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          });
      })()
    : [];

  // When the subcontractor selection changes, auto-populate all of its contact
  // emails as selected (the sender can deselect any they don't want).
  useEffect(() => {
    setSelectedContactEmails(contactEmails);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contractorName]);

  const toEmail = recipientType === 'contractor'
    ? selectedContactEmails.join(', ')
    : manualEmail.trim();

  const buildHtml = () => {
    const buildOne = (ver) => buildTradeScopeHtml(quote, items, trade, {
      showPrices: ver.showPrices,
      showLineAmounts: hideLineAmounts ? false : ver.showLineAmounts,
      showTotals: ver.showTotals,
      showMgmtFeeOnly: ver.showMgmtFeeOnly,
      hideMgmtFeeFromItems: ver.hideMgmtFeeFromItems,
      mgmtFeeEnabled: quote?.management_fee_enabled || false,
      contractor: contractorObj || null,
      includeHidden: includeHidden,
    });
    const versionsToBuild = selectedVersions.includes('All Options')
      ? SCOPE_VERSIONS.filter(x => !x.all)
      : SCOPE_VERSIONS.filter(v => !v.all && selectedVersions.includes(v.label));
    const tradeHtml = versionsToBuild.map(buildOne).join('<div style="page-break-before:always"></div>');
    const generalLabourHtml = includeGeneralLabour
      ? (tradeHtml ? '<div style="page-break-before:always"></div>' : '') + buildGeneralLabourScopeHtml(quote, allServiceLineItems || items, [])
      : '';
    const extraHtml = Object.keys(extraTrades).filter(t => extraTrades[t]).map(t => {
      const extraItems = getTradeItems ? getTradeItems(t) : [];
      if (!extraItems || extraItems.length === 0) return '';
      const buildExtra = (ver) => buildTradeScopeHtml(quote, extraItems, t, {
        showPrices: ver.showPrices,
        showLineAmounts: hideLineAmounts ? false : ver.showLineAmounts,
        showTotals: ver.showTotals,
        showMgmtFeeOnly: ver.showMgmtFeeOnly,
        hideMgmtFeeFromItems: ver.hideMgmtFeeFromItems,
        mgmtFeeEnabled: quote?.management_fee_enabled || false,
        contractor: null,
        includeHidden,
      });
      // Each extra trade uses its own selected version(s), independent of the main trade.
      const sel = Array.isArray(extraTrades[t]) ? extraTrades[t] : [];
      const versions = sel.includes('All Options')
        ? SCOPE_VERSIONS.filter(x => !x.all)
        : SCOPE_VERSIONS.filter(v => !v.all && sel.includes(v.label));
      return versions.map(buildExtra).join('<div style="page-break-before:always"></div>');
    }).filter(Boolean).join('<div style="page-break-before:always"></div>');
    const extrasWithBreak = extraHtml
      ? ((tradeHtml || generalLabourHtml ? '<div style="page-break-before:always"></div>' : '') + extraHtml)
      : '';
    return tradeHtml + generalLabourHtml + extrasWithBreak;
  };

  const handlePreview = () => {
    if (selectedVersions.length === 0 && !includeGeneralLabour && !Object.values(extraTrades).some(v => Array.isArray(v) && v.length > 0)) {
      toast.error('Select at least one scope version, General Labour, or another trade');
      return;
    }
    setPreviewHtml(buildHtml());
    setPreviewing(true);
  };

  const handleSend = async () => {
    if (selectedVersions.length === 0 && !includeGeneralLabour && !Object.values(extraTrades).some(v => Array.isArray(v) && v.length > 0)) {
      toast.error('Select at least one scope version, General Labour, or another trade');
      return;
    }
    if (!toEmail || !toEmail.includes('@')) {
      toast.error(recipientType === 'manual'
        ? 'Enter a valid email address'
        : `No email found for ${contractorName || 'the selected contractor'}`);
      return;
    }
    setSending(true);
    try {
      const htmlContent = buildHtml();
      const selectedUrls = photoAttachments
        .filter(a => selectedAttachmentIds.has(a.id))
        .map(a => ({ url: a.file_url, name: a.file_name, type: a.file_type || 'image/jpeg' }));
      await base44.functions.invoke('sendScopePDF', {
        quoteId: quote.id,
        trade,
        toEmail,
        htmlContent,
        versionLabel: versionLabel,
        ccEmails: ccEmail.trim(),
        photoAttachments: selectedUrls,
        message: message.trim(),
      });
      toast.success(`Scope sent to ${toEmail} (${trade}) · ${versionLabel}${ccEmail.trim() ? ` · CC: ${ccEmail.trim()}` : ''}${selectedUrls.length ? ` · ${selectedUrls.length} attachment(s)` : ''}`);
      onSent?.({ toEmail, versionLabel });
      onOpenChange(false);
    } catch (e) {
      console.error('Failed to send scope', e);
      toast.error(`Failed to send scope for ${trade}: ${invokeErrorMessage(e)}`);
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[85vh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Eye className="w-4 h-4 text-teal-600" /> Preview & Send – {trade} Scope
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 overflow-y-auto flex-1 pr-1">
          <div>
            <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wide mb-1.5">Scope Versions (select one or more)</p>
            <div className="grid grid-cols-1 gap-1">
              {SCOPE_VERSIONS.map(v => (
                <label key={v.label} className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedVersions.includes(v.label)}
                    onChange={() => toggleVersion(v.label)}
                    className="accent-teal-600 w-3 h-3"
                  />
                  <span className={`text-xs ${selectedVersions.includes(v.label) ? 'text-teal-700 font-semibold' : 'text-muted-foreground'}`}>{v.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <Label className="text-xs text-muted-foreground mb-2 block">Send to</Label>
            <div className="flex rounded-md border border-input overflow-hidden text-[11px] font-medium mb-2">
              <button
                type="button"
                onClick={() => setRecipientType('contractor')}
                className={`px-3 py-1.5 ${recipientType === 'contractor' ? 'bg-secondary text-secondary-foreground' : 'bg-transparent text-muted-foreground hover:bg-muted/40'}`}
              >
                Assigned Contractor
              </button>
              <button
                type="button"
                onClick={() => setRecipientType('manual')}
                className={`px-3 py-1.5 border-l border-input ${recipientType === 'manual' ? 'bg-secondary text-secondary-foreground' : 'bg-transparent text-muted-foreground hover:bg-muted/40'}`}
              >
                Manual Email
              </button>
            </div>
            {recipientType === 'contractor' ? (
              tradeContractors.length === 0 ? (
                <p className="text-xs text-muted-foreground p-3 bg-muted/30 rounded-md">No subcontractors available</p>
              ) : (
                <Combobox
                  value={contractorName}
                  onValueChange={setContractorName}
                  placeholder="— Select subcontractor —"
                  searchPlaceholder="Search subcontractors..."
                  emptyText="No subcontractors found."
                  className="h-9 text-sm"
                  options={tradeContractors.map(c => ({
                    value: c.name,
                    label: `${c.name}${c.trade ? ` · ${c.trade}` : ''}`,
                  }))}
                />
              )
            ) : (
              <Input
                type="email"
                value={manualEmail}
                onChange={e => setManualEmail(e.target.value)}
                placeholder="contractor@example.com"
                className="h-9 text-sm"
              />
            )}
            {recipientType === 'contractor' && contactEmails.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1.5">
                {contactEmails.map(email => {
                  const on = selectedContactEmails.includes(email);
                  return (
                    <button
                      key={email}
                      type="button"
                      onClick={() => setSelectedContactEmails(prev =>
                        on ? prev.filter(e => e !== email) : [...prev, email]
                      )}
                      className={`text-[10px] px-2 py-0.5 rounded-full border transition-colors ${
                        on
                          ? 'bg-teal-50 text-teal-700 border-teal-300'
                          : 'bg-muted/30 text-muted-foreground border-border'
                      }`}
                    >
                      {email}
                    </button>
                  );
                })}
              </div>
            )}
            {recipientType === 'contractor' && contactEmails.length === 0 && (
              <p className="text-[10px] text-amber-600 mt-1">No contact emails on file — use Manual Email.</p>
            )}
          </div>

          <div>
            <Label className="text-xs text-muted-foreground mb-1 block">CC (optional)</Label>
            <Input
              type="text"
              value={ccEmail}
              onChange={e => setCcEmail(e.target.value)}
              placeholder="cc@example.com"
              className="h-9 text-sm"
            />
          </div>

          <div className="flex flex-wrap gap-3 pt-1 border-t border-border/40">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeGeneralLabour}
                onChange={e => setIncludeGeneralLabour(e.target.checked)}
                className="accent-teal-600 w-3 h-3"
              />
              <span className="text-[11px] text-muted-foreground">Include General Labour</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={hideLineAmounts}
                onChange={e => setHideLineAmounts(e.target.checked)}
                className="accent-teal-600 w-3 h-3"
              />
              <span className="text-[11px] text-muted-foreground">Line Amounts: Hidden</span>
            </label>
          </div>

          {getTradeItems && OTHER_TRADES.filter(t => t !== trade).length > 0 && (
            <div className="pt-2 border-t border-border/40 space-y-1.5">
              <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wide">Include Other Trade Scopes</p>
              <p className="text-[10px] text-muted-foreground/80 -mt-0.5">Appended after the {trade} scope in the same email. Each trade uses its own version(s).</p>
              <div className="space-y-2">
                {OTHER_TRADES.filter(t => t !== trade).map(t => {
                  const sel = Array.isArray(extraTrades[t]) ? extraTrades[t] : [];
                  const checked = sel.length > 0;
                  const extraCount = getTradeItems(t)?.length || 0;
                  return (
                    <div key={t} className="space-y-1">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={e => setExtraTrades(prev => ({ ...prev, [t]: e.target.checked ? ['Totals & Mgmt Fee'] : false }))}
                          className="accent-teal-600 w-3 h-3"
                        />
                        <span className={`text-[11px] ${checked ? 'text-teal-700 font-semibold' : 'text-muted-foreground'}`}>
                          {t}{extraCount > 0 ? ` (${extraCount})` : ''}
                        </span>
                      </label>
                      {checked && (
                        <div className="ml-6 grid grid-cols-1 gap-0.5">
                          {SCOPE_VERSIONS.map(v => {
                            const vChecked = sel.includes(v.label);
                            return (
                              <label key={v.label} className="flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={vChecked}
                                  onChange={() => setExtraTrades(prev => {
                                    const cur = Array.isArray(prev[t]) ? prev[t] : [];
                                    const next = cur.includes(v.label) ? cur.filter(l => l !== v.label) : [...cur, v.label];
                                    return { ...prev, [t]: next };
                                  })}
                                  className="accent-teal-600 w-3 h-3"
                                />
                                <span className={`text-[11px] ${vChecked ? 'text-teal-700 font-semibold' : 'text-muted-foreground'}`}>{v.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {hiddenItems.length > 0 && (
            <div className="pt-2 border-t border-border/40">
              <button
                type="button"
                onClick={() => setHiddenExpanded(v => !v)}
                className="flex items-center gap-1.5 text-[11px] font-medium text-amber-700 hover:text-amber-800"
              >
                {hiddenExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                <EyeOff className="w-3 h-3" />
                {hiddenItems.length} hidden from subcontractor
              </button>
              {hiddenExpanded && (
                <ul className="mt-1.5 space-y-1 pl-5">
                  {hiddenItems.map(s => (
                    <li key={s.id} className="text-[11px] text-muted-foreground leading-snug">
                      {s.line_item_name}
                    </li>
                  ))}
                </ul>
              )}
              <label className="flex items-center gap-1.5 cursor-pointer mt-1.5">
                <input
                  type="checkbox"
                  checked={includeHidden}
                  onChange={e => setIncludeHidden(e.target.checked)}
                  className="accent-amber-600 w-3 h-3"
                />
                <span className="text-[11px] text-amber-700">
                  Include hidden items in this scope send
                </span>
              </label>
            </div>
          )}

          {/* Photo / File Attachments */}
          {photoAttachments.length > 0 && (
            <div className="bg-muted/30 rounded-lg p-3 space-y-2 border border-border/50">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-foreground">Attach Photos & Files</p>
                <div className="flex items-center gap-3">
                  {selectedAttachmentIds.size > 0 && (
                    <span className="text-xs text-primary font-medium">{selectedAttachmentIds.size} selected</span>
                  )}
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
                      {(att.trade || att.source === 'purchase_order') && (
                        <span className="absolute top-1.5 right-1.5 text-[9px] bg-black/50 text-white px-1 py-0.5 rounded font-medium">
                          {att.trade || 'PO'}
                        </span>
                      )}
                      <div className="px-2 py-1 bg-background/90 text-xs truncate">{att.file_name}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {/* Optional message to include in the email body */}
          <div className="pt-2 border-t border-border/40">
            <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wide mb-1">Message (optional)</p>
            <RichMessageEditor
              value={message}
              onChange={setMessage}
              placeholder="Add a note to include in the email body..."
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="outline" onClick={handlePreview} disabled={selectedVersions.length === 0 && !includeGeneralLabour && !Object.values(extraTrades).some(v => Array.isArray(v) && v.length > 0)} className="gap-2">
            <Eye className="w-4 h-4" /> Preview
          </Button>
          <Button onClick={handleSend} disabled={sending || !toEmail || (selectedVersions.length === 0 && !includeGeneralLabour && !Object.values(extraTrades).some(v => Array.isArray(v) && v.length > 0))} className="gap-2">
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {sending ? 'Sending...' : 'Send Scope'}
          </Button>
        </DialogFooter>
      </DialogContent>

      {previewing && (
        <ScheduleScopePreview
          trade={trade}
          html={previewHtml}
          toLabel={toEmail}
          sending={sending}
          onClose={() => setPreviewing(false)}
          onSend={handleSend}
        />
      )}
    </Dialog>
  );
}