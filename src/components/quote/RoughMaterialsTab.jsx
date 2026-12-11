import React, { useState, useEffect, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Hammer, ExternalLink, ArrowLeftRight, Save, Loader2, Send, Sparkles } from 'lucide-react';
import RoughMaterialRunProgress from '@/components/roughmaterials/RoughMaterialRunProgress';
import { useRoughMaterialRun } from '@/lib/useRoughMaterialRun';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { formatCurrency } from '@/lib/quoteUtils';
import { toast } from 'sonner';
import SendPODialog from '@/components/materialorders/SendPODialog';
import { getPOBrand, getPOBrandHeaderHtml } from '@/lib/poBrands';

export default function RoughMaterialsTab({ quoteNumber, quoteId, customerName, vendors = [], stores = [] }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [edits, setEdits] = useState({}); // { [itemId]: { store_qty, shop_qty } }
  const [saving, setSaving] = useState(false);
  const [sendDialog, setSendDialog] = useState(null); // 'store' | 'shop' | null
  const [sendingRoughPO, setSendingRoughPO] = useState(false);
  const [polling, setPolling] = useState(false);

  // Generation runs to completion in the background; this only starts it and follows progress.
  const {
    run,
    starting,
    error: runError,
    start,
    resume,
    running,
  } = useRoughMaterialRun({
    quote: { id: quoteId, quote_number: quoteNumber },
    onCompleted: () => {
      queryClient.invalidateQueries({ queryKey: ['roughMaterialLists', quoteNumber] });
      setPolling(true);
    },
  });
  const generating = starting || running;

  const { data: roughListData, isLoading } = useQuery({
    queryKey: ['roughMaterialLists', quoteNumber],
    // The newest list comes back already ordered and limited by the read; the
    // version count is a count, so no list has to be sorted or measured here.
    queryFn: async () => {
      const [newest, versions] = await Promise.all([
        base44.entities.RoughMaterialList.filter(
          { quote_number: quoteNumber },
          { sort: '-created_date', limit: 1 },
        ),
        base44.entities.RoughMaterialList.count({ quote_number: quoteNumber }),
      ]);
      const rows = Array.isArray(newest) ? newest : newest?.items || [];
      return { latest: rows[0] || null, versions };
    },
    enabled: !!quoteNumber,
    refetchInterval: polling ? 4000 : false,
  });

  const latestList = roughListData?.latest || null;
  const roughListVersions = roughListData?.versions || 0;

  const { data: roughItems = [], isLoading: loadingItems } = useQuery({
    queryKey: ['roughMaterialItems', latestList?.id],
    queryFn: () => base44.entities.RoughMaterialItem.filter({ list_id: latestList.id }),
    enabled: !!latestList?.id,
    refetchInterval: polling ? 4000 : false,
  });

  // Stop polling once items arrive
  useEffect(() => {
    if (roughItems.length > 0 && polling) {
      setPolling(false);
      toast.success(`${roughItems.length} rough material item${roughItems.length !== 1 ? 's' : ''} generated`);
    }
  }, [roughItems.length, polling]);

  // Real-time subscription: start polling when a RoughMaterialList is created for this quote
  useEffect(() => {
    if (!quoteNumber) return;
    const unsub = base44.entities.RoughMaterialList.subscribe((event) => {
      if (event.type === 'create' && (event.data?.quote_number === quoteNumber || event.data?.quote_id === quoteId)) {
        queryClient.invalidateQueries({ queryKey: ['roughMaterialLists', quoteNumber] });
        setPolling(true);
      }
    });
    return unsub;
  }, [quoteNumber, quoteId, queryClient]);

  const handleGenerate = async () => {
    if (!quoteId) return;
    const record = await start('tab');
    if (record) {
      toast.success('Rough materials generation started — it finishes on its own');
      setPolling(true);
    }
  };

  const getVal = (item, field) => {
    if (edits[item.id] && edits[item.id][field] !== undefined) return edits[item.id][field];
    return item[field] ?? 0;
  };

  const handleChange = (itemId, field, value) => {
    const num = Math.max(0, parseInt(value) || 0);
    setEdits(prev => ({ ...prev, [itemId]: { ...prev[itemId], [itemId]: itemId, [field]: num } }));
  };

  const handleSwap = (item) => {
    const storeQty = getVal(item, 'store_qty');
    const shopQty = getVal(item, 'shop_qty');
    setEdits(prev => ({
      ...prev,
      [item.id]: { ...prev[item.id], store_qty: shopQty, shop_qty: storeQty },
    }));
  };

  const hasChanges = Object.keys(edits).length > 0;

  // Build the outgoing PO item list: all items with qty > 0
  const buildItemsToSend = (type) => {
    return roughItems.map(item => {
      const editsForItem = edits[item.id] || {};
      return {
        ...item,
        store_qty: parseInt(editsForItem.store_qty ?? item.store_qty ?? 0) || 0,
        shop_qty: parseInt(editsForItem.shop_qty ?? item.shop_qty ?? 0) || 0,
      };
    }).filter(i => (type === 'store' ? i.store_qty : i.shop_qty) > 0);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const updates = Object.entries(edits).map(([itemId, changes]) =>
        base44.entities.RoughMaterialItem.update(itemId, {
          store_qty: changes.store_qty ?? roughItems.find(i => i.id === itemId)?.store_qty ?? 0,
          shop_qty: changes.shop_qty ?? roughItems.find(i => i.id === itemId)?.shop_qty ?? 0,
        })
      );
      await Promise.all(updates);
      setEdits({});
      queryClient.invalidateQueries({ queryKey: ['roughMaterialItems', latestList?.id] });
      toast.success('Quantities saved');
    } catch {
      toast.error('Failed to save quantities');
    } finally {
      setSaving(false);
    }
  };

  const buildRoughPOHtml = (type, storeInfo = null, vendor = null) => {
    const filtered = buildItemsToSend(type);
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
    return `<div style="font-family:'Inter',-apple-system,sans-serif;color:#1a1a2e;font-size:12px;margin-bottom:48px"><div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:24px;border-bottom:3px solid #F26522;padding-bottom:16px"><div>${getPOBrandHeaderHtml('TriCoast', { poTypeLabel: 'Rough Materials PO' })}</div><div style="text-align:right"><p style="font-size:12px;font-weight:600;margin:0">${quoteNumber || '—'}</p><p style="font-size:11px;color:#666;margin:2px 0">${customerName || '—'}</p><p style="font-size:11px;font-weight:600;color:#F26522;margin:2px 0">${typeLabel}</p><p style="font-size:11px;color:#888;margin:2px 0">${format(new Date(),'MMM d, yyyy')}</p>${vendorLines}</div></div><table style="width:100%;border-collapse:collapse;margin-bottom:16px"><thead><tr><th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">Description</th><th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">SKU</th><th style="background:#1B2A4A;color:white;text-align:center;padding:8px 12px;font-size:11px">Qty</th><th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">Unit</th><th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">Colour</th><th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">Notes</th><th style="background:#1B2A4A;color:white;text-align:right;padding:8px 12px;font-size:11px">Unit Price</th><th style="background:#1B2A4A;color:white;text-align:right;padding:8px 12px;font-size:11px">Total</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td colspan="7" style="padding:10px 12px;font-weight:700;background:#1B2A4A;color:white;font-size:12px">Total</td><td style="padding:10px 12px;text-align:right;font-weight:700;background:#1B2A4A;color:white;font-size:12px">$${totalAmount.toFixed(2)}</td></tr></tfoot></table></div>`;
  };

  const handleSendRoughPO = async (toEmail, ccEmails, message, selectedStore, selectedVendor) => {
    if (!toEmail?.trim()) { toast.error('Please enter recipient email'); return; }
    setSendingRoughPO(true);
    try {
      const typeLabel = sendDialog === 'store' ? 'Store Order' : 'Shop Inventory';
      const poHtml = buildRoughPOHtml(sendDialog, selectedStore, selectedVendor);
      const recipients = [toEmail, ...ccEmails.filter(e => e?.trim())];
      const messageBlock = message ? `<p style="background:#f8f9fa;border-left:3px solid #F26522;padding:10px 14px;margin:16px 0;font-style:italic;color:#444">${message}</p>` : '';
      const body = `<p>Please find the Rough Materials Purchase Order (${typeLabel}) for <strong>${customerName || 'the customer'}</strong> (Quote: ${quoteNumber || '—'}).</p>${messageBlock}<p>Best regards,<br/>Tri Coast Renovations</p>`;
      await base44.functions.invoke('sendPOEmail', {
        to: recipients,
        subject: `Rough Materials PO (${typeLabel}) — ${quoteNumber || ''} (${customerName || ''})`,
        body,
        po_html: poHtml,
        po_filename: `RoughMaterials-${typeLabel.replace(/\s/g, '')}-${quoteNumber || 'order'}.pdf`,
        quote_number: quoteNumber,
        customer_name: customerName,
      });
      toast.success(`Rough Materials PO sent to ${recipients.join(', ')}`);
      setSendDialog(null);
    } catch {
      toast.error('Failed to send Rough Materials PO');
    } finally {
      setSendingRoughPO(false);
    }
  };

  if (isLoading) {
    return <div className="flex justify-center py-8"><div className="w-6 h-6 border-2 border-muted border-t-primary rounded-full animate-spin" /></div>;
  }

  if (!latestList || (polling && roughItems.length === 0)) {
    return (
      <div className="text-center py-10 space-y-3">
        <div className="w-12 h-12 rounded-xl bg-amber-100 flex items-center justify-center mx-auto">
          {generating || polling ? (
            <Loader2 className="w-6 h-6 text-amber-600 animate-spin" />
          ) : (
            <Hammer className="w-6 h-6 text-amber-600" />
          )}
        </div>
        {run ? (
          <div className="max-w-xl mx-auto text-left">
            <RoughMaterialRunProgress
              run={run}
              onRetry={run.status === 'failed' ? handleGenerate : resume}
              retrying={starting}
            />
            {runError && <p className="text-xs text-red-600 mt-2 text-center">{runError}</p>}
          </div>
        ) : (
          <>
            <p className="text-sm font-medium text-muted-foreground">No rough materials generated yet</p>
            <Button
              size="sm"
              className="gap-2"
              onClick={handleGenerate}
              disabled={generating}
            >
              {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {generating ? 'Starting…' : 'Generate Rough Materials'}
            </Button>
          </>
        )}
      </div>
    );
  }

  const totalAmount = roughItems.reduce((sum, item) => {
    const qty = (getVal(item, 'store_qty')) + (getVal(item, 'shop_qty'));
    return sum + qty * (item.unit_price || 0);
  }, 0);

  return (
    <div>
      {generating && (
        <div className="mb-3">
          <RoughMaterialRunProgress
            run={run}
            onRetry={run?.status === 'failed' ? handleGenerate : resume}
            retrying={starting}
          />
        </div>
      )}
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs text-muted-foreground">
          Generated {new Date(latestList.created_date).toLocaleDateString()} · {roughItems.length} items
          {roughListVersions > 1 && ` · ${roughListVersions} versions`}
        </p>
        <div className="flex items-center gap-2">
          {hasChanges && (
            <Button
              size="sm"
              className="gap-1.5 text-xs h-7"
              onClick={handleSave}
              disabled={saving}
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Save
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 text-xs h-7 border-blue-200 text-blue-700 hover:bg-blue-50"
            onClick={() => setSendDialog('store')}
          >
            <Send className="w-3.5 h-3.5" /> Send Store
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 text-xs h-7 border-purple-200 text-purple-700 hover:bg-purple-50"
            onClick={() => setSendDialog('shop')}
          >
            <Send className="w-3.5 h-3.5" /> Send Shop
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5 text-xs text-amber-700 hover:bg-amber-50"
            onClick={() => navigate(`/rough-materials-advisor`)}
          >
            <ExternalLink className="w-3.5 h-3.5" /> View in Advisor
          </Button>
        </div>
      </div>

      {loadingItems ? (
        <div className="flex justify-center py-6"><div className="w-5 h-5 border-2 border-muted border-t-primary rounded-full animate-spin" /></div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                <th className="text-left py-2 px-2 text-xs text-muted-foreground font-medium">Description</th>
                <th className="text-left py-2 px-2 text-xs text-muted-foreground font-medium">SKU</th>
                <th className="text-center py-2 px-2 text-xs text-muted-foreground font-medium">Store Qty</th>
                <th className="text-center py-2 px-2 text-xs text-muted-foreground font-medium w-8"></th>
                <th className="text-center py-2 px-2 text-xs text-muted-foreground font-medium">Shop Qty</th>
                <th className="text-left py-2 px-2 text-xs text-muted-foreground font-medium">Unit</th>
                <th className="text-right py-2 px-2 text-xs text-muted-foreground font-medium">Unit Price</th>
                <th className="text-right py-2 px-2 text-xs text-muted-foreground font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {roughItems.map((item, i) => {
                const storeQty = getVal(item, 'store_qty');
                const shopQty = getVal(item, 'shop_qty');
                const qty = storeQty + shopQty;
                const isDirty = !!edits[item.id];
                return (
                  <tr key={item.id || i} className={`border-b border-border/50 ${isDirty ? 'bg-amber-50/60' : i % 2 === 0 ? '' : 'bg-muted/20'}`}>
                    <td className="py-2 px-2 font-medium">{item.description || '—'}</td>
                    <td className="py-2 px-2 text-muted-foreground font-mono text-xs">{item.sku || '—'}</td>
                    <td className="py-1.5 px-2 text-center">
                      <Input
                        type="number"
                        value={storeQty}
                        onChange={e => handleChange(item.id, 'store_qty', e.target.value)}
                        className="h-7 w-16 text-center text-xs mx-auto"
                        min={0}
                      />
                    </td>
                    <td className="py-1.5 px-1 text-center">
                      <button
                        onClick={() => handleSwap(item)}
                        className="p-1 rounded hover:bg-amber-100 text-amber-600 transition-colors"
                        title="Swap Store ↔ Shop"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                      </button>
                    </td>
                    <td className="py-1.5 px-2 text-center">
                      <Input
                        type="number"
                        value={shopQty}
                        onChange={e => handleChange(item.id, 'shop_qty', e.target.value)}
                        className="h-7 w-16 text-center text-xs mx-auto"
                        min={0}
                      />
                    </td>
                    <td className="py-2 px-2 text-muted-foreground">{item.unit || '—'}</td>
                    <td className="py-2 px-2 text-right">{item.unit_price ? formatCurrency(item.unit_price) : '—'}</td>
                    <td className="py-2 px-2 text-right font-semibold">{item.unit_price ? formatCurrency(qty * item.unit_price) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
            {totalAmount > 0 && (
              <tfoot>
                <tr className="border-t border-border">
                  <td colSpan={7} className="py-2 px-2 text-sm font-semibold text-right">Total</td>
                  <td className="py-2 px-2 text-right font-bold">{formatCurrency(totalAmount)}</td>
                </tr>
              </tfoot>
            )}
          </table>
          {roughItems.length === 0 && (
            <p className="text-center text-sm text-muted-foreground py-6">No items in this rough materials list.</p>
          )}
        </div>
      )}

      <SendPODialog
        open={!!sendDialog}
        onClose={() => setSendDialog(null)}
        onSend={handleSendRoughPO}
        sending={sendingRoughPO}
        poNumber={`${quoteNumber || ''} — Rough Materials`}
        vendors={vendors.filter(v => v.email)}
        stores={stores}
        poDetails={(() => {
          const filtered = buildItemsToSend(sendDialog);
          const total = filtered.reduce((sum, item) => {
            const qty = sendDialog === 'store' ? item.store_qty : item.shop_qty;
            return sum + qty * (item.unit_price || 0);
          }, 0);
          return { quoteNumber: `${quoteNumber || ''} — Rough Materials (${sendDialog === 'store' ? 'Store' : 'Shop'})`, customerName, total, itemCount: filtered.length };
        })()}
        onBuildPreview={(selectedStore, selectedVendor) => buildRoughPOHtml(sendDialog, selectedStore, selectedVendor)}
      />
    </div>
  );
}