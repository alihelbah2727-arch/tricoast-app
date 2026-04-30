import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Upload, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

export default function SharePointImportPanel() {
  const [exporting, setExporting] = useState(false);
  const [result, setResult] = useState(null);

  const handleExport = async () => {
    setExporting(true);
    setResult(null);
    try {
      const res = await base44.functions.invoke('exportQuotesToSharePoint', {});
      const data = res.data;
      if (data.success) {
        setResult(data);
        toast.success(`Export complete — ${data.created} created, ${data.updated} updated`);
      } else {
        toast.error(data.error || 'Export failed');
      }
    } catch (error) {
      toast.error('Export failed: ' + error.message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <Card className="p-6 mt-6">
      <h2 className="text-sm font-semibold text-foreground mb-1">Export Quotes to SharePoint</h2>
      <p className="text-xs text-muted-foreground mb-5">
        Export all local quotes to the <strong>Quotations</strong> list on SharePoint. Existing SharePoint quotes will be updated; new ones will be created.
      </p>

      <Button
        onClick={handleExport}
        disabled={exporting}
        className="gap-2 w-full"
        variant="outline"
      >
        {exporting ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <Upload className="w-4 h-4" />
        )}
        {exporting ? 'Exporting to SharePoint...' : 'Export Quotes to SharePoint'}
      </Button>

      {result && (
        <div className="mt-4 space-y-2">
          <div className="flex items-center gap-2 p-3 bg-emerald-50 text-emerald-700 rounded-lg text-sm">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              <strong>{result.created}</strong> quotes created, <strong>{result.updated}</strong> updated out of <strong>{result.total}</strong> total.
            </span>
          </div>
          {result.errors?.length > 0 && (
            <div className="p-3 bg-red-50 text-red-700 rounded-lg text-sm">
              <div className="flex items-center gap-2 mb-1">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <strong>{result.errors.length} error(s)</strong>
              </div>
              <ul className="text-xs space-y-0.5 ml-6 list-disc">
                {result.errors.map((e, i) => (
                  <li key={i}>{e.quoteNumber || e.quoteId}: {e.error}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}