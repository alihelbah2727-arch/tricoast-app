import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from '@/components/ui/collapsible';
import { FileText, ChevronDown, Plus, ExternalLink, Loader2, Receipt } from 'lucide-react';
import CreateInvoiceDialog from '@/components/invoicing/CreateInvoiceDialog';
import { formatCurrency } from '@/lib/quoteUtils';

const STATUS = {
  pending: { label: 'Pending', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  approved: { label: 'Approved', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejected: { label: 'Rejected', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};

function safeDate(raw) {
  if (!raw) return '—';
  const d = new Date(typeof raw === 'string' && !raw.includes('T') ? `${raw}T12:00:00` : raw);
  return isNaN(d.getTime()) ? String(raw) : d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * The contractor's own invoices for one job, with the invoice form right here so
 * they can bill the job without leaving its details.
 */
export default function JobInvoiceSection({ quote, assignedTrades = [], contractorEmail, contractorName }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);

  const { data: invoices = [], isLoading } = useQuery({
    queryKey: ['job-contractor-invoices', quote?.id, contractorEmail],
    queryFn: () => base44.entities.ContractorInvoice.filter({ quote_id: quote.id }, '-invoice_date', 100),
    enabled: !!quote?.id,
  });

  const email = (contractorEmail || '').toLowerCase();
  const mine = invoices.filter(inv => !email || (inv.contractor_email || '').toLowerCase() === email);

  const jobs = [{
    id: quote.id,
    quoteNumber: quote.quote_number,
    customerName: quote.customer_name,
    trades: assignedTrades,
  }];

  return (
    <div className="px-5 py-4 border-t">
      <div className="flex items-center justify-between gap-2 mb-3">
        <Collapsible open={open} onOpenChange={setOpen}>
          <CollapsibleTrigger className="flex items-center gap-2 text-left">
            <FileText className="w-4 h-4 text-slate-500" />
            <span className="text-sm font-semibold text-slate-700">Invoices</span>
            {mine.length > 0 && <span className="text-xs text-muted-foreground">({mine.length})</span>}
            <ChevronDown className="w-4 h-4 text-slate-500 [[data-state=open]_&]:rotate-180 transition-transform" />
          </CollapsibleTrigger>
        </Collapsible>
        <Button size="sm" variant="outline" className="gap-1.5 text-xs" onClick={() => setDialogOpen(true)}>
          <Plus className="w-3.5 h-3.5" /> Submit Invoice
        </Button>
      </div>

      {open && (isLoading ? (
        <div className="flex justify-center py-4"><Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /></div>
      ) : mine.length === 0 ? (
        <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg border border-dashed bg-slate-50/60">
          <Receipt className="w-4 h-4 text-muted-foreground/60 shrink-0" />
          <p className="text-xs text-muted-foreground">No invoice submitted for this job yet.</p>
        </div>
      ) : (
        <div className="rounded-lg border border-border overflow-hidden divide-y divide-border/60">
          {mine.map(inv => {
            const status = STATUS[inv.status] || STATUS.pending;
            return (
              <div key={inv.id} className="flex items-center gap-2 px-3 py-2 text-xs">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-foreground truncate">
                    {inv.invoice_number}
                    {inv.trade ? <span className="text-muted-foreground font-normal"> · {inv.trade}</span> : null}
                  </p>
                  <p className="text-muted-foreground">{safeDate(inv.invoice_date)}</p>
                </div>
                <span className="font-semibold shrink-0">{formatCurrency(inv.total_amount || 0)}</span>
                <span className={`shrink-0 px-1.5 py-0.5 rounded border text-[10px] font-medium ${status.cls}`}>{status.label}</span>
                {inv.file_url && (
                  <a href={inv.file_url} target="_blank" rel="noopener noreferrer" className="shrink-0 text-primary hover:underline" title="Open invoice file">
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            );
          })}
        </div>
      ))}

      <CreateInvoiceDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        jobs={jobs}
        defaultJobId={quote.id}
        defaultTrade={assignedTrades.length === 1 ? assignedTrades[0] : ''}
        contractorEmail={contractorEmail}
        contractorName={contractorName}
        onCreated={() => queryClient.invalidateQueries({ queryKey: ['job-contractor-invoices', quote.id] })}
        lockJob
      />
    </div>
  );
}