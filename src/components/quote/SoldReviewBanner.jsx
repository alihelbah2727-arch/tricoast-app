import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

/**
 * New UI: a quote marked Sold by uploading a contract signed on paper (the customer did not
 * sign online) is flagged for an admin or sales manager to review. This bar shows the flag
 * on the quote and lets a reviewer confirm the sale or flag it as not valid.
 * Backend item B12 in docs/new-ui/backend-changes.md.
 */
const REVIEWERS = new Set(['admin', 'sales_manager']);
const day = (v) => { const d = new Date(v); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' }); };

export default function SoldReviewBanner({ quote, user, onChanged, className = '' }) {
  const [busy, setBusy] = useState(null);
  const [note, setNote] = useState('');
  const [asking, setAsking] = useState(false);
  const state = quote?.sold_review_status;
  if (!quote?.id || (state !== 'needs_review' && state !== 'rejected')) return null;
  const canReview = REVIEWERS.has(user?.role);

  const decide = async (decision) => {
    if (decision === 'rejected' && !note.trim()) { toast.error('Say what is wrong with it.'); return; }
    setBusy(decision);
    try {
      await base44.entities.Quote.update(quote.id, {
        sold_review_status: decision,
        sold_review_decided_by: user?.email || '',
        sold_review_decided_at: new Date().toISOString(),
        sold_review_note: decision === 'rejected' ? note.trim() : (quote.sold_review_note || ''),
      });
      toast.success(decision === 'confirmed' ? 'Sale confirmed' : 'Flagged as not valid');
      setAsking(false); setNote('');
      onChanged?.();
    } catch (err) {
      toast.error('Could not save that: ' + (err?.message || err));
    } finally { setBusy(null); }
  };

  if (state === 'rejected') {
    return (
      <div className={`flex flex-wrap items-start gap-3 rounded-lg border border-red-500/50 bg-red-500/10 px-4 py-3 ${className}`} data-testid="sold-review-banner" data-state="rejected">
        <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-semibold text-foreground">This sale was flagged as not valid</p>
          <p className="text-muted-foreground">
            The contract uploaded for it was reviewed{quote.sold_review_decided_at ? ` on ${day(quote.sold_review_decided_at)}` : ''}{quote.sold_review_decided_by ? ` by ${quote.sold_review_decided_by}` : ''}.
            {quote.sold_review_note ? ` Reason: ${quote.sold_review_note}` : ''} The quote is still marked {quote.status}; an admin has to correct it.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={`flex flex-wrap items-start gap-3 rounded-lg border border-amber-500/60 bg-amber-500/10 px-4 py-3 ${className}`} data-testid="sold-review-banner" data-state="needs_review">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold text-foreground">Sold by an uploaded contract: waiting for a manager to review</p>
        <p className="text-muted-foreground">
          The customer did not sign online. {quote.signed_contract_uploaded_by || 'Someone'} uploaded a contract signed on paper{quote.sold_review_requested_at ? ` on ${day(quote.sold_review_requested_at)}` : ''}, which marked this quote as sold.
          {quote.signed_contract_url && <> <a href={quote.signed_contract_url} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline">Open the uploaded contract</a></>}
        </p>
        {canReview && asking && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="What is wrong with it?" className="min-w-[16rem] flex-1 rounded-md border bg-white px-2.5 py-1.5 text-sm" />
            <button type="button" disabled={!!busy} onClick={() => decide('rejected')} className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60">
              {busy === 'rejected' && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Flag it
            </button>
            <button type="button" onClick={() => { setAsking(false); setNote(''); }} className="px-2 py-1.5 text-sm text-muted-foreground hover:text-foreground">Cancel</button>
          </div>
        )}
        {!canReview && <p className="mt-1 text-xs text-muted-foreground">An admin or sales manager has been asked to review it.</p>}
      </div>
      {canReview && !asking && (
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" disabled={!!busy} onClick={() => setAsking(true)} className="rounded-md border px-3 py-1.5 text-sm font-semibold text-foreground hover:bg-muted" data-testid="sold-review-reject">Not valid…</button>
          <button type="button" disabled={!!busy} onClick={() => decide('confirmed')} className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60" data-testid="sold-review-confirm">
            {busy === 'confirmed' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Confirm the sale
          </button>
        </div>
      )}
    </div>
  );
}
