import React from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Download } from 'lucide-react';
import { exportToExcel } from '@/lib/exportExcel';
import { buildPaymentsReport, buildPaymentFilterSummary } from '@/lib/paymentsReport';

/**
 * Exports the payments currently on screen — the filtered set — to Excel, with a
 * second sheet recording the filters the report was generated with.
 */
export default function PaymentsExportButton({ rows = [], filters = {} }) {
  const count = rows.length;

  const handleExport = () => {
    if (count === 0) return;
    try {
      const report = buildPaymentsReport(rows);
      const summaryRows = buildPaymentFilterSummary({ ...filters, rowCount: count });
      exportToExcel(`payments-report-${new Date().toISOString().slice(0, 10)}`, [
        { name: 'Payments', headers: report.headers, rows: report.rows },
        { name: 'Filters', headers: ['Filter', 'Value'], rows: summaryRows },
      ]);
      toast.success(`Payments report exported (${count} payment${count === 1 ? '' : 's'})`);
    } catch (err) {
      toast.error('Could not export the payments report: ' + (err?.message || 'unknown error'));
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      onClick={handleExport}
      disabled={count === 0}
      className="h-9 shrink-0 gap-1.5"
      title={
        count === 0
          ? 'No payments match the current filters'
          : `Download the ${count} payment${count === 1 ? '' : 's'} matching the current filters`
      }
    >
      <Download className="h-4 w-4" />
      Export Report{count > 0 ? ` (${count})` : ''}
    </Button>
  );
}