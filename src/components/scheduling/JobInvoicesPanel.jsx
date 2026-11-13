import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/lib/quoteUtils';
import ContractDocumentPreview from '@/components/shared/ContractDocumentPreview';
import {
  FileText, ExternalLink, Eye, CheckCircle2, XCircle, Clock, Loader2,
  HardHat, User, DollarSign, Upload, Link2,
} from 'lucide-react';
import { toast } from 'sonner';

const PAYMENT_LABELS = {
  1: 'Payment 1 (40% deposit)',
  2: 'Payment 2 (40% at start)',
  3: 'Payment 3 (20% final)',
};

const CINV_STATUS = {
  pending: { label: 'Pending', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  approved: { label: 'Approved', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejected: { label: 'Rejected', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};

function safeDate(raw) {
  if (!raw) return '—';
  try {
    const d = new Date(typeof raw === 'string' && !raw.includes('T') ? raw + 'T12:00:00' : raw);
    if (isNaN(d.getTime())) return String(raw);
    return d.toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return String(raw);
  }
}

export default function JobInvoicesPanel({ quote, report }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [previewInvoice, setPreviewInvoice] = useState(null);
  const role = user?.role;
  const canReviewContractor = ['admin', 'finance', 'project_manager'].includes(role);

  // Contractor invoices for this quote
  const { data: contractorInvoices = [], isLoading: loadingCI } = useQuery({
    queryKey: ['job-contractor-invoices', quote?.id],
    queryFn: () => base44.entities.ContractorInvoice.filter({ quote_id: quote.id }, '-invoice_date', 100),
    enabled: !!quote?.id,
  });

  // Consultant (commission) invoices derived from the QuoteReport
  const consultantInvoices = useMemo(() => {
    if (!report) return [];
    const rows = [];
    [1, 2, 3].forEach(num => {
      const billed = report[`commission_billed_${num}`];
      const amount = report[`commission_paid_${num}`] || 0;
      const url = report[`commission_invoice_url_${num}`] || '';
      const billedDate = report[`commission_billed_${num}_date`];
      // Show if billed OR has an uploaded invoice file OR has a commission amount
      if (billed || url || amount > 0) {
        rows.push({ num, amount, url, billedDate, billed });
      }
    });
    return rows;
  }, [report]);

  const consultantPaid = quote?.consultant_paid;
  const totalConsultant = consultantInvoices.reduce((s, i) => s + (i.amount || 0), 0);
  const totalContractor = contractorInvoices.reduce((s, i) => s + (i.total_amount || 0), 0);
  const totalCount = consultantInvoices.length + contractorInvoices.length;

  const [reviewing, setReviewing] = React.useState(null);

  const reviewContractor = async (inv, status) => {
    setReviewing(inv.id + status);
    try {
      await base44.entities.ContractorInvoice.update(inv.id, {
        status,
        reviewed_by: user?.full_name || user?.email || '',
        reviewed_at: new Date().toISOString(),
      });
      qc.invalidateQueries({ queryKey: ['job-contractor-invoices', quote?.id] });
      toast.success(`Invoice ${status}`);
    } catch {
      toast.error('Failed to update invoice');
    }
    setReviewing(null);
  };

  return (
    <div className="space-y-4">
      {/* Summary */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-lg border bg-indigo-50/50 p-2.5">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-0.5">
            <User className="w-3 h-3" /> Consultant
          </div>
          <p className="text-sm font-semibold">{formatCurrency(totalConsultant)}</p>
          <p className="text-[10px] text-muted-foreground">{consultantInvoices.length} invoice(s) · {consultantPaid ? 'Paid' : 'Unpaid'}</p>
        </div>
        <div className="rounded-lg border bg-amber-50/50 p-2.5">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-0.5">
            <HardHat className="w-3 h-3" /> Contractor
          </div>
          <p className="text-sm font-semibold">{formatCurrency(totalContractor)}</p>
          <p className="text-[10px] text-muted-foreground">{contractorInvoices.length} invoice(s) · {contractorInvoices.filter(i => i.status === 'pending').length} pending</p>
        </div>
      </div>

      {/* Consultant Invoices */}
      {consultantInvoices.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-muted-foreground mb-1.5 flex items-center gap-1.5">
            <User className="w-3.5 h-3.5" /> Consultant Invoices
          </p>
          <div className="space-y-1.5">
            {consultantInvoices.map(inv => (
              <div key={inv.num} className="flex items-center gap-2.5 p-2 rounded-lg border bg-muted/20">
                <div className={`p-1.5 rounded-lg shrink-0 ${inv.url ? 'bg-indigo-50' : 'bg-muted'}`}>
                  {inv.url ? <Upload className="w-3.5 h-3.5 text-indigo-600" /> : <Link2 className="w-3.5 h-3.5 text-muted-foreground" />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-medium">{PAYMENT_LABELS[inv.num]}</span>
                    {inv.url ? (
                      <span className="text-[10px] bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded-full font-medium">Uploaded</span>
                    ) : (
                      <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-full font-medium">System</span>
                    )}
                    {consultantPaid && (
                      <span className="text-[10px] bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded-full font-medium flex items-center gap-0.5">
                        <CheckCircle2 className="w-2.5 h-2.5" /> Paid
                      </span>
                    )}
                  </div>
                  {inv.billedDate && <p className="text-[10px] text-muted-foreground mt-0.5">Billed {safeDate(inv.billedDate)}</p>}
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xs font-semibold">{formatCurrency(inv.amount)}</p>
                  {inv.url && (
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewInvoice({ url: inv.url, name: `${PAYMENT_LABELS[inv.num]} invoice` })}
                        className="text-[10px] text-primary hover:underline inline-flex items-center gap-0.5"
                      >
                        <Eye className="w-2.5 h-2.5" /> Preview
                      </button>
                      <a href={inv.url} target="_blank" rel="noopener noreferrer" className="text-[10px] text-primary hover:underline inline-flex items-center gap-0.5">
                        <ExternalLink className="w-2.5 h-2.5" /> View
                      </a>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Contractor Invoices */}
      <div>
        <p className="text-xs font-semibold text-muted-foreground mb-1.5 flex items-center gap-1.5">
          <HardHat className="w-3.5 h-3.5" /> Contractor Invoices
        </p>
        {loadingCI ? (
          <div className="flex justify-center py-3"><Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /></div>
        ) : contractorInvoices.length === 0 ? (
          <p className="text-xs text-muted-foreground italic">No contractor invoices submitted.</p>
        ) : (
          <div className="space-y-1.5">
            {contractorInvoices.map(inv => {
              const st = CINV_STATUS[inv.status] || CINV_STATUS.pending;
              return (
                <div key={inv.id} className="flex items-start gap-2.5 p-2 rounded-lg border bg-muted/20">
                  <div className="p-1.5 rounded-lg shrink-0 bg-amber-50">
                    <FileText className="w-3.5 h-3.5 text-amber-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-medium truncate">{inv.contractor_name || inv.contractor_email}</span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium border ${st.cls}`}>{st.label}</span>
                    </div>
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                      {inv.invoice_number ? `#${inv.invoice_number} · ` : ''}
                      {inv.invoice_date ? safeDate(inv.invoice_date) : ''}
                      {inv.hours ? ` · ${inv.hours}h @ ${formatCurrency(inv.rate || 0)}` : ''}
                    </p>
                    {inv.description && <p className="text-[10px] text-muted-foreground mt-0.5 line-clamp-2">{inv.description}</p>}
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <p className="text-xs font-semibold">{formatCurrency(inv.total_amount || 0)}</p>
                    {inv.file_url && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPreviewInvoice({
                            url: inv.file_url,
                            name: inv.file_name || `Invoice ${inv.invoice_number || ''}`.trim(),
                          })}
                          className="text-[10px] text-primary hover:underline inline-flex items-center gap-0.5"
                        >
                          <Eye className="w-2.5 h-2.5" /> Preview
                        </button>
                        <a href={inv.file_url} target="_blank" rel="noopener noreferrer" className="text-[10px] text-primary hover:underline inline-flex items-center gap-0.5">
                          <ExternalLink className="w-2.5 h-2.5" /> View
                        </a>
                      </div>
                    )}
                    {canReviewContractor && inv.status === 'pending' && (
                      <div className="flex items-center gap-1">
                        <Button size="sm" variant="outline" className="h-6 px-2 text-[10px] gap-1 text-emerald-700 border-emerald-300 hover:bg-emerald-50" disabled={reviewing === inv.id + 'approved'} onClick={() => reviewContractor(inv, 'approved')}>
                          {reviewing === inv.id + 'approved' ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : <CheckCircle2 className="w-2.5 h-2.5" />} Approve
                        </Button>
                        <Button size="sm" variant="outline" className="h-6 px-2 text-[10px] gap-1 text-rose-700 border-rose-300 hover:bg-rose-50" disabled={reviewing === inv.id + 'rejected'} onClick={() => reviewContractor(inv, 'rejected')}>
                          {reviewing === inv.id + 'rejected' ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : <XCircle className="w-2.5 h-2.5" />} Reject
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {totalCount === 0 && !loadingCI && (
        <p className="text-xs text-muted-foreground italic text-center py-2">No invoices for this job yet.</p>
      )}

      <ContractDocumentPreview doc={previewInvoice} onClose={() => setPreviewInvoice(null)} />
    </div>
  );
}