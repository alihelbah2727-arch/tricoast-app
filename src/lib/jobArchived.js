// Shared helper: compute which quotes leave the active job lists.
//
// A sold job is NEVER auto-archived. Leaving the active tree is always an
// explicit action: a user archives the job from the Scheduling Hub, which sets
// `manually_archived`. Being "Sold Paid in Full" or having Payment 3 verified
// only marks the job completed — it stays visible in the active lists and in
// its hub's workspace.
//
// Add-on (child) quotes inherit the archived state of their parent so add-ons
// don't linger in active lists after the parent job is archived.
//
// Reporting surfaces that group completed jobs separately (Finance's Archived
// Jobs list, the commission breakdown) opt into the completed grouping with the
// options below — that grouping is display-only and never hides a job from the
// working hubs.
//
// Returns a Set<quoteId>. Every dashboard consumes this single map so the rule
// never drifts between surfaces.

export function computeArchivedSet(
  quotes = [],
  quoteReports = [],
  { paidInFull = false, paymentThree = false } = {}
) {
  const archived = new Set();

  // 1. Quotes manually archived from the Scheduling Hub — the only archive path.
  quotes.forEach(q => {
    if (q.manually_archived) archived.add(q.id);
  });

  // 2. Opt-in: group jobs whose status is "Sold Paid in Full" (reporting only).
  if (paidInFull) {
    quotes.forEach(q => {
      if (q.status === 'Sold Paid in Full') archived.add(q.id);
    });
  }

  // 3. Opt-in: group jobs whose QuoteReport has Payment 3 verified (reporting only).
  if (paymentThree) {
    quoteReports.forEach(r => {
      if (r.quote_id && r.payment_3_verified) archived.add(r.quote_id);
    });
  }

  // 4. Propagate to add-on children: parent archived ⇒ child archived.
  const addonsByParent = {};
  quotes.forEach(q => {
    if (q.parent_quote_id) {
      (addonsByParent[q.parent_quote_id] ||= []).push(q.id);
    }
  });
  const propagate = (parentId) => {
    const children = addonsByParent[parentId];
    if (!children) return;
    children.forEach(cid => {
      if (!archived.has(cid)) {
        archived.add(cid);
        propagate(cid);
      }
    });
  };
  // Walk every archived parent (and chained add-ons) once.
  Array.from(archived).forEach(propagate);

  return archived;
}

// Convenience: split a quote list into active vs archived.
export function partitionByArchived(quotes = [], archivedSet = new Set()) {
  const active = [];
  const archived = [];
  quotes.forEach(q => {
    if (archivedSet.has(q.id)) archived.push(q);
    else active.push(q);
  });
  return { active, archived };
}

// Convenience: keep only active (non-archived) quotes.
export function filterActiveQuotes(quotes = [], archivedSet = new Set()) {
  return quotes.filter(q => !archivedSet.has(q.id));
}

// Convenience: keep only archived quotes.
export function filterArchivedQuotes(quotes = [], archivedSet = new Set()) {
  return quotes.filter(q => archivedSet.has(q.id));
}