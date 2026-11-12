// Shared helper: compute which quotes are "archived" (job complete).
//
// A job is archived when its Quote status is "Sold Paid in Full" (a payment /
// completion archive, which applies everywhere) OR — only where the caller
// opts in with includeManual — it was manually archived from the Scheduling Hub.
// Payment 3 verification on the job report is only honoured where the caller
// opts in with includePayment3 (the subcontractor portals: the job is finished
// for the trade once the final payment is collected). Add-on (child) quotes
// inherit the archived state of their parent so add-ons don't linger in active
// lists after the parent job is paid in full.
//
// A manual Scheduling archive is a SCHEDULING-ONLY hide: it removes the job from
// the Scheduling Hub's active tree and puts it in that hub's Archived tab, while
// the job stays visible and usable in Quotes, Finance, PM, Purchasing and every
// other surface. Only the Scheduling Hub passes includeManual: true.
//
// Returns a Set<quoteId>. Every dashboard consumes this single map so the rule
// never drifts between surfaces.

export function computeArchivedSet(quotes = [], quoteReports = [], options = {}) {
  const { includeSold = true, includeManual = false, includePayment3 = false } = options;
  const archived = new Set();

  // 1. Quotes whose status is already "Sold Paid in Full".
  //    includeSold=false (the Quotes table) never treats a sale as an archive,
  //    so sold jobs always stay in the quotes list.
  //    Payment 3 verification no longer archives a job — only the job's status
  //    (or a manual archive) does.
  if (includeSold) {
    quotes.forEach(q => {
      if (q.status === 'Sold Paid in Full') archived.add(q.id);
    });
  }

  // 2. Payment 3 collected (verified on the job report) — opt-in.
  if (includePayment3 && quoteReports.length) {
    const paidIds = new Set(
      quoteReports.filter(r => r.payment_3_verified).map(r => r.quote_id)
    );
    quotes.forEach(q => { if (paidIds.has(q.id)) archived.add(q.id); });
  }

  // 3. Quotes manually archived from the Scheduling Hub — scheduling-only.
  if (includeManual) {
    quotes.forEach(q => {
      if (q.manually_archived) archived.add(q.id);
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