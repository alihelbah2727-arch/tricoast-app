import React from 'react';
import Leads from './Leads';

// Formerly a Leads/Customers tabbed wrapper — Customers tab removed per request.
// Now simply renders the Leads view directly. `hideSearch` is forwarded so that
// when this view is embedded as a Sales dashboard tab, the in-tab text search
// is hidden (the top unified search covers finding records).
export default function LeadsCRM({ hideSearch = false }) {
  return <Leads hideSearch={hideSearch} />;
}