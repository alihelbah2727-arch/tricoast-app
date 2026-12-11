import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { fetchAllVendors } from '@/lib/vendorList';
import { useAuth } from '@/lib/AuthContext';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
  ChevronDown, Package, ExternalLink, Sparkles, CheckCircle2,
  CalendarDays, Loader2, Send, Lock, Mail, Download,
} from 'lucide-react';
import { generateFinishedPOHtml } from '@/lib/poHtmlUtils';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import SendPODialog from '@/components/materialorders/SendPODialog';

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
  const [sendingPO, setSendingPO] = useState(false);
  const [openingOutlook, setOpeningOutlook] = useState(false);
  const [outlookMode, setOutlookMode] = useState(false);
  const [allMaterials, setAllMaterials] = useState([]);
  const [loadingMaterials, setLoadingMaterials] = useState(false);
  const [vendors, setVendors] = useState([]);
  const [storeCatalog, setStoreCatalog] = useState([]);
  const [roughDoneOpen, setRoughDoneOpen] = useState(false);
  const [roughItemCount, setRoughItemCount] = useState(0);
  const [roughPolling, setRoughPolling] = useState(false);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
    queryClient.invalidateQueries({ queryKey: ['purchasing-tree-items'] });
    queryClient.invalidateQueries({ queryKey: ['materialLines', quote.id] });
    onRefresh?.();
  };

  // Load materials + vendors when Send PO dialog opens
  useEffect(() => {
    if (!sendPoOpen) return;
    setLoadingMaterials(true);
    Promise.all([
      base44.entities.MaterialLineItem.filter({ quote_id: quote.id }),
      fetchAllVendors(),
      base44.entities.StoreCatalog.list('store_number', 500),
    ]).then(([items, vends, stores]) => {
      setAllMaterials(items.filter(m => m.material && !m.is_optional));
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
        // Only the newest list matters, so the read returns just that one.
        const lists = await base44.entities.RoughMaterialList.filter({ quote_number: quote.quote_number }, '-created_date', 1);
        const latest = lists[0];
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
      const onlineItems = await base44.entities.MaterialLineItem.filter({
        quote_id: quote.id,
        source: 'Online',
        is_optional: { $ne: true },
      });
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

  // --- Download PO PDF ---
  // Renders the same PO HTML the Send PO flow uses, generates a real PDF via
  // DocRaptor on the backend, and triggers a browser download. Available to
  // every role that can see this menu (admin / po_orderer / etc.) — the menu
  // itself is the gating surface, not role checks here.
  const handleDownloadPO = async () => {
    setBusy('download');
    try {
      let items = allMaterials;
      let stores = storeCatalog;
      if (items.length === 0 || stores.length === 0) {
        const [itemsRes, storesRes] = await Promise.all([
          base44.entities.MaterialLineItem.filter({ quote_id: quote.id }),
          base44.entities.StoreCatalog.list('store_number', 500),
        ]);
        items = itemsRes.filter((m) => m.material && !m.is_optional);
        stores = storesRes;
        setAllMaterials(items);
        setStoreCatalog(stores);
      }
      if (items.length === 0) {
        toast.error('No materials found for this quote');
        setBusy(null);
        return;
      }
      const matchedStore = stores.find((s) => s.store_number === quote.store_number) || null;
      const poHtml = generateFinishedPOHtml(quote, items, matchedStore, 'Delivery', null, user?.full_name, null);
      const res = await base44.functions.invoke('generatePOPdf', {
        po_html: poHtml,
        po_filename: `PO-${quote.quote_number || quote.id}.pdf`,
      });
      const data = res?.data || res;
      if (data?.error) throw new Error(data.error);
      if (!data?.file_url) throw new Error('No PDF URL returned');
      const a = document.createElement('a');
      a.href = data.file_url;
      a.download = `PO-${quote.quote_number || quote.id}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast.success('PO PDF downloaded');
    } catch (err) {
      toast.error('Failed to download PO: ' + (err?.message || err));
    }
    setBusy(null);
  };

  // --- Send PO email (uses the same SendPODialog as standalone POs) ---
  const handleSendPO = async (primary, ccEmails, message, selectedStore, selectedVendor, customerAddress, brand) => {
    if (!primary || !primary.trim()) { toast.error('Please enter a recipient email'); return; }
    if (allMaterials.length === 0) { toast.error('No materials found for this quote'); return; }
    setSendingPO(true);
    try {
      const totalAmount = allMaterials.reduce((sum, m) => sum + ((m.unit_price || 0) * (m.quantity || 1)), 0);
      const vendorInfo = selectedVendor ? { name: selectedVendor.name, address: selectedVendor.address, contact_person: selectedVendor.contact_person, phone: selectedVendor.phone } : null;
      const quoteForPo = customerAddress != null ? { ...quote, customer_address: customerAddress } : quote;
      const brandLabel = (brand || materialOrder?.brand) === 'Cerastone' ? 'Cera Stone' : 'Tri Coast Renovations';
      const poHtml = generateFinishedPOHtml(quoteForPo, allMaterials, selectedStore, 'Delivery', null, user?.full_name, vendorInfo, brand || materialOrder?.brand || 'TriCoast');
      const messageBlock = message ? `<p><strong>Message:</strong><br/>${message}</p>` : '';
      const storeBlock = selectedStore ? `<p><strong>Store:</strong> #${selectedStore.store_number} — ${selectedStore.store_name}${selectedStore.district ? ` (${selectedStore.district})` : ''}</p>` : '';
      const body = `
        <p>Dear Vendor,</p>
        <p>Please find the attached Purchase Order for quote <strong>${quote.quote_number}</strong>.</p>
        <p><strong>Customer:</strong> ${quote.customer_name}<br/>
        <strong>Total Amount:</strong> $${totalAmount.toFixed(2)}<br/>
        <strong>Items:</strong> ${allMaterials.length}</p>
        ${storeBlock}
        ${messageBlock}
        <p>Best regards,<br/>${brandLabel}</p>
      `;
      const recipients = [primary.trim(), ...ccEmails.filter(e => e && e.trim())];
      await base44.functions.invoke('sendPOEmail', {
        to: recipients,
        subject: `Purchase Order ${quote.quote_number} — ${quote.customer_name} from ${brandLabel}`,
        body,
        po_html: poHtml,
        po_filename: `PO-${quote.quote_number}.pdf`,
        reply_to: user?.email,
        from_name: user?.full_name,
        quote_id: quote.id,
        quote_number: quote.quote_number,
        customer_name: quote.customer_name,
        brand: brand || materialOrder?.brand || 'TriCoast',
        // The order is stamped as sent by the backend once the email genuinely
        // leaves, so an undone PO never leaves it looking sent.
        post_send: {
          order_ids: materialOrder?.id ? [materialOrder.id] : [],
          recipient: recipients.join(', '),
        },
      });
      toast.success(`PO sent to ${recipients.join(', ')}`);
      setSendPoOpen(false);
      refresh();
    } catch { toast.error('Failed to send PO'); }
    setSendingPO(false);
  };

  // --- Open in Outlook: create a draft in the shared Outlook mailbox with the
  // DocRaptor-rendered PO PDF attached, then pop Outlook web so the user can
  // review/send from there.
  const handleOpenInOutlook = async (primary, ccEmails, message, selectedStore, selectedVendor, customerAddress, brand) => {
    if (!primary || !primary.trim()) { toast.error('Please enter a recipient email'); return; }
    if (allMaterials.length === 0) { toast.error('No materials found for this quote'); return; }
    setOpeningOutlook(true);
    try {
      const vendorInfo = selectedVendor ? { name: selectedVendor.name, address: selectedVendor.address, contact_person: selectedVendor.contact_person, phone: selectedVendor.phone } : null;
      const quoteForPo = customerAddress != null ? { ...quote, customer_address: customerAddress } : quote;
      const brandLabel = (brand || materialOrder?.brand) === 'Cerastone' ? 'Cera Stone' : 'Tri Coast Renovations';
      const poHtml = generateFinishedPOHtml(quoteForPo, allMaterials, selectedStore, 'Delivery', null, user?.full_name, vendorInfo, brand || materialOrder?.brand || 'TriCoast');
      const messageBlock = message ? `<p><strong>Message:</strong><br/>${message}</p>` : '';
      const storeBlock = selectedStore ? `<p><strong>Store:</strong> #${selectedStore.store_number} — ${selectedStore.store_name}${selectedStore.district ? ` (${selectedStore.district})` : ''}</p>` : '';
      const totalAmount = allMaterials.reduce((sum, m) => sum + ((m.unit_price || 0) * (m.quantity || 1)), 0);
      const body = `
        <p>Dear Vendor,</p>
        <p>Please find the attached Purchase Order for quote <strong>${quote.quote_number}</strong>.</p>
        <p><strong>Customer:</strong> ${quote.customer_name}<br/>
        <strong>Total Amount:</strong> $${totalAmount.toFixed(2)}<br/>
        <strong>Items:</strong> ${allMaterials.length}</p>
        ${storeBlock}
        ${messageBlock}
        <p>Best regards,<br/>${brandLabel}</p>
      `;
      const ccList = (ccEmails || []).filter(e => e && e.trim());
      const res = await base44.functions.invoke('createOutlookDraftWithPO', {
        to: [primary.trim(), ...ccList],
        cc: ccList,
        subject: `Purchase Order ${quote.quote_number} — ${quote.customer_name} from ${brandLabel}`,
        body,
        po_html: poHtml,
        po_filename: `PO-${quote.quote_number}.pdf`,
        quote_id: quote.id,
        quote_number: quote.quote_number,
        customer_name: quote.customer_name,
      });
      const data = res?.data || res;
      if (data?.error) throw new Error(data.error);
      const webLink = data?.web_link || 'https://outlook.office.com/mail/';
      toast.success('Outlook draft created with PO attached — check Drafts in Outlook');
      window.open(webLink, '_blank', 'noopener');
    } catch (err) {
      const msg = (err?.message || String(err)).toLowerCase();
      if (msg.includes('connect') || msg.includes('not authorized') || msg.includes('outlook')) {
        toast.error('Outlook not connected. Open "Connect Outlook" under your Profile settings first.', {
          action: { label: 'Go to Profile', onClick: () => navigate('/profile') },
        });
      } else {
        toast.error('Failed to create Outlook draft: ' + (err?.message || err));
      }
    }
    setOpeningOutlook(false);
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

  const poTotalAmount = allMaterials.reduce((sum, m) => sum + ((m.unit_price || 0) * (m.quantity || 1)), 0);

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

          <DropdownMenuItem
            className="text-xs flex items-center gap-2 cursor-pointer"
            disabled={busy === 'download'}
            onClick={handleDownloadPO}
          >
            {busy === 'download'
              ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              : <Download className="w-3.5 h-3.5 text-muted-foreground shrink-0" />}
            Download PO PDF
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

          <DropdownMenuItem
            className="text-xs flex items-center gap-2 cursor-pointer"
            onClick={() => { setOutlookMode(true); setSendPoOpen(true); }}
          >
            <Mail className="w-3.5 h-3.5 shrink-0 text-blue-600" />
            <span>Open in Outlook</span>
            <span className="ml-auto text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-700">Draft</span>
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

      {/* Send PO Dialog — same component used for standalone POs */}
      <SendPODialog
        open={sendPoOpen}
        onClose={() => { setSendPoOpen(false); setOutlookMode(false); }}
        onSend={handleSendPO}
        sending={sendingPO || loadingMaterials}
        onOpenInOutlook={handleOpenInOutlook}
        openingOutlook={openingOutlook || loadingMaterials}
        poNumber={quote.quote_number}
        vendors={vendors}
        stores={storeCatalog}
        defaultCustomerAddress={quote.customer_address || ''}
        poDetails={{
          quoteNumber: quote.quote_number,
          customerName: quote.customer_name,
          total: poTotalAmount,
          itemCount: allMaterials.length,
        }}
        showBrandPicker
        initialBrand={materialOrder?.brand || 'TriCoast'}
        onBuildPreview={(selectedStore, selectedVendor, customerAddress, brand) => {
          if (allMaterials.length === 0) return '<p style="font-family:Arial;padding:24px;color:#888">No materials on this quote.</p>';
          const vendorInfo = selectedVendor ? { name: selectedVendor.name, address: selectedVendor.address, contact_person: selectedVendor.contact_person, phone: selectedVendor.phone } : null;
          const quoteForPo = customerAddress != null ? { ...quote, customer_address: customerAddress } : quote;
          return generateFinishedPOHtml(quoteForPo, allMaterials, selectedStore, 'Delivery', null, user?.full_name, vendorInfo, brand || materialOrder?.brand || 'TriCoast');
        }}
      />
    </>
  );
}