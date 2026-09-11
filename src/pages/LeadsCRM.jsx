import React from 'react';
import Leads from './Leads';

// Formerly a Leads/Customers tabbed wrapper — Customers tab removed per request.
// Now simply renders the Leads view directly.
export default function LeadsCRM() {
  return <Leads />;
}