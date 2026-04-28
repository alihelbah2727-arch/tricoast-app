import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Download, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

export default function SharePointImportPanel() {
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState(null);

  const handleImport = async () => {
    setImporting(true);
    setResult(null);
    try {
      const res = await base44.functions.invoke('importSharePointQuotations', {});
      const data = res.data;
      if (data.success) {
        setResult(data);
        toast.success(`Import complete — ${data.imported} quotes imported`);
      } else {
        toast.error(data.error || 'Import failed');
      }
    } catch (error) {
      toast.error('Import failed: ' + error.message);
    } finally {
      setImporting(false);
    }
  };

  return (
    <Card className="p-6 mt-6">
      <h2 className="text-sm font-semibold text-foreground mb-1">Import Quotes from SharePoint</h2>
      <p className="text-xs text-muted-foreground mb-5">
        One-time import from the <strong>Quotations</strong> list on SharePoint. Already-imported quotes will be skipped.
      </p>

      <Button
        onClick={handleImport}
        disabled={importing}
        className="gap-2 w-full"
        variant="outline"
      >
        {importing ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <Download className="w-4 h-4" />
        )}
        {importing ? 'Importing from SharePoint...' : 'Import Quotes from SharePoint'}
      </Button>

      {result && (
        <div className="mt-4 space-y-2">
          <div className="flex items-center gap-2 p-3 bg-emerald-50 text-emerald-700 rounded-lg text-sm">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              <strong>{result.imported}</strong> quotes imported, <strong>{result.skipped}</strong> skipped (already existed) out of <strong>{result.total}</strong> total.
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
                  <li key={i}>SP-{e.spId}: {e.error}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}