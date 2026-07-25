import React, { useState, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Hammer, ExternalLink, ArrowLeftRight, Save, Loader2, Send } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { formatCurrency } from '@/lib/quoteUtils';
import { toast } from 'sonner';
import SendRoughMaterialsDialog from '@/components/roughmaterials/SendRoughMaterialsDialog';

export default function RoughMaterialsTab({ quoteNumber, quoteId, customerName }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [edits, setEdits] = useState({}); // { [itemId]: { store_qty, shop_qty } }
  const [saving, setSaving] = useState(false);
  const [sendDialog, setSendDialog] = useState(null); // 'store' | 'shop' | null

  const { data: roughLists = [], isLoading } = useQuery({
    queryKey: ['roughMaterialLists', quoteNumber],
    queryFn: () => base44.entities.RoughMaterialList.filter({ quote_number: quoteNumber }),
    enabled: !!quoteNumber,
  });

  const latestList = roughLists.sort((a, b) => new Date(b.created_date) - new Date(a.created_date))[0];

  const { data: roughItems = [], isLoading: loadingItems } = useQuery({
    queryKey: ['roughMaterialItems', latestList?.id],
    queryFn: () => base44.entities.RoughMaterialItem.filter({ list_id: latestList.id }),
    enabled: !!latestList?.id,
  });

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

  if (isLoading) {
    return <div className="flex justify-center py-8"><div className="w-6 h-6 border-2 border-muted border-t-primary rounded-full animate-spin" /></div>;
  }

  if (!latestList) {
    return (
      <div className="text-center py-10 space-y-3">
        <div className="w-12 h-12 rounded-xl bg-amber-100 flex items-center justify-center mx-auto">
          <Hammer className="w-6 h-6 text-amber-600" />
        </div>
        <p className="text-sm font-medium text-muted-foreground">No rough materials generated yet</p>
        <Button
          variant="outline"
          size="sm"
          className="gap-2 border-amber-300 text-amber-700 hover:bg-amber-50"
          onClick={() => navigate(`/rough-materials-advisor?quote=${encodeURIComponent(quoteNumber)}`)}
        >
          <Hammer className="w-4 h-4" /> Generate Rough Materials
        </Button>
      </div>
    );
  }

  const totalAmount = roughItems.reduce((sum, item) => {
    const qty = (getVal(item, 'store_qty')) + (getVal(item, 'shop_qty'));
    return sum + qty * (item.unit_price || 0);
  }, 0);

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs text-muted-foreground">
          Generated {new Date(latestList.created_date).toLocaleDateString()} · {roughItems.length} items
          {roughLists.length > 1 && ` · ${roughLists.length} versions`}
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

      {sendDialog && (
        <SendRoughMaterialsDialog
          open={!!sendDialog}
          onClose={() => setSendDialog(null)}
          type={sendDialog}
          items={roughItems.map(item => ({
            ...item,
            store_qty: edits[item.id]?.store_qty ?? item.store_qty ?? 0,
            shop_qty: edits[item.id]?.shop_qty ?? item.shop_qty ?? 0,
          }))}
          quoteNumber={quoteNumber}
          customerName={customerName}
        />
      )}
    </div>
  );
}