import React, { useRef, useState, useMemo, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/AuthContext';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ArrowLeft, Printer, Package, Wrench, Hammer, MessageSquare, Loader2, Store, Building2, Send, RefreshCw, Sparkles } from 'lucide-react';
import { generateFinishedPOHtml } from '@/lib/poHtmlUtils';
import { formatCurrency } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import { toast } from 'sonner';
import VendorPOView from '@/components/materialorders/VendorPOView';
import MaterialOrderHistory from '@/components/materialorders/MaterialOrderHistory';
import MaterialOrderActivitySummary from '@/components/materialorders/MaterialOrderActivitySummary';
import SendMaterialRow from '@/components/materialorders/SendMaterialRow';
import PreviouslySentPOs from '@/components/materialorders/PreviouslySentPOs';

const PO_TYPES = [
  { key: 'finished', label: 'Finished Materials PO', icon: Hammer, description: 'Material allowances & products from the quote' },
  { key: 'rough', label: 'Rough Materials PO', icon: Wrench, description: 'Plumbing, electrical & labour cost breakdown by service' },
  { key: 'vendor', label: 'Vendor POs', icon: Building2, description: 'Assign line items to vendors and generate separate POs per vendor' },
];

export default function MaterialOrder() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isPurchasing = user?.role === 'po_orderer' || user?.role === 'admin';
  const printRef = useRef(null);
  const [generatingRough, setGeneratingRough] = useState(false);
  const [pollingForItems, setPollingForItems] = useState(false);
  const [poType, setPoType] = useState(null); // null = selection screen
  const [targetStoreNumber, setTargetStoreNumber] = useState('');
  const [showMessageDialog, setShowMessageDialog] = useState(false);
  const [messageSubject, setMessageSubject] = useState('');
  const [messageBody, setMessageBody] = useState('');
  const [sending, setSending] = useState(false);
  const [highlightedIds, setHighlightedIds] = useState(new Set());
  const [deliveryType, setDeliveryType] = useState('Delivery'); // 'Pickup' | 'Delivery'
  const [showSendDialog, setShowSendDialog] = useState(false);
  const [selectedVendorId, setSelectedVendorId] = useState('');
  const [sendToEmail, setSendToEmail] = useState('');
  const [sendCcEmails, setSendCcEmails] = useState([]);
  const [sendingPO, setSendingPO] = useState(false);
  const [selectedMaterialIds, setSelectedMaterialIds] = useState(new Set());
  const [sendMessage, setSendMessage] = useState('');
  const [sendOverrides, setSendOverrides] = useState({});

  const { data: quotes = [] } = useQuery({
    queryKey: ['quote', id],
    queryFn: () => base44.entities.Quote.filter({ id }),
  });

  const { data: materials = [] } = useQuery({
    queryKey: ['materialLines', id],
    queryFn: () => base44.entities.MaterialLineItem.filter({ quote_id: id }),
    onSuccess: (data) => {
      const highlighted = new Set(data.filter(m => m.is_highlighted).map(m => m.id));
      setHighlightedIds(highlighted);
    },
  });

  const { data: services = [] } = useQuery({
    queryKey: ['serviceLines', id],
    queryFn: () => base44.entities.ServiceLineItem.filter({ quote_id: id }),
  });

  const { data: storeCatalog = [] } = useQuery({
    queryKey: ['storeCatalog'],
    queryFn: () => base44.entities.StoreCatalog.list('store_number', 500),
  });

  const { data: vendors = [] } = useQuery({
    queryKey: ['vendors'],
    queryFn: () => base44.entities.Vendor.list('name', 200),
  });

  const quote = quotes[0];

  const { data: leadData = [] } = useQuery({
    queryKey: ['lead', quote?.lead_id],
    queryFn: () => base44.entities.Lead.filter({ id: quote.lead_id }),
    enabled: !!quote?.lead_id,
  });
  const lead = leadData[0];

  const { data: allUsers = [] } = useQuery({
    queryKey: ['allUsers'],
    queryFn: () => base44.entities.User.list(),
    enabled: !!quote?.created_by_id,
  });
  const creatorUser = allUsers.find(u => u.id === quote?.created_by_id);

  const roughListQuery = useQuery({
    queryKey: ['roughMaterialLists', quote?.quote_number],
    queryFn: () => base44.entities.RoughMaterialList.filter({ quote_number: quote.quote_number }),
    enabled: !!quote?.quote_number,
    refetchInterval: pollingForItems ? 5000 : false,
  });
  const roughLists = roughListQuery.data || [];
  const latestRoughList = [...roughLists].sort((a, b) => new Date(b.created_date) - new Date(a.created_date))[0];

  const { data: roughItems = [] } = useQuery({
    queryKey: ['roughMaterialItems', latestRoughList?.id],
    queryFn: () => base44.entities.RoughMaterialItem.filter({ list_id: latestRoughList.id }),
    enabled: !!latestRoughList?.id,
  });

  // Stop polling once items arrive
  useEffect(() => {
    if (roughItems.length > 0 && pollingForItems) {
      setPollingForItems(false);
      toast.success(`${roughItems.length} rough material item${roughItems.length !== 1 ? 's' : ''} loaded and linked to PO`);
    }
  }, [roughItems.length, pollingForItems]);

  // Poll for rough items when generating — covers both list-not-yet-created and items-not-yet-created cases
  useEffect(() => {
    if (!pollingForItems) return;
    if (roughItems.length > 0) return; // already arrived, stop
    const interval = setInterval(() => {
      queryClient.invalidateQueries({ queryKey: ['roughMaterialLists', quote?.quote_number] });
      queryClient.invalidateQueries({ queryKey: ['roughMaterialItems', latestRoughList?.id] });
    }, 4000);
    return () => clearInterval(interval);
  }, [pollingForItems, roughItems.length, latestRoughList?.id, quote?.quote_number]);

  // Real-time subscription: start polling when agent saves a RoughMaterialList for this quote
  useEffect(() => {
    if (!quote?.quote_number) return;
    const unsub = base44.entities.RoughMaterialList.subscribe((event) => {
      if (
        event.type === 'create' &&
        (event.data?.quote_number === quote.quote_number || event.data?.quote_id === quote.id)
      ) {
        queryClient.invalidateQueries({ queryKey: ['roughMaterialLists', quote.quote_number] });
        setPollingForItems(true);
      }
    });
    return unsub;
  }, [quote?.quote_number, quote?.id]);

  const handleGenerateRoughMaterials = async () => {
    if (!quote?.quote_number) return;
    setGeneratingRough(true);
    try {
      await base44.functions.invoke('generateRoughMaterialsOnP1', { quote_id: quote.id });
      toast.success('Rough materials generation started — this may take a moment');
      // Start polling for the list to appear
      setPollingForItems(true);
      const interval = setInterval(() => {
        queryClient.invalidateQueries({ queryKey: ['roughMaterialLists', quote.quote_number] });
        queryClient.invalidateQueries({ queryKey: ['roughMaterialItems', latestRoughList?.id] });
      }, 4000);
      setTimeout(() => clearInterval(interval), 120000); // stop after 2 min
    } catch {
      toast.error('Failed to trigger rough materials generation');
    } finally {
      setGeneratingRough(false);
    }
  };

  const validMaterials = materials.filter(m => m.material);
  const validServices = services.filter(s => s.line_item_name);

  // Separate materials into already sent and not yet sent
  const alreadySentMaterials = useMemo(() => 
    validMaterials.filter(m => m.po_sent_date),
    [validMaterials]
  );
  const notSentMaterials = useMemo(() => 
    validMaterials.filter(m => !m.po_sent_date),
    [validMaterials]
  );

  // Transient per-material edits applied ONLY to the outgoing PO; never written back to the order.
  useEffect(() => {
    setSendOverrides(prev => {
      const next = {};
      for (const m of notSentMaterials) {
        next[m.id] = prev[m.id] || {
          material: m.material,
          sku: m.sku || '',
          store: m.store || '',
          quantity: m.quantity ?? 1,
          unit_price: m.unit_price ?? 0,
          description: m.description || '',
        };
      }
      return next;
    });
  }, [notSentMaterials]);

  const setOverrideField = (id, field, value) => {
    setSendOverrides(prev => ({ ...prev, [id]: { ...(prev[id] || {}), [field]: value } }));
  };

  const handleMarkNotSent = async (materialId) => {
    try {
      await base44.entities.MaterialLineItem.update(materialId, {
        po_sent_date: null,
        po_sent_to: null,
      });
      queryClient.invalidateQueries({ queryKey: ['materialLines', id] });
      toast.success('Material marked as not sent');
    } catch {
      toast.error('Failed to update material');
    }
  };

  const toggleHighlight = async (materialId) => {
    const isHighlighted = highlightedIds.has(materialId);
    try {
      await base44.entities.MaterialLineItem.update(materialId, {
        is_highlighted: !isHighlighted,
      });
      setHighlightedIds(prev => {
        const updated = new Set(prev);
        isHighlighted ? updated.delete(materialId) : updated.add(materialId);
        return updated;
      });
      toast.success(isHighlighted ? 'Highlight removed' : 'Material highlighted');
    } catch {
      toast.error('Failed to update highlight');
    }
  };

  const handleSendMessage = async () => {
    if (!messageSubject.trim() || !messageBody.trim()) {
      toast.error('Please fill in subject and message');
      return;
    }
    setSending(true);
    try {
      await base44.entities.Notification.create({
        user_email: quote.created_by,
        quote_id: id,
        quote_number: quote.quote_number,
        type: 'po_message',
        message: `${messageSubject}: ${messageBody}`,
        read: false,
      });
      toast.success(`Message sent to ${quote.created_by}`);
      setShowMessageDialog(false);
      setMessageSubject('');
      setMessageBody('');
    } catch {
      toast.error('Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const handleSendPO = async () => {
    if (!sendToEmail.trim()) {
      toast.error('Please enter recipient email');
      return;
    }
    setSendingPO(true);
    try {
      // Selected materials (or all valid if none selected), with any transient send-panel edits
      // applied. Edits only affect this PO — originals are never mutated by them.
      const baseItems = selectedMaterialIds.size > 0 
        ? validMaterials.filter(m => selectedMaterialIds.has(m.id))
        : validMaterials;
      const itemsToSend = baseItems.map(m => {
        const o = sendOverrides[m.id] || {};
        return {
          ...m,
          material: o.material ?? m.material,
          sku: o.sku ?? m.sku,
          store: o.store ?? m.store,
          quantity: parseFloat(o.quantity) ?? m.quantity ?? 1,
          qty_unit: o.qty_unit ?? m.qty_unit ?? 'Each',
          unit_price: parseFloat(o.unit_price) ?? m.unit_price ?? 0,
          description: o.description ?? m.description,
        };
      });
      
      if (itemsToSend.length === 0) {
        toast.error('No materials selected to send');
        setSendingPO(false);
        return;
      }

      const totalAmount = itemsToSend.reduce((sum, m) => sum + ((m.unit_price || 0) * (m.quantity || 1)), 0);
      
      const poStoreInfo = targetStoreNumber
        ? storeCatalog.find(s => s.store_number === targetStoreNumber)
        : null;

      const poHtml = generateFinishedPOHtml(quote, itemsToSend, poStoreInfo, deliveryType, lead?.lead_number, creatorUser?.full_name);

      const messageBlock = sendMessage.trim() ? `<p style="background:#f8f9fa;border-left:3px solid #F26522;padding:10px 14px;margin:16px 0;font-style:italic;color:#444">${sendMessage.trim()}</p>` : '';
      const body = `
        <p>Dear Vendor,</p>
        <p>Please find the attached Purchase Order for quote <strong>${quote.quote_number}</strong>.</p>
        ${messageBlock}
        <p><strong>Customer:</strong> ${quote.customer_name}<br/>
        ${poStoreInfo ? `<strong>PO Store:</strong> #${poStoreInfo.store_number} — ${poStoreInfo.store_name}<br/>` : ''}
        <strong>Total Amount:</strong> $${totalAmount.toFixed(2)}<br/>
        <strong>Items:</strong> ${itemsToSend.length}</p>
        <p>Best regards,<br/>Tri Coast Renovations</p>
      `;
      
      const ccList = sendCcEmails.filter(e => e.trim());
      const poSubject = `Purchase Order ${quote.quote_number} - ${quote.customer_name}`;
      const allRecipients = [sendToEmail.trim(), ...ccList].filter(Boolean);
      await base44.functions.invoke('sendPOEmail', {
        to: allRecipients,
        subject: poSubject,
        body,
        po_html: poHtml,
        po_filename: `PO-${quote.quote_number}.html`,
        reply_to: user?.email,
        from_name: user?.full_name,
        quote_id: id,
        quote_number: quote.quote_number,
        customer_name: quote.customer_name,
      });

      // Mark selected materials as sent
      const now = new Date().toISOString();
      await Promise.all(itemsToSend.map(m => 
        base44.entities.MaterialLineItem.update(m.id, { 
          po_sent_date: now,
          po_sent_to: sendToEmail
        })
      ));

      // Log to EmailLog
      await base44.entities.EmailLog.create({
        type: 'purchase_order',
        quote_id: id,
        quote_number: quote.quote_number,
        customer_name: quote.customer_name,
        recipients: allRecipients.join(', '),
        subject: poSubject,
        sent_by_email: user?.email || 'system',
        status: 'success',
        details: `${itemsToSend.length} material(s) — Total: $${totalAmount.toFixed(2)}`,
      });

      toast.success(`PO sent to ${allRecipients.join(', ')}`);
      setShowSendDialog(false);
      setSelectedVendorId('');
      setSendToEmail('');
      setSendCcEmails([]);
      setSelectedMaterialIds(new Set());
      setSendMessage('');
    } catch (error) {
      toast.error('Failed to send PO');
    } finally {
      setSendingPO(false);
    }
  };

  const handleVendorSelect = (vendorId) => {
    setSelectedVendorId(vendorId);
    const vendor = vendors.find(v => v.id === vendorId);
    if (vendor?.email) {
      setSendToEmail(vendor.email);
    }
  };

  const handlePrint = () => {
    const content = printRef.current;
    if (!content) return;
    const typeLabel = poType === 'finished' ? 'Finished Materials PO' : 'Rough Materials PO';
    const printWindow = window.open('', '_blank');
    printWindow.document.write(`
      <html>
        <head>
          <title>${typeLabel} - ${quote?.quote_number || ''}</title>
          <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body { font-family: 'Inter', -apple-system, sans-serif; color: #1a1a2e; padding: 24px; font-size: 11px; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 24px; table-layout: fixed; word-wrap: break-word; }
            th { background: #1B2A4A; color: white; text-align: left; padding: 8px 10px; font-size: 10px; font-weight: 600; }
            td { padding: 8px 10px; border-bottom: 1px solid #eee; font-size: 11px; overflow: hidden; text-overflow: ellipsis; }
            tr:nth-child(even) { background: #f8f9fa; }
            .category-header { background: #f0f0f0; font-weight: 700; }
            .category-header td { color: #1B2A4A; padding: 6px 10px; font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px; }
            .total-row td { font-weight: 700; background: #1B2A4A; color: white; }
            tfoot td { font-weight: 700; background: #1B2A4A; color: white; }
            button, .no-print { display: none !important; }
            .print-cost, .print-cost-col { width: 90px !important; }
            @page { size: landscape; margin: 10mm; }
            @media print { body { padding: 0; } }
          </style>
        </head>
        <body>${content.innerHTML}</body>
      </html>
    `);
    printWindow.document.close();
    setTimeout(() => printWindow.print(), 250);
  };

  if (!quote) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  // ─── PO Type Selection Screen ────────────────────────────────────────────
  if (!poType) {
    return (
      <div>
        <div className="flex items-center gap-3 mb-8">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/10">
              <Package className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h1 className="text-xl font-bold">Purchase Order</h1>
              <p className="text-sm text-muted-foreground">{quote.quote_number} — {quote.customer_name}</p>
            </div>
          </div>
        </div>

        <MaterialOrderActivitySummary materials={materials} quote={quote} />

        <div className="max-w-xl mx-auto mt-12">
          <p className="text-center text-muted-foreground mb-8 text-sm">Select the type of purchase order to generate:</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {PO_TYPES.map(pt => (
              <button
                key={pt.key}
                onClick={() => setPoType(pt.key)}
                className="p-6 rounded-xl border-2 border-border hover:border-primary hover:bg-primary/5 transition-all text-left group"
              >
                <div className="p-3 rounded-lg bg-muted inline-block mb-4 group-hover:bg-primary/10 transition-colors">
                  <pt.icon className="w-6 h-6 text-muted-foreground group-hover:text-primary transition-colors" />
                </div>
                <h3 className="font-semibold text-sm mb-1">{pt.label}</h3>
                <p className="text-xs text-muted-foreground">{pt.description}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ─── Shared Header ───────────────────────────────────────────────────────
  const poLabel = poType === 'finished' ? 'Finished Materials PO' : 'Rough Materials PO';

  const PrintHeader = () => {
    const poStore = storeCatalog.find(s => s.store_number === targetStoreNumber);
    return (
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px', borderBottom: '3px solid #F26522', paddingBottom: '16px' }}>
        <div>
          <h1 style={{ fontSize: '22px', fontWeight: '800', color: '#1B2A4A' }}>
            <span style={{ color: '#F26522' }}>Tri Coast</span> Renovations
          </h1>
          <p style={{ fontSize: '11px', color: '#555', marginTop: '2px' }}>4 Abacus Rd, Brampton, Ontario L6T 5J6, CA</p>
          <p style={{ fontSize: '11px', color: '#555' }}>+1 (888) 510-7366</p>
          <p style={{ fontSize: '11px', color: '#888', marginTop: '4px' }}>{poLabel}</p>
          <p style={{ fontSize: '11px', fontWeight: '700', color: deliveryType === 'Pickup' ? '#1B2A4A' : '#F26522', marginTop: '4px' }}>
            {deliveryType === 'Pickup' ? '📦 Pickup' : '🚚 Delivery'}
          </p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <p style={{ fontSize: '12px', fontWeight: '600' }}>{quote.quote_number}</p>
          {lead?.lead_number && <p style={{ fontSize: '11px', color: '#888' }}>Lead #: {lead.lead_number}</p>}
          <p style={{ fontSize: '11px', color: '#666' }}>{quote.customer_name}</p>
          {quote.customer_address && <p style={{ fontSize: '11px', color: '#666' }}>{quote.customer_address}</p>}
          <p style={{ fontSize: '11px', color: '#888' }}>{quote.quote_date ? format(new Date(quote.quote_date), 'MMM d, yyyy') : ''}</p>
          {creatorUser?.full_name && <p style={{ fontSize: '11px', color: '#666' }}>Created by: {creatorUser.full_name}</p>}
          {poStore && <p style={{ fontSize: '11px', color: '#F26522', fontWeight: '600', marginTop: '4px' }}>PO Store: #{poStore.store_number} — {poStore.store_name}{poStore.district ? ` (${poStore.district})` : ''}</p>}
        </div>
      </div>
    );
  };

  return (
    <div>
      {/* Top Bar */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/10">
              <Package className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h1 className="text-xl font-bold">{poLabel}</h1>
              <p className="text-sm text-muted-foreground">{quote.quote_number} — {quote.customer_name}</p>
            </div>
          </div>
        </div>
        <div className="flex gap-2 flex-wrap items-center">
        <Button variant="outline" onClick={() => setPoType(null)}>Change Type</Button>
          <Button variant="outline" onClick={() => setShowSendDialog(true)} className="gap-2">
            <Send className="w-4 h-4" /> Send to Vendor
          </Button>
          {quote.created_by && (
            <Button variant="outline" onClick={() => setShowMessageDialog(true)} className="gap-2">
              <MessageSquare className="w-4 h-4" /> Message Creator
            </Button>
          )}
          <Button onClick={handlePrint} className="gap-2">
            <Printer className="w-4 h-4" /> Print / PDF
          </Button>
        </div>
      </div>

      {/* ─── Target Store Selector + Delivery Type ─────────────────────── */}
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <Store className="w-4 h-4 text-muted-foreground shrink-0" />
        <label className="text-sm font-medium whitespace-nowrap">PO Store #</label>
        <Select value={targetStoreNumber} onValueChange={setTargetStoreNumber}>
          <SelectTrigger className="h-9 text-sm w-72">
            <SelectValue placeholder="Select store to route PO to..." />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={null}>— No store selected —</SelectItem>
            {storeCatalog.map(s => (
              <SelectItem key={s.store_number} value={s.store_number}>
                #{s.store_number} — {s.store_name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-1 ml-2 border rounded-lg overflow-hidden">
          <button
            onClick={() => setDeliveryType('Pickup')}
            className={`px-3 py-1.5 text-xs font-medium transition-colors ${deliveryType === 'Pickup' ? 'bg-secondary text-secondary-foreground' : 'bg-background text-muted-foreground hover:bg-muted'}`}
          >
            📦 Pickup
          </button>
          <button
            onClick={() => setDeliveryType('Delivery')}
            className={`px-3 py-1.5 text-xs font-medium transition-colors ${deliveryType === 'Delivery' ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground hover:bg-muted'}`}
          >
            🚚 Delivery
          </button>
        </div>
      </div>

      {/* ─── Finished Materials PO ─────────────────────────────────────── */}
      {poType === 'finished' && (
        <>
        <Card className="p-8" ref={printRef}>
          <PrintHeader />
          {validMaterials.length === 0 ? (
            <p className="text-center text-muted-foreground py-12">No materials on this quote</p>
          ) : (
            <>
              {/* Already Sent Materials */}
              {alreadySentMaterials.length > 0 && (
                <>
                  <h3 style={{ fontSize: '14px', fontWeight: '700', color: '#1B2A4A', marginTop: '24px', marginBottom: '12px' }}>Already Sent ({alreadySentMaterials.length})</h3>
                  <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '16px', opacity: 0.7 }}>
                    <thead>
                      <tr>
                        <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Material</th>
                        <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>SKU</th>
                        <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Store</th>
                        <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Description</th>
                        <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'center', padding: '8px 12px', fontSize: '11px' }}>Qty</th>
                        <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'right', padding: '8px 12px', fontSize: '11px' }}>Unit Price</th>
                        <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Sent To</th>
                        {isPurchasing && <th className="no-print" style={{ background: '#1B2A4A', color: 'white', padding: '8px 12px', fontSize: '11px' }}></th>}
                      </tr>
                    </thead>
                    <tbody>
                      {alreadySentMaterials.map((m, i) => (
                        <tr key={i} style={{ background: i % 2 === 0 ? '#f0f0f0' : '#e8e8e8' }}>
                          <td style={{ padding: '8px 12px', fontSize: '12px', borderBottom: '1px solid #eee', fontWeight: '500' }}>{m.material}</td>
                          <td style={{ padding: '8px 12px', fontSize: '11px', borderBottom: '1px solid #eee', fontFamily: 'monospace', color: '#555' }}>{m.sku || '—'}</td>
                          <td style={{ padding: '8px 12px', fontSize: '11px', borderBottom: '1px solid #eee', color: '#555' }}>{m.store || '—'}</td>
                          <td style={{ padding: '8px 12px', fontSize: '11px', color: '#666', borderBottom: '1px solid #eee' }}>{m.description}</td>
                          <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'center', borderBottom: '1px solid #eee' }}>{m.quantity}</td>
                          <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'right', borderBottom: '1px solid #eee', fontWeight: '600' }}>{formatCurrency(m.unit_price)}</td>
                          <td style={{ padding: '8px 12px', fontSize: '11px', borderBottom: '1px solid #eee', color: '#666' }}>{m.po_sent_to || '—'}</td>
                          {isPurchasing && (
                            <td className="no-print" style={{ padding: '4px 8px', borderBottom: '1px solid #eee' }}>
                              <button
                                onClick={() => handleMarkNotSent(m.id)}
                                style={{ fontSize: '11px', color: '#dc2626', background: '#fee2e2', border: '1px solid #fca5a5', borderRadius: '4px', padding: '2px 8px', cursor: 'pointer', whiteSpace: 'nowrap' }}
                                title="Mark as not sent"
                              >
                                Undo Sent
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}

              {/* Not Yet Sent Materials */}
              {notSentMaterials.length > 0 && (
                <>
                  {alreadySentMaterials.length > 0 && (
                    <h3 style={{ fontSize: '14px', fontWeight: '700', color: '#1B2A4A', marginTop: '24px', marginBottom: '12px' }}>Not Yet Sent ({notSentMaterials.length})</h3>
                  )}
                  <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '16px' }}>
                    <thead>
                      <tr>
                        <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Material</th>
                        <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>SKU</th>
                        <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Store</th>
                        <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Description</th>
                        <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'center', padding: '8px 12px', fontSize: '11px' }}>Qty</th>
                        <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'right', padding: '8px 12px', fontSize: '11px' }}>Unit Price</th>
                      </tr>
                    </thead>
                    <tbody>
                      {notSentMaterials.map((m, i) => (
                        <tr key={i} style={{ background: highlightedIds.has(m.id) ? '#fef08a' : (i % 2 === 0 ? 'white' : '#f8f9fa'), borderLeft: highlightedIds.has(m.id) ? '4px solid #eab308' : 'none' }}>
                          <td style={{ padding: '8px 12px', fontSize: '12px', borderBottom: '1px solid #eee', fontWeight: '500' }}>{m.material}</td>
                          <td style={{ padding: '8px 12px', fontSize: '11px', borderBottom: '1px solid #eee', fontFamily: 'monospace', color: '#555' }}>{m.sku || '—'}</td>
                          <td style={{ padding: '8px 12px', fontSize: '11px', borderBottom: '1px solid #eee', color: '#555' }}>{m.store || '—'}</td>
                          <td style={{ padding: '8px 12px', fontSize: '11px', color: '#666', borderBottom: '1px solid #eee' }}>{m.description}</td>
                          <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'center', borderBottom: '1px solid #eee' }}>{m.quantity}</td>
                          <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'right', borderBottom: '1px solid #eee', fontWeight: '600' }}>{formatCurrency(m.unit_price)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colSpan={5} style={{ padding: '10px 12px', fontWeight: '700', background: '#1B2A4A', color: 'white', fontSize: '12px' }}>Total</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: '700', background: '#1B2A4A', color: 'white', fontSize: '12px' }}>
                          {formatCurrency(notSentMaterials.reduce((s, m) => s + ((m.unit_price || 0) * (m.quantity || 1)), 0))}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </>
              )}
            </>
          )}
          </Card>

          {notSentMaterials.length > 0 && (
          <Card className="p-4 mt-4">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-sm font-semibold">Select Materials to Send</h4>
              {selectedMaterialIds.size > 0 && (
                <p className="text-xs text-muted-foreground">{selectedMaterialIds.size} selected</p>
              )}
            </div>
            <div className="space-y-2">
              {notSentMaterials.map(m => (
                <SendMaterialRow
                  key={m.id}
                  material={m}
                  selected={selectedMaterialIds.has(m.id)}
                  highlighted={highlightedIds.has(m.id)}
                  overrides={sendOverrides}
                  onToggle={() => {
                    setSelectedMaterialIds(prev => {
                      const next = new Set(prev);
                      if (next.has(m.id)) next.delete(m.id);
                      else next.add(m.id);
                      return next;
                    });
                  }}
                  onToggleHighlight={() => toggleHighlight(m.id)}
                  onOverrideChange={(field, value) => setOverrideField(m.id, field, value)}
                  onOnlineStatusChange={(value) => base44.entities.MaterialLineItem.update(m.id, { online_order_status: value })}
                />
              ))}
            </div>
          </Card>
          )}
          </>
          )}

          {/* ─── Vendor POs ────────────────────────────────────────────────── */}
      {poType === 'vendor' && (
        <VendorPOView quote={quote} materials={materials} />
      )}

      {/* ─── Rough Materials PO ────────────────────────────────────────── */}
      {poType === 'rough' && (
        <Card className="p-8" ref={printRef}>
          <PrintHeader />
          {roughItems.length === 0 ? (
            <div className="flex flex-col items-center gap-4 py-12">
              {pollingForItems || latestRoughList ? (
                <>
                  <Loader2 className="w-8 h-8 text-primary animate-spin" />
                  <p className="text-muted-foreground text-sm">Generating rough materials list… this may take a minute.</p>
                  <Button variant="outline" size="sm" className="gap-2" onClick={() => {
                    queryClient.invalidateQueries({ queryKey: ['roughMaterialLists', quote?.quote_number] });
                    queryClient.invalidateQueries({ queryKey: ['roughMaterialItems', latestRoughList?.id] });
                  }}>
                    <RefreshCw className="w-3.5 h-3.5" /> Refresh
                  </Button>
                </>
              ) : (
                <>
                  <p className="text-muted-foreground text-sm">No rough materials generated for this quote yet.</p>
                  <Button onClick={handleGenerateRoughMaterials} disabled={generatingRough} className="gap-2">
                    {generatingRough ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    {generatingRough ? 'Generating…' : 'Generate Rough Materials'}
                  </Button>
                </>
              )}
            </div>
          ) : (
            <>
              {latestRoughList && (
                <p style={{ fontSize: '11px', color: '#888', marginBottom: '16px' }}>
                  Generated: {new Date(latestRoughList.created_date).toLocaleDateString()} · {roughItems.length} items
                </p>
              )}
              <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '24px' }}>
                <thead>
                  <tr>
                    <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Description</th>
                    <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>SKU</th>
                    <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Unit</th>
                    <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'center', padding: '8px 12px', fontSize: '11px' }}>Store Qty</th>
                    <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'center', padding: '8px 12px', fontSize: '11px' }}>Shop Qty</th>
                    <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'right', padding: '8px 12px', fontSize: '11px' }}>Unit Price</th>
                    <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'right', padding: '8px 12px', fontSize: '11px' }}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {roughItems.map((item, i) => {
                    const qty = (item.store_qty || 0) + (item.shop_qty || 0);
                    const total = qty * (item.unit_price || 0);
                    return (
                      <tr key={item.id || i} style={{ background: i % 2 === 0 ? 'white' : '#f8f9fa' }}>
                        <td style={{ padding: '8px 12px', fontSize: '12px', borderBottom: '1px solid #eee', fontWeight: '500' }}>{item.description || '—'}</td>
                        <td style={{ padding: '8px 12px', fontSize: '11px', borderBottom: '1px solid #eee', fontFamily: 'monospace', color: '#555' }}>{item.sku || '—'}</td>
                        <td style={{ padding: '8px 12px', fontSize: '11px', borderBottom: '1px solid #eee', color: '#555' }}>{item.unit || '—'}</td>
                        <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'center', borderBottom: '1px solid #eee' }}>{item.store_qty || 0}</td>
                        <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'center', borderBottom: '1px solid #eee' }}>{item.shop_qty || 0}</td>
                        <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'right', borderBottom: '1px solid #eee' }}>{item.unit_price ? formatCurrency(item.unit_price) : '—'}</td>
                        <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'right', borderBottom: '1px solid #eee', fontWeight: '600' }}>{item.unit_price ? formatCurrency(total) : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={6} style={{ padding: '10px 12px', fontWeight: '700', background: '#1B2A4A', color: 'white', fontSize: '12px' }}>Grand Total</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: '700', background: '#1B2A4A', color: 'white', fontSize: '12px' }}>
                      {formatCurrency(roughItems.reduce((sum, item) => {
                        const qty = (item.store_qty || 0) + (item.shop_qty || 0);
                        return sum + qty * (item.unit_price || 0);
                      }, 0))}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </>
          )}
        </Card>
      )}

      {/* Change History */}
      {poType && <MaterialOrderHistory quoteId={id} />}

      <Dialog open={showSendDialog} onOpenChange={setShowSendDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Send Purchase Order to Vendor</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <PreviouslySentPOs quoteId={id} />
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Select Vendor (optional)</Label>
              <Select value={selectedVendorId} onValueChange={handleVendorSelect}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose from existing vendors..." />
                </SelectTrigger>
                <SelectContent>
                  {vendors.length === 0 ? (
                    <SelectItem value="none">No vendors available</SelectItem>
                  ) : (
                    vendors.map(v => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.name} {v.trade ? `(${v.trade})` : ''} {v.email ? `— ${v.email}` : ''}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Or Enter Email</Label>
              <Input
                placeholder="vendor@example.com"
                value={sendToEmail}
                onChange={e => setSendToEmail(e.target.value)}
                type="email"
              />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">CC (optional, comma separated)</Label>
              <Input
                placeholder="cc1@example.com, cc2@example.com"
                value={sendCcEmails.join(', ')}
                onChange={e => setSendCcEmails(e.target.value.split(',').map(s => s.trim()))}
                type="email"
              />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Message (optional)</Label>
              <Textarea
                placeholder="Add a message to include with the PO email..."
                value={sendMessage}
                onChange={e => setSendMessage(e.target.value)}
                className="min-h-[80px] resize-none text-sm"
              />
            </div>
            <div className="bg-muted/50 p-3 rounded-lg">
              <p className="text-xs text-muted-foreground mb-1">PO Details:</p>
              <p className="text-sm font-medium">{quote.quote_number} — {quote.customer_name}</p>
              <p className="text-xs text-muted-foreground">Finished Materials PO</p>
              <p className="text-sm font-semibold mt-1">
                Total: {formatCurrency(
                  (selectedMaterialIds.size > 0
                    ? notSentMaterials.filter(m => selectedMaterialIds.has(m.id))
                    : notSentMaterials
                  ).reduce((sum, m) => {
                    const o = sendOverrides[m.id] || {};
                    const qty = parseFloat(o.quantity) ?? m.quantity ?? 1;
                    const price = parseFloat(o.unit_price) ?? m.unit_price ?? 0;
                    return sum + price * qty;
                  }, 0)
                )}
              </p>
              {selectedMaterialIds.size > 0 ? (
                <p className="text-xs text-primary mt-1">{selectedMaterialIds.size} materials selected</p>
              ) : (
                <p className="text-xs text-muted-foreground mt-1">All {notSentMaterials.length} unsent materials will be sent</p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowSendDialog(false)}>Cancel</Button>
            <Button onClick={handleSendPO} disabled={sendingPO || !sendToEmail.trim()} className="gap-2">
              {sendingPO ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {sendingPO ? 'Sending...' : 'Send PO'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showMessageDialog} onOpenChange={setShowMessageDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Message PO Creator</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">To</Label>
              <Input value={quote?.created_by || ''} readOnly className="bg-muted/50 text-sm" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Subject</Label>
              <Input
                placeholder="Subject"
                value={messageSubject}
                onChange={e => setMessageSubject(e.target.value)}
              />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Message</Label>
              <Textarea
                placeholder="Write your message..."
                value={messageBody}
                onChange={e => setMessageBody(e.target.value)}
                rows={5}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowMessageDialog(false)}>Cancel</Button>
            <Button onClick={handleSendMessage} disabled={sending} className="gap-2">
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageSquare className="w-4 h-4" />}
              {sending ? 'Sending...' : 'Send'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}