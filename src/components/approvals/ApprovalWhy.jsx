import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAllUsers } from '@/lib/useAllUsers';
import { quoteApprovalReasons, quoteReviewFacts } from '@/lib/approvalReasons';

const asList = (p) => (Array.isArray(p) ? p : (p?.items || []));
const BATCH = 25;

/** Hand-typed lines still waiting, for the given quotes: { [quoteId]: lines[] }. One read per 25 quotes. */
export function usePendingCustomLines(quoteIds = []) {
  const ids = [...new Set(quoteIds.filter(Boolean))].sort();
  return useQuery({
    queryKey: ['pending-custom-lines', ids],
    enabled: ids.length > 0,
    staleTime: 60000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const out = {};
      for (let i = 0; i < ids.length; i += BATCH) {
        const part = ids.slice(i, i + BATCH);
        const rows = asList(await base44.entities.ServiceLineItem.filter(
          { quote_id: { $in: part }, is_custom: true, approval_status: 'Pending' },
          { limit: 500, fields: ['id', 'quote_id', 'line_item_name', 'unit_price', 'quantity', 'total_price'] },
        ));
        for (const l of rows) (out[l.quote_id] ||= []).push(l);
      }
      return out;
    },
  });
}

/** The consultant's User record for a quote, from the shared user list. */
export function useRepFinder() {
  const { data: users = [] } = useAllUsers();
  return React.useCallback((quote) => {
    const e = String(quote?.sales_rep_email || '').toLowerCase();
    return e ? users.find((u) => String(u.email || '').toLowerCase() === e) : undefined;
  }, [users]);
}

/**
 * Why a quote waits for approval, and what to check. `compact` is one line for tables.
 * Pass `pendingLines` when the caller already read them (tables read them in one go).
 */
export default function ApprovalWhy({ quote, pendingLines, compact = false, className = '' }) {
  const findRep = useRepFinder();
  const own = usePendingCustomLines(pendingLines === undefined ? [quote?.id] : []);
  const lines = pendingLines ?? (own.data?.[quote?.id] || []);
  const reasons = quoteApprovalReasons({ quote, rep: findRep(quote), pendingLines: lines });
  const facts = quoteReviewFacts(quote);

  if (compact) {
    return (
      <div className={`space-y-1 text-xs ${className}`} data-testid="approval-why">
        {reasons.map((r) => <p key={r.key} className="text-foreground" data-testid={`why-${r.key}`}>{r.text}</p>)}
        <p className="flex flex-wrap gap-1">
          {facts.map((f) => (
            <span key={f.key} className={`rounded px-1.5 py-0.5 ${f.warn ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200' : 'bg-muted text-muted-foreground'}`}>{f.text}</span>
          ))}
        </p>
      </div>
    );
  }

  return (
    <div className={`space-y-2 text-xs ${className}`} data-testid="approval-why">
      <div>
        <p className="font-semibold">Why it needs approval</p>
        <ul className="ml-4 list-disc space-y-0.5">
          {reasons.map((r) => <li key={r.key} data-testid={`why-${r.key}`}>{r.text}</li>)}
        </ul>
      </div>
      {lines.length > 0 && (
        <div>
          <p className="font-semibold">Hand-typed lines waiting</p>
          <ul className="ml-4 list-disc space-y-0.5">
            {lines.map((l) => { const p = Number(l.total_price) || (Number(l.unit_price) || 0) * (Number(l.quantity) || 1); return <li key={l.id}>{l.line_item_name || 'Unnamed line'}: {p ? `$${Math.round(p).toLocaleString('en-CA')}` : 'no price entered'}</li>; })}
          </ul>
        </div>
      )}
      <div>
        <p className="font-semibold">Check before approving</p>
        <p className="flex flex-wrap gap-1 pt-0.5">
          {facts.map((f) => (
            <span key={f.key} className={`rounded px-1.5 py-0.5 ${f.warn ? 'bg-amber-200 text-amber-900 dark:bg-amber-900/60 dark:text-amber-100' : 'bg-background/70 text-foreground'}`}>{f.text}</span>
          ))}
        </p>
        <p className="pt-1 text-muted-foreground">The scope, prices and quantities of each line are below. Approve lets the consultant send it; Reject sends it back with your note.</p>
      </div>
    </div>
  );
}
