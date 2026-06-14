import React from 'react';
import { CheckCircle2, XCircle, Clock, AlertCircle, FileCheck, Image, PenLine, Shield } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

const StatusIcon = ({ status }) => {
  if (status === 'ok') return <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />;
  if (status === 'warn') return <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />;
  if (status === 'error') return <XCircle className="w-4 h-4 text-red-500 shrink-0" />;
  return <Clock className="w-4 h-4 text-slate-400 shrink-0" />;
};

const CheckRow = ({ label, detail, status }) => (
  <div className={cn(
    "flex items-start gap-3 px-4 py-3 rounded-lg border",
    status === 'ok' && "bg-emerald-50 border-emerald-100",
    status === 'warn' && "bg-amber-50 border-amber-100",
    status === 'error' && "bg-red-50 border-red-100",
    status === 'pending' && "bg-slate-50 border-slate-200",
  )}>
    <StatusIcon status={status} />
    <div className="min-w-0">
      <p className={cn(
        "text-sm font-medium",
        status === 'ok' && "text-emerald-800",
        status === 'warn' && "text-amber-800",
        status === 'error' && "text-red-800",
        status === 'pending' && "text-slate-700",
      )}>{label}</p>
      {detail && <p className="text-xs text-muted-foreground mt-0.5">{detail}</p>}
    </div>
  </div>
);

