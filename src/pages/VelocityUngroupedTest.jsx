import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Download, Loader2 } from 'lucide-react';

export default function VelocityUngroupedTest() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const rows = await base44.entities.Inventory.filter({
          address: 'VELOCITY',
          export_date: '2026-07-08',
          is_draft: false
        });
        setItems(rows);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const formatDateU = (dateStr) => {
    if (!dateStr) return '';
    const [y, m, d] = dateStr.split('-');
    return `${m}/${d}/${y}`;
  };

  const escapeU = (val) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const buildUngroupedCSV = (rows) => {
    const headers = ['fulfillment_type','date','retailer','order_number','item_name','color','brand_sku','size','quantity','asin','amazon_sku','unit_cost','list_price','client_notes','trackings','sold_as','units_per_pack'];
    const dataRows = rows.map(item => {
      const trackingNums = (item.trackings || []).map(t => t.tracking_number).filter(Boolean);
      const trackingsStr = trackingNums.length > 0 ? trackingNums.join(', ') : (item.tracking_number || 'n/a');
      return [
        item.fulfillment_type || '',
        formatDateU(item.export_date),
        item.supplier || '',
        item.order_number || '',
        item.product_name || '',
        '', '', '',
        item.prep_center_quantity ?? '',
        item.asin || '',
        item.sku || '',
        item.cost_price ?? '',
        item.list_price || '',
        item.notes || '',
        trackingsStr,
        item.sold_as || '',
        item.sold_as === 'individual' ? '' : (item.units_per_pack ?? '')
      ];
    });
    return [headers, ...dataRows].map(row => row.map(escapeU).join(',')).join('\n');
  };

  const handleDownload = () => {
    const csv = buildUngroupedCSV(items);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Velocity_Ungrouped_Test_07-08-2026.csv';
    a.click();
    window.URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-background p-8">
      <div className="max-w-2xl mx-auto space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-foreground">VELOCITY Ungrouped CSV Test</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Temporary diagnostic tool — queries 2026-07-08 VELOCITY inventory and downloads the ungrouped CSV.
          </p>
        </div>

        {loading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading inventory rows…
          </div>
        )}

        {error && (
          <div className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-md px-3 py-2">
            Error: {error}
          </div>
        )}

        {!loading && !error && (
          <>
            <div className="bg-surface border border-border rounded-lg px-4 py-3 text-sm">
              <span className="text-muted-foreground">Rows found: </span>
              <span className="font-medium text-foreground">{items.length}</span>
            </div>

            <button
              onClick={handleDownload}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors"
            >
              <Download className="w-4 h-4" />
              Download CSV
            </button>
          </>
        )}
      </div>
    </div>
  );
}