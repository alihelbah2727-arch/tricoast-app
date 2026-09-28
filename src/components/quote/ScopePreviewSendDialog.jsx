import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Send, Eye } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { buildTradeScopeHtml } from '@/lib/buildTradeScopeHtml';
import { buildGeneralLabourScopeHtml } from '@/lib/buildGeneralLabourScope';
import ScheduleScopePreview from '@/components/quote/ScheduleScopePreview';
import { ChevronDown, ChevronRight, EyeOff } from 'lucide-react';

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

export default function ScopePreviewSendDialog({ open, onOpenChange, trade, quote, items, allServiceLineItems, contractors, defaultContractorName, onSent }) {
  const [selectedVersions, setSelectedVersions] = useState([SCOPE_VERSIONS[0].label]);
  const [recipientType, setRecipientType] = useState('contractor');
  const [contractorName, setContractorName] = useState(defaultContractorName || '');
  const [manualEmail, setManualEmail] = useState('');
  const [ccEmail, setCcEmail] = useState('');
  const [hideLineAmounts, setHideLineAmounts] = useState(false);
  const [includeGeneralLabour, setIncludeGeneralLabour] = useState(false);
  const [includeHidden, setIncludeHidden] = useState(false);
  const [hiddenExpanded, setHiddenExpanded] = useState(false);
  const [previewHtml, setPreviewHtml] = useState('');
  const [previewing, setPreviewing] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (open) {
      setSelectedVersions([SCOPE_VERSIONS[0].label]);
      setRecipientType(defaultContractorName ? 'contractor' : 'manual');
      setContractorName(defaultContractorName || '');
      setManualEmail('');
      setCcEmail('');
      setHideLineAmounts(false);
      setIncludeGeneralLabour(false);
      setIncludeHidden(false);
      setHiddenExpanded(false);
      setPreviewHtml('');
      setPreviewing(false);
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

  const tradeContractors = contractors.filter(c =>
    c.is_active !== false && !c.parent_subcontractor_id &&
    (c.trade === trade || c.trade === 'Multiple' || !c.trade)
  );
  const contractorObj = contractors.find(c => c.name === contractorName);
  const toEmail = recipientType === 'contractor'
    ? (contractorObj?.email || contractorObj?.contacts?.[0]?.email || '')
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
    return tradeHtml + generalLabourHtml;
  };

  const handlePreview = () => {
    if (selectedVersions.length === 0 && !includeGeneralLabour) {
      toast.error('Select at least one scope version or enable General Labour');
      return;
    }
    if (!toEmail) {
      toast.error('Assign a subcontractor or enter an email first');
      return;
    }
    setPreviewHtml(buildHtml());
    setPreviewing(true);
  };

  const handleSend = async () => {
    if (selectedVersions.length === 0 && !includeGeneralLabour) {
      toast.error('Select at least one scope version or enable General Labour');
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
      await base44.functions.invoke('sendScopePDF', {
        quoteId: quote.id,
        trade,
        toEmail,
        htmlContent,
        versionLabel: versionLabel,
        ccEmails: ccEmail.trim(),
      });
      toast.success(`Scope sent to ${toEmail} (${trade}) · ${versionLabel}${ccEmail.trim() ? ` · CC: ${ccEmail.trim()}` : ''}`);
      onSent?.({ toEmail, versionLabel });
      onOpenChange(false);
    } catch (e) {
      toast.error(`Failed to send scope for ${trade}`);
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
                <p className="text-xs text-muted-foreground p-3 bg-muted/30 rounded-md">No contractors available for {trade}</p>
              ) : (
                <select
                  value={contractorName}
                  onChange={e => setContractorName(e.target.value)}
                  className="h-9 w-full text-sm border border-input rounded-md bg-transparent px-2"
                >
                  <option value="">— Select contractor —</option>
                  {tradeContractors.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
                </select>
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
            {contractorObj?.email && recipientType === 'contractor' && (
              <p className="text-[10px] text-muted-foreground/70 mt-1">→ {contractorObj.email}</p>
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
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="outline" onClick={handlePreview} disabled={!toEmail || (selectedVersions.length === 0 && !includeGeneralLabour)} className="gap-2">
            <Eye className="w-4 h-4" /> Preview
          </Button>
          <Button onClick={handleSend} disabled={sending || !toEmail || (selectedVersions.length === 0 && !includeGeneralLabour)} className="gap-2">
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