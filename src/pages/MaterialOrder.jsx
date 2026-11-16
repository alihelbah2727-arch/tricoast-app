import React, { useRef, useState, useMemo, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/AuthContext';
import { base44 } from '@/api/base44Client';
import { fetchAllVendors } from '@/lib/vendorList';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ArrowLeft, Printer, Package, Wrench, Hammer, MessageSquare, Loader2, Store, Send, RefreshCw, Sparkles } from 'lucide-react';
import { generateFinishedPOHtml } from '@/lib/poHtmlUtils';
import { getPOBrandHeaderHtml } from '@/lib/poBrands';
import { formatCurrency } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import { toast } from 'sonner';
import VendorPOView from '@/components/materialorders/VendorPOView';
import MaterialOrderHistory from '@/components/materialorders/MaterialOrderHistory';
import MaterialOrderActivitySummary from '@/components/materialorders/MaterialOrderActivitySummary';
import SendMaterialRow from '@/components/materialorders/SendMaterialRow';
import BulkSourceBar from '@/components/materialorders/BulkSourceBar';
import ETAChangeDialog from '@/components/materialorders/ETAChangeDialog';
import SentOnlineEtaCard from '@/components/materialorders/SentOnlineEtaCard';
import useMaterialSourceUpdates from '@/components/materialorders/useMaterialSourceUpdates';
import SendRoughMaterialRow from '@/components/quote/SendRoughMaterialRow';
import PreviouslySentPOs from '@/components/materialorders/PreviouslySentPOs';
import SendPODialog from '@/components/materialorders/SendPODialog';
import MaterialOrderEditTab from '@/components/materialorders/MaterialOrderEditTab';
import AfsChangesSection from '@/components/materialorders/AfsChangesSection';
import AfsInlineChangeDetail, { AfsChangeToggle } from '@/components/materialorders/AfsInlineChangeDetail';
import { useAfsChanges } from '@/lib/useAfsChanges';
import { buildAfsChangeMap, summarizeAfsChanges } from '@/lib/afsInlineChanges';
import MaterialOriginTag from '@/components/materialorders/MaterialOriginTag';
import AfsMaterialOverview from '@/components/materialorders/AfsMaterialOverview';
import CombinedPOView from '@/components/materialorders/CombinedPOView';
import { combinedPOTotal } from '@/lib/combinedPOHtml';
import useCombinedPO from '@/components/materialorders/useCombinedPO';

// Purchasing-only: HD Quotes + Finished + Rough on one screen, one combined PO.
const COMBINED_PO_TYPE = { key: 'combined', label: 'Combined PO', icon: Package, description: 'HD quotes, finished & rough materials together — review and send one PO' };

