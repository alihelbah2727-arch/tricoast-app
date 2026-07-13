import React from 'react';
import { CheckCircle2, XCircle, Clock, AlertCircle, PenLine } from 'lucide-react';
import { cn } from '@/lib/utils';

const Chip = ({ label, detail, status }) => {
  const colors = {
    ok: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    warn: 'bg-amber-50 border-amber-200 text-amber-800',
    error: 'bg-red-50 border-red-200 text-red-800',
    pending: 'bg-slate-50 border-slate-200 text-slate-700',
  };
  const Icon = status === 'ok' ? CheckCircle2 : status === 'warn' ? AlertCircle : status === 'error' ? XCircle : Clock;
  const iconColor = { ok: 'text-emerald-500', warn: 'text-amber-500', error: 'text-red-500', pending: 'text-slate-400' };

  return (
    <div className={cn('flex items-start gap-2 px-3 py-2 rounded-lg border text-xs', colors[status])} title={detail}>
      <Icon className={cn('w-3.5 h-3.5 shrink-0 mt-0.5', iconColor[status])} />
      <span className="font-medium leading-snug">{label}</span>
    </div>
  );
};

export default function ApprovalsPanel({ quote, serviceItems, existingAttachments, isAdmin }) {
  const customItems = serviceItems.filter(s => s.is_custom);
  const pendingCustom = customItems.filter(s => s.approval_status === 'Pending');
  const rejectedCustom = customItems.filter(s => s.approval_status === 'Rejected');
  const approvedCustom = customItems.filter(s => s.approval_status === 'Approved');

  const hasDrawing = existingAttachments.some(a => a.attachment_type === 'Drawing');
  const hasPhoto = existingAttachments.some(a => a.attachment_type === 'Photo');
  const hasRepSig = !!quote.rep_signature;
  const hasCustomerSig = !!quote.customer_signature || !!quote.customer_printed_name || !!quote.signed_contract_url;
  const isSold = ['Sold', 'Sold Paid in Full'].includes(quote.status);
  const allCustomApproved = pendingCustom.length === 0 && rejectedCustom.length === 0;
  const docsOk = hasDrawing || hasPhoto;

  const blockers = [!isSold, pendingCustom.length > 0, rejectedCustom.length > 0, !docsOk].filter(Boolean).length;

  const checks = [
    {
      label: isSold ? `Status: ${quote.status}` : `Not sold (${quote.status})`,
      detail: isSold ? 'Quote is marked as Sold' : 'Must be Sold to schedule',
      status: isSold ? 'ok' : 'warn',
    },
    customItems.length === 0
      ? { label: 'No custom items', detail: 'Standard catalog only', status: 'ok' }
      : pendingCustom.length > 0
        ? { label: `${pendingCustom.length} pending approval`, detail: pendingCustom.map(s => s.line_item_name).join(', '), status: 'warn' }
        : rejectedCustom.length > 0
          ? { label: `${rejectedCustom.length} item(s) rejected`, detail: rejectedCustom.map(s => s.line_item_name).join(', '), status: 'error' }
          : { label: `${approvedCustom.length} custom approved`, detail: approvedCustom.map(s => s.line_item_name).join(', '), status: 'ok' },
    {
      label: hasDrawing ? 'Drawing uploaded' : 'No drawing',
      detail: hasDrawing ? 'Drawing on file' : 'No drawing uploaded',
      status: hasDrawing ? 'ok' : isSold ? 'error' : 'warn',
    },
    {
      label: hasPhoto ? 'Photo uploaded' : 'No photo',
      detail: hasPhoto ? 'Photo on file' : 'No photo uploaded',
      status: hasPhoto ? 'ok' : 'warn',
    },
    {
      label: hasRepSig ? 'Rep signed' : 'Rep not signed',
      detail: hasRepSig ? `Signed ${quote.rep_signature_date || ''}` : 'Sales rep has not signed yet',
      status: hasRepSig ? 'ok' : 'pending',
    },
    {
      label: hasCustomerSig ? 'Customer signed' : 'Customer not signed',
      detail: quote.signed_contract_url ? 'Uploaded contract' : quote.customer_printed_name ? `Signed by ${quote.customer_printed_name}` : 'Customer has not signed yet',
      status: hasCustomerSig ? 'ok' : 'pending',
    },
    ...(isAdmin && quote.commission_override_by_finance ? [{
      label: 'Commission override active',
      detail: quote.documentation_notes || 'Admin override applied',
      status: 'warn',
    }] : []),
  ];

  return (
    <div className="space-y-3">
      {/* Summary */}
      <div className={cn(
        'rounded-lg border px-4 py-2.5 flex items-center gap-3',
        blockers === 0 ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'
      )}>
        {blockers === 0
          ? <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          : <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />}
        <p className={cn('text-sm font-medium', blockers === 0 ? 'text-emerald-800' : 'text-amber-800')}>
          {blockers === 0
            ? 'All checks passed — ready for scheduling'
            : `${blockers} issue${blockers > 1 ? 's' : ''} require attention before scheduling`}
        </p>
      </div>

      {/* Compact chip grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {checks.map((c, i) => <Chip key={i} {...c} />)}
      </div>
    </div>
  );
}