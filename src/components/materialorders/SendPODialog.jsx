import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Send, Loader2, X, Plus, Bold, Italic, Underline, List, Highlighter, Eye, ArrowLeft, Mail, Download } from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';
import SignatureManagerDialog from '@/components/settings/SignatureManagerDialog';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { toast } from 'sonner';
import { PO_BRANDS } from '@/lib/poBrands';

// Recently-used "To" recipients. Persisted on the user's profile (server-side)
// so they survive cookie / site-data clears; localStorage is only read once as
// a bootstrap to migrate any pre-existing saved list onto the profile.
const RECENT_TO_EMAILS_KEY = 'po_dialog_recent_to_emails';

function readLegacyRecentEmails() {
  try { return JSON.parse(localStorage.getItem(RECENT_TO_EMAILS_KEY) || '[]'); } catch { return []; }
}

// vendors: optional array of {id, name, trade, email} for vendor picker
// stores: optional array of {store_number, store_name, district} for store picker
// poDetails: optional {quoteNumber, customerName, total, itemCount} for summary block
export default function SendPODialog({ open, onClose, onSend, sending, defaultEmail = '', poNumber = '', vendors = [], stores = [], poDetails = null, topContent = null, onBuildPreview = null, onOpenInOutlook = null, openingOutlook = false, defaultCustomerAddress, showBrandPicker = false, initialBrand = 'TriCoast' }) {
  const { user } = useAuth();
  const [recentEmails, setRecentEmails] = useState(() => {
    const server = Array.isArray(user?.po_recent_to_emails) ? user.po_recent_to_emails : [];
    const legacy = readLegacyRecentEmails();
    return Array.from(new Set([...server, ...legacy])).slice(0, 10);
  });
  const [selectedVendorId, setSelectedVendorId] = useState('');
  const [selectedStoreNumber, setSelectedStoreNumber] = useState('');
  const [toEmails, setToEmails] = useState([]);
  const [toInput, setToInput] = useState('');
  const [ccEmails, setCcEmails] = useState(['']);
  const [message, setMessage] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [previewHtml, setPreviewHtml] = useState(null);
  const [brand, setBrand] = useState(initialBrand);
  const [customerAddress, setCustomerAddress] = useState('');
  const showCustomerAddress = defaultCustomerAddress !== undefined;
  const toInputRef = useRef(null);
  const messageRef = useRef(null);

  // The Message field is an uncontrolled contentEditable. React must NOT touch its DOM
  // while the user is typing — re-setting innerHTML on every keystroke resets the cursor
  // and makes characters appear out of order. We only re-apply the saved HTML when
  // transitioning back FROM the preview pane (which unmounts the editable) to the form,
  // so the user's previously typed content reappears after a Preview → Back round trip.
  const prevPreviewHtml = useRef(null);
  useEffect(() => {
    const wasPreviewing = prevPreviewHtml.current != null;
    if (!previewHtml && wasPreviewing && messageRef.current && message) {
      messageRef.current.innerHTML = message;
    }
    prevPreviewHtml.current = previewHtml;
  }, [previewHtml, message]);

  const persistRecentEmails = useCallback((next) => {
    setRecentEmails(next);
    base44.auth.updateMe({ po_recent_to_emails: next }).catch(() => {});
    try { localStorage.setItem(RECENT_TO_EMAILS_KEY, JSON.stringify(next)); } catch { /* best-effort cache */ }
  }, []);

  const recordRecentEmails = (emails) => {
    const next = Array.from(new Set([...emails, ...recentEmails])).filter(Boolean).slice(0, 10);
    if (next.join('|') !== recentEmails.join('|')) persistRecentEmails(next);
  };

  const suggestions = recentEmails.filter(e => !toEmails.includes(e) && e.toLowerCase().includes(toInput.toLowerCase()));

  useEffect(() => {
    if (open) {
      setToEmails(defaultEmail ? [defaultEmail] : []);
      setToInput('');
      setCcEmails(['']);
      setSelectedVendorId('');
      setSelectedStoreNumber('');
      setMessage('');
      setShowSuggestions(false);
      setPreviewHtml(null);
      setBrand(initialBrand || 'TriCoast');
      setCustomerAddress(defaultCustomerAddress || '');
      // Pre-populate the CC field with the auto-CC emails (purchasing role +
      // sending user). The backend (sendPOEmail) independently re-computes
      // these at send time, so the dialog rows are purely informational —
      // removing a CC row here just hides it, it would NOT remove it from
      // the actual send.
      base44.functions.invoke('getPurchasingRoleCCEmails')
        .then(res => {
          const emails = (res?.data?.emails || res?.emails || []);
          if (emails.length > 0) setCcEmails(emails);
        })
        .catch(() => {/* silent — auto-CCs simply won't be visible */});
    }
  }, [open, defaultEmail, defaultCustomerAddress, initialBrand]);

  const handleVendorSelect = (vendorId) => {
    setSelectedVendorId(vendorId);
    const vendor = vendors.find(v => v.id === vendorId);
    if (vendor?.email && !toEmails.includes(vendor.email)) {
      setToEmails(prev => [...prev, vendor.email]);
    }
  };

  const addToEmail = (email) => {
    const trimmed = email.trim().replace(/,|;/g, '');
    if (trimmed && !toEmails.includes(trimmed)) {
      setToEmails(prev => [...prev, trimmed]);
    }
    setToInput('');
    setShowSuggestions(false);
  };

  const removeToEmail = (email) => setToEmails(prev => prev.filter(e => e !== email));

  const handleToKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === ';' || e.key === 'Tab') {
      e.preventDefault();
      if (toInput.trim()) addToEmail(toInput);
    } else if (e.key === 'Backspace' && !toInput && toEmails.length > 0) {
      setToEmails(prev => prev.slice(0, -1));
    }
  };

  const addCc = () => setCcEmails(prev => [...prev, '']);
  const updateCc = (idx, val) => setCcEmails(prev => prev.map((e, i) => i === idx ? val : e));
  const removeCc = (idx) => setCcEmails(prev => prev.filter((_, i) => i !== idx));

  const handleSend = (e) => {
    e.preventDefault();
    const finalToEmails = [...toEmails];
    if (toInput.trim()) finalToEmails.push(toInput.trim());
    recordRecentEmails(finalToEmails);
    const validCcs = ccEmails.filter(cc => cc.trim());
    // Pass first as primary "to", rest in cc
    const [primary, ...extraTos] = finalToEmails;
    const selectedStore = stores.find(s => s.store_number === selectedStoreNumber) || null;
    const selectedVendor = vendors.find(v => v.id === selectedVendorId) || null;
    onSend(primary, [...extraTos, ...validCcs], message.trim(), selectedStore, selectedVendor, showCustomerAddress ? customerAddress : undefined, brand);
  };

  const handleOpenInOutlook = (e) => {
    if (!onOpenInOutlook) return;
    e.preventDefault();
    const finalToEmails = [...toEmails];
    if (toInput.trim()) finalToEmails.push(toInput.trim());
    recordRecentEmails(finalToEmails);
    const validCcs = ccEmails.filter(cc => cc.trim());
    const [primary, ...extraTos] = finalToEmails;
    const selectedStore = stores.find(s => s.store_number === selectedStoreNumber) || null;
    const selectedVendor = vendors.find(v => v.id === selectedVendorId) || null;
    onOpenInOutlook(primary, [...extraTos, ...validCcs], message.trim(), selectedStore, selectedVendor, showCustomerAddress ? customerAddress : undefined, brand);
  };

  const allToEmails = [...toEmails, ...(toInput.trim() ? [toInput.trim()] : [])];

  // Preview opens in a new browser tab (blob URL) so the user keeps the form
  // open in this dialog and views/prints the rendered PO alongside it.
  const handlePreview = () => {
    if (!onBuildPreview) return;
    const selectedStore = stores.find(s => s.store_number === selectedStoreNumber) || null;
    const selectedVendor = vendors.find(v => v.id === selectedVendorId) || null;
    const html = onBuildPreview(selectedStore, selectedVendor, showCustomerAddress ? customerAddress : undefined, brand);
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  const [downloading, setDownloading] = useState(false);
  const handleDownload = async () => {
    if (!onBuildPreview) return;
    setDownloading(true);
    try {
      const selectedStore = stores.find(s => s.store_number === selectedStoreNumber) || null;
      const selectedVendor = vendors.find(v => v.id === selectedVendorId) || null;
      const html = onBuildPreview(selectedStore, selectedVendor, showCustomerAddress ? customerAddress : undefined, brand);
      const res = await base44.functions.invoke('generatePOPdf', {
        po_html: html,
        po_filename: `PO-${poNumber || 'preview'}.pdf`,
      });
      const data = res?.data || res;
      if (data?.error) throw new Error(data.error);
      if (!data?.file_url) throw new Error('No PDF URL returned');
      const a = document.createElement('a');
      a.href = data.file_url;
      a.download = `PO-${poNumber || 'preview'}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast.success('PO PDF downloaded');
    } catch (err) {
      toast.error('Failed to download PO: ' + (err?.message || err));
    }
    setDownloading(false);
  };

  return (
    <Dialog open={open} onOpenChange={open => { if (!open) setPreviewHtml(null); onClose(open); }}>
      <DialogContent className={previewHtml ? "max-w-4xl h-[90vh] flex flex-col" : "max-w-lg grid-cols-1"}>
        <DialogHeader>
          <DialogTitle>{previewHtml ? `PO Preview — ${poNumber}` : `Send Purchase Order ${poNumber}`}</DialogTitle>
        </DialogHeader>

        {previewHtml ? (
          <>
            <div className="flex-1 border rounded-md overflow-hidden">
              <iframe
                srcDoc={previewHtml}
                className="w-full h-full"
                title="PO Preview"
              />
            </div>
            <DialogFooter className="mt-3">
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setPreviewHtml(null)}>
                <ArrowLeft className="w-3.5 h-3.5" /> Back to Form
              </Button>
              <Button variant="outline" size="sm" disabled={downloading} onClick={handleDownload} className="gap-1.5">
                {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                {downloading ? 'Generating…' : 'Download PDF'}
              </Button>
              {onOpenInOutlook && (
                <Button variant="outline" size="sm" disabled={openingOutlook || allToEmails.length === 0} onClick={handleOpenInOutlook} className="gap-1.5">
                  {openingOutlook ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
                  {openingOutlook ? 'Opening…' : 'Open in Outlook'}
                </Button>
              )}
              <Button size="sm" disabled={sending || allToEmails.length === 0} onClick={handleSend} className="gap-1.5">
                {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                {sending ? 'Sending…' : `Send to ${allToEmails[0] || 'Vendor'}`}
              </Button>
            </DialogFooter>
          </>
        ) : (
        <>
        <div className="space-y-4 py-2">
          {topContent}
          {vendors.length > 0 && (
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Select Vendor (optional)</Label>
              <Select value={selectedVendorId} onValueChange={handleVendorSelect}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose from existing vendors..." />
                </SelectTrigger>
                <SelectContent>
                  {vendors.map(v => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.name}{v.trade ? ` (${v.trade})` : ''}{v.email ? ` — ${v.email}` : ' — no email on file'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {stores.length > 0 && (
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Home Depot Store (optional)</Label>
              <Select value={selectedStoreNumber} onValueChange={setSelectedStoreNumber}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a store..." />
                </SelectTrigger>
                <SelectContent>
                  {stores.map(s => (
                    <SelectItem key={s.store_number} value={s.store_number}>
                      #{s.store_number} — {s.store_name}{s.district ? ` (${s.district})` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selectedStoreNumber && (
                <p className="text-xs text-muted-foreground mt-1">Store will be included in the email subject line.</p>
              )}
            </div>
          )}

          {showBrandPicker && (
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Send PO Under Brand</Label>
              <div className="flex items-center gap-2">
                {Object.values(PO_BRANDS).map(br => (
                  <button
                    key={br.id}
                    type="button"
                    onClick={() => setBrand(br.id)}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-all ${brand === br.id ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/40'}`}
                  >
                    <img src={br.logoUrl} alt={br.label} className="h-6 w-auto" />
                    <span className="text-xs font-medium">{br.label}</span>
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground mt-1">Applies the selected brand to the PO PDF and preview for this send. The saved PO record is not changed.</p>
            </div>
          )}

          {showCustomerAddress && (
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Customer Address (editable)</Label>
              <Textarea
                value={customerAddress}
                onChange={e => setCustomerAddress(e.target.value)}
                placeholder="Enter the delivery address to print on the PO…"
                className="min-h-[60px] text-sm"
              />
              <p className="text-xs text-muted-foreground mt-1">Overrides the customer address shown on the PO PDF/preview for this send. The saved record is not changed.</p>
            </div>
          )}

          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">To <span className="text-destructive">*</span></Label>
            <div
              className="flex flex-wrap gap-1.5 min-h-[36px] w-full rounded-md border border-input bg-transparent px-3 py-1.5 text-sm shadow-sm cursor-text focus-within:ring-1 focus-within:ring-ring"
              onClick={() => toInputRef.current?.focus()}
            >
              {toEmails.map(email => (
                <span key={email} className="inline-flex items-center gap-1 bg-primary/10 text-primary text-xs px-2 py-0.5 rounded-full">
                  {email}
                  <button type="button" onClick={(e) => { e.stopPropagation(); removeToEmail(email); }} className="hover:text-destructive">
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              <div className="relative flex-1 min-w-[120px]">
                <input
                  ref={toInputRef}
                  type="text"
                  placeholder={toEmails.length === 0 ? 'vendor@example.com' : ''}
                  value={toInput}
                  onChange={e => { setToInput(e.target.value); setShowSuggestions(true); }}
                  onKeyDown={handleToKeyDown}
                  onFocus={() => setShowSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
                  className="w-full bg-transparent outline-none placeholder:text-muted-foreground text-sm py-0.5"
                />
                {showSuggestions && suggestions.length > 0 && (
                  <div className="absolute top-full left-0 z-50 mt-1 w-64 bg-popover border rounded-md shadow-md py-1 max-h-40 overflow-y-auto">
                    {suggestions.map(email => (
                      <button
                        key={email}
                        type="button"
                        onMouseDown={() => addToEmail(email)}
                        className="w-full text-left px-3 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground truncate"
                      >
                        {email}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <p className="text-xs text-muted-foreground mt-1">Press Enter or comma to add multiple recipients</p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <Label className="text-xs text-muted-foreground">CC (optional)</Label>
              <button onClick={addCc} className="text-xs text-primary hover:underline flex items-center gap-1">
                <Plus className="w-3 h-3" /> Add CC
              </button>
            </div>
            <div className="space-y-2">
              {ccEmails.map((cc, idx) => (
                <div key={idx} className="flex gap-2">
                  <Input
                    type="email"
                    placeholder="cc@email.com"
                    value={cc}
                    onChange={e => updateCc(idx, e.target.value)}
                  />
                  {ccEmails.length > 1 && (
                    <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0 text-muted-foreground" onClick={() => removeCc(idx)}>
                      <X className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Message (optional)</Label>
            <div className="border border-input rounded-md overflow-hidden">
              <div className="flex items-center gap-1 px-2 py-1 border-b border-input bg-muted/30">
                <button type="button" onMouseDown={e => { e.preventDefault(); document.execCommand('bold'); }} className="p-1 rounded hover:bg-accent" title="Bold"><Bold className="w-3.5 h-3.5" /></button>
                <button type="button" onMouseDown={e => { e.preventDefault(); document.execCommand('italic'); }} className="p-1 rounded hover:bg-accent" title="Italic"><Italic className="w-3.5 h-3.5" /></button>
                <button type="button" onMouseDown={e => { e.preventDefault(); document.execCommand('underline'); }} className="p-1 rounded hover:bg-accent" title="Underline"><Underline className="w-3.5 h-3.5" /></button>
                <div className="w-px h-4 bg-border mx-1" />
                <button type="button" onMouseDown={e => { e.preventDefault(); document.execCommand('insertUnorderedList'); }} className="p-1 rounded hover:bg-accent" title="Bullet list"><List className="w-3.5 h-3.5" /></button>
                <div className="w-px h-4 bg-border mx-1" />
                <button type="button" onMouseDown={e => { e.preventDefault(); document.execCommand('hiliteColor', false, 'yellow'); }} className="p-1 rounded hover:bg-accent" title="Highlight"><Highlighter className="w-3.5 h-3.5" /></button>
              </div>
              <div
                ref={messageRef}
                contentEditable
                suppressContentEditableWarning
                onInput={e => setMessage(e.currentTarget.innerHTML)}
                className="min-h-[80px] px-3 py-2 text-sm outline-none empty:before:content-[attr(data-placeholder)] empty:before:text-muted-foreground"
                data-placeholder="Add a message to include with the PO email..."
              />
            </div>
            <div className="flex items-center justify-end mt-1.5">
              <SignatureManagerDialog onInsert={({ html }) => {
                if (message && message.includes(html)) return;
                const next = message ? message + '<br/><br/>' + html : html;
                if (messageRef.current) messageRef.current.innerHTML = next;
                setMessage(next);
              }} />
            </div>
          </div>

          {poDetails && (
            <div className="bg-muted/50 p-3 rounded-lg">
              <p className="text-xs text-muted-foreground mb-1">PO Details:</p>
              <p className="text-sm font-medium">{poDetails.quoteNumber} — {poDetails.customerName}</p>
              {poDetails.total != null && (
                <p className="text-sm font-semibold mt-1">Total: ${poDetails.total.toFixed(2)}</p>
              )}
              {poDetails.itemCount != null && (
                <p className="text-xs text-muted-foreground mt-0.5">{poDetails.itemCount} item{poDetails.itemCount !== 1 ? 's' : ''}</p>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="sm:flex-wrap sm:justify-end sm:space-x-0 sm:gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          {onBuildPreview && (
            <Button variant="outline" onClick={handlePreview} disabled={sending} className="gap-2">
              <Eye className="w-4 h-4" /> Preview PO
            </Button>
          )}
          {onBuildPreview && (
            <Button variant="outline" onClick={handleDownload} disabled={downloading || sending} className="gap-2">
              {downloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              {downloading ? 'Generating…' : 'Download PDF'}
            </Button>
          )}
          {onOpenInOutlook && (
            <Button variant="outline" onClick={handleOpenInOutlook} disabled={openingOutlook || sending || allToEmails.length === 0} className="gap-2">
              {openingOutlook ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
              {openingOutlook ? 'Opening…' : 'Open in Outlook'}
            </Button>
          )}
          <Button onClick={handleSend} disabled={sending || allToEmails.length === 0} className="gap-2">
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {sending ? 'Sending...' : 'Send PO'}
          </Button>
        </DialogFooter>
        </>
        )}
      </DialogContent>
    </Dialog>
  );
}