import React from 'react';
import { UserCheck, PenLine, RotateCcw, HelpCircle, ArrowRight, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import WaitBadge from '@/components/WaitBadge';
import { formatPersonName } from '@/lib/displayName';
import { quoteApprovalReasons, quoteReviewFacts } from '@/lib/approvalReasons';
import { usePendingCustomLines, useRepFinder } from '@/components/approvals/ApprovalWhy';

// New UI: the quotes waiting for approval as one card each: who and what on the left,
// why it waits and what to check in the middle, the total and the next step on the right.
// Used by the Quotes page's "To approve" / "Waiting for approval" tab.

const REASON_ICON = { rep_flag: UserCheck, custom_lines: PenLine, reopened: RotateCcw, unknown: HelpCircle };
const REASON_TONE = {
  rep_flag: 'text-sky-700 dark:text-sky-300',
  custom_lines: 'text-violet-700 dark:text-violet-300',
  reopened: 'text-amber-700 dark:text-amber-300',
  unknown: 'text-muted-foreground',
};
const money = (n) => `$${(Number(n) || 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const shortDate = (iso) => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' }) : ''; };

function ApprovalCard({ quote: q, rep, lines, canApprove, onReview, onOpen, renderActions }) {
  const reasons = quoteApprovalReasons({ quote: q, rep, pendingLines: lines });
  const facts = quoteReviewFacts(q).filter((f) => f.key !== 'total');
  const total = q.manual_total_override ?? q.total;
  return (
    <li className="rounded-xl border border-border border-l-4 border-l-amber-500 bg-card shadow-sm" data-testid="approval-card">
      <div className="grid gap-4 p-4 lg:grid-cols-[minmax(220px,260px)_1fr_auto] lg:items-start">
        {/* Who and what */}
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => onOpen(q)} className="font-mono text-sm font-semibold text-primary hover:underline">{q.quote_number || 'No number'}</button>
            {q.approval_requested_at && <WaitBadge since={q.approval_requested_at} />}
          </div>
          <p className="truncate text-sm font-semibold text-foreground">{q.customer_name || 'No customer name'}</p>
          <p className="truncate text-xs text-muted-foreground">{[q.renovation_type, q.region].filter(Boolean).join(' · ')}</p>
          <p className="truncate text-xs text-muted-foreground">
            {formatPersonName(q.sales_rep_name) || q.sales_rep_email || 'No consultant'}
            {q.approval_requested_at ? ` · asked ${shortDate(q.approval_requested_at)}` : ''}
          </p>
        </div>

        {/* Why, and what to check */}
        <div className="min-w-0 space-y-3 lg:border-l lg:border-border lg:pl-4">
          <div>
            <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Why it needs approval</p>
            <ul className="space-y-1">
              {reasons.map((r) => {
                const Icon = REASON_ICON[r.key] || HelpCircle;
                return (
                  <li key={r.key} className="flex items-start gap-2 text-sm text-foreground" data-testid={`why-${r.key}`}>
                    <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${REASON_TONE[r.key] || ''}`} />
                    <span>{r.text}</span>
                  </li>
                );
              })}
            </ul>
          </div>
          {facts.length > 0 && (
            <div>
              <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Check</p>
              <div className="flex flex-wrap gap-1.5">
                {facts.map((f) => (
                  <span key={f.key} className={`rounded-md border px-2 py-0.5 text-xs ${f.warn ? 'border-amber-500/50 bg-amber-500/10 font-semibold text-amber-800 dark:text-amber-200' : 'border-border bg-muted/50 text-foreground'}`}>{f.text}</span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Total and next step */}
        <div className="flex flex-row items-center justify-between gap-3 border-t border-border pt-3 lg:flex-col lg:items-end lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
          <div className="lg:text-right">
            <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Total</p>
            <p className="text-lg font-bold tabular-nums text-foreground">{money(total)}</p>
          </div>
          {renderActions ? renderActions(q) : canApprove ? (
            <Button size="sm" className="gap-1.5" onClick={() => onReview(q)} data-testid="approval-review-btn">
              Review &amp; decide <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          ) : (
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => onOpen(q)}>
              Open quote <ExternalLink className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}

export default function ApprovalQueueList({ quotes = [], canApprove, onReview, onOpen, renderActions }) {
  const findRep = useRepFinder();
  const { data: lines = {} } = usePendingCustomLines(quotes.map((q) => q.id));
  return (
    <ul className="space-y-3" data-testid="approval-queue">
      {quotes.map((q) => (
        <ApprovalCard key={q.id} quote={q} rep={findRep(q)} lines={lines[q.id] || []} canApprove={canApprove} onReview={onReview} onOpen={onOpen} renderActions={renderActions} />
      ))}
    </ul>
  );
}
