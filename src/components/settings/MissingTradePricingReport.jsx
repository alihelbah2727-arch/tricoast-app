import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Download, AlertTriangle, Loader2, CheckCircle2, ChevronDown, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';

const TRADES = ['labour', 'plumbing', 'electrical', 'hvac'];
const TRADE_LABELS = { labour: 'Labour', plumbing: 'Plumbing', electrical: 'Electrical', hvac: 'HVAC' };

const isUnpriced = (item) => TRADES.every(t => !(Number(item[t]) > 0));

// Tile installation is priced differently and is excluded from this report.
const isTileInstall = (item) => /tile\s*install/i.test(item.renovation_type || '');

const esc = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;

export default function MissingTradePricingReport() {
  const [open, setOpen] = useState(false);

  const { data: catalog = [], isLoading } = useQuery({
    queryKey: ['servicesEntity'],
    queryFn: async () => {
      const all = [];
      let skip = 0;
      const pageSize = 5000;
      while (true) {
        const batch = await base44.entities.Services.list(null, pageSize, skip);
        all.push(...batch);
        if (batch.length < pageSize) break;
        skip += pageSize;
      }
      return all;
    },
    staleTime: 0,
  });

  const missing = useMemo(() => {
    return catalog
      .filter(item => isUnpriced(item) && !isTileInstall(item))
      .sort((a, b) => {
        const keyA = `${a.region || ''}|${a.renovation_type || ''}|${a.title || ''}|${a.service_number || ''}`;
        const keyB = `${b.region || ''}|${b.renovation_type || ''}|${b.title || ''}|${b.service_number || ''}`;
        return keyA.localeCompare(keyB, undefined, { numeric: true });
      });
  }, [catalog]);

  const handleDownload = () => {
    if (missing.length === 0) { toast.error('Nothing to export — every item has trade pricing'); return; }
    const headers = ['Service Number', 'Line Item', 'Service Type', 'Renovation Type', 'Region', 'Unit Price', 'Labour', 'Plumbing', 'Electrical', 'HVAC'];
    const rows = missing.map(item => [
      item.service_number,
      item.line_item,
      item.title,
      item.renovation_type,
      item.region,
      item.unit_price ?? 0,
      item.labour ?? 0,
      item.plumbing ?? 0,
      item.electrical ?? 0,
      item.hvac ?? 0,
    ].map(esc).join(','));
    const csv = [headers.map(esc).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `missing-trade-pricing_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`Exported ${missing.length} item${missing.length !== 1 ? 's' : ''} with no trade pricing`);
  };

  return (
    <div className="mb-4 rounded-lg border border-border/60 bg-muted/20">
      <div className="flex flex-wrap items-center justify-between gap-3 p-3">
        <button
          onClick={() => setOpen(p => !p)}
          className="flex items-center gap-2 text-left"
        >
          {open ? <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" /> : <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />}
          <AlertTriangle className="w-4 h-4 text-amber-600" />
          <div>
            <span className="text-xs font-semibold text-foreground">Missing Trade Pricing</span>
            <span className="text-xs text-muted-foreground ml-2">
              {isLoading ? 'checking catalog…' : `${missing.length} of ${catalog.length} items have no Labour, Plumbing, Electrical or HVAC price (Tile Install excluded)`}
            </span>
          </div>
        </button>
        <Button
          size="sm"
          variant="outline"
          onClick={handleDownload}
          disabled={isLoading || missing.length === 0}
          className="gap-1.5 h-8"
        >
          {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
          Download Report
        </Button>
      </div>

      {open && !isLoading && (
        missing.length === 0 ? (
          <div className="flex items-center gap-2 px-4 pb-4 text-xs text-emerald-700">
            <CheckCircle2 className="w-4 h-4" /> Every non-tile catalog item has at least one trade price.
          </div>
        ) : (
          <div className="px-4 pb-4">
            <div className="max-h-64 overflow-auto rounded-md border border-border/60 bg-card">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-muted/70 text-muted-foreground">
                  <tr>
                    <th className="text-left font-medium px-3 py-2">Service #</th>
                    <th className="text-left font-medium px-3 py-2">Line Item</th>
                    <th className="text-left font-medium px-3 py-2">Service Type</th>
                    <th className="text-left font-medium px-3 py-2">Region</th>
                    <th className="text-right font-medium px-3 py-2">Unit Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {missing.slice(0, 100).map(item => (
                    <tr key={item.id}>
                      <td className="px-3 py-1.5 whitespace-nowrap text-muted-foreground">{item.service_number || '—'}</td>
                      <td className="px-3 py-1.5">{item.line_item || '—'}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{item.title || '—'}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{item.region || '—'}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">${Number(item.unit_price || 0).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {missing.length > 100 && (
              <p className="text-xs text-muted-foreground mt-2">
                Showing first 100 of {missing.length} — download the report for the full list.
              </p>
            )}
          </div>
        )
      )}
    </div>
  );
}