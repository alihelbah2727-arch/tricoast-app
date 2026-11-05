import React from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, ExternalLink, Paperclip, Clock } from 'lucide-react';

const fmtDateTime = (raw) => {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-CA', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  });
};

/**
 * "What changed" for a job with a post-sale scope change: the recorded
 * after-sold notes plus the reason/author/timestamp of the flag.
 * Read-only — the notes are edited on the quote itself.
 * Shared by the Project Manager, Scheduling and Subcontractor job views.
 */
export default function ScopeChangePanel({ quote, showLink = true, className = '' }) {
  if (!quote) return null;

  const flagged = !!quote.scope_change_for_scheduling;
  const afterSold = (quote.after_sold_notes || '').trim();
  const snapshot = (quote.scope_change_for_scheduling_note || '').trim();
  if (!flagged && !afterSold && !snapshot) return null;

  // The stored reason is either an attachment note or the (truncated) notes text;
  // don't repeat the same wording twice when the full notes already say it.
  const snapshotIsNotesEcho = !!snapshot && !!afterSold && afterSold.startsWith(snapshot.replace(/…$/, ''));

  return (
    <div className={`rounded-lg border-2 border-amber-300 bg-gradient-to-br from-amber-50 to-orange-50 p-3 space-y-2 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-amber-800 flex items-center gap-1">
          <RefreshCw className="w-3.5 h-3.5" /> Scope Changed
        </p>
        {showLink && quote.id && (
          <Link to={`/quote/${quote.id}`} className="text-[11px] font-medium text-amber-800 hover:text-amber-900 inline-flex items-center gap-1">
            Open scope <ExternalLink className="w-3 h-3" />
          </Link>
        )}
      </div>

      {snapshot && !snapshotIsNotesEcho && (
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-700 mb-0.5 flex items-center gap-1">
            {snapshot.startsWith('📎') ? <Paperclip className="w-3 h-3" /> : null} Change recorded
          </p>
          <p className="text-xs text-foreground whitespace-pre-wrap break-words">{snapshot}</p>
        </div>
      )}

      {afterSold && (
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-700 mb-0.5">After Sold Notes</p>
          <p className="text-xs text-foreground whitespace-pre-wrap break-words max-h-48 overflow-y-auto">{afterSold}</p>
        </div>
      )}

      {(quote.scope_change_for_scheduling_at || quote.scope_change_for_scheduling_by) && (
        <p className="text-[10px] text-amber-700 flex items-center gap-1 flex-wrap pt-0.5 border-t border-amber-200">
          <Clock className="w-3 h-3" />
          {fmtDateTime(quote.scope_change_for_scheduling_at)}
          {quote.scope_change_for_scheduling_by && <span>· {quote.scope_change_for_scheduling_by}</span>}
        </p>
      )}
    </div>
  );
}