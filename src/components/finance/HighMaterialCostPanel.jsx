import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AlertTriangle, ExternalLink, Package } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';

/**
 * Finance Hub "Material Cost Flags" tab. Lists every active sold quote whose
 * net material cost exceeds the 30% threshold — the same jobs the
 * notifyHighMaterialCost alert fires on — so finance can review them all in
 * one place instead of chasing individual in-app notifications.
 */
export default function HighMaterialCostPanel() {
  const { data, isLoading } = useQuery({
    queryKey: ['high-material-cost-quotes'],
    queryFn: async () => {
      const res = await base44.functions.invoke('getHighMaterialCostQuotes', {});
      return res.data;
    },
    staleTime: 60000,
  });

  if (isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  }

  const flagged = data?.flagged || [];
  const threshold = data?.threshold_pct || 30;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Material Cost Flags</h2>
          <p className="text-sm text-muted-foreground">
            Sold jobs where net material cost exceeds {threshold}% of the job subtotal
          </p>
        </div>
        {flagged.length > 0 && (
          <Badge className="bg-rose-600 text-white">{flagged.length} flagged</Badge>
        )}
      </div>

      {flagged.length === 0 ? (
        <Card className="p-8 text-center border-emerald-200 bg-emerald-50/50">
          <Package className="w-10 h-10 text-emerald-600 mx-auto mb-3" />
          <p className="font-semibold text-emerald-900">No material cost flags</p>
          <p className="text-sm text-emerald-700 mt-1">
            All sold jobs are within the {threshold}% net-material threshold.
          </p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="text-left font-medium px-4 py-2.5">Customer</th>
                  <th className="text-left font-medium px-4 py-2.5">Quote</th>
                  <th className="text-left font-medium px-4 py-2.5">Reno</th>
                  <th className="text-left font-medium px-4 py-2.5">Rep</th>
                  <th className="text-right font-medium px-4 py-2.5">Net Material</th>
                  <th className="text-right font-medium px-4 py-2.5">Subtotal</th>
                  <th className="text-right font-medium px-4 py-2.5">Net %</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {flagged.map((f) => (
                  <tr key={f.quote_id} className="hover:bg-muted/30">
                    <td className="px-4 py-2.5 font-medium truncate max-w-[180px]">{f.customer_name}</td>
                    <td className="px-4 py-2.5 font-mono text-xs">{f.quote_number || '—'}</td>
                    <td className="px-4 py-2.5 truncate max-w-[140px]">{f.renovation_type}</td>
                    <td className="px-4 py-2.5 truncate max-w-[120px]">{f.sales_rep_name || '—'}</td>
                    <td className="px-4 py-2.5 text-right">${f.net_material_cost.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                    <td className="px-4 py-2.5 text-right">${f.subtotal_before_markup.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                    <td className="px-4 py-2.5 text-right">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-semibold text-xs">
                        <AlertTriangle className="w-3 h-3" />
                        {f.material_pct}%
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Link to={`/quote/${f.quote_id}`} className="inline-flex items-center gap-1 text-primary hover:underline text-xs font-medium">
                        Open <ExternalLink className="w-3 h-3" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}