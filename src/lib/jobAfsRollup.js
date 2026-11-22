// AFS add-on roll-up for the Scheduling Hub.
//
// An AFS add-on is a post-signing change order for a job that is already sold.
// Schedulers work the job, not the change order, so every AFS change belongs
// inside its parent job: the hub never lists an AFS quote as its own job, and
// the parent job's financials carry the AFS amounts on top of its own.

import { getAddOnType } from '@/lib/quoteUtils';

export const isAfsQuote = (q) => getAddOnType(q) === 'afs';

/** { parentQuoteId: [afsQuote, ...] } */
export function buildAfsQuotesByParent(quotes = []) {
  const m = {};
  quotes.forEach((q) => {
    if (q.parent_quote_id && isAfsQuote(q)) (m[q.parent_quote_id] = m[q.parent_quote_id] || []).push(q);
  });
  return m;
}

/** Financial roll-up: the parent's own total plus every AFS change on it. */
export function afsRollup(parentQuote, afsQuotes = []) {
  const afsTotal = afsQuotes.reduce((sum, q) => sum + (Number(q.total) || 0), 0);
  return {
    afsQuotes,
    count: afsQuotes.length,
    afsTotal,
    contractTotal: (Number(parentQuote?.total) || 0) + afsTotal,
  };
}