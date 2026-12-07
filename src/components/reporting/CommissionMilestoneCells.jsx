import React, { useState } from 'react';
import { CheckCircle2, Clock, AlertCircle, ExternalLink, Upload, Link2 } from 'lucide-react';
import { formatCurrency } from '@/lib/reportingCurrency';
import { Button } from '@/components/ui/button';
import CommissionPaidChip from '@/components/finance/CommissionPaidChip';
import CommissionMarkPaidButton from '@/components/finance/CommissionMarkPaidButton';

function safeFormatDate(raw) {
  if (!raw) return '—';
  try {
    const d = new Date(typeof raw === 'string' && !raw.includes('T') ? raw + 'T12:00:00' : raw);
    if (isNaN(d.getTime())) return String(raw);
    return d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return String(raw);
  }
}

function MilestoneStatus({ verified, date, amount }) {
  if (!amount) return <span className="text-muted-foreground text-xs">—</span>;
  if (verified) return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold">
      <CheckCircle2 className="w-3 h-3" /> Verified
    </span>
  );
  if (date) return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-xs font-semibold">
      <Clock className="w-3 h-3" /> Received
    </span>
  );
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-xs font-semibold">
      <AlertCircle className="w-3 h-3" /> Pending
    </span>
  );
}

function PayoutBadge({ share, paid }) {
  if (!(share > 0)) return null;
  if (paid >= share) return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-semibold border border-emerald-200">
      <CheckCircle2 className="w-2.5 h-2.5" /> Paid
    </span>
  );
  if (paid > 0) return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-semibold border border-blue-200">
      Partial
    </span>
  );
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-500 text-[10px] font-semibold border border-slate-200">
      Unpaid
    </span>
  );
}

/**
 * One consultant payment column: the amount owed for that payment and what has
 * been paid out against it. `colSpan` lets a single-payment row (an AFS / add-on
 * contract) sit across the three installment columns as one payout.
 */
/** The billed-invoice details for one payment, without the surrounding cell. */
function InvoiceDetail({ m }) {
  if (!m.billed) return <span className="text-muted-foreground text-[10px]">Not billed</span>;
  return (
    <div className="flex flex-col items-center gap-0.5">
      <span className="font-semibold text-[10px] text-indigo-600">{formatCurrency(m.commissionShare)}</span>
      <span className="text-muted-foreground text-[10px]">{safeFormatDate(m.billedDate)}</span>
      {m.invoiceUrl ? (
        <a href={m.invoiceUrl} target="_blank" rel="noopener noreferrer" title="Open uploaded invoice">
          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[10px] font-semibold">
            <Upload className="w-2.5 h-2.5" /> Invoice
          </span>
        </a>
      ) : (
        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">
          <Link2 className="w-2.5 h-2.5" /> System
        </span>
      )}
    </div>
  );
}

export function MilestoneCommissionCell({ milestone: m, saving, disabled, onUpdate, colSpan = 1, label, showInvoice = false }) {
  const paid = m.commissionPaid || 0;
  // While finance is typing a figure into the box, the one-click action is
  // hidden: clicking it used to submit the full commission share on top of the
  // amount they had just entered, so their figure was overwritten.
  const [draft, setDraft] = useState('');
  const isTypingAmount = String(draft ?? '').trim() !== '';
  return (
    <td colSpan={colSpan} className="px-3 py-3 text-center">
      <div className="flex flex-col items-center gap-1">
        {label && (
          <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
        )}
        <MilestoneStatus verified={m.verified} date={m.date} amount={m.paymentAmount} />
        {m.paymentAmount > 0 && (
          <span className="text-muted-foreground">{formatCurrency(m.paymentAmount)}</span>
        )}
        {m.commissionShare > 0 && (
          <span className={`font-semibold ${m.verified ? 'text-emerald-600' : 'text-amber-600'}`}>
            {formatCurrency(m.commissionShare)}
          </span>
        )}
        <PayoutBadge share={m.commissionShare} paid={paid} />
        <CommissionPaidChip
          amount={paid}
          saving={saving}
          disabled={disabled}
          onDraftChange={setDraft}
          onSave={(v) => onUpdate(v)}
        />
        {!isTypingAmount && (
          <CommissionMarkPaidButton
            commissionShare={m.commissionShare}
            commissionPaid={paid}
            saving={saving}
            disabled={disabled}
            onMarkPaid={(v) => onUpdate(v)}
          />
        )}
        {showInvoice && (
          <div className="mt-1 pt-1 w-full border-t border-border/60">
            <InvoiceDetail m={m} />
          </div>
        )}
      </div>
    </td>
  );
}

/** The consultant invoice billed against one payment. */
export function MilestoneInvoiceCell({ milestone: m, colSpan = 1 }) {
  return (
    <td colSpan={colSpan} className="px-3 py-3 text-center">
      {!m.billed ? (
        <span className="text-muted-foreground text-xs">Not billed</span>
      ) : (
        <div className="flex flex-col items-center gap-1">
          <span className="font-semibold text-xs">{formatCurrency(m.commissionShare)}</span>
          <span className="text-muted-foreground text-[11px]">{safeFormatDate(m.billedDate)}</span>
          {m.invoiceUrl ? (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[10px] font-semibold">
              <Upload className="w-2.5 h-2.5" /> Uploaded
            </span>
          ) : (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">
              <Link2 className="w-2.5 h-2.5" /> System
            </span>
          )}
          {m.invoiceUrl && (
            <a href={m.invoiceUrl} target="_blank" rel="noopener noreferrer">
              <Button size="sm" variant="outline" className="h-6 text-[10px] gap-1 px-2">
                <ExternalLink className="w-2.5 h-2.5" /> View
              </Button>
            </a>
          )}
          <PayoutBadge share={m.commissionShare} paid={m.commissionPaid || 0} />
        </div>
      )}
    </td>
  );
}