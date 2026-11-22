import React from 'react';
import Leads from './Leads';

// Formerly a Leads/Customers tabbed wrapper — Customers tab removed per request.
// Now simply renders the Leads view directly. `hideSearch` is forwarded so that
// when this view is embedded as a Sales dashboard tab, the in-tab text search
// is hidden (the top unified search covers finding records). When the Sales
// dashboard provides `externalSearch` / `externalStatus`, they flow through
// here so the global search + quick status filter drive the displayed list.
export default function LeadsCRM({ hideSearch = false, externalSearch, externalStatus, externalSourceGroup, forcedView }) {
  return (
    <Leads
      hideSearch={hideSearch}
      externalSearch={externalSearch}
      externalStatus={externalStatus}
      externalSourceGroup={externalSourceGroup}
      forcedView={forcedView}
    />
  );
}