const PO_TYPES = [
  { key: 'finished', label: 'Finished Materials PO', icon: Hammer, description: 'Material allowances & products from the quote' },
  { key: 'rough', label: 'Rough Materials PO', icon: Wrench, description: 'Plumbing, electrical & labour cost breakdown by service' },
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
  const [sendingPO, setSendingPO] = useState(false);
  const [selectedMaterialIds, setSelectedMaterialIds] = useState(new Set());
  const [sendOverrides, setSendOverrides] = useState({});
  const [selectedRoughIds, setSelectedRoughIds] = useState(new Set());
  const [highlightedRoughIds, setHighlightedRoughIds] = useState(new Set());
  const [roughSendOverrides, setRoughSendOverrides] = useState({});
  const [showRoughSendDialog, setShowRoughSendDialog] = useState(false);
  const [sendingRoughPO, setSendingRoughPO] = useState(false);
  const [roughSendType, setRoughSendType] = useState('store');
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

  // Keep the materials list fresh whenever the Send PO dialog opens so the
  // preview, item-count summary, and sent PO all reflect every current line item.
  useEffect(() => {
    if (showSendDialog) {
      queryClient.invalidateQueries({ queryKey: ['materialLines', id] });
    }
  }, [showSendDialog, id, queryClient]);

  // Line items can be edited in the Quote Builder (or via batch actions) after
  // this query was last fetched. The 3-minute global staleTime would otherwise
  // serve a stale list, so the on-page PO tables and the printed/generated PO
  // would reflect an old state until a manual refresh. Invalidate on mount so
  // the PO always opens with the current line items.
  useEffect(() => {
    queryClient.invalidateQueries({ queryKey: ['materialLines', id] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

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
    queryFn: fetchAllVendors,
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

  // Optional materials (is_optional) are held back from PO generation until
  // converted to required in the Quote Builder — exclude them from the sendable list.
  const validMaterials = materials.filter(m => m.material && !m.is_optional);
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

  // AFS material changes live on the AFS add-on child quote (archived
  // MaterialLineItems + AFS Adjustment ServiceLineItems). Surface the
  // sendable ones (additions & price increases) as selectable, editable rows
  // in the "Select Materials to Send" list so purchasing can edit & send
  // them through the standard PO flow alongside the parent's materials.
  const { rows: afsChangeRows } = useAfsChanges(id);
  const afsSendMaterials = useMemo(() => afsChangeRows
    .filter(r => r.amount > 0 && !r.archiveSent)
    .map(r => ({
      id: `afs:${r.id}`,
      _afs: true,
      _archiveId: r.archiveId,
      material: r.material || '—',
      sku: r.sku || '',
      quantity: r.qty || 1,
      qty_unit: 'Each',
      unit_price: r.qty > 0 ? r.amount / r.qty : (r.newPrice || 0),
      description: r.description || (r.type === 'added' ? 'Added after signing' : 'AFS price adjustment'),
      store: '',
      source: 'AFS',
      _afsType: r.type,
      _afsAddon: r.addonNumber,
    })), [afsChangeRows]);
  const sendableMaterials = useMemo(() => [...notSentMaterials, ...afsSendMaterials], [notSentMaterials, afsSendMaterials]);

  // AFS changes attached to the original material lines of the final PO list.
  // Each entry is keyed by the parent material id and carries only the fields
  // that actually changed, so purchasing sees the change in context.
  const afsChangeMap = useMemo(
    () => buildAfsChangeMap(afsChangeRows, validMaterials),
    [afsChangeRows, validMaterials]
  );
  const [expandedAfsIds, setExpandedAfsIds] = useState(new Set());
  const toggleAfsChange = (materialId) => {
    setExpandedAfsIds(prev => {
      const next = new Set(prev);
      next.has(materialId) ? next.delete(materialId) : next.add(materialId);
      return next;
    });
  };

  // Transient per-material edits applied ONLY to the outgoing PO; never written back to the order.
  useEffect(() => {
    setSendOverrides(prev => {
      const next = {};
      for (const m of sendableMaterials) {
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
  }, [sendableMaterials]);

  const setOverrideField = (id, field, value) => {
    setSendOverrides(prev => ({ ...prev, [id]: { ...(prev[id] || {}), [field]: value } }));
  };

  // Purchasing: set Stock / Online source + Online fields (per row or bulk on selected rows).
  const sourceUpdates = useMaterialSourceUpdates(id, [...sendableMaterials, ...alreadySentMaterials]);
  const selectedRealIds = [...selectedMaterialIds].filter(mid => !String(mid).startsWith('afs:'));

  // ─── Rough Materials selection & PO sending ──────────────────────────────
  useEffect(() => {
    if (roughItems.length > 0) {
      setHighlightedRoughIds(new Set(roughItems.filter(i => i.is_highlighted).map(i => i.id)));
    }
  }, [roughItems]);

  useEffect(() => {
    setRoughSendOverrides(prev => {
      const next = {};
      for (const item of roughItems) {
        next[item.id] = prev[item.id] || {
          description: item.description || '',
          sku: item.sku || '',
          store_qty: item.store_qty ?? 0,
          shop_qty: item.shop_qty ?? 0,
          unit_price: item.unit_price ?? 0,
          colour: item.colour || '',
          unit: item.unit || '',
          notes: item.notes || '',
        };
      }
      return next;
    });
  }, [roughItems]);

  const setRoughOverrideField = (id, field, value) => {
    setRoughSendOverrides(prev => ({ ...prev, [id]: { ...(prev[id] || {}), [field]: value } }));
  };

  const toggleRoughHighlight = async (itemId) => {
    const isHighlighted = highlightedRoughIds.has(itemId);
    try {
      await base44.entities.RoughMaterialItem.update(itemId, { is_highlighted: !isHighlighted });
      setHighlightedRoughIds(prev => {
        const updated = new Set(prev);
        isHighlighted ? updated.delete(itemId) : updated.add(itemId);
        return updated;
      });
    } catch {
      toast.error('Failed to update highlight');
    }
  };

  const buildRoughItemsToSend = (type) => {
    const baseItems = selectedRoughIds.size > 0
      ? roughItems.filter(i => selectedRoughIds.has(i.id))
      : roughItems;
    return baseItems.map(item => {
      const o = roughSendOverrides[item.id] || {};
      return {
        ...item,
        description: o.description ?? item.description,
        sku: o.sku ?? item.sku,
        colour: o.colour ?? item.colour,
        unit: o.unit ?? item.unit,
        notes: o.notes ?? item.notes,
        unit_price: parseFloat(o.unit_price) ?? item.unit_price ?? 0,
        store_qty: parseInt(o.store_qty ?? item.store_qty ?? 0) || 0,
        shop_qty: parseInt(o.shop_qty ?? item.shop_qty ?? 0) || 0,
      };
    }).filter(i => (type === 'store' ? i.store_qty : i.shop_qty) > 0);
  };

  const buildRoughPOHtml = (type, storeInfo = null, vendor = null) => {
    const filtered = buildRoughItemsToSend(type);
    const typeLabel = type === 'store' ? 'Store Order' : 'Shop Inventory';
    const totalAmount = filtered.reduce((sum, item) => {
      const qty = type === 'store' ? item.store_qty : item.shop_qty;
      return sum + qty * (item.unit_price || 0);
    }, 0);
    const rows = filtered.map((item, i) => {
      const qty = type === 'store' ? item.store_qty : item.shop_qty;
      return `<tr style="background:${i%2===0?'white':'#f8f9fa'}"><td style="padding:8px 12px;font-size:12px;border-bottom:1px solid #eee;font-weight:500">${item.description || '—'}</td><td style="padding:8px 12px;font-size:11px;border-bottom:1px solid #eee;font-family:monospace;color:#555">${item.sku || '—'}</td><td style="padding:8px 12px;font-size:12px;text-align:center;border-bottom:1px solid #eee">${qty}</td><td style="padding:8px 12px;font-size:11px;border-bottom:1px solid #eee;color:#555">${item.unit || '—'}</td><td style="padding:8px 12px;font-size:11px;border-bottom:1px solid #eee;color:#555">${item.colour || '—'}</td><td style="padding:8px 12px;font-size:11px;color:#666;border-bottom:1px solid #eee">${item.notes || ''}</td><td style="padding:8px 12px;font-size:12px;text-align:right;border-bottom:1px solid #eee">${item.unit_price ? `$${Number(item.unit_price).toFixed(2)}` : '—'}</td><td style="padding:8px 12px;font-size:12px;text-align:right;border-bottom:1px solid #eee;font-weight:600">${item.unit_price ? `$${(qty * item.unit_price).toFixed(2)}` : '—'}</td></tr>`;
    }).join('');
    const storeLine = storeInfo ? `Store #: ${storeInfo.store_number} — ${storeInfo.store_name}${storeInfo.district ? ` (${storeInfo.district})` : ''}` : '';
    const vendorLines = vendor ? `<p style="font-size:11px;color:#444;margin:4px 0 0"><strong>Vendor:</strong> ${vendor.name}</p>${vendor.address?`<p style="font-size:11px;color:#666;margin:1px 0">${vendor.address}</p>`:''}${vendor.contact_person?`<p style="font-size:11px;color:#666;margin:1px 0">Attn: ${vendor.contact_person}</p>`:''}${vendor.phone?`<p style="font-size:11px;color:#666;margin:1px 0">Tel: ${vendor.phone}</p>`:''}${vendor.email?`<p style="font-size:11px;color:#666;margin:1px 0">${vendor.email}</p>`:''}` : (storeLine ? `<p style="font-size:11px;color:#888;margin:4px 0 0">${storeLine}</p>` : '');
    return `<div style="font-family:'Inter',-apple-system,sans-serif;color:#1a1a2e;font-size:12px;margin-bottom:48px"><div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:24px;border-bottom:3px solid #F26522;padding-bottom:16px"><div>${getPOBrandHeaderHtml('TriCoast', { poTypeLabel: 'Rough Materials PO' })}</div><div style="text-align:right"><p style="font-size:12px;font-weight:600;margin:0">${quote?.quote_number || '—'}</p><p style="font-size:11px;color:#666;margin:2px 0">${quote?.customer_name || '—'}</p><p style="font-size:11px;font-weight:600;color:#F26522;margin:2px 0">${typeLabel}</p><p style="font-size:11px;color:#888;margin:2px 0">${format(new Date(),'MMM d, yyyy')}</p>${vendorLines}</div></div><table style="width:100%;border-collapse:collapse;margin-bottom:16px"><thead><tr><th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">Description</th><th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">SKU</th><th style="background:#1B2A4A;color:white;text-align:center;padding:8px 12px;font-size:11px">Qty</th><th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">Unit</th><th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">Colour</th><th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">Notes</th><th style="background:#1B2A4A;color:white;text-align:right;padding:8px 12px;font-size:11px">Unit Price</th><th style="background:#1B2A4A;color:white;text-align:right;padding:8px 12px;font-size:11px">Total</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td colspan="7" style="padding:10px 12px;font-weight:700;background:#1B2A4A;color:white;font-size:12px">Total</td><td style="padding:10px 12px;text-align:right;font-weight:700;background:#1B2A4A;color:white;font-size:12px">$${totalAmount.toFixed(2)}</td></tr></tfoot></table></div>`;
  };

  const handleSendRoughPO = async (toEmail, ccEmails, message, selectedStore, selectedVendor) => {
    if (!toEmail?.trim()) { toast.error('Please enter recipient email'); return; }
    setSendingRoughPO(true);
    try {
      const typeLabel = roughSendType === 'store' ? 'Store Order' : 'Shop Inventory';
      const poHtml = buildRoughPOHtml(roughSendType, selectedStore, selectedVendor);
      const recipients = [toEmail, ...ccEmails.filter(e => e?.trim())];
      const messageBlock = message ? `<p style="background:#f8f9fa;border-left:3px solid #F26522;padding:10px 14px;margin:16px 0;font-style:italic;color:#444">${message}</p>` : '';
      const body = `<p>Please find the Rough Materials Purchase Order (${typeLabel}) for <strong>${quote?.customer_name || 'the customer'}</strong> (Quote: ${quote?.quote_number || '—'}).</p>${messageBlock}<p>Best regards,<br/>Tri Coast Renovations</p>`;
      await base44.functions.invoke('sendPOEmail', {
        to: recipients,
        subject: `Rough Materials PO (${typeLabel}) — ${quote?.quote_number || ''} (${quote?.customer_name || ''})`,
        body,
        po_html: poHtml,
        po_filename: `RoughMaterials-${typeLabel.replace(/\s/g, '')}-${quote?.quote_number || 'order'}.pdf`,
        quote_number: quote?.quote_number,
        customer_name: quote?.customer_name,
      });
      toast.success(`Rough Materials PO sent to ${recipients.join(', ')}`);
      setShowRoughSendDialog(false);
      setSelectedRoughIds(new Set());
    } catch {
      toast.error('Failed to send Rough Materials PO');
    } finally {
      setSendingRoughPO(false);
    }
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

  // Builds the outgoing PO item list (selected materials, or all not-yet-sent if none selected),
  // with any transient send-panel edits applied. Edits only affect this PO — originals are never mutated.
  // Builds the outgoing PO item list (selected materials, or all not-yet-sent if none selected),
  // with any transient send-panel edits applied. Accepts an explicit not-yet-sent list so the
  // send handler can pass freshly-fetched materials (avoids sending a stale list when materials
  // were edited since the page loaded).
  const buildItemsToSend = (notSentSource) => {
    const notSent = notSentSource || sendableMaterials;
    const baseItems = selectedMaterialIds.size > 0
      ? notSent.filter(m => selectedMaterialIds.has(m.id))
      : notSent;
    return baseItems.map(m => {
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
  };

  const combinedPO = useCombinedPO({
    id, quote, lead, creatorUser, user, queryClient, storeCatalog, targetStoreNumber, deliveryType,
    roughItems, selectedRoughIds, roughSendOverrides, setSelectedRoughIds,
    buildItemsToSend, afsSendMaterials, setSelectedMaterialIds,
  });

  // --- Send PO (uses the same SendPODialog as standalone PO sends) ---
  const handleSendPO = async (primary, ccEmails, message, selectedStore, selectedVendor, customerAddress, brand) => {
    if (!primary || !primary.trim()) {
      toast.error('Please enter recipient email');
      return;
    }
    setSendingPO(true);
    try {
      // Force a fresh fetch of this quote's materials so the sent PO reflects
      // every current line item — not a stale cache from when the page loaded.
      const freshAll = await queryClient.fetchQuery({
        queryKey: ['materialLines', id],
        queryFn: () => base44.entities.MaterialLineItem.filter({ quote_id: id }),
        staleTime: 0,
      });
      const freshNotSent = (freshAll || []).filter(m => m.material && !m.po_sent_date);
      // Merge in the AFS change rows (they live on the add-on quote, so the
      // parent-materials refetch above won't include them).
      const combined = [...freshNotSent, ...afsSendMaterials];
      const itemsToSend = buildItemsToSend(combined);

      if (itemsToSend.length === 0) {
        toast.error('No materials to send');
        setSendingPO(false);
        return;
      }

      const totalAmount = itemsToSend.reduce((sum, m) => sum + ((m.unit_price || 0) * (m.quantity || 1)), 0);

      const poStoreInfo = selectedStore || (targetStoreNumber ? storeCatalog.find(s => s.store_number === targetStoreNumber) : null);

      const vendorInfo = selectedVendor ? { name: selectedVendor.name, address: selectedVendor.address, contact_person: selectedVendor.contact_person, phone: selectedVendor.phone } : null;
      const quoteForPo = customerAddress != null ? { ...quote, customer_address: customerAddress } : quote;
      const poHtml = generateFinishedPOHtml(quoteForPo, itemsToSend, poStoreInfo, deliveryType, lead?.lead_number, creatorUser?.full_name, vendorInfo, brand || 'TriCoast');

      const messageBlock = message ? `<p style="background:#f8f9fa;border-left:3px solid #F26522;padding:10px 14px;margin:16px 0;font-style:italic;color:#444">${message}</p>` : '';
      const storeLine = poStoreInfo ? `<strong>PO Store:</strong> #${poStoreInfo.store_number} — ${poStoreInfo.store_name}<br/>` : '';
      const body = `
        <p>Dear Vendor,</p>
        <p>Please find the attached Purchase Order for quote <strong>${quote.quote_number}</strong>.</p>
        ${messageBlock}
        <p><strong>Customer:</strong> ${quote.customer_name}<br/>
        ${storeLine}
        <strong>Total Amount:</strong> $${totalAmount.toFixed(2)}<br/>
        <strong>Items:</strong> ${itemsToSend.length}</p>
        <p>Best regards,<br/>${brand === 'Cerastone' ? 'Cera Stone' : 'Tri Coast Renovations'}</p>
      `;

      const ccList = (ccEmails || []).filter(e => e && e.trim());
      const poSubject = `Purchase Order ${quote.quote_number} - ${quote.customer_name}`;
      const allRecipients = [primary.trim(), ...ccList].filter(Boolean);
      // The PO waits out its undo window: the backend marks the lines as sent when
      // the email genuinely leaves (AFS change rows target the archived line item on
      // the add-on quote, parent rows their own record), and the queue writes the
      // delivery-log row — an undo leaves all of it untouched.
      const res = await base44.functions.invoke('sendPOEmail', {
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
        brand: brand || 'TriCoast',
        post_send: {
          material_ids: itemsToSend.map(m => (m._afs ? m._archiveId : m.id)).filter(Boolean),
          recipient: primary.trim(),
        },
      });
      queryClient.invalidateQueries({ queryKey: ['afs-detail-for-material-order'] });

      toast.success(res?.data?.queued
        ? `PO queued for ${allRecipients.join(', ')} — ${res.data.delay_seconds ?? 45}s to undo`
        : `PO sent to ${allRecipients.join(', ')}`);
      setShowSendDialog(false);
      setSelectedMaterialIds(new Set());
    } catch (error) {
      toast.error('Failed to send PO');
    } finally {
      setSendingPO(false);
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

  // PO details summary for the SendPODialog
  const sendPoItems = selectedMaterialIds.size > 0 ? sendableMaterials.filter(m => selectedMaterialIds.has(m.id)) : sendableMaterials;
  const sendPoTotal = sendPoItems.reduce((sum, m) => {
    const o = sendOverrides[m.id] || {};
    const qty = parseFloat(o.quantity) ?? m.quantity ?? 1;
    const price = parseFloat(o.unit_price) ?? m.unit_price ?? 0;
    return sum + price * qty;
  }, 0);

  // ─── PO Type Selection Screen ────────────────────────────────────────────
  if (!poType) {
    return (
      <div>
        <div className="flex items-center gap-3 mb-8">
          <Button variant="outline" size="icon" onClick={() => navigate(-1)} title="Back">
            <ArrowLeft className="w-4 h-4" />
          </Button>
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
            {(isPurchasing ? [COMBINED_PO_TYPE, ...PO_TYPES] : PO_TYPES).map(pt => (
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
  const poLabel = poType === 'combined' ? 'Combined PO' : poType === 'finished' ? 'Finished Materials PO' : poType === 'vendor' ? 'Vendor POs' : poType === 'edit' ? 'HD Quotes' : 'Rough Materials PO';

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
          {quote.sales_rep_name && <p style={{ fontSize: '11px', color: '#666' }}>Consultant: {quote.sales_rep_name}</p>}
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
          <Button variant="outline" size="icon" onClick={() => navigate(-1)} title="Back">
            <ArrowLeft className="w-4 h-4" />
          </Button>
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
          {poType !== 'edit' && poType !== 'combined' && (
            <Button variant="outline" onClick={() => setShowSendDialog(true)} className="gap-2">
              <Send className="w-4 h-4" /> Send to Vendor
            </Button>
          )}
          {quote.created_by && (
            <Button variant="outline" onClick={() => setShowMessageDialog(true)} className="gap-2">
              <MessageSquare className="w-4 h-4" /> Message Creator
            </Button>
          )}
          {poType !== 'edit' && poType !== 'combined' && (
            <Button onClick={handlePrint} className="gap-2">
              <Printer className="w-4 h-4" /> Print / PDF
            </Button>
          )}
        </div>
      </div>

      {/* ─── Target Store Selector + Delivery Type ─────────────────────── */}
      {poType !== 'edit' && (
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
      )}

      {/* ─── AFS Changes (add-on adjustments for this job) ─────────────── */}
      {poType !== 'edit' && quote?.id && (
        <AfsChangesSection
          quoteId={quote.id}
          onSendAfsPO={(rows) => {
            // AFS material changes are sent through the existing PO (no separate
            // AFS PO). Select the AFS change rows in the main sendable list and
            // open the standard "Send to Vendor" dialog, which merges them into
            // the current PO via handleSendPO.
            setSelectedMaterialIds(new Set(rows.map((r) => `afs:${r.id}`)));
            setShowSendDialog(true);
          }}
        />
      )}

      {/* ─── Finished Materials PO ─────────────────────────────────────── */}
      {poType === 'finished' && (
        <>
        <Card className="p-8" ref={printRef}>
          <PrintHeader />
          <AfsMaterialOverview rows={afsChangeRows} changeMap={afsChangeMap} />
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
                        <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'center', padding: '8px 12px', fontSize: '11px' }}>Qty / Unit</th>
                        <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'right', padding: '8px 12px', fontSize: '11px' }}>Unit Price</th>
                        <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Sent To</th>
                        {isPurchasing && <th className="no-print" style={{ background: '#1B2A4A', color: 'white', padding: '8px 12px', fontSize: '11px' }}></th>}
                      </tr>
                    </thead>
                    <tbody>
                      {alreadySentMaterials.map((m, i) => {
                        const afsChange = afsChangeMap.get(m.id);
                        return (
                        <React.Fragment key={m.id || i}>
                        <tr style={{ background: afsChange ? '#FFF8ED' : (i % 2 === 0 ? '#f0f0f0' : '#e8e8e8'), borderLeft: afsChange ? '4px solid #F26522' : 'none' }}>
                          <td style={{ padding: '8px 12px', fontSize: '12px', borderBottom: '1px solid #eee', fontWeight: '500' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <span>{m.material}</span>
                              <MaterialOriginTag
                                afs={!!afsChange || !!m._afs}
                                label={m._afs ? (m._afsType === 'added' ? 'Added by AFS' : 'Changed by AFS') : undefined}
                              />
                              {afsChange && (
                                <AfsChangeToggle
                                  count={afsChange.changes.length}
                                  open={expandedAfsIds.has(m.id)}
                                  onToggle={() => toggleAfsChange(m.id)}
                                />
                              )}
                            </div>
                            {afsChange && (
                              <div style={{ fontSize: '10px', color: '#B4460F', marginTop: '2px', lineHeight: 1.35 }}>
                                {summarizeAfsChanges(afsChange.changes)}
                              </div>
                            )}
                          </td>
                          <td style={{ padding: '8px 12px', fontSize: '11px', borderBottom: '1px solid #eee', fontFamily: 'monospace', color: '#555' }}>{m.sku || '—'}</td>
                          <td style={{ padding: '8px 12px', fontSize: '11px', borderBottom: '1px solid #eee', color: '#555' }}>{m.store || '—'}</td>
                          <td style={{ padding: '8px 12px', fontSize: '11px', color: '#666', borderBottom: '1px solid #eee' }}>{m.description}</td>
                          <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'center', borderBottom: '1px solid #eee' }}>{m.quantity}<span style={{ fontSize: '10px', color: '#888', marginLeft: '2px' }}>{m.qty_unit || 'Each'}</span></td>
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
                        {afsChange && expandedAfsIds.has(m.id) && <AfsInlineChangeDetail colSpan={isPurchasing ? 8 : 7} change={afsChange} />}
                        </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </>
              )}

              {/* Not Yet Sent Materials */}
              {sendableMaterials.length > 0 && (
                <>
                  {alreadySentMaterials.length > 0 && (
                    <h3 style={{ fontSize: '14px', fontWeight: '700', color: '#1B2A4A', marginTop: '24px', marginBottom: '12px' }}>Not Yet Sent ({sendableMaterials.length})</h3>
                  )}
                  <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '16px' }}>
                    <thead>
                      <tr>
                        <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Material</th>
                        <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>SKU</th>
                        <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Store</th>
                        <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Description</th>
                        <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'center', padding: '8px 12px', fontSize: '11px' }}>Qty / Unit</th>
                        <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'right', padding: '8px 12px', fontSize: '11px' }}>Unit Price</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sendableMaterials.map((m, i) => {
                        const afsChange = afsChangeMap.get(m.id);
                        return (
                        <React.Fragment key={m.id}>
                        <tr style={{ background: afsChange ? '#FFF8ED' : (highlightedIds.has(m.id) ? '#fef08a' : (i % 2 === 0 ? 'white' : '#f8f9fa')), borderLeft: afsChange ? '4px solid #F26522' : (highlightedIds.has(m.id) ? '4px solid #eab308' : 'none') }}>
                          <td style={{ padding: '8px 12px', fontSize: '12px', borderBottom: '1px solid #eee', fontWeight: '500' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <span>{m.material}</span>
                              <MaterialOriginTag
                                afs={!!afsChange || !!m._afs}
                                label={m._afs ? (m._afsType === 'added' ? 'Added by AFS' : 'Changed by AFS') : undefined}
                              />
                              {afsChange && (
                                <AfsChangeToggle
                                  count={afsChange.changes.length}
                                  open={expandedAfsIds.has(m.id)}
                                  onToggle={() => toggleAfsChange(m.id)}
                                />
                              )}
                            </div>
                            {afsChange && (
                              <div style={{ fontSize: '10px', color: '#B4460F', marginTop: '2px', lineHeight: 1.35 }}>
                                {summarizeAfsChanges(afsChange.changes)}
                              </div>
                            )}
                          </td>
                          <td style={{ padding: '8px 12px', fontSize: '11px', borderBottom: '1px solid #eee', fontFamily: 'monospace', color: '#555' }}>{m.sku || '—'}</td>
                          <td style={{ padding: '8px 12px', fontSize: '11px', borderBottom: '1px solid #eee', color: '#555' }}>{m.store || '—'}</td>
                          <td style={{ padding: '8px 12px', fontSize: '11px', color: '#666', borderBottom: '1px solid #eee' }}>{m.description}</td>
                          <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'center', borderBottom: '1px solid #eee' }}>{m.quantity}<span style={{ fontSize: '10px', color: '#888', marginLeft: '2px' }}>{m.qty_unit || 'Each'}</span></td>
                          <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'right', borderBottom: '1px solid #eee', fontWeight: '600' }}>{formatCurrency(m.unit_price)}</td>
                        </tr>
                        {afsChange && expandedAfsIds.has(m.id) && <AfsInlineChangeDetail colSpan={6} change={afsChange} />}
                        </React.Fragment>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colSpan={5} style={{ padding: '10px 12px', fontWeight: '700', background: '#1B2A4A', color: 'white', fontSize: '12px' }}>Total</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: '700', background: '#1B2A4A', color: 'white', fontSize: '12px' }}>
                          {formatCurrency(sendableMaterials.reduce((s, m) => s + ((m.unit_price || 0) * (m.quantity || 1)), 0))}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </>
              )}
            </>
          )}
          </Card>

          {sendableMaterials.length > 0 && (
          <Card className="p-4 mt-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={selectedMaterialIds.size === sendableMaterials.length}
                  onChange={(e) => {
                    setSelectedMaterialIds(e.target.checked ? new Set(sendableMaterials.map(m => m.id)) : new Set());
                  }}
                  className="w-4 h-4 rounded border-gray-300 text-primary focus:ring-primary"
                />
                <h4 className="text-sm font-semibold">Select Materials to Send</h4>
              </div>
              {selectedMaterialIds.size > 0 && (
                <button
                  className="text-xs text-muted-foreground hover:text-foreground hover:underline"
                  onClick={() => setSelectedMaterialIds(new Set())}
                >
                  {selectedMaterialIds.size} selected · Clear
                </button>
              )}
            </div>
            <BulkSourceBar
              count={selectedRealIds.length}
              onSetSource={(s) => sourceUpdates.setSource(selectedRealIds, s)}
              onSetEta={(v) => sourceUpdates.requestEta(selectedRealIds, v)}
              onSetOrderDate={(v) => sourceUpdates.setOrderDate(selectedRealIds, v)}
              onSetOrderStatus={(v) => sourceUpdates.setOrderStatus(selectedRealIds, v)}
            />
            <div className="space-y-2">
              {sendableMaterials.map(m => (
                <SendMaterialRow
                  key={m.id}
                  material={m}
                  afsChange={afsChangeMap.get(m.id)}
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
                  onSourceChange={(s) => sourceUpdates.setSource([m.id], s)}
                  onEtaChange={(v) => sourceUpdates.requestEta([m.id], v)}
                  onOrderDateChange={(v) => sourceUpdates.setOrderDate([m.id], v)}
                  onOnlineStatusChange={(v) => sourceUpdates.setOrderStatus([m.id], v)}
                />
              ))}
            </div>
          </Card>
          )}

          <SentOnlineEtaCard
            materials={alreadySentMaterials}
            onEtaChange={(mid, v) => sourceUpdates.requestEta([mid], v)}
            onSourceChange={(mid, s) => sourceUpdates.setSource([mid], s)}
          />
          </>
          )}

      {/* ─── Combined PO (purchasing only): HD Quotes + Finished + Rough ─── */}
      {poType === 'combined' && isPurchasing && (
        <CombinedPOView
          quote={quote}
          materials={materials}
          storeCatalog={storeCatalog}
          finished={{
            items: sendableMaterials,
            selectedIds: selectedMaterialIds,
            highlightedIds,
            overrides: sendOverrides,
            onToggle: (mid) => setSelectedMaterialIds(prev => { const n = new Set(prev); n.has(mid) ? n.delete(mid) : n.add(mid); return n; }),
            onHighlight: toggleHighlight,
            onOverride: setOverrideField,
            sourceUpdates,
            selectedRealIds,
          }}
          rough={{
            items: roughItems,
            selectedIds: selectedRoughIds,
            highlightedIds: highlightedRoughIds,
            overrides: roughSendOverrides,
            onToggle: (rid) => setSelectedRoughIds(prev => { const n = new Set(prev); n.has(rid) ? n.delete(rid) : n.add(rid); return n; }),
            onHighlight: toggleRoughHighlight,
            onOverride: setRoughOverrideField,
            polling: pollingForItems,
            hasList: !!latestRoughList,
            generating: generatingRough,
            onGenerate: handleGenerateRoughMaterials,
            onRefresh: () => {
              queryClient.invalidateQueries({ queryKey: ['roughMaterialLists', quote?.quote_number] });
              queryClient.invalidateQueries({ queryKey: ['roughMaterialItems', latestRoughList?.id] });
            },
          }}
          combined={{
            total: combinedPOTotal(buildItemsToSend(), combinedPO.buildRoughItems()),
            onSend: () => combinedPO.setOpen(true),
          }}
        />
      )}

          {/* ─── Vendor POs ────────────────────────────────────────────────── */}
      {poType === 'vendor' && (
        <VendorPOView quote={quote} materials={materials} />
      )}

      {/* ─── HD Quotes (inline) ─────────────────────────────────────── */}
      {poType === 'edit' && (
        <MaterialOrderEditTab quote={quote} materials={materials} storeCatalog={storeCatalog} />
      )}

      {/* ─── Rough Materials PO ────────────────────────────────────────── */}
      {poType === 'rough' && (
        <>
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

        {roughItems.length > 0 && (
          <Card className="p-4 mt-4">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-sm font-semibold">Select Materials to Send</h4>
              <div className="flex items-center gap-2">
                {selectedRoughIds.size > 0 && (
                  <p className="text-xs text-muted-foreground">{selectedRoughIds.size} selected</p>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 text-xs h-7 border-blue-200 text-blue-700 hover:bg-blue-50"
                  onClick={() => { setRoughSendType('store'); setShowRoughSendDialog(true); }}
                >
                  <Send className="w-3.5 h-3.5" /> Send Store PO
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 text-xs h-7 border-purple-200 text-purple-700 hover:bg-purple-50"
                  onClick={() => { setRoughSendType('shop'); setShowRoughSendDialog(true); }}
                >
                  <Send className="w-3.5 h-3.5" /> Send Shop PO
                </Button>
              </div>
            </div>
            <div className="space-y-2">
              {roughItems.map(item => (
                <SendRoughMaterialRow
                  key={item.id}
                  item={item}
                  selected={selectedRoughIds.has(item.id)}
                  highlighted={highlightedRoughIds.has(item.id)}
                  overrides={roughSendOverrides}
                  onToggle={() => {
                    setSelectedRoughIds(prev => {
                      const next = new Set(prev);
                      if (next.has(item.id)) next.delete(item.id);
                      else next.add(item.id);
                      return next;
                    });
                  }}
                  onToggleHighlight={() => toggleRoughHighlight(item.id)}
                  onOverrideChange={(field, value) => setRoughOverrideField(item.id, field, value)}
                />
              ))}
            </div>
          </Card>
        )}
        </>
      )}

      {sourceUpdates.etaChange && (
        <ETAChangeDialog
          open
          onOpenChange={(v) => { if (!v) sourceUpdates.setEtaChange(null); }}
          oldEta={sourceUpdates.etaChange.oldEta}
          newEta={sourceUpdates.etaChange.newEta}
          materialName={sourceUpdates.etaChange.materialName}
          onConfirm={sourceUpdates.confirmEta}
        />
      )}

      {/* Change History */}
      {poType && <MaterialOrderHistory quoteId={id} />}

      {/* Send PO Dialog — same component used for standalone POs */}
      <SendPODialog
        open={showSendDialog}
        onClose={() => setShowSendDialog(false)}
        onSend={handleSendPO}
        sending={sendingPO}
        poNumber={quote.quote_number}
        vendors={vendors}
        stores={storeCatalog}
        defaultCustomerAddress={quote.customer_address || ''}
        poDetails={{
          quoteNumber: quote.quote_number,
          customerName: quote.customer_name,
          total: sendPoTotal,
          itemCount: sendPoItems.length,
        }}
        topContent={<PreviouslySentPOs quoteId={id} />}
        showBrandPicker
        onBuildPreview={(selectedStore, selectedVendor, customerAddress, brand) => {
          const items = buildItemsToSend();
          if (items.length === 0) return '<p style="font-family:Arial;padding:24px;color:#888">No materials to include in this PO.</p>';
          const poStoreInfo = selectedStore || (targetStoreNumber ? storeCatalog.find(s => s.store_number === targetStoreNumber) : null);
          const vendorInfo = selectedVendor ? { name: selectedVendor.name, address: selectedVendor.address, contact_person: selectedVendor.contact_person, phone: selectedVendor.phone } : null;
          const quoteForPo = customerAddress != null ? { ...quote, customer_address: customerAddress } : quote;
          return generateFinishedPOHtml(quoteForPo, items, poStoreInfo, deliveryType, lead?.lead_number, creatorUser?.full_name, vendorInfo, brand || 'TriCoast');
        }}
      />

      {isPurchasing && (
        <SendPODialog
          open={combinedPO.open}
          onClose={() => combinedPO.setOpen(false)}
          onSend={combinedPO.onSend}
          sending={combinedPO.sending}
          poNumber={`${quote.quote_number} — Combined`}
          vendors={vendors}
          stores={storeCatalog}
          defaultCustomerAddress={quote.customer_address || ''}
          poDetails={(() => {
            const f = buildItemsToSend();
            const r = combinedPO.buildRoughItems();
            return { quoteNumber: `${quote.quote_number} — Combined`, customerName: quote.customer_name, total: combinedPOTotal(f, r), itemCount: f.length + r.length };
          })()}
          topContent={<PreviouslySentPOs quoteId={id} />}
          onBuildPreview={combinedPO.onBuildPreview}
        />
      )}

      <SendPODialog
        open={showRoughSendDialog}
        onClose={() => setShowRoughSendDialog(false)}
        onSend={handleSendRoughPO}
        sending={sendingRoughPO}
        poNumber={`${quote?.quote_number || ''} — Rough Materials`}
        vendors={vendors.filter(v => v.email)}
        stores={storeCatalog}
        poDetails={(() => {
          const filtered = buildRoughItemsToSend(roughSendType);
          const total = filtered.reduce((sum, item) => {
            const qty = roughSendType === 'store' ? item.store_qty : item.shop_qty;
            return sum + qty * (item.unit_price || 0);
          }, 0);
          return { quoteNumber: `${quote?.quote_number || ''} — Rough Materials (${roughSendType === 'store' ? 'Store' : 'Shop'})`, customerName: quote?.customer_name, total, itemCount: filtered.length };
        })()}
        onBuildPreview={(selectedStore, selectedVendor) => buildRoughPOHtml(roughSendType, selectedStore, selectedVendor)}
      />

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