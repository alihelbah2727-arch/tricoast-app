import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Printer, HardHat, Plus, Trash2, ChevronDown, ChevronRight,
  Send, Upload, Image as ImageIcon, Loader2, UserCheck, Save, X, CalendarDays
} from 'lucide-react';
import { CONSTRUCTION_ORDER, formatCurrency } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import SendScopeDialog from '@/components/quote/SendScopeDialog';
import AttachmentLightbox from '@/components/quote/AttachmentLightbox';
import TradeScheduleDialog from '@/components/quote/TradeScheduleDialog';
import { toast } from 'sonner';
import { useCommentSidebar } from '@/lib/CommentSidebarContext';
import { MessageSquare } from 'lucide-react';

const TRADE_COLORS = {
  Labour:     { hex: '#1B2A4A', bg: 'bg-slate-50',   text: 'text-slate-700',   border: 'border-slate-200' },
  Plumbing:   { hex: '#1B6CA8', bg: 'bg-blue-50',    text: 'text-blue-700',    border: 'border-blue-200' },
  Electrical: { hex: '#D4AC0D', bg: 'bg-amber-50',   text: 'text-amber-700',   border: 'border-amber-200' },
  HVAC:       { hex: '#1B8A4A', bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
};

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

export default function ScopePanel({ quote, services, onQuoteUpdate, isSalesRep = false }) {
  const { openComments } = useCommentSidebar();
  const [expandedTrade, setExpandedTrade] = useState(null);
  const [editItems, setEditItems] = useState({});
  const [savingTrade, setSavingTrade] = useState(null);
  const [sendScopeOpen, setSendScopeOpen] = useState(false);
  const [sendScopeTrade, setSendScopeTrade] = useState(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleTrade, setScheduleTrade] = useState(null);
  const [localStartDates, setLocalStartDates] = useState(quote?.trade_start_dates || {});

  const getScheduleLabel = (trade) => {
    const entry = localStartDates[trade];
    if (!entry) return 'Schedule';
    const date = typeof entry === 'object' ? entry.date : entry;
    const type = typeof entry === 'object' ? entry.type : 'tentative';
    if (!date) return 'Schedule';
    return type === 'tentative' ? `~${date}` : date;
  };

  const [showFinancials, setShowFinancials] = useState(true);
  const [showLineAmounts, setShowLineAmounts] = useState(true);
  const [showTotals, setShowTotals] = useState(true);

  const [uploadingTrade, setUploadingTrade] = useState(null);
  const [uploadTypeMap, setUploadTypeMap] = useState({}); // trade -> attachment_type
  const [selectedContractors, setSelectedContractors] = useState({});
  const [contractorAssignedAt, setContractorAssignedAt] = useState({});
  const [savingContractor, setSavingContractor] = useState(null);
  const [lightboxImages, setLightboxImages] = useState(null); // { images, index }

  const { data: contractors = [] } = useQuery({
    queryKey: ['contractors'],
    queryFn: async () => {
      const res = await base44.functions.invoke('getSharePointContractors', {});
      return res.data.contractors || [];
    },
  });

  const { data: attachments = [], refetch: refetchAttachments } = useQuery({
    queryKey: ['attachments', quote?.id],
    queryFn: () => quote?.id ? base44.entities.QuoteAttachment.filter({ quote_id: quote.id }) : Promise.resolve([]),
  });

  const { data: scopeLineItems = [], refetch: refetchScopeLineItems } = useQuery({
    queryKey: ['scopeLineItems', quote?.id],
    queryFn: () => quote?.id ? base44.entities.ScopeLineItem.filter({ quote_id: quote.id }) : Promise.resolve([]),
  });

  const validServices = services
    .filter(s => s.category && s.line_item_name && !s.is_optional)
    .sort((a, b) => {
      const aIdx = CONSTRUCTION_ORDER.indexOf(a.service_type || a.category);
      const bIdx = CONSTRUCTION_ORDER.indexOf(b.service_type || b.category);
      return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
    });

  const getTradeItems = (trade) => {
    const fromServices = validServices.filter(s => {
      if (s.assigned_scopes?.length > 0) return s.assigned_scopes.includes(trade);
      if (s.scope_labour_prices?.[trade] > 0) return true;
      if (trade === 'Labour') return !['Plumbing', 'Electrical', 'HVAC'].includes(s.service_type || s.category);
      return (s.service_type || s.category) === trade;
    });
    const fromScope = scopeLineItems.filter(s => s.trade === trade).map(s => ({ ...s, _scopeOnly: true }));
    return [...fromServices, ...fromScope];
  };

  const getScopeDesc = (s, trade) => {
    let parsed = {};
    if (s.scope_description) {
      try { parsed = typeof s.scope_description === 'string' ? JSON.parse(s.scope_description) : s.scope_description; } catch {}
    }
    if (parsed[trade]) return parsed[trade];
    if (trade === 'Plumbing' && s.plumbing_description) return s.plumbing_description;
    if (trade === 'Electrical' && s.electrical_description) return s.electrical_description;
    if (trade === 'HVAC' && s.hvac_description) return s.hvac_description;
    if (trade === 'Labour' && s.labour_description) return s.labour_description;
    return s.description || s.line_item_name || '';
  };

  const getTradePrice = (s, trade) => {
    return s.scope_labour_prices?.[trade] || 0;
  };

  // Multiply scope price by quantity, applying 25% mgmt fee per item where flagged
  const getTradeTotal = (items, trade) => {
    return items.reduce((sum, s) => {
      const base = getTradePrice(s, trade) * (s.quantity || 1);
      return sum + base + (s.include_management_fee ? base * 0.25 : 0);
    }, 0);
  };

  const parseScopeDesc = (s) => {
    if (!s.scope_description) return {};
    try { return typeof s.scope_description === 'string' ? JSON.parse(s.scope_description) : s.scope_description; } catch { return {}; }
  };

  const toggleExpand = (trade) => {
    if (expandedTrade === trade) {
      setExpandedTrade(null);
      return;
    }
    setExpandedTrade(trade);
    if (!editItems[trade]) {
      setEditItems(prev => ({ ...prev, [trade]: getTradeItems(trade).map(s => ({ ...s })) }));
    }
    if (!selectedContractors[trade]) {
      const tradeItems = getTradeItems(trade);
      const withContractor = tradeItems.find(s => s.assigned_contractor_name && s.assigned_contractor_trade === trade);
      if (withContractor) {
        const matched = contractors.find(c => c.name === withContractor.assigned_contractor_name);
        setSelectedContractors(prev => ({ ...prev, [trade]: matched || { name: withContractor.assigned_contractor_name } }));
      }
    }
  };

  const updateItem = (trade, idx, field, value) => {
    setEditItems(prev => {
      const arr = [...(prev[trade] || [])];
      arr[idx] = { ...arr[idx], [field]: value };
      return { ...prev, [trade]: arr };
    });
  };

  const addCustomItem = (trade) => {
    setEditItems(prev => ({
      ...prev,
      [trade]: [...(prev[trade] || []), { _custom: true, _scopeOnly: true, trade, line_item_name: '', description: '', quantity: 1, scope_labour_prices: {}, include_management_fee: false }],
    }));
  };

  const removeItem = (trade, idx) => {
    const item = (editItems[trade] || [])[idx];
    // If it's a persisted scope-only item, delete it from the DB immediately
    if (item?._scopeOnly && item?.id && !item?._custom) {
      base44.entities.ScopeLineItem.delete(item.id).then(() => refetchScopeLineItems());
    }
    setEditItems(prev => ({ ...prev, [trade]: prev[trade].filter((_, i) => i !== idx) }));
  };

  const saveItems = async (trade) => {
    setSavingTrade(trade);
    const items = editItems[trade] || [];
    const chosen = selectedContractors[trade] || null;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];

      if (item._scopeOnly) {
        // Scope-only items: save to ScopeLineItem entity, never touch ServiceLineItem
        if (item.id && !item._custom) {
          await base44.entities.ScopeLineItem.update(item.id, {
            line_item_name: item.line_item_name,
            description: item.description,
            quantity: item.quantity,
            scope_labour_prices: item.scope_labour_prices,
            include_management_fee: item.include_management_fee ?? false,
            assigned_contractor_name: item.assigned_contractor_name || null,
          });
        } else if (item._custom && item.line_item_name) {
          await base44.entities.ScopeLineItem.create({
            quote_id: quote.id,
            trade,
            line_item_name: item.line_item_name,
            description: item.description,
            quantity: item.quantity || 1,
            scope_labour_prices: item.scope_labour_prices || {},
            include_management_fee: item.include_management_fee ?? false,
            assigned_contractor_name: item.assigned_contractor_name || null,
          });
        }
      } else if (item.id) {
        // Regular service line items: only update non-financial fields + contractor
        await base44.entities.ServiceLineItem.update(item.id, {
          scope_description: item.scope_description,
          assigned_contractor_name: item.assigned_contractor_name || null,
          assigned_contractor_trade: item.assigned_contractor_name ? trade : null,
        });
      }
    }



    if (chosen) setContractorAssignedAt(prev => ({ ...prev, [trade]: new Date().toISOString() }));
    refetchScopeLineItems();
    setSavingTrade(null);
    toast.success(`${trade} scope saved`);
  };

  const handleFileUpload = async (trade, e) => {
    const file = e.target.files?.[0];
    if (!file || !quote?.id) return;
    e.target.value = '';
    setUploadingTrade(trade);
    const attachmentType = uploadTypeMap[trade] || 'Photo';
    const { file_url } = await base44.integrations.Core.UploadFile({ file });
    await base44.entities.QuoteAttachment.create({
      quote_id: quote.id,
      trade,
      attachment_type: attachmentType,
      file_name: file.name,
      file_url,
      file_type: file.type,
      file_size: file.size,
    });
    refetchAttachments();
    setUploadingTrade(null);
  };

  const deleteAttachment = async (attachmentId) => {
    await base44.entities.QuoteAttachment.delete(attachmentId);
    refetchAttachments();
  };

  const printScope = (trade, itemsOverride) => {
    const items = itemsOverride || getTradeItems(trade);
    const contractor = selectedContractors[trade];
    const assignedAt = contractorAssignedAt[trade] ? format(new Date(contractorAssignedAt[trade]), 'MMMM d, yyyy h:mm a') : null;
    const color = TRADE_COLORS[trade]?.hex || '#1B2A4A';
    const mgmtEnabled = quote.management_fee_enabled;

    // Calculate totals for the footer summary
    const filteredItems = items.filter(s => s.line_item_name);
    const baseTotal = filteredItems.reduce((sum, s) => {
      const qty = s.quantity || 1;
      return sum + (s.scope_labour_prices?.[trade] || 0) * qty;
    }, 0);
    const mgmtFeeTotal = mgmtEnabled
      ? filteredItems.reduce((sum, s) => {
          const qty = s.quantity || 1;
          const base = (s.scope_labour_prices?.[trade] || 0) * qty;
          return sum + base * 0.25;
        }, 0)
      : filteredItems.reduce((sum, s) => {
          const qty = s.quantity || 1;
          const base = (s.scope_labour_prices?.[trade] || 0) * qty;
          return sum + (s.include_management_fee ? base * 0.25 : 0);
        }, 0);
    const hstRate = quote.tax_rate || 13;
    const hstAmount = (baseTotal + mgmtFeeTotal) * (hstRate / 100);
    const grandTotal = baseTotal + mgmtFeeTotal + hstAmount;

    const printWindow = window.open('', '_blank');
    printWindow.document.write(`
      <html><head>
        <title>Scope of Work – ${trade} – ${quote.quote_number}</title>
        <style>
          * { margin:0;padding:0;box-sizing:border-box; }
          body { font-family:-apple-system,sans-serif;color:#1a1a2e;padding:40px;font-size:12px; }
          .header { display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:30px;border-bottom:4px solid ${color};padding-bottom:20px; }
          .brand h1 { font-size:20px;font-weight:800;color:#1B2A4A; }
          .brand h1 span { color:#F26522; }
          .brand p { font-size:10px;color:#888;margin-top:4px; }
          .trade-badge { background:${color};color:white;padding:8px 16px;border-radius:8px;font-size:14px;font-weight:700;text-transform:uppercase;letter-spacing:1px; }
          .meta-grid { display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:24px; }
          .meta-box { background:#f8f9fa;border-radius:8px;padding:14px; }
          .meta-box h3 { font-size:10px;text-transform:uppercase;color:#888;margin-bottom:6px;font-weight:600; }
          .meta-box p { font-size:12px;margin-bottom:2px; }
          .meta-box .bold { font-weight:600; }
          .scope-title { font-size:15px;font-weight:700;color:${color};margin-bottom:12px;border-left:4px solid ${color};padding-left:10px; }
          .item { padding:10px 14px;border-bottom:1px solid #f0f0f0; }
          .item:last-child { border-bottom:none; }
          .item:nth-child(even) { background:#fafafa; }
          .item-header { display:flex;justify-content:space-between;align-items:flex-start;gap:12px; }
          .item-name { font-size:12px;font-weight:600;color:#1B2A4A; }
          .item-price-col { text-align:right;min-width:100px; }
          .item-desc { font-size:11px;color:#555;line-height:1.5;margin-top:3px; }
          .item-qty { font-size:11px;color:#888;margin-top:2px; }
          .item-mgmt { font-size:10px;color:#888;margin-top:2px; }
          .items-wrapper { border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;margin-bottom:16px; }
          .totals-box { border:1px solid #e5e7eb;border-radius:8px;padding:14px;margin-bottom:24px;background:#f8f9fa; }
          .totals-row { display:flex;justify-content:space-between;font-size:12px;padding:3px 0; }
          .totals-row.divider { border-top:1px solid #ddd;margin-top:6px;padding-top:6px; }
          .totals-row.grand { font-weight:700;font-size:13px;color:${color}; }
          .totals-row .label { color:#555; }
          .totals-row .amount { font-weight:600; }
          .footer { margin-top:40px;padding-top:16px;border-top:2px solid #eee;display:flex;justify-content:space-between;font-size:10px;color:#999; }
          .sig-box { margin-top:40px;display:grid;grid-template-columns:1fr 1fr;gap:40px; }
          .sig-line { border-bottom:1px solid #ccc;margin-bottom:6px;height:40px; }
          .sig-label { font-size:10px;color:#888; }
          @media print { body { padding:20px; } @page { margin:0.5in; } }
        </style>
      </head><body>
        <div class="header">
          <div class="brand"><h1><span>Tri Coast</span> Renovations</h1><p>Scope of Work Document</p></div>
          <div class="trade-badge">${trade}</div>
        </div>
        <div class="meta-grid">
          <div class="meta-box">
            <h3>Customer</h3>
            <p class="bold">${quote.customer_name || ''}</p>
            <p>${quote.customer_address || ''}</p>
            <p>${quote.customer_phone || ''}</p>
          </div>
          <div class="meta-box">
            <h3>Quote Reference</h3>
            <p class="bold">${quote.quote_number}</p>
            <p>${quote.renovation_type || ''}</p>
            <p>Date: ${quote.quote_date ? format(new Date(quote.quote_date), 'MMMM d, yyyy') : ''}</p>
            <p>Sales Rep: ${quote.sales_rep_name || ''}</p>
          </div>
        </div>
        ${contractor ? `<div class="meta-grid" style="margin-bottom:24px;"><div class="meta-box" style="border-left:4px solid ${color};"><h3>Assigned Contractor</h3><p class="bold">${contractor.name}</p>${contractor.email ? `<p>${contractor.email}</p>` : ''}${contractor.phone ? `<p>${contractor.phone}</p>` : ''}${assignedAt ? `<p style="margin-top:6px;font-size:10px;color:#999;">Assigned: ${assignedAt}</p>` : ''}</div></div>` : ''}
        <div class="scope-title">${trade} Scope of Work</div>
        <div class="items-wrapper">
          ${filteredItems.map(s => {
            const scopeDesc = getScopeDesc(s, trade);
            const qty = s.quantity || 1;
            const basePrice = (s.scope_labour_prices?.[trade] || 0) * qty;
            const itemMgmt = s.include_management_fee && mgmtEnabled ? basePrice * 0.25 : 0;
            const lineTotal = basePrice + itemMgmt;
            return `<div class="item">
              <div class="item-header">
                <div class="flex-1">
                  <div class="item-name">${s.line_item_name}</div>
                  ${scopeDesc ? `<div class="item-desc">${scopeDesc}</div>` : ''}
                  ${qty > 1 ? `<div class="item-qty">Quantity: ${qty}</div>` : ''}
                  ${itemMgmt > 0 ? `<div class="item-mgmt">MGMT Fee (25%): $${itemMgmt.toFixed(2)}</div>` : ''}
                </div>
                ${lineTotal > 0 ? `<div class="item-price-col">
                  <div style="font-weight:600;color:#1B2A4A;font-size:12px;">$${lineTotal.toFixed(2)}</div>
                  ${itemMgmt > 0 ? `<div style="font-size:10px;color:#888;">Base: $${basePrice.toFixed(2)}</div>` : ''}
                </div>` : ''}
              </div>
            </div>`;
          }).join('')}
        </div>
        <div class="totals-box">
          <div class="totals-row"><span class="label">Subtotal (Labour)</span><span class="amount">$${baseTotal.toFixed(2)}</span></div>
          ${mgmtFeeTotal > 0 ? `<div class="totals-row"><span class="label">Management Fee (25%)</span><span class="amount">$${mgmtFeeTotal.toFixed(2)}</span></div>` : ''}
          <div class="totals-row"><span class="label">HST (${hstRate}%)</span><span class="amount">$${hstAmount.toFixed(2)}</span></div>
          <div class="totals-row divider grand"><span class="label">Total – ${trade}</span><span class="amount">$${grandTotal.toFixed(2)}</span></div>
        </div>
        <div class="sig-box">
          <div><div class="sig-line"></div><div class="sig-label">Contractor Signature</div></div>
          <div><div class="sig-line"></div><div class="sig-label">Date</div></div>
        </div>
        <div class="footer">
          <span>Tri Coast Renovations • Home Depot Authorized Contractor</span>
          <span>Quote ${quote.quote_number} • ${trade} Scope</span>
        </div>
      </body></html>
    `);
    printWindow.document.close();
    setTimeout(() => printWindow.print(), 250);
  };

  const handleToggleMgmtFee = async () => {
    const newValue = !quote.management_fee_enabled;
    if (onQuoteUpdate) await onQuoteUpdate({ management_fee_enabled: newValue });

    // Bulk-update all service line items and scope line items for this quote
    const serviceUpdates = services.map(s =>
      base44.entities.ServiceLineItem.update(s.id, { include_management_fee: newValue })
    );
    const scopeUpdates = scopeLineItems.map(s =>
      base44.entities.ScopeLineItem.update(s.id, { include_management_fee: newValue })
    );
    await Promise.all([...serviceUpdates, ...scopeUpdates]);

    // Refresh local edit state ONLY for the currently expanded trade
    // This prevents collapsed trades from losing their data
    if (expandedTrade) {
      setEditItems(prev => {
        if (!prev[expandedTrade]) return prev;
        return {
          ...prev,
          [expandedTrade]: prev[expandedTrade].map(item => ({ ...item, include_management_fee: newValue })),
        };
      });
    }

    toast.success(newValue ? 'MGMT fee applied to all scope items' : 'MGMT fee removed from all scope items');
  };

  return (
    <div className="mt-8">
      <div className="flex flex-wrap items-center justify-between mb-4 gap-3">
        <div className="flex items-center gap-3">
          <HardHat className="w-5 h-5 text-secondary" />
          <h3 className="text-base font-bold text-foreground">Scope Documents by Trade</h3>
          <Button size="sm" variant="outline" className="gap-1.5 text-xs h-7" onClick={() => openComments(quote.id, quote.quote_number)}>
            <MessageSquare className="w-3.5 h-3.5" /> Comments
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
            <Checkbox id="showFinancials" checked={showFinancials} onCheckedChange={setShowFinancials} />
            Show financials
          </label>
          {showFinancials && (
            <>
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                <Checkbox id="showLineAmounts" checked={showLineAmounts} onCheckedChange={setShowLineAmounts} />
                Line amounts
              </label>
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                <Checkbox id="showTotals" checked={showTotals} onCheckedChange={setShowTotals} />
                Totals
              </label>
            </>
          )}
          {!isSalesRep && (
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
              <Checkbox id="mgmtFee" checked={quote.management_fee_enabled} onCheckedChange={handleToggleMgmtFee} />
              Include MGMT fee
            </label>
          )}
        </div>
      </div>

      <div className="space-y-3">
        {TRADES.map(trade => {
            const items = getTradeItems(trade);
            const edits = editItems[trade] || [];
            const colors = TRADE_COLORS[trade];
            const isExpanded = expandedTrade === trade;
            const tradeAttachments = attachments.filter(a => a.trade === trade);
            const contractor = selectedContractors[trade];
            const total = getTradeTotal(items, trade);

          return (
            <div key={trade} className={`border rounded-xl bg-white shadow-sm overflow-hidden transition-all duration-200 ${isExpanded ? 'shadow-md' : ''}`}>
              <div
                className="flex items-center justify-between p-4 cursor-pointer hover:bg-muted/20 transition-colors"
                onClick={() => toggleExpand(trade)}
              >
                <div className="flex items-center gap-3">
                  <span className={`px-2.5 py-1 rounded-md text-xs font-bold ${colors.bg} ${colors.text} ${colors.border} border`}>
                    {trade}
                  </span>
                  <span className="text-xs text-muted-foreground">{items.length} item{items.length !== 1 ? 's' : ''}</span>
                  {showFinancials && showTotals && total > 0 && (
                    <span className="text-xs font-semibold text-foreground">
                      {formatCurrency(total)}
                      {quote.management_fee_enabled && !isSalesRep && <span className="ml-1 text-muted-foreground font-normal">(+25% mgmt)</span>}
                    </span>
                  )}
                  {tradeAttachments.length > 0 && (
                    <span className="text-xs text-muted-foreground">📎 {tradeAttachments.length}</span>
                  )}
                </div>
                <div className="flex items-center gap-2" onClick={e => e.stopPropagation()}>
                  <Button size="sm" variant="outline" className="gap-1.5 text-xs h-8" onClick={() => printScope(trade)} disabled={items.length === 0}>
                    <Printer className="w-3.5 h-3.5" /> Print
                  </Button>
                  <Button size="sm" variant="outline" className="gap-1.5 text-xs h-8" onClick={() => { setSendScopeTrade(trade); setSendScopeOpen(true); }} disabled={items.length === 0}>
                    <Send className="w-3.5 h-3.5" /> Send
                  </Button>
                  <Button
                    size="sm"
                    variant={localStartDates[trade] ? 'secondary' : 'outline'}
                    className="gap-1.5 text-xs h-8"
                    onClick={() => { setScheduleTrade(trade); setScheduleOpen(true); }}
                  >
                    <CalendarDays className="w-3.5 h-3.5" />
                    {getScheduleLabel(trade)}
                  </Button>
                  {isExpanded ? <ChevronDown className="w-4 h-4 text-muted-foreground ml-1" /> : <ChevronRight className="w-4 h-4 text-muted-foreground ml-1" />}
                </div>
              </div>

              {!isExpanded && items.length > 0 && (
                <div className="px-4 pb-3 border-t">
                  <ul className="mt-2 space-y-1">
                    {items.slice(0, 3).map((s, i) => {
                      const price = getTradePrice(s, trade) * (s.quantity || 1);
                      const displayPrice = quote.management_fee_enabled ? price * 1.25 : price;
                      return (
                        <li key={i} className="flex justify-between text-xs">
                          <span className="text-muted-foreground truncate">• {getScopeDesc(s, trade) || s.line_item_name}</span>
                          {showFinancials && showLineAmounts && displayPrice > 0 && (
                            <span className="shrink-0 font-medium text-foreground ml-2">{formatCurrency(displayPrice)}</span>
                          )}
                        </li>
                      );
                    })}
                    {items.length > 3 && <li className="text-xs text-muted-foreground/60">+{items.length - 3} more — click to expand</li>}
                  </ul>
                  {trade === 'Labour' && showFinancials && (() => {
                    const tradeRows = ['Plumbing', 'Electrical', 'HVAC'].map(t => {
                      const tItems = getTradeItems(t);
                      if (tItems.length === 0) return null;
                      const base = tItems.reduce((sum, s) => sum + getTradePrice(s, t) * (s.quantity || 1), 0);
                      const mgmt = quote.management_fee_enabled
                        ? tItems.reduce((sum, s) => sum + getTradePrice(s, t) * (s.quantity || 1) * 0.25, 0)
                        : tItems.reduce((sum, s) => {
                            const b = getTradePrice(s, t) * (s.quantity || 1);
                            return sum + (s.include_management_fee ? b * 0.25 : 0);
                          }, 0);
                      if (base === 0 && mgmt === 0) return null;
                      return { trade: t, base, mgmt };
                    }).filter(Boolean);
                    if (tradeRows.length === 0) return null;
                    return (
                      <div className="mt-2 pt-2 border-t border-dashed space-y-1.5">
                        <div className="text-xs text-muted-foreground font-semibold mb-1">Trade Scope Totals</div>
                        {tradeRows.map(({ trade: t, base, mgmt }) => {
                          const c = TRADE_COLORS[t];
                          return (
                            <div key={t} className="space-y-0.5">
                              <div className="flex justify-between items-center text-xs">
                                <span className="flex items-center gap-1.5">
                                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${c.bg} ${c.text}`}>{t}</span>
                                  <span className="text-muted-foreground">Labour</span>
                                </span>
                                <span className="font-medium text-foreground">{formatCurrency(base)}</span>
                              </div>
                              {mgmt > 0 && (
                                <div className="flex justify-between items-center text-xs pl-6">
                                  <span className="text-muted-foreground">MGMT Fee (25%)</span>
                                  <span className="font-medium text-orange-600">{formatCurrency(mgmt)}</span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              )}

              {isExpanded && (
                <div className="border-t bg-muted/10 p-4 space-y-4">
                  <div className="space-y-2">
                    <div className="grid grid-cols-12 gap-2 text-xs font-semibold text-muted-foreground px-1">
                      <div className="col-span-5">Line Item</div>
                      <div className="col-span-4">Description</div>
                      <div className="col-span-1 text-center">Qty</div>
                      {showFinancials && <div className="col-span-1 text-center">Unit Price</div>}
                      {showFinancials && showLineAmounts && <div className="col-span-1 text-right">Total</div>}
                    </div>
                    {(edits.length > 0 ? edits : items).map((item, idx) => {
                      const unitPrice = item.scope_labour_prices?.[trade] || 0;
                      const qty = item.quantity || 1;
                      const itemMgmtFee = item.include_management_fee ?? false;
                      const displayUnitPrice = itemMgmtFee ? unitPrice * 1.25 : unitPrice;
                      const displayTotal = displayUnitPrice * qty;
                      const lineContractors = contractors.filter(c => c.trade === trade || c.trade === 'All' || !c.trade);
                      return (
                        <div key={idx} className={`rounded-lg p-2 border space-y-1.5 ${item._scopeOnly ? 'bg-amber-50 border-amber-200' : 'bg-white border-border/50'}`}>
                          {item._scopeOnly && <div className="text-xs text-amber-600 font-medium">Reporting only — not in quote builder</div>}
                          <div className="grid grid-cols-12 gap-2 items-center">
                            <div className="col-span-5">
                              <Input
                                value={item.line_item_name}
                                onChange={e => updateItem(trade, idx, 'line_item_name', e.target.value)}
                                placeholder="Line item name"
                                className="h-7 text-xs"
                              />
                            </div>
                            <div className="col-span-4">
                              <Input
                                value={parseScopeDesc(item)[trade] ?? (getScopeDesc(item, trade))}
                                onChange={e => {
                                  const parsed = parseScopeDesc(item);
                                  parsed[trade] = e.target.value;
                                  updateItem(trade, idx, 'scope_description', JSON.stringify(parsed));
                                }}
                                placeholder="Scope description"
                                className="h-7 text-xs"
                              />
                            </div>
                            <div className="col-span-1">
                              <Input
                                type="number"
                                min="1"
                                value={qty}
                                onChange={e => updateItem(trade, idx, 'quantity', parseInt(e.target.value) || 1)}
                                className="h-7 text-xs text-center"
                              />
                            </div>
                            {showFinancials && (
                              <div className="col-span-1">
                                <Input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={unitPrice}
                                  onChange={e => {
                                    const newPrice = parseFloat(e.target.value) || 0;
                                    updateItem(trade, idx, 'scope_labour_prices', { ...(item.scope_labour_prices || {}), [trade]: newPrice });
                                  }}
                                  className="h-7 text-xs text-center"
                                />
                              </div>
                            )}
                            {showFinancials && showLineAmounts && (
                              <div className="col-span-1 text-right text-xs font-medium text-foreground">
                                {displayTotal > 0 ? formatCurrency(displayTotal) : '—'}
                              </div>
                            )}
                          </div>
                          {/* Per-line contractor assignment */}
                          <div className="flex items-center gap-2 pl-1">
                            <UserCheck className="w-3 h-3 text-muted-foreground shrink-0" />
                            <select
                              className="flex-1 text-xs border border-input rounded px-1.5 py-1 bg-transparent focus:outline-none focus:ring-1 focus:ring-ring"
                              value={item.assigned_contractor_name || ''}
                              onChange={e => updateItem(trade, idx, 'assigned_contractor_name', e.target.value || null)}
                            >
                              <option value="">— Assign contractor —</option>
                              {lineContractors.map(c => (
                                <option key={c.name} value={c.name}>{c.name}</option>
                              ))}
                            </select>
                          </div>
                          <div className="flex items-center justify-between pl-1">
                            {!isSalesRep && (
                            <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                              <Checkbox
                                checked={itemMgmtFee}
                                onCheckedChange={val => updateItem(trade, idx, 'include_management_fee', !!val)}
                              />
                              Include 25% mgmt fee
                              {itemMgmtFee && unitPrice > 0 && (
                                <span className="text-muted-foreground/70">(+{formatCurrency(unitPrice * qty * 0.25)})</span>
                              )}
                            </label>
                            )}
                            <button className="text-destructive hover:text-destructive/80" onClick={() => removeItem(trade, idx)}>
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    <Button variant="outline" size="sm" className="gap-2 w-full text-xs" onClick={() => addCustomItem(trade)}>
                      <Plus className="w-3.5 h-3.5" /> Add Line Item
                    </Button>
                  </div>

                  {showFinancials && showTotals && (() => {
                    const baseTotal = edits.reduce((sum, item) => {
                      const p = item.scope_labour_prices?.[trade] || 0;
                      const qty = item.quantity || 1;
                      return sum + p * qty;
                    }, 0);
                    const mgmtTotal = quote.management_fee_enabled
                      ? edits.reduce((sum, item) => {
                          const p = item.scope_labour_prices?.[trade] || 0;
                          const qty = item.quantity || 1;
                          return sum + p * qty * 0.25;
                        }, 0)
                      : edits.reduce((sum, item) => {
                          const p = item.scope_labour_prices?.[trade] || 0;
                          const qty = item.quantity || 1;
                          return sum + (item.include_management_fee ? p * qty * 0.25 : 0);
                        }, 0);
                    const hstRate = quote.tax_rate || 13;
                    const hstAmount = (baseTotal + mgmtTotal) * (hstRate / 100);
                    const grandTotal = baseTotal + mgmtTotal + hstAmount;
                    return (
                      <div className="border-t pt-2 space-y-1">
                        <div className="flex justify-between text-xs text-muted-foreground">
                          <span>Subtotal</span>
                          <span>{formatCurrency(baseTotal)}</span>
                        </div>
                        {mgmtTotal > 0 && !isSalesRep && (
                          <div className="flex justify-between text-xs text-muted-foreground">
                            <span>Management Fee (25%)</span>
                            <span>{formatCurrency(mgmtTotal)}</span>
                          </div>
                        )}
                        <div className="flex justify-between text-xs text-muted-foreground">
                          <span>HST ({hstRate}%)</span>
                          <span>{formatCurrency(hstAmount)}</span>
                        </div>
                        <div className="flex justify-between text-xs font-semibold text-foreground border-t pt-1">
                          <span>Scope Total</span>
                          <span>{formatCurrency(grandTotal)}</span>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="border-t pt-3">
                    <label className="text-xs font-semibold text-foreground mb-1.5 flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5" /> Assigned Contractor
                      {savingContractor === trade && <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" />}
                    </label>
                    <select
                      className="w-full text-xs border border-input rounded-md px-2 py-1.5 bg-transparent focus:outline-none focus:ring-1 focus:ring-ring"
                      value={selectedContractors[trade]?.name || ''}
                      onChange={async e => {
                        const chosen = contractors.find(c => c.name === e.target.value) || null;
                        setSelectedContractors(prev => ({ ...prev, [trade]: chosen }));
                        if (chosen) setContractorAssignedAt(prev => ({ ...prev, [trade]: new Date().toISOString() }));
                        else setContractorAssignedAt(prev => { const n = { ...prev }; delete n[trade]; return n; });
                        const tradeItems = getTradeItems(trade);
                        if (tradeItems.length > 0) {
                          setSavingContractor(trade);
                          await Promise.all(tradeItems.map((s, i) =>
                            base44.entities.ServiceLineItem.update(s.id, {
                              assigned_contractor_name: i === 0 ? (chosen?.name || null) : null,
                              assigned_contractor_trade: i === 0 ? (chosen ? trade : null) : null,
                            })
                          ));
                          setSavingContractor(null);
                          toast.success(chosen ? `${chosen.name} assigned to ${trade}` : `${trade} contractor removed`);
                        }
                      }}
                    >
                      <option value="">— Select contractor —</option>
                      {contractors.filter(c => c.trade === trade || c.trade === 'All').map(c => (
                        <option key={c.name} value={c.name}>{c.name}</option>
                      ))}
                    </select>
                    {contractor && (
                      <div className="mt-1 text-xs text-muted-foreground">
                        {contractor.email && <div>{contractor.email}</div>}
                        {contractor.phone && <div>{contractor.phone}</div>}
                        {contractorAssignedAt[trade] && (
                          <div className="mt-0.5 text-muted-foreground/70">Assigned: {format(new Date(contractorAssignedAt[trade]), 'MMM d, yyyy h:mm a')}</div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="border-t pt-3 space-y-2">
                    <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5" /> Site Photos &amp; Documents
                    </label>

                    {/* Upload controls */}
                    <div className="flex items-center gap-2">
                      <select
                        className="text-xs border border-input rounded px-2 py-1.5 bg-transparent focus:outline-none focus:ring-1 focus:ring-ring"
                        value={uploadTypeMap[trade] || 'Photo'}
                        onChange={e => setUploadTypeMap(prev => ({ ...prev, [trade]: e.target.value }))}
                      >
                        <option value="Photo">Site Photo</option>
                        <option value="Drawing">Permit / Drawing</option>
                        <option value="Other">Other Document</option>
                      </select>
                      <label className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md border cursor-pointer transition-colors ${uploadingTrade === trade ? 'opacity-50 pointer-events-none' : 'hover:bg-muted/40 border-input'}`}>
                        {uploadingTrade === trade ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                        {uploadingTrade === trade ? 'Uploading...' : 'Upload File'}
                        <input type="file" className="hidden" accept="image/*,.pdf,.doc,.docx" onChange={e => handleFileUpload(trade, e)} />
                      </label>
                    </div>

                    {/* Trade-specific files */}
                    {tradeAttachments.length > 0 && (
                      <div>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wide mb-1">{trade} Files</p>
                        <div className="grid grid-cols-3 gap-2">
                          {tradeAttachments.map((file, fileIdx) => {
                            const isImg = file.file_type?.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|svg)$/i.test(file.file_name);
                            const isPdf = file.file_type === 'application/pdf' || /\.pdf$/i.test(file.file_name);
                            return (
                              <div key={file.id} className="relative group rounded-lg overflow-hidden border border-border/50 hover:border-primary/50 transition-colors">
                                <button
                                  className="w-full text-left"
                                  onClick={() => isImg ? setLightboxImages({ images: tradeAttachments, index: fileIdx }) : window.open(file.file_url, '_blank')}
                                >
                                  {isImg ? (
                                    <img src={file.file_url} alt={file.file_name} className="w-full h-16 object-cover group-hover:opacity-90 transition-opacity" />
                                  ) : (
                                    <div className="w-full h-16 bg-muted/40 flex flex-col items-center justify-center gap-1">
                                      <ImageIcon className="w-4 h-4 text-muted-foreground" />
                                      <span className="text-[10px] text-muted-foreground truncate px-1 w-full text-center">{isPdf ? '📄' : '📎'} {file.file_name}</span>
                                    </div>
                                  )}
                                </button>
                                {file.attachment_type && (
                                  <span className="absolute top-1 left-1 text-[9px] bg-black/50 text-white px-1 py-0.5 rounded font-medium">
                                    {file.attachment_type}
                                  </span>
                                )}
                                <button
                                  onClick={() => deleteAttachment(file.id)}
                                  className="absolute top-1 right-1 hidden group-hover:flex items-center justify-center w-5 h-5 bg-destructive text-white rounded-full text-xs"
                                  title="Remove"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* All other quote attachments (not tagged to this trade) */}
                    {(() => {
                      const otherAttachments = attachments.filter(a => a.trade !== trade);
                      if (otherAttachments.length === 0) return tradeAttachments.length === 0 ? <p className="text-xs text-muted-foreground italic">No files attached yet.</p> : null;
                      return (
                        <div>
                          <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wide mb-1">All Quote Attachments</p>
                          <div className="grid grid-cols-3 gap-2">
                            {otherAttachments.map((file, fileIdx) => {
                              const isImg = file.file_type?.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|svg)$/i.test(file.file_name);
                              const isPdf = file.file_type === 'application/pdf' || /\.pdf$/i.test(file.file_name);
                              return (
                                <div key={file.id} className="relative group rounded-lg overflow-hidden border border-dashed border-border/50 hover:border-primary/30 transition-colors">
                                  <button
                                    className="w-full text-left"
                                    onClick={() => isImg ? setLightboxImages({ images: otherAttachments, index: fileIdx }) : window.open(file.file_url, '_blank')}
                                  >
                                    {isImg ? (
                                      <img src={file.file_url} alt={file.file_name} className="w-full h-16 object-cover opacity-80 group-hover:opacity-100 transition-opacity" />
                                    ) : (
                                      <div className="w-full h-16 bg-muted/20 flex flex-col items-center justify-center gap-1">
                                        <ImageIcon className="w-4 h-4 text-muted-foreground/60" />
                                        <span className="text-[10px] text-muted-foreground truncate px-1 w-full text-center">{isPdf ? '📄' : '📎'} {file.file_name}</span>
                                      </div>
                                    )}
                                  </button>
                                  {file.trade && (
                                    <span className="absolute top-1 left-1 text-[9px] bg-black/40 text-white px-1 py-0.5 rounded font-medium">
                                      {file.trade}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  <div className="flex justify-end gap-2 border-t pt-3">
                    <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => printScope(trade, edits)} disabled={edits.length === 0}>
                      <Printer className="w-3.5 h-3.5" /> Print
                    </Button>
                    <Button size="sm" className="gap-1.5 text-xs" onClick={() => saveItems(trade)} disabled={savingTrade === trade}>
                      {savingTrade === trade ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      {savingTrade === trade ? 'Saving...' : 'Save Changes'}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {sendScopeTrade && (
        <SendScopeDialog
          open={sendScopeOpen}
          onOpenChange={setSendScopeOpen}
          trade={sendScopeTrade}
          quoteId={quote.id}
          contractors={contractors}
        />
      )}

      {lightboxImages && (
        <AttachmentLightbox
          attachments={lightboxImages.images}
          startIndex={lightboxImages.index}
          onClose={() => setLightboxImages(null)}
        />
      )}

      {scheduleTrade && (
        <TradeScheduleDialog
          open={scheduleOpen}
          onOpenChange={setScheduleOpen}
          trade={scheduleTrade}
          quote={{ ...quote, trade_start_dates: localStartDates }}
          onSaved={(newDates) => setLocalStartDates(newDates)}
        />
      )}
    </div>
  );
}