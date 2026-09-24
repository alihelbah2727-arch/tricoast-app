// Shared helper: compute which quotes have Payment 1 verified.
// Add-on (child) quotes inherit P1-verified status from their parent's
// payment_1_verified OR addon_payment_verified, mirroring the logic
// originally inlined in SchedulingDashboard.
//
// Returns a map of quoteId -> boolean. Only quotes whose value is `true`
// should be surfaced in the scheduling / purchasing / PM dashboards.

export function computeP1VerifiedMap(quotes = [], quoteReports = []) {
  const map = {};
  const addonsByParent = {};
  quotes.forEach(q => {
    if (q.parent_quote_id) {
      (addonsByParent[q.parent_quote_id] ||= []).push(q.id);
    }
  });
  quoteReports.forEach(r => {
    if (!r.quote_id) return;
    if (r.payment_1_verified) map[r.quote_id] = true;
    else if (!(r.quote_id in map)) map[r.quote_id] = false;
    // Parent's P1 or add-on payment verification covers its add-on children.
    if ((r.payment_1_verified || r.addon_payment_verified) && addonsByParent[r.quote_id]) {
      addonsByParent[r.quote_id].forEach(cid => { map[cid] = true; });
    }
  });
  return map;
}

// Convenience: filter a quote list to only P1-verified quotes.
export function filterP1Verified(quotes = [], quoteReports = []) {
  const map = computeP1VerifiedMap(quotes, quoteReports);
  return quotes.filter(q => map[q.id] === true);
}