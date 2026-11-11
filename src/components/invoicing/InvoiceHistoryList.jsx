import React from 'react';
import { Card } from '@/components/ui/card';
import { FileText, Paperclip, CheckCircle2, Clock, XCircle } from 'lucide-react';
import { format } from 'date-fns';
import { formatCurrency } from '@/lib/quoteUtils';

const STATUS = {
  pending: { label: 'Pending Review', className: 'bg-amber-50 text-amber-700 border-amber-200', icon: Clock },
  approved: { label: 'Approved', className: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: CheckCircle2 },
  rejected: { label: 'Rejected', className: 'bg-red-50 text-red-700 border-red-200', icon: XCircle },
};

function safeDate(value) {
  if (!value) return '';
  const parsed = new Date(value.length <= 10 ? `${value}T12:00:00` : value);
  return isNaN(parsed.getTime()) ? '' : format(parsed, 'MMM d, yyyy');
}

export default function InvoiceHistoryList({ invoices, onOpenFile }) {
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-2 px-5 py-3 border-b">
        <FileText className="w-4 h-4 text-slate-500" />
        <span className="text-sm font-semibold text-slate-700">Invoice History</span>
        {invoices.length > 0 && (
          <span className="text-xs bg-muted text-muted-foreground px-1.5 py-0.5 rounded-full">{invoices.length}</span>
        )}
      </div>

      {invoices.length === 0 ? (
        <div className="px-5 py-10 text-center">
          <FileText className="w-8 h-8 text-muted-foreground/40 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-600">No invoices submitted yet</p>
          <p className="text-xs text-muted-foreground mt-1">Create your first invoice to start tracking payment.</p>
        </div>
      ) : (
        <div className="divide-y">
          {invoices.map((inv) => {
            const status = STATUS[inv.status] || STATUS.pending;
            const StatusIcon = status.icon;
            return (
              <div key={inv.id} className="flex items-start gap-3 px-5 py-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-slate-800">{inv.invoiceNumber}</span>
                    {inv.trade && (
                      <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{inv.trade}</span>
                    )}
                    <span className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full border ${status.className}`}>
                      <StatusIcon className="w-3 h-3" />{status.label}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {safeDate(inv.invoiceDate)}
                    {inv.quoteNumber ? ` · ${inv.quoteNumber}` : ''}
                    {inv.customerName ? ` · ${inv.customerName}` : ''}
                  </p>
                  {inv.description && <p className="text-xs text-slate-600 mt-1 line-clamp-2">{inv.description}</p>}
                  {inv.reviewNotes && (
                    <p className="text-xs text-amber-700 mt-1">Reviewer: {inv.reviewNotes}</p>
                  )}
                  {inv.fileUrl && (
                    <button
                      type="button"
                      onClick={() => onOpenFile(inv.fileUrl)}
                      className="mt-1 inline-flex items-center gap-1 text-xs text-blue-600 hover:underline"
                    >
                      <Paperclip className="w-3 h-3" />{inv.fileName || 'View attachment'}
                    </button>
                  )}
                </div>
                <span className="text-sm font-semibold tabular-nums shrink-0">{formatCurrency(inv.totalAmount)}</span>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}