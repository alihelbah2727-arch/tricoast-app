import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { ChevronDown, ChevronUp, Package2 } from 'lucide-react';

export default function JobRoughMaterials({ quoteId }) {
  const [open, setOpen] = useState(false);

  const { data: roughList } = useQuery({
    queryKey: ['roughList', quoteId],
    queryFn: async () => {
      const lists = await base44.entities.RoughMaterialList.filter({ quote_id: quoteId });
      return lists[0] || null;
    },
    enabled: !!quoteId,
  });

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['roughItems', roughList?.id],
    queryFn: () => base44.entities.RoughMaterialItem.filter({ list_id: roughList.id }, 'sort_order', 200),
    enabled: !!roughList?.id && open,
  });

  if (!roughList) return null;

  return (
    <div className="border-t">
      <button
        className="w-full flex items-center justify-between px-5 py-3 hover:bg-muted/20 transition-colors text-left"
        onClick={() => setOpen(v => !v)}
      >
        <div className="flex items-center gap-2">
          <Package2 className="w-4 h-4 text-purple-600" />
          <span className="text-sm font-semibold text-purple-800">Rough Materials List</span>
          <span className="text-xs text-purple-600 bg-purple-50 border border-purple-200 px-1.5 py-0.5 rounded-full">
            {roughList.item_count || '?'} items
          </span>
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>

      {open && (
        <div className="px-5 pb-4 bg-purple-50/40">
          {isLoading ? (
            <div className="py-4 flex justify-center">
              <div className="w-5 h-5 border-2 border-purple-300 border-t-purple-600 rounded-full animate-spin" />
            </div>
          ) : (
            <div className="border rounded-lg overflow-hidden bg-white">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-purple-900 text-white">
                    <th className="text-left px-3 py-2 font-medium">Description</th>
                    <th className="text-left px-3 py-2 font-medium hidden sm:table-cell">SKU</th>
                    <th className="text-center px-3 py-2 font-medium w-16">Store</th>
                    <th className="text-center px-3 py-2 font-medium w-16">Shop</th>
                    <th className="text-left px-3 py-2 font-medium hidden md:table-cell">Colour</th>
                    <th className="text-left px-3 py-2 font-medium hidden lg:table-cell">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {items.map((item, idx) => (
                    <tr key={item.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-purple-50/40'}>
                      <td className="px-3 py-2 font-medium">{item.description}</td>
                      <td className="px-3 py-2 font-mono text-muted-foreground hidden sm:table-cell">{item.sku || '—'}</td>
                      <td className="px-3 py-2 text-center">{item.store_qty || 0}</td>
                      <td className="px-3 py-2 text-center">{item.shop_qty || 0}</td>
                      <td className="px-3 py-2 hidden md:table-cell">{item.colour || '—'}</td>
                      <td className="px-3 py-2 text-muted-foreground truncate max-w-[180px] hidden lg:table-cell">{item.notes || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-xs text-muted-foreground px-3 py-2 border-t">{items.length} items total</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}