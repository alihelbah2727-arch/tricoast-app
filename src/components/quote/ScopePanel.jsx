import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Printer, HardHat, Plus, Trash2, Pencil, Send, Upload, Image as ImageIcon, Loader2, UserCheck } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { CONSTRUCTION_ORDER, formatCurrency } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import SendScopeDialog from '@/components/quote/SendScopeDialog';

const TRADE_COLORS = {
  Plumbing: '#1B6CA8',
  Electrical: '#D4AC0D',
  HVAC: '#1B8A4A',
  Custom: '#8B5CF6',
};

export default function ScopePanel({ quote, services, onQuoteUpdate }) {
  const [editTrade, setEditTrade] = useState(null);
  const [editItems, setEditItems] = useState([]);
  const [sendScopeOpen, setSendScopeOpen] = useState(false);
  const [sendScopeTrade, setSendScopeTrade] = useState(null);
  const [showFinancials, setShowFinancials] = useState(true);
  const [showLineAmounts, setShowLineAmounts] = useState(true);
  const [showMgmtFee, setShowMgmtFee] = useState(true);
  const [showTotals, setShowTotals] = useState(true);
  const [tradeNotes, setTradeNotes] = useState({});
  const [tradeImages, setTradeImages] = useState({});
  const [uploadingTrade, setUploadingTrade] = useState(null);
  const [selectedContractors, setSelectedContractors] = useState({});
  const [contractorAssignedAt, setContractorAssignedAt] = useState({});

  const { data: contractors = [] } = useQuery({
    queryKey: ['contractors'],
    queryFn: async () => {
      const res = await base44.functions.invoke('getSharePointContractors', {});
      return res.data.contractors || [];
    },
  });

  const { data: attachments = [] } = useQuery({
    queryKey: ['attachments', quote?.id],
    queryFn: () => quote?.id ? base44.entities.QuoteAttachment.filter({ quote_id: quote.id }) : Promise.resolve([]),
  });

  const validServices = services
    .filter(s => s.category && s.line_item_name)
    .sort((a, b) => {
      const aIdx = CONSTRUCTION_ORDER.indexOf(a.service_type || a.category);
      const bIdx = CONSTRUCTION_ORDER.indexOf(b.service_type || b.category);
      return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
    });

  const groupedServices = {};
  validServices.forEach(s => {
    const key = s.service_type || s.category;
    if (!groupedServices[key]) groupedServices[key] = [];
    groupedServices[key].push(s);
  });

  const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];
  const getContractor = (trade) => selectedContractors[trade] || null;

  const getTradeItems = (trade) => {
    return validServices.filter(s => {
      if (s.is_custom && s.assigned_scopes?.length > 0) {
        return s.assigned_scopes.includes(trade);
      }
      if (trade === 'Labour') {
        const serviceKey = s.service_type || s.category;
        return !['Plumbing', 'Electrical', 'HVAC'].includes(serviceKey);
      }
      return (s.service_type || s.category) === trade;
    });
  };

  const openEdit = (trade) => {
    const itemsToEdit = getTradeItems(trade);
    setEditItems(itemsToEdit.map(s => ({ ...s })));
    setEditTrade(trade);
    const notes = itemsToEdit
      .filter(s => s.contractor_notes)
      .map(s => s.contractor_notes)
      .join('\n\n');
    setTradeNotes(prev => ({ ...prev, [trade]: notes || '' }));
  };

  const handleImageUpload = async (trade, e) => {
    const file = e.target.files?.[0];
    if (!file || !quote?.id) return;

    setUploadingTrade(trade);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      await base44.entities.QuoteAttachment.create({
        quote_id: quote.id,
        trade,
        file_name: file.name,
        file_url,
        file_type: file.type,
        file_size: file.size,
      });
      setTradeImages(prev => ({
        ...prev,
        [trade]: [...(prev[trade] || []), { file_name: file.name, file_url }],
      }));
    } catch (error) {
      console.error('Upload failed:', error);
    } finally {
      setUploadingTrade(null);
    }
  };

  const updateItem = (idx, field, value) => {
    setEditItems(prev => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: value };
      return next;
    });
  };

  const removeItem = (idx) => {
    setEditItems(prev => prev.filter((_, i) => i !== idx));
  };

  const addCustomItem = () => {
    setEditItems(prev => [...prev, { _custom: true, line_item_name: '', description: '', quantity: 1, custom_price: 0 }]);
  };

  const printScope = (trade, itemsOverride) => {
    const items = itemsOverride || groupedServices[trade];
    const contractor = getContractor(trade);
    const assignedAt = contractorAssignedAt[trade] ? format(new Date(contractorAssignedAt[trade]), 'MMMM d, yyyy h:mm a') : null;
    const color = TRADE_COLORS[trade] || '#1B2A4A';
    const printWindow = window.open('', '_blank');
    printWindow.document.write(`
      <html>
        <head>
          <title>Scope of Work – ${trade} – ${quote.quote_number}</title>
          <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body { font-family: -apple-system, sans-serif; color: #1a1a2e; padding: 40px; font-size: 12px; }
            .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 30px; border-bottom: 4px solid ${color}; padding-bottom: 20px; }
            .brand h1 { font-size: 20px; font-weight: 800; color: #1B2A4A; }
            .brand h1 span { color: #F26522; }
            .brand p { font-size: 10px; color: #888; margin-top: 4px; }
            .trade-badge { background: ${color}; color: white; padding: 8px 16px; border-radius: 8px; font-size: 14px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; }
            .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 24px; }
            .meta-box { background: #f8f9fa; border-radius: 8px; padding: 14px; }
            .meta-box h3 { font-size: 10px; text-transform: uppercase; color: #888; margin-bottom: 6px; font-weight: 600; letter-spacing: 0.5px; }
            .meta-box p { font-size: 12px; margin-bottom: 2px; }
            .meta-box .bold { font-weight: 600; }
            .scope-title { font-size: 15px; font-weight: 700; color: ${color}; margin-bottom: 12px; border-left: 4px solid ${color}; padding-left: 10px; }
            .item { padding: 10px 14px; border-bottom: 1px solid #f0f0f0; }
            .item:last-child { border-bottom: none; }
            .item:nth-child(even) { background: #fafafa; }
            .item-name { font-weight: 600; font-size: 12px; color: #1B2A4A; margin-bottom: 3px; }
            .item-desc { font-size: 11px; color: #555; line-height: 1.5; }
            .item-qty { font-size: 11px; color: #888; margin-top: 2px; }
            .items-wrapper { border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden; margin-bottom: 24px; }
            .footer { margin-top: 40px; padding-top: 16px; border-top: 2px solid #eee; display: flex; justify-content: space-between; font-size: 10px; color: #999; }
            .sig-box { margin-top: 40px; display: grid; grid-template-columns: 1fr 1fr; gap: 40px; }
            .sig-line { border-bottom: 1px solid #ccc; margin-bottom: 6px; height: 40px; }
            .sig-label { font-size: 10px; color: #888; }
            @media print { body { padding: 20px; } @page { margin: 0.5in; } }
          </style>
        </head>
        <body>
          <div class="header">
            <div class="brand">
              <h1><span>Tri Coast</span> Renovations</h1>
              <p>Scope of Work Document</p>
            </div>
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

          ${contractor ? `
          <div class="meta-grid" style="margin-bottom:24px;">
            <div class="meta-box" style="border-left:4px solid ${color};">
              <h3>Assigned Contractor</h3>
              <p class="bold">${contractor.name}</p>
              ${contractor.email ? `<p>${contractor.email}</p>` : ''}
              ${contractor.phone ? `<p>${contractor.phone}</p>` : ''}
              ${assignedAt ? `<p style="margin-top:6px;font-size:10px;color:#999;">Assigned: ${assignedAt}</p>` : ''}
            </div>
          </div>
          ` : ''}

          <div class="scope-title">${trade} Scope of Work</div>
           <div class="items-wrapper">
             ${items.filter(s => s.line_item_name).map((s) => {
               let parsedScopeDesc = {};
               if (s.scope_description) {
                 try { parsedScopeDesc = typeof s.scope_description === 'string' ? JSON.parse(s.scope_description) : s.scope_description; } catch { parsedScopeDesc = {}; }
               }

               let scopeDesc = '';
               if (parsedScopeDesc[trade]) scopeDesc = parsedScopeDesc[trade];
               else if (trade === 'Plumbing' && s.plumbing_description) scopeDesc = s.plumbing_description;
               else if (trade === 'Electrical' && s.electrical_description) scopeDesc = s.electrical_description;
               else if (trade === 'HVAC' && s.hvac_description) scopeDesc = s.hvac_description;
               else if (s.labour_description) scopeDesc = s.labour_description;
               else scopeDesc = s.description || '';

               const scopePrice = s.scope_labour_prices?.[trade] || 0;

               return `
               <div class="item">
                 ${scopeDesc ? `<div class="item-desc">${scopeDesc}</div>` : ''}
                 ${s.quantity > 1 ? `<div class="item-qty">Quantity: ${s.quantity}</div>` : ''}
                 ${scopePrice > 0 ? `<div class="item-qty" style="font-weight:600;color:#1B2A4A;">$${scopePrice.toFixed(2)}</div>` : ''}
               </div>
             `;
             }).join('')}
           </div>

          <div class="sig-box">
            <div>
              <div class="sig-line"></div>
              <div class="sig-label">Contractor Signature</div>
            </div>
            <div>
              <div class="sig-line"></div>
              <div class="sig-label">Date</div>
            </div>
          </div>

          <div class="footer">
            <span>Tri Coast Renovations • Home Depot Authorized Contractor</span>
            <span>Quote ${quote.quote_number} • ${trade} Scope</span>
          </div>
        </body>
      </html>
    `);
    printWindow.document.close();
    setTimeout(() => printWindow.print(), 250);
  };

  const handleToggleMgmtFee = async () => {
    if (onQuoteUpdate) {
      await onQuoteUpdate({ management_fee_enabled: !quote.management_fee_enabled });
    }
  };

  return (
    <div className="mt-8">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <HardHat className="w-5 h-5 text-secondary" />
          <h3 className="text-base font-bold text-foreground">Scope Documents by Trade</h3>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <Checkbox
              id="showFinancials"
              checked={showFinancials}
              onCheckedChange={setShowFinancials}
            />
            <label htmlFor="showFinancials" className="text-xs text-muted-foreground cursor-pointer">
              Show financials
            </label>
          </div>
          {showFinancials && (
            <>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="showLineAmounts"
                  checked={showLineAmounts}
                  onCheckedChange={setShowLineAmounts}
                />
                <label htmlFor="showLineAmounts" className="text-xs text-muted-foreground cursor-pointer">
                  Show line amounts
                </label>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="showTotals"
                  checked={showTotals}
                  onCheckedChange={setShowTotals}
                />
                <label htmlFor="showTotals" className="text-xs text-muted-foreground cursor-pointer">
                  Show totals
                </label>
              </div>
            </>
          )}
          <div className="flex items-center gap-2">
            <Checkbox
              id="mgmtFee"
              checked={quote.management_fee_enabled}
              onCheckedChange={handleToggleMgmtFee}
            />
            <label htmlFor="mgmtFee" className="text-xs text-muted-foreground cursor-pointer">
              Include MGMT fee
            </label>
          </div>
        </div>
      </div>

      {/* Cards — 2 columns instead of 3 for wider cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {TRADES.map(trade => {
          const contractor = getContractor(trade);
          const items = getTradeItems(trade);
          const color = TRADE_COLORS[trade] || '#1B2A4A';
          return (
            <div key={trade} className="border rounded-2xl p-4 bg-white shadow-md hover:shadow-lg transition-shadow duration-200">
              <div className="flex items-start justify-between mb-3">
                <div>
                  <div className="text-sm font-bold" style={{ color }}>{trade}</div>
                  <div className="text-xs text-muted-foreground mt-0.5">{items.length} item{items.length !== 1 ? 's' : ''}</div>
                </div>
                <div className="flex gap-1.5">
                  <Button size="sm" variant="ghost" className="gap-1 text-xs h-8 px-2" onClick={() => openEdit(trade)} disabled={items.length === 0}>
                    <Pencil className="w-3.5 h-3.5" /> Edit
                  </Button>
                  <Button size="sm" variant="outline" className="gap-1.5 text-xs h-8" onClick={() => printScope(trade)} disabled={items.length === 0}>
                    <Printer className="w-3.5 h-3.5" /> Print
                  </Button>
                  <Button size="sm" variant="outline" className="gap-1.5 text-xs h-8" onClick={() => {
                    setSendScopeTrade(trade);
                    setSendScopeOpen(true);
                  }} disabled={items.length === 0}>
                    <Send className="w-3.5 h-3.5" /> Send
                  </Button>
                </div>
              </div>
              <ul className="text-xs text-muted-foreground space-y-1 mb-3">
                {items.length > 0 ? (
                  <>
                    {items.slice(0, 4).map((s, i) => {
                      const basePrice = trade === 'Labour'
                        ? ['Labour', 'Plumbing', 'Electrical', 'HVAC'].reduce((sum, t) => sum + (s.scope_labour_prices?.[t] || 0), 0)
                        : s.scope_labour_prices?.[trade] || 0;
                      const scopePrice = quote.management_fee_enabled ? basePrice * 1.25 : basePrice;
                      let parsedScopeDesc = {};
                      if (s.scope_description) {
                        try { parsedScopeDesc = typeof s.scope_description === 'string' ? JSON.parse(s.scope_description) : s.scope_description; } catch { parsedScopeDesc = {}; }
                      }
                      let scopeDesc = '';
                      if (parsedScopeDesc[trade]) scopeDesc = parsedScopeDesc[trade];
                      else if (trade === 'Plumbing' && s.plumbing_description) scopeDesc = s.plumbing_description;
                      else if (trade === 'Electrical' && s.electrical_description) scopeDesc = s.electrical_description;
                      else if (trade === 'HVAC' && s.hvac_description) scopeDesc = s.hvac_description;
                      else if (trade === 'Labour' && s.labour_description) scopeDesc = s.labour_description;
                      else scopeDesc = s.description || '';
                      return (
                        <li key={i} className="space-y-0.5">
                          <div className="flex justify-between gap-2">
                            <span className="truncate font-medium text-foreground">• {s.line_item_name}</span>
                            {showFinancials && showLineAmounts && scopePrice > 0 && (
                              <span className="shrink-0 font-medium text-foreground">{formatCurrency(scopePrice)}</span>
                            )}
                          </div>
                          {scopeDesc && (
                            <div className="text-muted-foreground pl-3 leading-relaxed">{scopeDesc}</div>
                          )}
                        </li>
                      );
                    })}
                    {items.length > 4 && <li className="text-muted-foreground/60">+{items.length - 4} more</li>}
                  </>
                ) : (
                  <li className="text-muted-foreground/50 italic">No items assigned</li>
                )}
              </ul>
              {showFinancials && showTotals && items.length > 0 && (
                <div className="text-xs font-semibold text-foreground mb-2">
                  Scope Total: {formatCurrency(
                    (() => {
                      const base = trade === 'Labour'
                        ? items.reduce((sum, s) => sum + ['Labour', 'Plumbing', 'Electrical', 'HVAC'].reduce((t, k) => t + (s.scope_labour_prices?.[k] || 0), 0), 0)
                        : items.reduce((sum, s) => sum + (s.scope_labour_prices?.[trade] || 0), 0);
                      return quote.management_fee_enabled ? base * 1.25 : base;
                    })()
                  )}
                  {quote.management_fee_enabled && <span className="ml-1 text-muted-foreground font-normal">(incl. 25% mgmt fee)</span>}
                </div>
              )}
              {attachments.filter(a => a.trade === trade).length > 0 && (
                <div className="text-xs text-muted-foreground mb-2">
                  📎 {attachments.filter(a => a.trade === trade).length} image{attachments.filter(a => a.trade === trade).length !== 1 ? 's' : ''}
                </div>
              )}
              <div className="border-t pt-2">
                <label className="text-xs text-muted-foreground mb-1 flex items-center gap-1">
                  <UserCheck className="w-3 h-3" /> Contractor
                </label>
                <select
                  className="w-full text-xs border border-input rounded-md px-2 py-1.5 bg-transparent focus:outline-none focus:ring-1 focus:ring-ring"
                  value={selectedContractors[trade]?.name || ''}
                  onChange={e => {
                    const chosen = contractors.find(c => c.name === e.target.value) || null;
                    setSelectedContractors(prev => ({ ...prev, [trade]: chosen }));
                    if (chosen) {
                      setContractorAssignedAt(prev => ({ ...prev, [trade]: new Date().toISOString() }));
                    } else {
                      setContractorAssignedAt(prev => { const next = { ...prev }; delete next[trade]; return next; });
                    }
                  }}
                >
                  <option value="">— Select contractor —</option>
                  {contractors
                    .filter(c => trade === 'Labour' || c.trade === trade)
                    .map(c => (
                      <option key={c.name} value={c.name}>{c.name}</option>
                    ))}
                </select>
                {contractor && (
                  <div className="mt-1 text-xs text-muted-foreground">
                    {contractor.email && <div>{contractor.email}</div>}
                    {contractor.phone && <div>{contractor.phone}</div>}
                    {contractorAssignedAt[trade] && (
                      <div className="mt-1 text-muted-foreground/70">
                        Assigned: {format(new Date(contractorAssignedAt[trade]), 'MMM d, yyyy h:mm a')}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Send Scope Dialog */}
      {sendScopeTrade && (
        <SendScopeDialog
          open={sendScopeOpen}
          onOpenChange={setSendScopeOpen}
          trade={sendScopeTrade}
          quoteId={quote.id}
          contractors={contractors}
        />
      )}

      {/* Edit Scope Dialog */}
      <Dialog open={!!editTrade} onOpenChange={(open) => { if (!open) setEditTrade(null); }}>
        <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Scope — {editTrade}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {editItems.map((item, idx) => {
              const basePrice = editTrade === 'Labour'
                ? ['Labour', 'Plumbing', 'Electrical', 'HVAC'].reduce((sum, t) => sum + (item.scope_labour_prices?.[t] || 0), 0)
                : item.scope_labour_prices?.[editTrade] || 0;
              const scopePrice = quote.management_fee_enabled ? basePrice * 1.25 : basePrice;
              return (
                <div key={idx} className="bg-muted/30 rounded-lg p-3 border border-border/50 space-y-2">
                  <div className="flex gap-2 items-start">
                    <div className="flex-1">
                      <label className="text-xs text-muted-foreground mb-1 block">Line Item</label>
                      <Input
                        value={item.line_item_name}
                        onChange={e => updateItem(idx, 'line_item_name', e.target.value)}
                        placeholder="Line item name"
                        className="h-8 text-sm"
                      />
                    </div>
                    <div className="w-16 shrink-0">
                      <label className="text-xs text-muted-foreground mb-1 block">Qty</label>
                      <Input
                        type="number"
                        min="1"
                        value={item.quantity || 1}
                        onChange={e => updateItem(idx, 'quantity', parseInt(e.target.value) || 1)}
                        className="h-8 text-sm"
                      />
                    </div>
                    {item._custom ? (
                      <div className="w-28 shrink-0">
                        <label className="text-xs text-muted-foreground mb-1 block">Price ($)</label>
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          value={item.custom_price || 0}
                          onChange={e => updateItem(idx, 'custom_price', parseFloat(e.target.value) || 0)}
                          className="h-8 text-sm"
                        />
                      </div>
                    ) : scopePrice > 0 && (
                      <div className="shrink-0 text-right">
                        <label className="text-xs text-muted-foreground mb-1 block">Price</label>
                        <span className="text-sm font-semibold text-foreground">{formatCurrency(scopePrice)}</span>
                      </div>
                    )}
                    <button
                      className="mt-5 text-destructive hover:text-destructive/80 transition-colors"
                      onClick={() => removeItem(idx)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">Description</label>
                    <Input
                      value={item.description || ''}
                      onChange={e => updateItem(idx, 'description', e.target.value)}
                      placeholder="Description (optional)"
                      className="h-8 text-sm"
                    />
                  </div>
                </div>
              );
            })}
            <Button variant="outline" size="sm" onClick={addCustomItem} className="gap-2 w-full">
              <Plus className="w-4 h-4" /> Add Line Item
            </Button>
          </div>

          {/* Contractor Notes Section */}
          <div className="bg-muted/30 rounded-lg p-3 border border-border/50">
            <label className="text-xs font-semibold text-foreground mb-2 block">Contractor Notes / Special Instructions</label>
            <textarea
              className="w-full h-20 px-3 py-2 rounded-md border border-input bg-transparent text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none"
              value={tradeNotes[editTrade] || ''}
              onChange={e => setTradeNotes(prev => ({ ...prev, [editTrade]: e.target.value }))}
              placeholder="Add any special instructions or notes for the contractor..."
            />
          </div>

          {/* Trade Images Section */}
          <div className="bg-muted/30 rounded-lg p-3 border border-border/50">
            <label className="text-xs font-semibold text-foreground mb-2 block">Scope Images</label>
            <div className="space-y-2">
              {attachments.filter(a => a.trade === editTrade).map(img => (
                <div key={img.id} className="flex items-center justify-between bg-card rounded p-2 text-xs">
                  <span className="truncate flex items-center gap-2">
                    <ImageIcon className="w-3 h-3 text-muted-foreground" />
                    {img.file_name}
                  </span>
                </div>
              ))}
              <div className="relative">
                <input
                  type="file"
                  accept="image/*"
                  onChange={e => handleImageUpload(editTrade, e)}
                  disabled={uploadingTrade === editTrade}
                  className="absolute inset-0 opacity-0 cursor-pointer disabled:cursor-not-allowed"
                />
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2 w-full"
                  disabled={uploadingTrade === editTrade}
                >
                  {uploadingTrade === editTrade ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  {uploadingTrade === editTrade ? 'Uploading...' : 'Add Image'}
                </Button>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setEditTrade(null)}>Cancel</Button>
            <Button onClick={() => { printScope(editTrade, editItems); setEditTrade(null); }} className="gap-2">
              <Printer className="w-4 h-4" /> Print Scope
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}