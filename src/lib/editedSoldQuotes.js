// Pure helper: given sold quotes and MaterialLineItemLog entries, return the sold
// jobs that have had materials edited since the job was sold (the entries buyers
// should be flagged about on the Purchasing Hub).
//
// Returns: [{ quote, logs, count, latest }, ...] sorted by most recent edit first.
export function computeEditedSoldQuotes(quotes = [], logs = []) {
  if (!quotes.length || !logs.length) return [];
  const isSold = q => q && (q.status === 'Sold' || q.status === 'Sold Paid in Full');
  const soldById = {};
  quotes.forEach(q => { if (isSold(q)) soldById[q.id] = q; });

  const editsByQuote = {};
  logs.forEach(log => {
    const q = log.quote_id ? soldById[log.quote_id] : null;
    if (!q) return; // only sold jobs
    const soldAt = q.sold_date ? new Date(q.sold_date) : null;
    if (soldAt && !isNaN(soldAt.valueOf())) {
      if (new Date(log.created_date) < soldAt) return; // edit happened before it was sold
    }
    if (!editsByQuote[log.quote_id]) editsByQuote[log.quote_id] = [];
    editsByQuote[log.quote_id].push(log);
  });

  return Object.entries(editsByQuote)
    .map(([quoteId, qs]) => {
      const sorted = [...qs].sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
      return { quote: soldById[quoteId], logs: sorted, count: sorted.length, latest: sorted[0]?.created_date };
    })
    .sort((a, b) => new Date(b.latest) - new Date(a.latest));
}