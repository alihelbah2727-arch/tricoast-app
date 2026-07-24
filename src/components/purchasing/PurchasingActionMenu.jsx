import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  ChevronDown, Package, ExternalLink, Sparkles, CheckCircle2,
  CalendarDays, Loader2, Send, Lock, Eye, ArrowLeft,
} from 'lucide-react';
import { generateFinishedPOHtml } from '@/lib/poHtmlUtils';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';

/**
 * PurchasingActionMenu
 * Props:
 *   quote        — full Quote object (required)
 *   materialOrder — MaterialOrder record for this quote (optional)
 *   onRefresh    — callback to invalidate queries after actions
 *   compact      — render a smaller trigger button
 */
export default function PurchasingActionMenu({ quote, materialOrder, onRefresh, compact = false }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [busy, setBusy] = useState(null); // key of action running
  const [onlineDateOpen, setOnlineDateOpen] = useState(false);
  const [onlineDateValue, setOnlineDateValue] = useState('');
  const [sendPoOpen, setSendPoOpen] = useState(false);
  const [sendToEmail, setSendToEmail] = useState('');
  const [ccEmail, setCcEmail] = useState('');
  const [sendingPO, setSendingPO] = useState(false);
  const [allMaterials, setAllMaterials] = useState([]);
  const [selectedItemIds, setSelectedItemIds] = useState(new Set());
  const [loadingMaterials, setLoadingMaterials] = useState(false);
  const [vendors, setVendors] = useState([]);
  const [storeCatalog, setStoreCatalog] = useState([]);
  const [selectedStoreNumber, setSelectedStoreNumber] = useState('');
  const [poMessage, setPoMessage] = useState('');
  const [previewHtml, setPreviewHtml] = useState(null); // null = form, string = preview
  const [roughDoneOpen, setRoughDoneOpen] = useState(false);
  const [roughItemCount, setRoughItemCount] = useState(0);
  const [roughPolling, setRoughPolling] = useState(false);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
    queryClient.invalidateQueries({ queryKey: ['purchasing-action-orders'] });
    queryClient.invalidateQueries({ queryKey: ['materialLines', quote.id] });
    onRefresh?.();
  };

  // Load materials + vendors when Send PO dialog opens
  useEffect(() => {
    if (!sendPoOpen) return;
    setLoadingMaterials(true);
    Promise.all([
      base44.entities.MaterialLineItem.filter({ quote_id: quote.id }),
      base44.entities.Vendor.list(),
      base44.entities.StoreCatalog.list('store_number', 500),
    ]).then(([items, vends, stores]) => {
      const valid = items.filter(m => m.material);
      setAllMaterials(valid);
      setSelectedItemIds(new Set(valid.map(m => m.id)));
      setVendors(vends);
      setStoreCatalog(stores);
    }).catch(() => toast.error('Failed to load materials'))
      .finally(() => setLoadingMaterials(false));
  }, [sendPoOpen, quote.id]);

  // --- Mark Materials Arrived ---
  const handleMarkArrived = async () => {
    if (!materialOrder) { toast.error('No material order linked to this quote'); return; }
    setBusy('arrived');
    try {
      await base44.entities.MaterialOrder.update(materialOrder.id, {
        materials_arrived_date: new Date().toISOString().split('T')[0],
      });
      toast.success('Materials marked as arrived');
      refresh();
    } catch { toast.error('Failed to mark arrived'); }
    setBusy(null);
  };

  // Poll for RoughMaterialList + MaterialLineItem linkage completion after triggering generation
  useEffect(() => {
    if (!roughPolling || !quote?.quote_number) return;
    let attempts = 0;
    const maxAttempts = 60; // ~5 minutes at 5s intervals
    const interval = setInterval(async () => {
      attempts++;
      try {
        // Check RoughMaterialList for this quote
        const lists = await base44.entities.RoughMaterialList.filter({ quote_number: quote.quote_number });
        const latest = lists.sort((a, b) => new Date(b.created_date) - new Date(a.created_date))[0];
        if (latest) {
          const items = await base44.entities.RoughMaterialItem.filter({ list_id: latest.id });
          if (items.length > 0) {
            clearInterval(interval);
            setRoughPolling(false);
            setRoughItemCount(items.length);
            setRoughDoneOpen(true);

            // Invalidate all relevant queries so PO page reflects the new linked items immediately
            queryClient.invalidateQueries({ queryKey: ['roughMaterialLists', quote.quote_number] });
            queryClient.invalidateQueries({ queryKey: ['roughMaterialItems', latest.id] });
            queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
            queryClient.invalidateQueries({ queryKey: ['materialLines', quote.id] });
            // Also invalidate by material_order_id if we can find it
            const orders = await base44.entities.MaterialOrder.filter({ quote_id: quote.id });
            if (orders.length > 0) {
              queryClient.invalidateQueries({ queryKey: ['materialLines', orders[0].id] });
              queryClient.invalidateQueries({ queryKey: ['roughLines', orders[0].id] });
            }
            onRefresh?.();
          }
        }
      } catch { /* ignore polling errors */ }
      if (attempts >= maxAttempts) {
        clearInterval(interval);
        setRoughPolling(false);
        toast.error('Rough materials generation timed out — check the PO page manually');
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [roughPolling, quote?.quote_number]);

  // --- Generate Rough Materials ---
  const handleGenerateRough = async () => {
    setBusy('rough');
    try {
      await base44.functions.invoke('generateRoughMaterialsOnP1', { quote_id: quote.id });
      toast.info('Rough materials generation started — this may take a few minutes…');
      setRoughPolling(true);
    } catch { toast.error('Failed to trigger rough materials generation'); }
    setBusy(null);
  };

  // --- Set Online Orders Date ---
  const handleSetOnlineDate = async () => {
    if (!onlineDateValue) { toast.error('Please select a date'); return; }
    setBusy('onlineDate');
    try {
      // Update all Online-sourced material line items for this quote that don't yet have an order date
      const items = await base44.entities.MaterialLineItem.filter({ quote_id: quote.id });
      const onlineItems = items.filter(m => m.source === 'Online');
      if (onlineItems.length === 0) { toast.error('No online order items found for this quote'); setBusy(null); setOnlineDateOpen(false); return; }
      await Promise.all(onlineItems.map(m =>
        base44.entities.MaterialLineItem.update(m.id, { online_order_date: onlineDateValue })
      ));
      toast.success(`Online order date set for ${onlineItems.length} item(s)`);
      refresh();
    } catch { toast.error('Failed to set online order date'); }
    setBusy(null);
    setOnlineDateOpen(false);
  };

  const selectedStoreInfo = storeCatalog.find(s => s.store_number === selectedStoreNumber) || null;

  // --- Preview PO ---
  const handlePreview = () => {
    if (selectedItemIds.size === 0) { toast.error('Please select at least one material item'); return; }
    const selectedItems = allMaterials.filter(m => selectedItemIds.has(m.id));
    const html = generateFinishedPOHtml(quote, selectedItems, selectedStoreInfo);
    setPreviewHtml(html);
  };

  // --- Send PO email ---
  const handleSendPO = async () => {
    if (!sendToEmail.trim()) { toast.error('Please enter a recipient email'); return; }
    if (selectedItemIds.size === 0) { toast.error('Please select at least one material item'); return; }
    setSendingPO(true);
    try {
      const selectedItems = allMaterials.filter(m => selectedItemIds.has(m.id));
      const totalAmount = selectedItems.reduce((sum, m) => sum + ((m.unit_price || 0) * (m.quantity || 1)), 0);
      const poHtml = generateFinishedPOHtml(quote, selectedItems, selectedStoreInfo);
      const body = `
        <p>Dear Vendor,</p>
        <p>Please find the attached Purchase Order for quote <strong>${quote.quote_number}</strong>.</p>
        <p><strong>Customer:</strong> ${quote.customer_name}<br/>
        <strong>Total Amount:</strong> $${totalAmount.toFixed(2)}<br/>
        <strong>Items:</strong> ${selectedItems.length}</p>
        ${poMessage.trim() ? `<p><strong>Message:</strong><br/>${poMessage.trim().replace(/\n/g, '<br/>')}</p>` : ''}
        <p>Best regards,<br/>Tri Coast Renovations</p>
      `;
      const recipients = [sendToEmail.trim()];
      if (ccEmail.trim()) recipients.push(ccEmail.trim());
      await base44.functions.invoke('sendPOEmail', {
        to: recipients,
        subject: `Purchase Order ${quote.quote_number} — ${quote.customer_name}`,
        body,
        po_html: poHtml,
        po_filename: `PO-${quote.quote_number}.pdf`,
        reply_to: user?.email,
        from_name: user?.full_name,
        quote_id: quote.id,
        quote_number: quote.quote_number,
        customer_name: quote.customer_name,
      });
      toast.success(`PO sent to ${sendToEmail}${ccEmail.trim() ? ` (CC: ${ccEmail.trim()})` : ''}`);
      if (materialOrder?.id) {
        await base44.entities.MaterialOrder.update(materialOrder.id, {
          po_email_sent_date: new Date().toISOString().split('T')[0],
        });
      }
      setSendPoOpen(false);
      setSendToEmail('');
      setCcEmail('');
      setSelectedStoreNumber('');
      setPoMessage('');
      setPreviewHtml(null);
      refresh();
    } catch { toast.error('Failed to send PO'); }
    setSendingPO(false);
  };

  // --- Sequential step gating ---
  // Step 1: Send PO to Vendor  (always available)
  // Step 2: Set Online Order Date  (requires PO sent)
  // Step 3: Mark Materials Arrived  (requires PO sent)
  const poSent = !!materialOrder?.po_email_sent_date
    || !!materialOrder?.finished_vendor_order_date
    || !!materialOrder?.rough_vendor_order_date;
  const arrivedAlready = !!materialOrder?.materials_arrived_date;
  const canSetOnlineDate = poSent;
  const canMarkArrived = poSent;

  function LockedItem({ label, icon: Icon, reason }) {
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <div className="relative flex items-center gap-2 px-2 py-1.5 text-xs rounded-sm text-muted-foreground/50 cursor-not-allowed select-none">
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
              <Lock className="w-3 h-3 ml-auto shrink-0 opacity-50" />
            </div>
          </TooltipTrigger>
          <TooltipContent side="left" className="max-w-[200px] text-xs">
            {reason}
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="outline" className="h-7 px-2 gap-1 text-xs font-medium">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Package className="w-3.5 h-3.5" />}
            {!compact && 'Purchasing'}
            <ChevronDown className="w-3 h-3 opacity-60" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel className="text-xs text-muted-foreground">Purchasing Actions</DropdownMenuLabel>
          <DropdownMenuSeparator />

          {/* Step 0 — always available */}
          <DropdownMenuItem
            className="text-xs flex items-center gap-2 cursor-pointer"
            onClick={() => navigate(`/material-order/${quote.id}`)}
          >
            <ExternalLink className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            Open PO Page
          </DropdownMenuItem>

          <DropdownMenuItem
            className="text-xs flex items-center gap-2 cursor-pointer"
            disabled={busy === 'rough'}
            onClick={handleGenerateRough}
          >
            {busy === 'rough'
              ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              : <Sparkles className="w-3.5 h-3.5 text-purple-600 shrink-0" />}
            Generate Rough Materials
          </DropdownMenuItem>

          <DropdownMenuSeparator />

          {/* Step 1 — Send PO (always available) */}
          <DropdownMenuItem
            className="text-xs flex items-center gap-2 cursor-pointer"
            onClick={() => setSendPoOpen(true)}
          >
            <Send className={`w-3.5 h-3.5 shrink-0 ${poSent ? 'text-emerald-600' : 'text-muted-foreground'}`} />
            <span>Send PO to Vendor</span>
            {poSent && <span className="ml-auto text-xs px-1.5 py-0.5 rounded text-emerald-700 bg-emerald-100">Done ✓</span>}
          </DropdownMenuItem>

          {/* Step 2 — Set Online Order Date (requires PO sent) */}
          {canSetOnlineDate ? (
            <DropdownMenuItem
              className="text-xs flex items-center gap-2 cursor-pointer"
              onClick={() => { setOnlineDateValue(''); setOnlineDateOpen(true); }}
            >
              <CalendarDays className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              Set Online Order Date
            </DropdownMenuItem>
          ) : (
            <LockedItem
              label="Set Online Order Date"
              icon={CalendarDays}
              reason="Complete step 1 first: Send PO to Vendor"
            />
          )}

          {/* Step 3 — Mark Materials Arrived (requires PO sent) */}
          {canMarkArrived ? (
            <DropdownMenuItem
              className={`text-xs flex items-center gap-2 cursor-pointer ${arrivedAlready ? 'opacity-60' : ''}`}
              disabled={busy === 'arrived' || arrivedAlready}
              onClick={arrivedAlready ? undefined : handleMarkArrived}
            >
              {busy === 'arrived'
                ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                : <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${arrivedAlready ? 'text-emerald-600' : 'text-muted-foreground'}`} />}
              <span className={arrivedAlready ? 'line-through text-muted-foreground' : ''}>
                Mark Materials Arrived
              </span>
              {arrivedAlready && <span className="ml-auto text-xs px-1.5 py-0.5 rounded text-emerald-700 bg-emerald-100">Done ✓</span>}
            </DropdownMenuItem>
          ) : (
            <LockedItem
              label="Mark Materials Arrived"
              icon={CheckCircle2}
              reason="Complete step 1 first: Send PO to Vendor"
            />
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Set Online Order Date Dialog */}
      <Dialog open={onlineDateOpen} onOpenChange={setOnlineDateOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-blue-600" />
              Set Online Order Date
            </DialogTitle>
          </DialogHeader>
          <div className="py-2 space-y-3">
            <p className="text-sm text-muted-foreground">
              This will update the online order date for all <strong>Online</strong>-sourced materials on quote <strong>{quote.quote_number}</strong>.
            </p>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Order Date</Label>
              <Input
                type="date"
                value={onlineDateValue}
                onChange={e => setOnlineDateValue(e.target.value)}
                className="h-9"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setOnlineDateOpen(false)}>Cancel</Button>
            <Button size="sm" disabled={busy === 'onlineDate' || !onlineDateValue} onClick={handleSetOnlineDate} className="gap-1.5">
              {busy === 'onlineDate' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CalendarDays className="w-3.5 h-3.5" />}
              Set Date
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rough Materials Done Dialog */}
      <Dialog open={roughDoneOpen} onOpenChange={setRoughDoneOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              Rough Materials Ready
            </DialogTitle>
          </DialogHeader>
          <div className="py-3 space-y-3">
            <div className="flex items-center gap-3 p-3 rounded-lg bg-emerald-50 border border-emerald-200">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-emerald-800">Successfully Generated</p>
                <p className="text-xs text-emerald-700">
                  {roughItemCount} material item{roughItemCount !== 1 ? 's' : ''} added to the Rough Materials PO for <strong>{quote.quote_number}</strong>.
                </p>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Open the PO page for this quote and select <strong>Rough Materials PO</strong> to review and print the list.
            </p>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setRoughDoneOpen(false)}>Close</Button>
            <Button size="sm" className="gap-1.5" onClick={() => { setRoughDoneOpen(false); navigate(`/material-order/${quote.id}`); }}>
              <ExternalLink className="w-3.5 h-3.5" /> Open PO Page
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Send PO Dialog */}
      <Dialog open={sendPoOpen} onOpenChange={open => { setSendPoOpen(open); if (!open) { setSendToEmail(''); setCcEmail(''); setSelectedStoreNumber(''); setPoMessage(''); setPreviewHtml(null); } }}>
        <DialogContent className={previewHtml ? "max-w-4xl h-[90vh] flex flex-col" : "max-w-lg"}>
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2">
              {previewHtml ? (
                <>
                  <Eye className="w-4 h-4" />
                  PO Preview — {quote.quote_number}
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  Send PO to Vendor — {quote.quote_number}
                </>
              )}
            </DialogTitle>
          </DialogHeader>

          {previewHtml ? (
            /* ── Preview Mode ── */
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
                <Button size="sm" disabled={sendingPO || !sendToEmail.trim()} onClick={handleSendPO} className="gap-1.5">
                  {sendingPO ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  {sendingPO ? 'Sending…' : `Send to ${sendToEmail || 'Vendor'}`}
                </Button>
              </DialogFooter>
            </>
          ) : (
            /* ── Form Mode ── */
            <>
              <div className="py-2 space-y-4">
                {/* Recipient + CC */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground block">To (Vendor) <span className="text-destructive">*</span></Label>
                    {vendors.filter(v => v.email).length > 0 && (
                      <Select onValueChange={val => setSendToEmail(val)}>
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue placeholder="Select a vendor…" />
                        </SelectTrigger>
                        <SelectContent>
                          {vendors.filter(v => v.email).map(v => (
                            <SelectItem key={v.id} value={v.email} className="text-xs">
                              {v.name} — {v.email}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                    <Input
                      type="email"
                      placeholder="Or enter email manually…"
                      value={sendToEmail}
                      onChange={e => setSendToEmail(e.target.value)}
                      className="h-9"
                    />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground mb-1.5 block">CC (optional)</Label>
                    <Input
                      type="email"
                      placeholder="cc@example.com"
                      value={ccEmail}
                      onChange={e => setCcEmail(e.target.value)}
                      className="h-9"
                    />
                  </div>
                </div>

                {/* PO Store # */}
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">PO Store # (optional)</Label>
                  <Select value={selectedStoreNumber} onValueChange={setSelectedStoreNumber}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Select store to route PO to…" />
                    </SelectTrigger>
                    <SelectContent>
                      {storeCatalog.map(s => (
                        <SelectItem key={s.store_number} value={s.store_number} className="text-xs">
                          #{s.store_number} — {s.store_name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Message */}
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Message (optional)</Label>
                  <Textarea
                    placeholder="Add a note or special instructions for the vendor…"
                    value={poMessage}
                    onChange={e => setPoMessage(e.target.value)}
                    className="text-xs resize-none h-20"
                  />
                </div>

                {/* Material item selection */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <Label className="text-xs text-muted-foreground">Select Items to Include</Label>
                    <div className="flex gap-2 text-xs">
                      <button type="button" className="text-primary underline-offset-2 hover:underline"
                        onClick={() => setSelectedItemIds(new Set(allMaterials.map(m => m.id)))}>
                        All
                      </button>
                      <button type="button" className="text-muted-foreground underline-offset-2 hover:underline"
                        onClick={() => setSelectedItemIds(new Set())}>
                        None
                      </button>
                    </div>
                  </div>
                  {loadingMaterials ? (
                    <div className="flex items-center gap-2 py-4 justify-center text-sm text-muted-foreground">
                      <Loader2 className="w-4 h-4 animate-spin" /> Loading materials…
                    </div>
                  ) : allMaterials.length === 0 ? (
                    <p className="text-sm text-muted-foreground py-2 text-center">No materials found for this quote.</p>
                  ) : (
                    <div className="border rounded-md max-h-52 overflow-y-auto divide-y">
                      {allMaterials.map(m => (
                        <label key={m.id} className="flex items-center gap-3 px-3 py-2 hover:bg-muted/40 cursor-pointer">
                          <Checkbox
                            checked={selectedItemIds.has(m.id)}
                            onCheckedChange={checked => {
                              setSelectedItemIds(prev => {
                                const next = new Set(prev);
                                checked ? next.add(m.id) : next.delete(m.id);
                                return next;
                              });
                            }}
                          />
                          <div className="flex-1 min-w-0">
                            <div className="text-xs font-medium truncate">{m.material}</div>
                            <div className="text-[10px] text-muted-foreground">{m.sku ? `SKU: ${m.sku}` : ''}{m.sku && m.store ? ' · ' : ''}{m.store || ''}</div>
                          </div>
                          <div className="text-xs text-right shrink-0">
                            <div>Qty: {m.quantity || 1}</div>
                            <div className="text-muted-foreground">${((m.unit_price || 0) * (m.quantity || 1)).toFixed(2)}</div>
                          </div>
                        </label>
                      ))}
                    </div>
                  )}
                  <p className="text-[11px] text-muted-foreground mt-1">{selectedItemIds.size} of {allMaterials.length} item(s) selected</p>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" size="sm" onClick={() => setSendPoOpen(false)}>Cancel</Button>
                <Button variant="outline" size="sm" className="gap-1.5" disabled={selectedItemIds.size === 0} onClick={handlePreview}>
                  <Eye className="w-3.5 h-3.5" /> Preview PO
                </Button>
                <Button size="sm" disabled={sendingPO || !sendToEmail.trim() || selectedItemIds.size === 0} onClick={handleSendPO} className="gap-1.5">
                  {sendingPO ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  {sendingPO ? 'Sending…' : `Send PO (${selectedItemIds.size} items)`}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}