import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { FileText, Plus, Clock, AlertTriangle, Loader2 } from 'lucide-react';
import InvoicingKpis from '@/components/invoicing/InvoicingKpis';
import CostReconciliationTable from '@/components/invoicing/CostReconciliationTable';
import InvoiceHistoryList from '@/components/invoicing/InvoiceHistoryList';
import PayoutHistoryList from '@/components/invoicing/PayoutHistoryList';
import CreateInvoiceDialog from '@/components/invoicing/CreateInvoiceDialog';
import { getPayWeekAlert } from '@/lib/invoicePayWeek';
import { openInvoiceFile } from '@/lib/invoiceFile';
import { formatPersonName } from '@/lib/displayName';

const EMPTY = { position: 0, invoiced: 0, approved: 0, paid: 0, balance: 0, uninvoiced: 0, variance: 0 };

/**
 * Subcontractor Invoicing: create invoices against a job and trade, track
 * invoices and payouts, and reconcile both against the job's trade cost.
 */
export default function SubcontractorInvoicing() {
  const { user } = useAuth();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [preset, setPreset] = useState({ jobId: '', trade: '' });

  const { data, isLoading } = useQuery({
    queryKey: ['subcontractor-invoicing', user?.email],
    queryFn: async () => (await base44.functions.invoke('getSubcontractorInvoicing', {})).data,
    enabled: !!user?.email,
    staleTime: 30000,
  });

  const subcontractor = data?.subcontractor || null;
  const jobs = data?.jobs || [];
  const rows = data?.rows || [];
  const invoices = data?.invoices || [];
  const payouts = data?.payouts || [];
  const totals = data?.totals || EMPTY;

  const openNew = (jobId = '', trade = '') => {
    setPreset({ jobId, trade });
    setDialogOpen(true);
  };

  const payWeekAlert = getPayWeekAlert();

  return (
    <div className="space-y-5 w-full min-w-0">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10">
            <FileText className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="text-xl font-bold">Invoicing</h1>
            <p className="text-sm text-muted-foreground">
              Invoice your jobs, track payouts, and reconcile job costs
            </p>
          </div>
        </div>
        <Button className="gap-1.5" onClick={() => openNew()}>
          <Plus className="w-4 h-4" /> New Invoice
        </Button>
      </div>

      {payWeekAlert === 'weekend_reminder' && (
        <div className="flex items-start gap-2 px-3 py-2.5 bg-blue-50 border border-blue-200 rounded-lg">
          <Clock className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-semibold text-blue-800">Pay Week Reminder</p>
            <p className="text-xs text-blue-700 mt-0.5">This is a pay week — submit your invoices before <strong>Monday 11:59 PM</strong> to be paid on time.</p>
          </div>
        </div>
      )}
      {payWeekAlert === 'monday_warning' && (
        <div className="flex items-start gap-2 px-3 py-2.5 bg-amber-50 border border-amber-300 rounded-lg">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-semibold text-amber-800">Today is the Invoice Deadline</p>
            <p className="text-xs text-amber-700 mt-0.5">Cut-off is <strong>tonight at 11:59 PM</strong>. Submit now to avoid a delay.</p>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center items-center py-20">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : !subcontractor ? (
        <div className="rounded-xl border border-dashed bg-slate-50 px-6 py-12 text-center">
          <FileText className="w-9 h-9 text-muted-foreground/40 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-700">No subcontractor record linked to your login</p>
          <p className="text-xs text-muted-foreground mt-1">
            Ask your Tri Coast contact to link your account to your subcontractor profile so your jobs and payouts appear here.
          </p>
        </div>
      ) : (
        <>
          <InvoicingKpis totals={totals} />

          <CostReconciliationTable rows={rows} onInvoiceTrade={(row) => openNew(row.jobId, row.trade)} />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <InvoiceHistoryList invoices={invoices} onOpenFile={openInvoiceFile} />
            <PayoutHistoryList payouts={payouts} />
          </div>
        </>
      )}

      <CreateInvoiceDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        jobs={jobs}
        defaultJobId={preset.jobId}
        defaultTrade={preset.trade}
        contractorEmail={subcontractor?.email || user?.email}
        contractorName={subcontractor?.name || formatPersonName(user?.full_name)}
      />
    </div>
  );
}