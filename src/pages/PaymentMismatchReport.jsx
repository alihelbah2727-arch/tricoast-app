import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { AlertTriangle, Download, FileSearch, Loader2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { exportPaymentMismatchPdf } from '@/lib/exportPaymentMismatchPdf';
import MismatchReasonCell from '@/components/finance/MismatchReasonCell';

const money = (v) =>
  new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(Number(v) || 0);

const signedMoney = (v) => {
  const n = Number(v) || 0;
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${money(Math.abs(n))}`;
};

export default function PaymentMismatchReport() {
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [truncated, setTruncated] = useState(0);
  const [running, setRunning] = useState(true);
  const [error, setError] = useState('');
  const [generatedAt, setGeneratedAt] = useState(null);
  const [downloading, setDownloading] = useState(false);

  const netVariance = useMemo(
    () => rows.reduce((sum, row) => sum + (Number(row.variance) || 0), 0),
    [rows]
  );

  const runReport = useCallback(async () => {
    setRunning(true);
    setError('');
    try {
      const response = await base44.functions.invoke('analyzePaymentMismatches', {});
      const data = response?.data || {};
      if (data.error) throw new Error(data.error);
      setRows(Array.isArray(data.rows) ? data.rows : []);
      setReviewedCount(Number(data.reviewed) || 0);
      setTruncated(Number(data.truncated) || 0);
      setGeneratedAt(data.generatedAt || new Date().toISOString());
    } catch (err) {
      setError(err?.response?.data?.error || err?.message || 'The report could not be generated.');
    } finally {
      setRunning(false);
    }
  }, []);

  useEffect(() => {
    runReport();
  }, [runReport]);

  const handleDownload = async () => {
    if (!rows.length) return;
    setDownloading(true);
    try {
      await exportPaymentMismatchPdf({
        rows,
        reviewedCount,
        generatedBy: user?.full_name || user?.email || '',
      });
    } catch (err) {
      toast.error('Could not build the PDF: ' + (err?.message || 'unknown error'));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Finance · Payments
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Payment Price Mismatch Report</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Every recorded payment compared with its quote price, with an explanation of why each one
            does not line up.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={handleDownload}
            disabled={!rows.length || downloading || running}
            className="gap-1.5"
          >
            {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Download PDF
          </Button>
          <Button onClick={runReport} disabled={running} className="gap-1.5">
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            {running ? 'Comparing…' : 'Re-run report'}
          </Button>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="space-y-1">
            <p>{error}</p>
            <button type="button" onClick={runReport} className="text-xs font-semibold underline">
              Try again
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Payments reviewed
          </p>
          <p className="mt-2 text-2xl font-bold tabular-nums">{reviewedCount.toLocaleString()}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Mismatches</p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-primary">{rows.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Net variance</p>
          <p className="mt-2 text-2xl font-bold tabular-nums">{signedMoney(netVariance)}</p>
        </Card>
      </div>

      {truncated > 0 && (
        <p className="text-xs text-muted-foreground">
          Showing the {rows.length} largest of {rows.length + truncated} mismatches.
        </p>
      )}

      {running ? (
        <Card className="flex flex-col items-center gap-3 py-16">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">
            Comparing every payment with its quote and writing the reasons…
          </p>
        </Card>
      ) : rows.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 py-16 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <FileSearch className="h-5 w-5" />
          </div>
          <p className="text-sm font-medium">No payment mismatches found</p>
          <p className="max-w-md text-sm text-muted-foreground">
            {reviewedCount > 0
              ? `All ${reviewedCount.toLocaleString()} recorded payment schedules match their quote price.`
              : 'No payment schedules have been recorded yet.'}
          </p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="hidden md:block">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-left">
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                    Quote / Customer
                  </th>
                  <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                    Contract total
                  </th>
                  <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                    Payments defined
                  </th>
                  <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                    Variance
                  </th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                    Reason
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.quoteId} className="border-b border-border/70 align-top last:border-0">
                    <td className="px-4 py-3">
                      <p className="font-mono text-xs font-semibold text-foreground">{row.quoteNumber}</p>
                      <p className="mt-0.5 text-sm text-muted-foreground">{row.customerName}</p>
                      {row.status && row.status !== 'Sold' && (
                        <p className="mt-0.5 text-[11px] uppercase tracking-wide text-muted-foreground">{row.status}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right text-sm tabular-nums">{money(row.contractTotal)}</td>
                    <td className="px-4 py-3 text-right text-sm tabular-nums">{money(row.paymentsDefined)}</td>
                    <td className="px-4 py-3 text-right text-sm font-semibold tabular-nums text-primary">
                      {signedMoney(row.variance)}
                    </td>
                    <td className="px-4 py-3">
                      <MismatchReasonCell reason={row.reason} detail={row.detail} grounded={row.grounded} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="divide-y divide-border md:hidden">
            {rows.map((row) => (
              <div key={row.quoteId} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-xs font-semibold">{row.quoteNumber}</p>
                    <p className="text-sm text-muted-foreground">{row.customerName}</p>
                  </div>
                  <p className="text-sm font-semibold tabular-nums text-primary">{signedMoney(row.variance)}</p>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <p className="uppercase tracking-wide text-muted-foreground">Contract</p>
                    <p className="font-medium tabular-nums">{money(row.contractTotal)}</p>
                  </div>
                  <div>
                    <p className="uppercase tracking-wide text-muted-foreground">Payments</p>
                    <p className="font-medium tabular-nums">{money(row.paymentsDefined)}</p>
                  </div>
                </div>
                <MismatchReasonCell reason={row.reason} detail={row.detail} grounded={row.grounded} />
              </div>
            ))}
          </div>
        </Card>
      )}

      {generatedAt && !running && !error && (
        <p className="text-xs text-muted-foreground">
          Generated {new Date(generatedAt).toLocaleString('en-CA')}
        </p>
      )}
    </div>
  );
}