import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { GitBranch, ExternalLink, Send } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';

// Surfaces the AFS material changes for a job inside the Material Order page.
// AFS adjustments live as ServiceLineItems (category 'AFS Adjustment') on the
// AFS add-on child quote; the full original→new pricing for each changed line
// is mirrored on that same add-on as archived MaterialLineItems (source
// 'AFS Archive'). We join the two so purchasing sees exactly which fields
// changed — Material, SKU, Qty, Original price, New AFS price, and the diff.
const CHANGE_TYPES = {
  added: { label: 'Added', cls: 'bg-emerald-100 text-emerald-700' },
  adjusted: { label: 'Price Change', cls: 'bg-blue-100 text-blue-700' },
  removed: { label: 'Removed', cls: 'bg-red-100 text-red-700' },
};

function parseChange(line) {
  // line_item_name patterns (from createAfsAddon):
  //   "Added after signing — {material}"
  //   "AFS price adjustment — {material}"
  //   "Removed after signing — {material}"
  const name = line.line_item_name || '';
  let type = 'adjusted';
  if (/^Added after signing/i.test(name)) type = 'added';
  else if (/^Removed after signing/i.test(name)) type = 'removed';
  const material = name.split('—').slice(1).join('—').trim() || name;
  // description carries "(SKU: {sku})"
  const skuMatch = (line.description || '').match(/SKU:\s*([^)\n]+)/i);
  const sku = skuMatch ? skuMatch[1].trim() : '';
  return { type, material, sku };
}

export default function AfsChangesSection({ quoteId, onSendAfsPO }) {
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

  const { data: detailByAddon = {} } = useQuery({
    queryKey: ['afs-detail-for-material-order', addonIds],
    queryFn: async () => {
      const map = {};
      await Promise.all(addonIds.map(async (aid) => {
        const [services, materials] = await Promise.all([
          base44.entities.ServiceLineItem.filter({ quote_id: aid }),
          base44.entities.MaterialLineItem.filter({ quote_id: aid }),
        ]);
        const adjustments = (services || []).filter((s) => s.category === 'AFS Adjustment');
        const archives = (materials || []).filter((m) => m.source === 'AFS Archive');
        map[aid] = { adjustments, archives };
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
    const { adjustments = [], archives = [] } = detailByAddon[a.id] || {};
    const archiveByName = {};
    archives.forEach((m) => {
      const key = (m.material || '').trim().toLowerCase();
      if (key) archiveByName[key] = m;
    });

    adjustments.forEach((s) => {
      const { type, material, sku } = parseChange(s);
      const archive = archiveByName[material.trim().toLowerCase()];
      const original = archive
        ? Number(archive.retail) > 0 ? Number(archive.retail) : Number(archive.total_allowance || 0)
        : (type === 'removed' ? Math.abs(Number(s.total_price || s.unit_price || 0)) : 0);
      const newPrice = archive ? Number(archive.price_per_unit_sold || 0) : 0;
      const qty = archive ? Number(archive.quantity || 1) : 1;
      rows.push({
        id: s.id,
        addonId: a.id,
        addonNumber: a.quote_number,
        type,
        material,
        sku: sku || (archive && archive.sku) || '',
        qty,
        original,
        newPrice,
        amount: Number(s.total_price || s.unit_price || 0),
      });
    });
  });

  if (rows.length === 0) return null;

  const netTotal = rows.reduce((sum, r) => sum + r.amount, 0);
  // Only materials with a positive new AFS price are actionable PO line items
  // (removed items show $0 / negative and don't belong on an outgoing order).
  const poRows = rows.filter((r) => r.newPrice > 0);

  return (
    <Card className="p-4 mb-4 border-amber-200 bg-amber-50/40">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-md bg-amber-100">
            <GitBranch className="w-4 h-4 text-amber-700" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">AFS Material Changes</h3>
            <p className="text-xs text-muted-foreground">
              {addons.length} AFS add-on{addons.length !== 1 ? 's' : ''} configured · {rows.length} material change{rows.length !== 1 ? 's' : ''}
            </p>
          </div>
        </div>
        <div className="text-right flex items-end gap-3">
          <div>
            <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Net AFS total</div>
            <div className={`text-sm font-semibold ${netTotal >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
              {netTotal >= 0 ? '+' : '-'}{formatCurrency(Math.abs(netTotal))}
            </div>
          </div>
          {onSendAfsPO && poRows.length > 0 && (
            <button
              onClick={() => onSendAfsPO(poRows)}
              className="inline-flex items-center gap-1.5 text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 rounded-md px-3 py-1.5 shadow-sm"
            >
              <Send className="w-3.5 h-3.5" /> Send AFS PO
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-muted-foreground border-b">
              <th className="text-left font-medium py-1.5 pr-3">Type</th>
              <th className="text-left font-medium py-1.5 pr-3">Material</th>
              <th className="text-left font-medium py-1.5 pr-3">SKU</th>
              <th className="text-center font-medium py-1.5 pr-3">Qty</th>
              <th className="text-right font-medium py-1.5 pr-3">Original</th>
              <th className="text-right font-medium py-1.5 pr-3">New AFS</th>
              <th className="text-right font-medium py-1.5 pr-3">Add-on</th>
              <th className="text-right font-medium py-1.5">Diff</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const ct = CHANGE_TYPES[r.type] || CHANGE_TYPES.adjusted;
              return (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="py-1.5 pr-3">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${ct.cls}`}>{ct.label}</span>
                  </td>
                  <td className="py-1.5 pr-3 text-foreground font-medium">{r.material || '—'}</td>
                  <td className="py-1.5 pr-3 text-muted-foreground font-mono">{r.sku || '—'}</td>
                  <td className="py-1.5 pr-3 text-center">{r.qty}</td>
                  <td className="py-1.5 pr-3 text-right text-muted-foreground">{r.original > 0 ? formatCurrency(r.original) : '—'}</td>
                  <td className="py-1.5 pr-3 text-right text-foreground">{r.newPrice > 0 ? formatCurrency(r.newPrice) : (r.type === 'removed' ? '—' : formatCurrency(0))}</td>
                  <td className="py-1.5 pr-3 text-right">
                    <Link to={`/quote/${r.addonId}`} className="inline-flex items-center gap-1 text-primary hover:underline whitespace-nowrap">
                      {r.addonNumber || 'Add-on'} <ExternalLink className="w-3 h-3" />
                    </Link>
                  </td>
                  <td className={`py-1.5 text-right font-semibold ${r.amount >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                    {r.amount >= 0 ? '+' : '-'}{formatCurrency(Math.abs(r.amount))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}