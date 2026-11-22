import React from 'react';
import { Button } from '@/components/ui/button';
import { Loader2, CheckCircle2 } from 'lucide-react';

/**
 * Quote approval status banners (required / pending / approved / rejected).
 * Display only — every action calls back into the page, so approval rules stay
 * exactly where they were.
 */
export default function QuoteBuilderApprovalBanners({
  isNew, repRequiresApproval, quoteApprovalStatus, requestingApproval,
  handleRequestApproval, isAdmin, onDecide, quote, t, label,
}) {
  if (isNew) return null;
  return (
    <>
      {repRequiresApproval && (quoteApprovalStatus === 'not_required' || quoteApprovalStatus === undefined) ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-blue-800 text-xs">
          <span className="font-medium">{t('builder.approvalRequired')}</span>
          {!isAdmin && (
            <Button size="sm" onClick={handleRequestApproval} disabled={requestingApproval} className="gap-2 shrink-0">
              {requestingApproval ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              {t('builder.requestApproval')}
            </Button>
          )}
        </div>
      ) : quoteApprovalStatus === 'pending_approval' ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-amber-800 text-xs">
          <div className="flex items-center justify-between gap-3">
            <span className="font-medium">{t('builder.approvalPending')}</span>
            {isAdmin && (
              <div className="flex gap-2 shrink-0">
                <Button size="sm" variant="outline" className="border-red-300 text-red-700 hover:bg-red-50" onClick={() => onDecide('reject')}>{label('Reject')}</Button>
                <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white" onClick={() => onDecide('approve')}>{label('Approve')}</Button>
              </div>
            )}
          </div>
        </div>
      ) : quoteApprovalStatus === 'approved' ? (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-emerald-700 text-xs font-medium">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          {t('builder.approvalApproved', { name: quote.approved_by })}
        </div>
      ) : quoteApprovalStatus === 'rejected' ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-red-700 text-xs">
          <div className="flex items-center justify-between gap-3">
            <div>
              <span className="font-semibold">{t('builder.approvalRejected', { name: quote.approved_by })}</span>
              {quote.approval_notes && <p className="text-[11px] mt-0.5">Notes: {quote.approval_notes}</p>}
            </div>
            {!isAdmin && (
              <Button size="sm" variant="outline" onClick={handleRequestApproval} disabled={requestingApproval} className="shrink-0">{t('builder.reRequest')}</Button>
            )}
            {isAdmin && (
              <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white shrink-0" onClick={() => onDecide('approve')}>{label('Approve')}</Button>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}