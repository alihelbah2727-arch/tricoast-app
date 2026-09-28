import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { GitBranch, ExternalLink } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';

// Surfaces the AFS add-on changes (material price adjustments, added/removed
// materials, and service adjustments) for a job's parent quote inside the
// Material Order page. AFS adjustments live as ServiceLineItems on the AFS
// add-on child quote (category 'AFS Adjustment' / 'AFS Service Adjustment'),
// so they never appear in the parent quote's own material-line query — this
// section pulls them in so purchasing sees the configured AFS changes inline.
export default function AfsChangesSection({ quoteId }) {
  const { data: addons = [] } = useQuery({
    queryKey: ['afs-addons-for-material-order', quoteId],
    queryFn: async () => {
      const children = await base44.entities.Quote.filter({ parent_quote_id: quoteId });
      return (children || []).filter((q) => q.renovation_type === 'AFS Add-on');
    },
    enabled: !!quoteId,
    staleTime: 120000,
    refetchOnWindowFocus: false,
  });

  const addonIds = addons.map((a) => a.id);

  const { data: adjustmentByAddon = {} } = useQuery({
    queryKey: ['afs-adjustments-for-material-order', addonIds],
    queryFn: async () => {
      const map = {};
      await Promise.all(addonIds.map(async (aid) => {
        const lines = await base44.entities.ServiceLineItem.filter({ quote_id: aid });
        map[aid] = (lines || []).filter((s) =>
          s.category === 'AFS Adjustment' || s.category === 'AFS Service Adjustment'
        );
      }));
      return map;
    },
    enabled: addonIds.length > 0,
    staleTime: 120000,
    refetchOnWindowFocus: false,
  });

  if (addons.length === 0) return null;

  const rows = [];
  addons.forEach((a) => {
    (adjustmentByAddon[a.id] || []).forEach((s) => {
      rows.push({
        id: s.id,
        addonId: a.id,
        addonNumber: a.quote_number,
        description: s.line_item_name || s.description || '—',
        isService: s.category === 'AFS Service Adjustment',
        amount: Number(s.total_price || s.unit_price || 0),
      });
    });
  });

  if (rows.length === 0) return null;

  const netTotal = rows.reduce((sum, r) => sum + r.amount, 0);

  return (
    <Card className="p-4 mb-4 border-amber-200 bg-amber-50/40">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-md bg-amber-100">
            <GitBranch className="w-4 h-4 text-amber-700" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">AFS Changes</h3>
            <p className="text-xs text-muted-foreground">
              {addons.length} AFS add-on{addons.length !== 1 ? 's' : ''} configured · {rows.length} adjustment{rows.length !== 1 ? 's' : ''}
            </p>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Net AFS total</div>
          <div className={`text-sm font-semibold ${netTotal >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
            {netTotal >= 0 ? '+' : '-'}{formatCurrency(Math.abs(netTotal))}
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-muted-foreground border-b">
              <th className="text-left font-medium py-1.5 pr-3">Change</th>
              <th className="text-left font-medium py-1.5 pr-3">Type</th>
              <th className="text-left font-medium py-1.5 pr-3">Add-on</th>
              <th className="text-right font-medium py-1.5">Amount</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="py-1.5 pr-3 text-foreground">{r.description}</td>
                <td className="py-1.5 pr-3">
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${r.isService ? 'bg-violet-100 text-violet-700' : 'bg-amber-100 text-amber-800'}`}>
                    {r.isService ? 'Service' : 'Material'}
                  </span>
                </td>
                <td className="py-1.5 pr-3">
                  <Link to={`/quote/${r.addonId}`} className="inline-flex items-center gap-1 text-primary hover:underline">
                    {r.addonNumber || 'Add-on'} <ExternalLink className="w-3 h-3" />
                  </Link>
                </td>
                <td className={`py-1.5 text-right font-semibold ${r.amount >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                  {r.amount >= 0 ? '+' : '-'}{formatCurrency(Math.abs(r.amount))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}