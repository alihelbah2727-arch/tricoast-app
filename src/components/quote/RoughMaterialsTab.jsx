import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Hammer, ExternalLink } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { formatCurrency } from '@/lib/quoteUtils';

export default function RoughMaterialsTab({ quoteNumber, quoteId }) {
  const navigate = useNavigate();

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
    const qty = (item.store_qty || 0) + (item.shop_qty || 0);
    return sum + qty * (item.unit_price || 0);
  }, 0);

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <div>
          <p className="text-xs text-muted-foreground">
            Generated {new Date(latestList.created_date).toLocaleDateString()} · {roughItems.length} items
            {roughLists.length > 1 && ` · ${roughLists.length} versions`}
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="gap-1.5 text-xs text-amber-700 hover:bg-amber-50"
          onClick={() => navigate(`/rough-materials-advisor`)}
        >
          <ExternalLink className="w-3.5 h-3.5" /> View in Advisor
        </Button>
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
                <th className="text-center py-2 px-2 text-xs text-muted-foreground font-medium">Shop Qty</th>
                <th className="text-left py-2 px-2 text-xs text-muted-foreground font-medium">Unit</th>
                <th className="text-right py-2 px-2 text-xs text-muted-foreground font-medium">Unit Price</th>
                <th className="text-right py-2 px-2 text-xs text-muted-foreground font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {roughItems.map((item, i) => {
                const qty = (item.store_qty || 0) + (item.shop_qty || 0);
                return (
                  <tr key={item.id || i} className={`border-b border-border/50 ${i % 2 === 0 ? '' : 'bg-muted/20'}`}>
                    <td className="py-2 px-2 font-medium">{item.description || '—'}</td>
                    <td className="py-2 px-2 text-muted-foreground font-mono text-xs">{item.sku || '—'}</td>
                    <td className="py-2 px-2 text-center">{item.store_qty || 0}</td>
                    <td className="py-2 px-2 text-center">{item.shop_qty || 0}</td>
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
                  <td colSpan={6} className="py-2 px-2 text-sm font-semibold text-right">Total</td>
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
    </div>
  );
}