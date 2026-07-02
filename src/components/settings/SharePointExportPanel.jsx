import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Upload, FileText, Package, CheckCircle, AlertCircle, Loader2, CloudUpload, DollarSign } from 'lucide-react';
import { toast } from 'sonner';

function ExportCard({ icon: Icon, title, description, onExport, loading, result }) {
  return (
    <div className="flex items-start gap-4 p-4 border rounded-xl bg-muted/30">
      <div className="p-2.5 rounded-lg bg-primary/10 shrink-0">
        <Icon className="w-5 h-5 text-primary" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-sm">{title}</p>
        <p className="text-xs text-muted-foreground mt-0.5 mb-3">{description}</p>
        {result && (
          <div className={`flex items-start gap-2 text-xs rounded-lg px-3 py-2 mb-3 ${result.success ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
            {result.success
              ? <CheckCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              : <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />}
            <span>{result.message}</span>
          </div>
        )}
        <Button size="sm" variant="outline" onClick={onExport} disabled={loading} className="gap-2">
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
          {loading ? 'Exporting...' : 'Export to SharePoint'}
        </Button>
      </div>
    </div>
  );
}

export default function SharePointExportPanel() {
  const [loadingQuotes, setLoadingQuotes] = useState(false);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [loadingMaterials, setLoadingMaterials] = useState(false);
  const [loadingFinance, setLoadingFinance] = useState(false);

  const [resultQuotes, setResultQuotes] = useState(null);
  const [resultDocs, setResultDocs] = useState(null);
  const [resultMaterials, setResultMaterials] = useState(null);
  const [resultFinance, setResultFinance] = useState(null);

  const handleExportQuotes = async () => {
    setLoadingQuotes(true);
    setResultQuotes(null);
    const timeout = setTimeout(() => {
      setResultQuotes({ success: true, message: 'Export is running in the background — this may take up to a minute. You can safely leave this page.' });
      setLoadingQuotes(false);
    }, 25000);
    try {
      const res = await base44.functions.invoke('exportQuotesToSharePoint', {});
      clearTimeout(timeout);
      const d = res.data;
      if (d.error) throw new Error(d.error);
      setResultQuotes({ success: true, message: `Done — ${d.created} created, ${d.updated} updated (${d.total} total). ${d.errors?.length ? d.errors.length + ' errors.' : ''}` });
      toast.success('Quotes exported to SharePoint');
    } catch (e) {
      clearTimeout(timeout);
      setResultQuotes({ success: false, message: e.message });
      toast.error('Export failed');
    } finally {
      setLoadingQuotes(false);
    }
  };

  const handleExportDocs = async () => {
    setLoadingDocs(true);
    setResultDocs(null);
    let totalProcessed = 0;
    let totalSkipped = 0;
    const allErrors = [];
    try {
      let offset = 0;
      const batchSize = 10;
      let hasMore = true;
      let grandTotal = 0;

      while (hasMore) {
        setResultDocs({ success: true, message: `Processing batch starting at ${offset + 1}${grandTotal ? ' of ' + grandTotal : ''}…` });
        const res = await base44.functions.invoke('exportSoldQuoteDocuments', { offset, batchSize });
        const d = res.data;
        if (d.error) throw new Error(d.error);
        totalProcessed += d.processed || 0;
        if (offset === 0) { totalSkipped = d.skipped || 0; grandTotal = d.total || 0; }
        if (d.errors?.length) allErrors.push(...d.errors);
        hasMore = !!d.hasMore;
        offset = d.nextOffset || offset + batchSize;
      }

      const errMsg = allErrors.length ? ` ${allErrors.length} error(s).` : '';
      const skipMsg = totalSkipped ? ` ${totalSkipped} skipped (no region).` : '';
      setResultDocs({ success: true, message: `Done — ${totalProcessed} quote${totalProcessed !== 1 ? 's' : ''} processed.${skipMsg}${errMsg}` });
      toast.success('Quote documents exported to SharePoint');
    } catch (e) {
      setResultDocs({ success: false, message: e.message });
      toast.error('Export failed');
    } finally {
      setLoadingDocs(false);
    }
  };

  const handleExportFinance = async () => {
    setLoadingFinance(true);
    setResultFinance(null);
    const timeout = setTimeout(() => {
      setResultFinance({ success: true, message: 'Export is running in the background — this may take up to a minute.' });
      setLoadingFinance(false);
    }, 25000);
    try {
      const res = await base44.functions.invoke('exportFinancialReportsToSharePoint', {});
      clearTimeout(timeout);
      const d = res.data;
      if (d.error) throw new Error(d.error);
      setResultFinance({ success: true, message: `Done — ${d.created} created, ${d.updated} updated (${d.total} total). ${d.errors?.length ? d.errors.length + ' errors.' : ''}` });
      toast.success('Financial reports exported to SharePoint');
    } catch (e) {
      clearTimeout(timeout);
      setResultFinance({ success: false, message: e.message });
      toast.error('Export failed');
    } finally {
      setLoadingFinance(false);
    }
  };

  const handleExportMaterials = async () => {
    setLoadingMaterials(true);
    setResultMaterials(null);
    const timeout = setTimeout(() => {
      setResultMaterials({ success: true, message: 'Export is running in the background — this may take up to a minute.' });
      setLoadingMaterials(false);
    }, 25000);
    try {
      const res = await base44.functions.invoke('exportMaterialOrdersToSharePoint', {});
      clearTimeout(timeout);
      const d = res.data;
      if (d.error) throw new Error(d.error);
      setResultMaterials({ success: true, message: `Done — ${d.processed} order${d.processed !== 1 ? 's' : ''} exported. ${d.errors?.length ? d.errors.length + ' errors.' : ''}` });
      toast.success('Material orders exported to SharePoint');
    } catch (e) {
      clearTimeout(timeout);
      setResultMaterials({ success: false, message: e.message });
      toast.error('Export failed');
    } finally {
      setLoadingMaterials(false);
    }
  };

  return (
    <Card className="p-6">
      <div className="flex items-center gap-3 mb-2">
        <CloudUpload className="w-5 h-5 text-primary" />
        <h2 className="text-sm font-semibold">SharePoint Export</h2>
      </div>
      <p className="text-xs text-muted-foreground mb-5">Manually push data to SharePoint. Only sold quotes and their documents are exported for documents and materials.</p>

      <div className="space-y-4">
        <ExportCard
          icon={FileText}
          title="Sold Quotes List"
          description="Sync all sold quotes as list items to the Quotations list on SharePoint (creates new items and updates existing ones)."
          onExport={handleExportQuotes}
          loading={loadingQuotes}
          result={resultQuotes}
        />
        <ExportCard
          icon={Upload}
          title="Signed Contracts & Quote Documents"
          description="Upload scope PDFs, contract PDFs, and existing attachments for all Sold quotes to their customer folder in the regional SharePoint drive."
          onExport={handleExportDocs}
          loading={loadingDocs}
          result={resultDocs}
        />
        <ExportCard
          icon={Package}
          title="Material Orders"
          description="Export material order details for all Sold quotes as CSV-style list items to SharePoint, grouped by customer."
          onExport={handleExportMaterials}
          loading={loadingMaterials}
          result={resultMaterials}
        />
        <ExportCard
          icon={DollarSign}
          title="Financial Reports"
          description="Export payment records, commission data, and cost breakdowns for all Sold quotes to the Financial Reports list on SharePoint."
          onExport={handleExportFinance}
          loading={loadingFinance}
          result={resultFinance}
        />
      </div>
    </Card>
  );
}