export default function ApprovalsPanel({ quote, serviceItems, existingAttachments, isAdmin }) {
  // --- Custom Line Items ---
  const customItems = serviceItems.filter(s => s.is_custom);
  const pendingCustom = customItems.filter(s => s.approval_status === 'Pending');
  const rejectedCustom = customItems.filter(s => s.approval_status === 'Rejected');
  const approvedCustom = customItems.filter(s => s.approval_status === 'Approved');

  // --- Documentation ---
  const hasDrawing = existingAttachments.some(a => a.attachment_type === 'Drawing');
  const hasPhoto = existingAttachments.some(a => a.attachment_type === 'Photo');

  // --- Signatures ---
  const hasRepSig = !!quote.rep_signature;
  const hasCustomerSig = !!quote.customer_signature || !!quote.customer_printed_name || !!quote.signed_contract_url;

  // --- Scheduling readiness ---
  const isSold = ['Sold', 'Sold Paid in Full'].includes(quote.status);
  const allCustomApproved = pendingCustom.length === 0 && rejectedCustom.length === 0;
  const docsOk = hasDrawing || hasPhoto;
  const sigsOk = hasRepSig && hasCustomerSig;
  const readyForScheduling = isSold && allCustomApproved && docsOk;

  // Overall gate count
  const blockers = [
    !isSold,
    pendingCustom.length > 0,
    rejectedCustom.length > 0,
    !docsOk,
  ].filter(Boolean).length;

  return (
    <div className="space-y-6">

      {/* Summary Banner */}
      <div className={cn(
        "rounded-xl border px-5 py-4 flex items-center gap-4",
        blockers === 0 ? "bg-emerald-50 border-emerald-200" : "bg-amber-50 border-amber-200"
      )}>
        {blockers === 0
          ? <CheckCircle2 className="w-6 h-6 text-emerald-500 shrink-0" />
          : <AlertCircle className="w-6 h-6 text-amber-500 shrink-0" />
        }
        <div>
          <p className={cn("font-semibold text-sm", blockers === 0 ? "text-emerald-800" : "text-amber-800")}>
            {blockers === 0 ? "All checks passed — quote is ready for scheduling" : `${blockers} issue${blockers > 1 ? 's' : ''} require attention before scheduling`}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Status: <span className="font-medium">{quote.status}</span>
          </p>
        </div>
      </div>

      {/* Custom Line Items */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <Shield className="w-4 h-4 text-muted-foreground" />
          <h4 className="text-sm font-semibold">Custom Line Items</h4>
          <Badge variant="outline" className="text-xs">{customItems.length} total</Badge>
        </div>
        {customItems.length === 0 ? (
          <CheckRow label="No custom items — standard catalog only" status="ok" />
        ) : (
          <div className="space-y-2">
            {pendingCustom.length > 0 && (
              <CheckRow
                label={`${pendingCustom.length} item${pendingCustom.length > 1 ? 's' : ''} pending approval`}
                detail={pendingCustom.map(s => s.line_item_name).join(', ')}
                status="warn"
              />
            )}
            {rejectedCustom.length > 0 && (
              <CheckRow
                label={`${rejectedCustom.length} item${rejectedCustom.length > 1 ? 's' : ''} rejected`}
                detail={rejectedCustom.map(s => s.line_item_name).join(', ')}
                status="error"
              />
            )}
            {approvedCustom.length > 0 && (
              <CheckRow
                label={`${approvedCustom.length} custom item${approvedCustom.length > 1 ? 's' : ''} approved`}
                detail={approvedCustom.map(s => s.line_item_name).join(', ')}
                status="ok"
              />
            )}
          </div>
        )}
      </div>

      {/* Documentation */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <FileCheck className="w-4 h-4 text-muted-foreground" />
          <h4 className="text-sm font-semibold">Documentation</h4>
        </div>
        <div className="space-y-2">
          <CheckRow
            label="Drawing attached"
            detail={hasDrawing ? "At least one drawing has been uploaded" : "No drawing uploaded — required for sold quotes"}
            status={hasDrawing ? 'ok' : isSold ? 'error' : 'warn'}
          />
          <CheckRow
            label="Photo attached"
            detail={hasPhoto ? "At least one photo has been uploaded" : "No photo uploaded"}
            status={hasPhoto ? 'ok' : 'warn'}
          />
          {isAdmin && quote.commission_override_by_finance && (
            <CheckRow
              label="Admin commission override active"
              detail={quote.documentation_notes || "Override applied — commission will be paid despite missing docs"}
              status="warn"
            />
          )}
        </div>
      </div>

      {/* Signatures */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <PenLine className="w-4 h-4 text-muted-foreground" />
          <h4 className="text-sm font-semibold">Signatures</h4>
        </div>
        <div className="space-y-2">
          <CheckRow
            label="Sales rep signature"
            detail={hasRepSig ? `Signed on ${quote.rep_signature_date || 'unknown date'}` : "Sales rep has not signed yet"}
            status={hasRepSig ? 'ok' : 'pending'}
          />
          <CheckRow
            label="Customer signature"
            detail={
              quote.signed_contract_url ? "Manually uploaded signed contract on file" :
              quote.customer_printed_name ? `Signed digitally by ${quote.customer_printed_name}` :
              quote.customer_signature ? `Signed on ${quote.customer_signature_date || 'unknown date'}` :
              "Customer has not signed yet"
            }
            status={hasCustomerSig ? 'ok' : 'pending'}
          />
        </div>
      </div>

      {/* Quote Status Gate */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <Image className="w-4 h-4 text-muted-foreground" />
          <h4 className="text-sm font-semibold">Scheduling Readiness</h4>
        </div>
        <div className="space-y-2">
          <CheckRow
            label="Quote marked as Sold"
            detail={isSold ? `Current status: ${quote.status}` : `Current status: ${quote.status} — must be Sold to schedule`}
            status={isSold ? 'ok' : 'warn'}
          />
          <CheckRow
            label="No pending or rejected custom items"
            status={allCustomApproved ? 'ok' : pendingCustom.length > 0 ? 'warn' : 'error'}
            detail={allCustomApproved ? "All custom items resolved" : `${pendingCustom.length} pending, ${rejectedCustom.length} rejected`}
          />
          <CheckRow
            label="Drawing or photo on file"
            status={docsOk ? 'ok' : 'error'}
            detail={docsOk ? "Documentation requirement met" : "At least one drawing or photo must be uploaded"}
          />
        </div>
      </div>

    </div>
  );
}