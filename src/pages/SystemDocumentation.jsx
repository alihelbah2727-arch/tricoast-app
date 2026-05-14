import React, { useState } from 'react';
import { useAuth } from '@/lib/AuthContext';

const Section = ({ title, children, id }) => (
  <div id={id} className="mb-10">
    <h2 className="text-xl font-bold text-slate-800 border-b-2 border-orange-500 pb-2 mb-4">{title}</h2>
    {children}
  </div>
);

const SubSection = ({ title, children }) => (
  <div className="mb-6">
    <h3 className="text-base font-semibold text-slate-700 mb-2">{title}</h3>
    {children}
  </div>
);

const Table = ({ headers, rows }) => (
  <div className="overflow-x-auto mb-4">
    <table className="w-full text-xs border-collapse border border-slate-200">
      <thead>
        <tr className="bg-slate-700 text-white">
          {headers.map((h, i) => (
            <th key={i} className="border border-slate-600 px-3 py-2 text-left font-semibold whitespace-nowrap">{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
            {row.map((cell, j) => (
              <td key={j} className="border border-slate-200 px-3 py-2 text-slate-700 align-top">{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const Badge = ({ color, children }) => {
  const colors = {
    red: 'bg-red-100 text-red-700',
    green: 'bg-green-100 text-green-700',
    amber: 'bg-amber-100 text-amber-700',
    blue: 'bg-blue-100 text-blue-700',
    purple: 'bg-purple-100 text-purple-700',
    slate: 'bg-slate-100 text-slate-700',
  };
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold ${colors[color] || colors.slate}`}>{children}</span>
  );
};

const Alert = ({ type, children }) => {
  const styles = {
    warning: 'bg-amber-50 border-amber-400 text-amber-800',
    error: 'bg-red-50 border-red-400 text-red-800',
    info: 'bg-blue-50 border-blue-400 text-blue-800',
    success: 'bg-green-50 border-green-400 text-green-800',
  };
  return (
    <div className={`border-l-4 p-3 rounded mb-3 text-sm ${styles[type] || styles.info}`}>{children}</div>
  );
};

const TOC_ITEMS = [
  { id: 'changelog', label: '🆕 Change Log v2.0' },
  { id: 'exec-summary', label: 'Executive Summary' },
  { id: 'roles-overview', label: 'Roles Overview' },
  { id: 'automations-inventory', label: 'Automation Inventory' },
  { id: 'notifications-matrix', label: 'Notifications Matrix' },
  { id: 'role-admin', label: 'SOP: Admin' },
  { id: 'role-salesrep', label: 'SOP: Sales Rep' },
  { id: 'role-salesmanager', label: 'SOP: Sales Manager' },
  { id: 'role-scheduling', label: 'SOP: Scheduling' },
  { id: 'role-po-orderer', label: 'SOP: PO Orderer' },
  { id: 'role-finance', label: 'SOP: Finance' },
  { id: 'role-contractor', label: 'SOP: Contractor' },
  { id: 'workflow-diagrams', label: 'Workflow Diagrams' },
  { id: 'permissions-matrix', label: 'Permissions Matrix' },
  { id: 'integrations', label: 'Integrations & Tech Stack' },
  { id: 'risks-improvements', label: 'Risks & Improvements' },
  { id: 'troubleshooting', label: 'Troubleshooting Guide' },
];

export default function SystemDocumentation() {
  const { user } = useAuth();
  const userRole = user?.role || 'user';
  const isAdmin = userRole === 'admin';
  const [activeSection, setActiveSection] = useState(isAdmin ? 'changelog' : 'role-salesrep');

  const scrollTo = (id) => {
    setActiveSection(id);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const canViewSection = (sectionRole) => {
    if (userRole === 'admin') return true;
    return userRole === sectionRole;
  };

  const adminOnlyIds = ['changelog', 'exec-summary', 'roles-overview', 'automations-inventory', 'notifications-matrix', 'workflow-diagrams', 'permissions-matrix', 'integrations', 'risks-improvements', 'troubleshooting'];

  const visibleTOC = TOC_ITEMS.filter(item => {
    if (adminOnlyIds.includes(item.id)) return isAdmin;
    if (item.id === 'role-admin') return canViewSection('admin');
    if (item.id === 'role-salesrep') return canViewSection('user');
    if (item.id === 'role-salesmanager') return canViewSection('sales_manager');
    if (item.id === 'role-scheduling') return canViewSection('scheduling');
    if (item.id === 'role-po-orderer') return canViewSection('po_orderer');
    if (item.id === 'role-finance') return canViewSection('finance');
    if (item.id === 'role-contractor') return canViewSection('contractor');
    return false;
  });

  return (
    <div className="flex gap-0 min-h-screen -m-4 sm:-m-6 lg:-m-8">
      {/* Sidebar TOC */}
      <aside className="hidden lg:block w-64 shrink-0 bg-slate-800 text-white sticky top-14 h-[calc(100vh-3.5rem)] overflow-y-auto">
        <div className="p-4 border-b border-slate-700">
          <p className="text-xs font-bold uppercase text-orange-400 tracking-widest">Documentation</p>
          <p className="text-sm font-semibold mt-1">Tri Coast OS</p>
          <p className="text-xs text-slate-400 mt-0.5">Version 2.0 · May 2026</p>
        </div>
        <nav className="p-2">
          {visibleTOC.map(item => (
            <button
              key={item.id}
              onClick={() => scrollTo(item.id)}
              className={`w-full text-left px-3 py-2 rounded text-xs font-medium transition-all ${
                activeSection === item.id
                  ? 'bg-orange-500 text-white'
                  : 'text-slate-300 hover:bg-slate-700 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-6 lg:p-10 overflow-y-auto bg-white">

        {/* Header */}
        <div className="mb-8 pb-6 border-b border-slate-200">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-lg bg-orange-500 flex items-center justify-center text-white font-bold text-lg">TC</div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Tri Coast OS — System Documentation</h1>
              <p className="text-sm text-slate-500">Internal Operations Manual · <strong>Version 2.0</strong> · Audited May 2026</p>
            </div>
          </div>
        </div>

        {/* ─── CHANGE LOG ─── */}
        {isAdmin && (
          <Section title="🆕 Change Log — v2.0 (May 2026 Audit)" id="changelog">
            <Alert type="info">
              This section documents what changed between the original documentation (v1.0) and the current live app state after a full code and automation audit.
            </Alert>

            <SubSection title="Version Summary">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
                {[
                  { label: 'New Automations', value: '3', color: 'text-green-600' },
                  { label: 'Updated Functions', value: '12+', color: 'text-blue-600' },
                  { label: 'Fixed Issues', value: '2', color: 'text-orange-500' },
                  { label: 'Active Automations', value: '14', color: 'text-slate-700' },
                ].map(s => (
                  <div key={s.label} className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-center">
                    <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
                    <div className="text-xs text-slate-500 mt-1">{s.label}</div>
                  </div>
                ))}
              </div>
            </SubSection>

            <SubSection title="What Changed">
              <Table
                headers={['Area', 'What Changed', 'Impact', 'Status']}
                rows={[
                  [
                    'Automation — Custom Line Item',
                    '"Notify Admin Custom Line Item Pending" now has a PARTIAL fix. 7 out of 45 total runs succeed. Still failing 38/45. A new PARALLEL automation "Notify on Service Line Item Change" (onServiceLineItemChange) was added and works correctly.',
                    'Admins now receive notifications via onServiceLineItemChange for custom item Pending/Approved/Rejected status changes. The legacy notifyAdminCustomLineItemPending is now largely redundant but still active.',
                    '⚠️ Partially Fixed — Redundant automation present',
                  ],
                  [
                    'New Automation — Custom Line Item Stale Alert',
                    '"Custom Line Item Stale Approval Alert" added — runs every 6 hours. Fires notifyCustomLineItemStaleApproval if items pending > 48 hours.',
                    'Admins, estimators, and sales managers now get a follow-up escalation alert if approvals are missed.',
                    '✅ New & Working (1/1 success)',
                  ],
                  [
                    'New Automation — Weekly Rep Summary',
                    '"Weekly Rep Summary Email" added — runs every Monday at 9am (cron: 0 9 * * 1). Fires weeklyRepSummaryEmail to all sales reps.',
                    'Sales reps now receive a personal weekly email listing their Pending/Sent quotes and flagging any sent over 7 days ago.',
                    '✅ New — 0 runs yet (just created)',
                  ],
                  [
                    'notifyPaymentVerification — Updated Recipients',
                    'The function now notifies Scheduling, PO Orderer, Admin, AND Finance roles (previously only Scheduling + PO + Admin were confirmed). Finance was added explicitly.',
                    'Finance users now receive both in-app and email notification when any payment is verified.',
                    '✅ Updated',
                  ],
                  [
                    'notifyPaymentMilestones — Integration Changed',
                    'Now uses Outlook Graph API (accessToken from connector) instead of Resend or Core.SendEmail. Sends to admin + finance users.',
                    'Delivery depends on authorized Outlook connector being active. If connector token expires, milestone alerts will silently fail.',
                    '⚠️ Connector-dependent — monitor token health',
                  ],
                  [
                    'notifyTradeScheduled — Finance Role Corrected',
                    'Finance in-app notifications confirmed as using admin role in the code: `u.role === "admin"`. Finance role users do NOT receive trade schedule notifications.',
                    'Finance users will not see trade scheduled notifications in-app. Only admins are notified. Documentation corrected to reflect actual behavior.',
                    '⚠️ Bug / Discrepancy — Finance role not actually targeted',
                  ],
                  [
                    'notifyPOOrderers — Only PO Orderer Role',
                    'Confirmed: Only users with role po_orderer receive material change notifications. Admin users are NOT included in this notification.',
                    'Admins will not receive individual material change alerts — only PO orderers do.',
                    '✅ Confirmed (not a bug)',
                  ],
                  [
                    'sendSignedContractNotification — Outlook Connector',
                    'Confirmed: Uses Outlook Graph API via shared connector accessToken. Sends HTML attachment (not PDF). File named signed-contract-{quote_number}.html.',
                    'Customer and sales rep receive a 4-page HTML contract as an email attachment via the authorized Outlook account.',
                    '⚠️ HTML format — not PDF (known limitation)',
                  ],
                  [
                    'notifyDocumentationFlagged — Also Notifies Finance',
                    'Confirmed: Finance role is included in the admin/manager recipient list for documentation flagged alerts.',
                    'Finance users receive both in-app and Resend email when a quote is flagged for missing documentation.',
                    '✅ Confirmed',
                  ],
                  [
                    'notifySchedulingIfMaterialsComplete — Resend Integration',
                    'Confirmed: Uses RESEND_API_KEY for email delivery (from: notifications@tricoastrenovations.ca). Also sends in-app notifications.',
                    'Scheduling, PO Orderer, and Admin users receive rich HTML email with full materials + services tables when a Sold quote is ready.',
                    '✅ Working',
                  ],
                  [
                    'SOP Navigation — SOPs Added to Main Nav',
                    'The SOPs page is now accessible from the main top navigation bar for all users (visible as "SOPs" with BookOpen icon).',
                    'All users can now find and access their role-specific SOP guide from any page in the app.',
                    '✅ New UI change',
                  ],
                  [
                    'Onboarding Tour — Sales Rep Only',
                    'Confirmed: The first-login tour (react-joyride) only triggers for users with role = "user" (Sales Rep). Admins and other roles do not see the tour.',
                    'New sales reps are automatically guided through quote creation on first login.',
                    '✅ Confirmed',
                  ],
                  [
                    'Quote Status — "Merged" Added',
                    'Quote entity now includes "Merged" as a valid status enum value.',
                    'Quotes that are merged via the MergeQuotes dialog will show status "Merged" and are hidden from default views.',
                    '✅ New status — documented',
                  ],
                  [
                    'Quote — trade_start_dates Field',
                    'Confirmed: trade_start_dates is a JSON object field on Quote (e.g., { Labour: "2026-05-20", Plumbing: "2026-05-22" }). materialOrderReminder reads this field.',
                    'The scheduling workflow now keys off trade_start_dates rather than a single start date field.',
                    '✅ Confirmed — documented',
                  ],
                  [
                    'dailySummaryEmail — Resend Integration',
                    'Confirmed: Uses RESEND_API_KEY. Sends from notifications@tricoastrenovations.ca. Includes KPI strip with pending approvals, overdue milestones, and outstanding balance.',
                    'Admins receive a rich daily summary including both pending approvals and overdue payment data.',
                    '✅ Working',
                  ],
                ]}
              />
            </SubSection>

            <SubSection title="Recommended Follow-Up Actions">
              <Table
                headers={['Priority', 'Action', 'Owner', 'Reason']}
                rows={[
                  ['🔴 Critical', 'Archive or fix notifyAdminCustomLineItemPending — it is now superseded by onServiceLineItemChange', 'Admin / Dev', '38/45 failures. Duplicate notification logic is confusing and wastes execution budget.'],
                  ['🔴 Critical', 'Fix notifyTradeScheduled to use role = "finance" not role = "admin" for finance notifications', 'Dev', 'Finance users do not receive trade scheduled notifications despite the documentation saying they should.'],
                  ['🟠 High', 'Monitor Outlook connector token health — notifyPaymentMilestones and sendSignedContractNotification depend on it', 'Admin', 'If the connector token expires, milestone alerts and signed contracts stop being delivered silently.'],
                  ['🟠 High', 'Convert signed contract attachment from HTML to PDF using DocRaptor (key already set)', 'Dev', 'HTML attachments are editable and display poorly in some email clients.'],
                  ['🟡 Medium', 'Add finance role to notifyTradeScheduled function', 'Dev', 'Finance users should be notified when trades are scheduled (to verify 2nd payment).'],
                  ['🟡 Medium', 'Confirm notifyPaymentMilestones and notifyMaterialETA have scheduled automations', 'Admin', 'No visible scheduled automation was found for these functions in the current automation list. Needs verification.'],
                  ['🟢 Low', 'Add contractor assignment notifications', 'Dev', 'Contractors have no in-app or email alerts when assigned to a job.'],
                ]}
              />
            </SubSection>

            <SubSection title="Recommended Testing Checklist">
              <div className="text-sm text-slate-600 space-y-1 bg-slate-50 border border-slate-200 rounded p-4">
                <p className="font-semibold text-slate-700 mb-2">Run these tests after any system changes:</p>
                {[
                  '[ ] Create a custom service line item with Pending approval — verify admin receives in-app notification (via onServiceLineItemChange)',
                  '[ ] Approve a custom line item — verify sales rep receives in-app notification',
                  '[ ] Mark quote documentation_status = flagged — verify sales rep + admin + sales manager + finance receive Resend email + in-app notification',
                  '[ ] Set Quote status to Sold (with customer_signature) — verify signed contract HTML email sent via Outlook to customer + sales rep',
                  '[ ] Toggle payment_1_verified = true in QuoteReport — verify commission auto-populated + sales rep receives Core.SendEmail + scheduling/po/admin/finance receive in-app + Core.SendEmail',
                  '[ ] Complete all materials on a Sold quote (name + SKU + unit_price > 0) — verify quote status → "Ready for Scheduling" + scheduling/po/admin receive Resend email + in-app',
                  '[ ] Set trade_start_date = today + 2 days — verify materialOrderReminder sends email + in-app to po_orderer + admin',
                  '[ ] Run notifyCustomLineItemStaleApproval manually — verify admins + sales_managers receive alert for items pending > 48h',
                  '[ ] Run dailySummaryEmail manually — verify admins receive KPI email via Resend with pending approvals + overdue payments',
                  '[ ] Run weeklyRepSummaryEmail manually — verify sales reps receive their personal quote summary',
                ].map((item, i) => (
                  <p key={i} className="font-mono text-xs">{item}</p>
                ))}
              </div>
            </SubSection>
          </Section>
        )}

        {/* ─── EXECUTIVE SUMMARY ─── */}
        {isAdmin && (
          <Section title="1. Executive Summary" id="exec-summary">
            <p className="text-sm text-slate-600 mb-4">
              Tri Coast OS is a full-stack renovation operations platform for Tri Coast Renovations Ltd., an authorized contractor for The Home Depot of Canada. The system manages the complete lifecycle from lead intake through quote building, contract signing, payment tracking, scheduling, and materials procurement.
            </p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
              {[
                { label: 'Roles', value: '7' },
                { label: 'Active Automations', value: '14' },
                { label: 'Backend Functions', value: '40+' },
                { label: 'Entities / Tables', value: '22+' },
              ].map(stat => (
                <div key={stat.label} className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-center">
                  <div className="text-2xl font-bold text-orange-500">{stat.value}</div>
                  <div className="text-xs text-slate-500 mt-1">{stat.label}</div>
                </div>
              ))}
            </div>
            <SubSection title="Key Workflow Summary">
              <div className="text-sm text-slate-600 space-y-1">
                <p>① Email arrives at <code className="bg-slate-100 px-1 rounded">Leads@tricoastrenos.com</code> → Auto-parsed via Outlook webhook → Lead record created → Admin notified via email</p>
                <p>② Sales rep sets a site visit date → Quote auto-created + Customer record auto-created</p>
                <p>③ Sales rep builds quote (catalog + custom items) → Custom items need admin approval via Approvals page</p>
                <p>④ Quote sent to customer → Customer e-signs contract → Status set to "Sold" → Signed contract sent via Outlook</p>
                <p>⑤ Sales rep completes material list (name + SKU + price) → Quote auto-moves to "Ready for Scheduling" → Scheduling/PO/Admin notified via Resend + in-app</p>
                <p>⑥ Scheduling sets trade_start_dates → PO Orderer notified to order materials 2 days before → Finance notified to verify 2nd payment</p>
                <p>⑦ Payments verified by Admin/Finance → Commission auto-calculated proportionally → Sales rep emailed → Scheduling/PO/Finance notified</p>
              </div>
            </SubSection>
            <Alert type="error">
              <strong>⚠️ PARTIALLY BROKEN:</strong> "Notify Admin Custom Line Item Pending" has 38/45 failures (84% failure rate). However, the newer "Notify on Service Line Item Change" automation now covers this workflow and works correctly. The old automation should be archived to avoid confusion.
            </Alert>
            <Alert type="warning">
              <strong>⚠️ Teams notification in notifyNewLeadOrSoldQuote is broken</strong> — uses <code>/chats/{"{user.id}"}/messages</code> which is not a valid Graph API endpoint for personal chats.
            </Alert>
            <Alert type="warning">
              <strong>⚠️ notifyTradeScheduled does NOT notify Finance</strong> — the code filters for <code>u.role === 'admin'</code> for "finance" notifications, so actual Finance-role users are excluded.
            </Alert>
          </Section>
        )}

        {/* ─── ROLES OVERVIEW ─── */}
        {isAdmin && (
          <Section title="2. Roles Overview" id="roles-overview">
            <Table
              headers={['Role (system key)', 'Display Name', 'Access Level', 'Primary Purpose']}
              rows={[
                ['admin', 'Admin', 'Full access', 'System administration, finance oversight, all records, payment verification, approvals'],
                ['user (default)', 'Sales Rep', 'Own leads/quotes only', 'Lead management, quote creation, customer interaction, contract signing'],
                ['sales_manager', 'Sales Manager', 'View-only + reporting', 'Monitor team performance, review stale leads, pipeline oversight'],
                ['scheduling', 'Scheduling', 'Operations + scheduling pages', 'Assign trade start dates, manage contractor workflow, confirm materials'],
                ['po_orderer', 'PO Orderer', 'Operations + purchasing pages', 'Order materials, manage material orders, track deliveries, manage vendors'],
                ['finance', 'Finance', 'Finance dashboard + reporting', 'Verify payments, review commissions, financial reporting, overdue payment monitoring'],
                ['contractor', 'Contractor', 'Contractor Dashboard + Profile only', 'View assigned jobs, upload photos, confirm materials received on-site'],
              ]}
            />
            <Alert type="info">
              The "estimator" role is referenced in <code>notifyAdminCustomLineItemPending</code> and <code>notifyCustomLineItemStaleApproval</code> but is NOT defined in the navigation/layout. If no users have role="estimator", only admins receive those alerts. The newer <code>onServiceLineItemChange</code> also references "estimator" but only notifies admin + estimator for pending items.
            </Alert>
          </Section>
        )}

        {/* ─── AUTOMATION INVENTORY ─── */}
        {isAdmin && (
          <Section title="3. System Automation Inventory (v2.0)" id="automations-inventory">
            <p className="text-sm text-slate-500 mb-3">14 active automations in the system as of May 2026. Sorted by type.</p>

            <SubSection title="3a. Connector Automations (Event-Driven)">
              <Table
                headers={['Name', 'Trigger', 'Function', 'Status', 'Notes']}
                rows={[
                  [
                    'Parse Incoming Lead Emails',
                    'New email arrives at Leads@tricoastrenos.com (Outlook webhook)',
                    'parseOutlookLeadEmail',
                    '✅ Active (56/56 success)',
                    'Parses HD lead email format. Creates Lead record automatically.',
                  ],
                ]}
              />
            </SubSection>

            <SubSection title="3b. Entity Automations (Database-Triggered)">
              <Table
                headers={['Name', 'Entity', 'Trigger', 'Function', 'Runs', 'Status', 'Notes']}
                rows={[
                  [
                    'Auto-Create Quote on Site Visit Date',
                    'Lead',
                    'site_visit_date changes AND is not empty AND quote_created_from_site_visit ≠ true',
                    'createQuoteFromLead',
                    '11/11',
                    '✅ Working',
                    'Also auto-creates Customer record. Sets quote_created_from_site_visit = true to prevent duplicates.',
                  ],
                  [
                    'Send Signed Contract Notification',
                    'Quote',
                    'status changes AND becomes "Sold"',
                    'sendSignedContractNotification',
                    '4/4',
                    '✅ Working',
                    'Sends 4-page HTML contract via Outlook to customer + sales rep. Only fires if customer_signature is present.',
                  ],
                  [
                    'Notify on Documentation Flagged',
                    'Quote',
                    'documentation_status changes AND becomes "flagged"',
                    'notifyDocumentationFlagged',
                    '8/8',
                    '✅ Working',
                    'Sends Resend email + in-app to sales rep, admins, sales managers, and finance.',
                  ],
                  [
                    'Notify Admin Custom Line Item Pending',
                    'ServiceLineItem',
                    'is_custom = true AND approval_status = "Pending" (on create)',
                    'notifyAdminCustomLineItemPending',
                    '7/45',
                    '🔴 84% Failure — Archive Recommended',
                    'Largely superseded by onServiceLineItemChange. Should be archived to avoid duplicate/failed notifications.',
                  ],
                  [
                    'Notify on Service Line Item Change',
                    'ServiceLineItem',
                    'Any create or update',
                    'onServiceLineItemChange',
                    'Active',
                    '✅ Working (newer)',
                    'Notifies admin + estimator on Pending. Notifies sales rep when Approved or Rejected. Logs activity.',
                  ],
                  [
                    'Auto-populate Commission on Payment Verification',
                    'QuoteReport',
                    'payment_1/2/3_verified changes to true',
                    'populateCommissionOnVerification',
                    '1/1',
                    '✅ Working',
                    'Calculates proportional commission per payment. Emails sales rep. Skips if commission already manually set.',
                  ],
                  [
                    'Notify New Lead / Sold Quote',
                    'Lead (create) / Quote (update to Sold)',
                    'Lead created OR Quote status = Sold',
                    'notifyNewLeadOrSoldQuote',
                    'Active',
                    '⚠️ Partially Working',
                    'Email to admin@tricoastrenos.com works. Teams notification uses invalid Graph API endpoint — fails silently.',
                  ],
                  [
                    'Notify PO Orderers on Material Changes',
                    'MaterialLineItem',
                    'Create or update — only for Sold/Sold Paid in Full/Ready for Scheduling quotes',
                    'notifyPOOrderers',
                    'Active',
                    '✅ Working',
                    'Only notifies po_orderer role users (NOT admin). Sends in-app + Core.SendEmail.',
                  ],
                  [
                    'Notify Scheduling If Materials Complete',
                    'MaterialLineItem',
                    'Create or update — checks if ALL materials have name + SKU + unit_price > 0 on a Sold quote',
                    'notifySchedulingIfMaterialsComplete',
                    'Active',
                    '✅ Working',
                    'Auto-upgrades quote to "Ready for Scheduling". Sets scheduling_notified = true. Sends Resend email + in-app to scheduling/po/admin.',
                  ],
                ]}
              />
            </SubSection>

            <SubSection title="3c. Scheduled Automations (Time-Based)">
              <Table
                headers={['Name', 'Schedule', 'Function', 'Recipients', 'Runs', 'Status']}
                rows={[
                  [
                    'Stale Lead Reminder',
                    'Daily — cron: 0 13 * * * (UTC) = 9am ET',
                    'staleLadReminder',
                    'Each sales rep (grouped by assigned rep)',
                    '5/5',
                    '✅ Working',
                  ],
                  [
                    'Stale New Lead Alert (Daily)',
                    'Daily at 12:00 UTC (8am ET)',
                    'notifyStaleNewLeads',
                    'All sales_manager users',
                    '5/5',
                    '✅ Working',
                  ],
                  [
                    'Materials Order Reminder (2 Days Before Start)',
                    'Daily at 12:00 UTC (8am ET)',
                    'materialOrderReminder',
                    'All po_orderer + admin users',
                    '0 runs yet',
                    '✅ Active — No data match yet',
                  ],
                  [
                    'Custom Line Item Stale Approval Alert',
                    'Every 6 hours',
                    'notifyCustomLineItemStaleApproval',
                    'Admin + estimator + sales_manager users',
                    '1/1',
                    '✅ Working (NEW)',
                  ],
                  [
                    'Weekly Rep Summary Email',
                    'Every Monday at 9am (cron: 0 9 * * 1)',
                    'weeklyRepSummaryEmail',
                    'All user (sales rep) role users',
                    '0 runs yet',
                    '✅ Active (NEW)',
                  ],
                  [
                    'Daily Operations Summary',
                    'Needs Review — no scheduled automation found in list',
                    'dailySummaryEmail',
                    'All admin users (via Resend)',
                    'Needs Review',
                    '⚠️ Needs Review — No scheduled automation confirmed',
                  ],
                  [
                    'Payment Milestone Alerts',
                    'Needs Review — no scheduled automation found in list',
                    'notifyPaymentMilestones',
                    'Admin + finance users (via Outlook connector)',
                    'Needs Review',
                    '⚠️ Needs Review — No scheduled automation confirmed',
                  ],
                  [
                    'Weekly Missing Materials Report',
                    'Needs Review — no scheduled automation found in list',
                    'weeklyMissingMaterialsReport',
                    'Admin + finance users (via Resend)',
                    'Needs Review',
                    '⚠️ Needs Review — No scheduled automation confirmed',
                  ],
                  [
                    'Material ETA Notifications',
                    'Needs Review — no scheduled automation found in list',
                    'notifyMaterialETA',
                    'All po_orderer users (in-app only)',
                    'Needs Review',
                    '⚠️ Needs Review — No scheduled automation confirmed',
                  ],
                ]}
              />
              <Alert type="warning">
                <strong>4 backend functions (dailySummaryEmail, notifyPaymentMilestones, weeklyMissingMaterialsReport, notifyMaterialETA) exist but have no confirmed scheduled automation in the automation list.</strong> They may be triggered manually or have automations that were not found. Verify in the Admin → Code → Automations dashboard and create missing schedules if needed.
              </Alert>
            </SubSection>
          </Section>
        )}

        {/* ─── NOTIFICATIONS MATRIX ─── */}
        {isAdmin && (
          <Section title="4. Notifications Matrix by Role (v2.0)" id="notifications-matrix">
            <Table
              headers={['Role', 'Notification', 'Channel', 'Trigger', 'Function']}
              rows={[
                ['Admin', 'New lead created', 'Email (Core)', 'Any new Lead record', 'notifyNewLeadOrSoldQuote'],
                ['Admin', 'Quote Sold', 'Email (Core)', 'Quote status → Sold', 'notifyNewLeadOrSoldQuote'],
                ['Admin', 'Quote Sold (Teams)', '⚠️ Teams (BROKEN)', 'Quote status → Sold', 'notifyNewLeadOrSoldQuote'],
                ['Admin', 'Payment verified', 'In-app + Email (Core)', 'QuoteReport payment_N_verified → true', 'notifyPaymentVerification'],
                ['Admin', 'Daily ops summary (approvals + overdue payments)', 'Email (Resend)', 'Daily scheduled (no automation confirmed)', 'dailySummaryEmail'],
                ['Admin', 'Payment milestone alerts (Outlook)', 'Email (Outlook connector)', 'Daily scheduled (no automation confirmed)', 'notifyPaymentMilestones'],
                ['Admin', 'Documentation flagged', 'In-app + Email (Resend)', 'Quote documentation_status → flagged', 'notifyDocumentationFlagged'],
                ['Admin', 'Custom line item pending (onServiceLineItemChange)', 'In-app ✅', 'Custom ServiceLineItem created with Pending', 'onServiceLineItemChange'],
                ['Admin', 'Custom line item pending (legacy — failing)', 'In-app + Email (Core) ⚠️', 'Custom ServiceLineItem created with Pending', 'notifyAdminCustomLineItemPending'],
                ['Admin', 'Custom line item pending > 48h', 'In-app + Email (Core)', 'Every 6 hours check', 'notifyCustomLineItemStaleApproval'],
                ['Admin', 'Materials complete — ready for scheduling', 'In-app + Email (Resend)', 'All materials filled on Sold quote', 'notifySchedulingIfMaterialsComplete'],
                ['Admin', 'Materials order reminder', 'In-app + Email (Core)', 'Trade start date 2 days away', 'materialOrderReminder'],
                ['Admin', 'Weekly missing materials report', 'Email (Resend)', 'Weekly scheduled (no automation confirmed)', 'weeklyMissingMaterialsReport'],
                ['Sales Rep', 'Commission update', 'Email (Core)', 'Admin verifies payment on their quote', 'populateCommissionOnVerification'],
                ['Sales Rep', 'Documentation flagged', 'In-app + Email (Resend)', 'Quote documentation_status → flagged', 'notifyDocumentationFlagged'],
                ['Sales Rep', 'Custom item approved/rejected', 'In-app', 'Admin changes approval_status', 'onServiceLineItemChange'],
                ['Sales Rep', 'Stale lead reminder', 'Email (Core)', 'Daily — lead not updated in 3+ days', 'staleLadReminder'],
                ['Sales Rep', 'Weekly quote summary', 'Email (Core)', 'Every Monday 9am', 'weeklyRepSummaryEmail'],
                ['Sales Manager', 'Stale "New" leads alert (5+ days)', 'Email (Core)', 'Daily 8am ET', 'notifyStaleNewLeads'],
                ['Sales Manager', 'Documentation flagged', 'In-app + Email (Resend)', 'Quote documentation_status → flagged', 'notifyDocumentationFlagged'],
                ['Sales Manager', 'Custom line item pending > 48h', 'In-app + Email (Core)', 'Every 6 hours check', 'notifyCustomLineItemStaleApproval'],
                ['Scheduling', 'Materials complete / Ready for Scheduling', 'In-app + Email (Resend)', 'All materials filled on Sold quote', 'notifySchedulingIfMaterialsComplete'],
                ['Scheduling', 'Payment verified', 'In-app + Email (Core)', 'QuoteReport payment verified', 'notifyPaymentVerification'],
                ['PO Orderer', 'Material added/updated on sold quote', 'In-app + Email (Core)', 'MaterialLineItem created/updated on Sold quote', 'notifyPOOrderers'],
                ['PO Orderer', 'Materials complete / Ready for Scheduling', 'In-app + Email (Resend)', 'All materials filled on Sold quote', 'notifySchedulingIfMaterialsComplete'],
                ['PO Orderer', 'Materials order reminder (2 days before start)', 'In-app + Email (Core)', 'Trade start date 2 days away', 'materialOrderReminder'],
                ['PO Orderer', 'Trade scheduled — order by date', 'In-app only', 'Admin sets trade_start_dates', 'notifyTradeScheduled'],
                ['PO Orderer', 'Material ETA overdue or within 48h', 'In-app only', 'Scheduled check (no automation confirmed)', 'notifyMaterialETA'],
                ['Finance', 'Payment milestone alerts', 'Email (Outlook)', 'Daily scheduled (no automation confirmed)', 'notifyPaymentMilestones'],
                ['Finance', 'Payment verified', 'In-app + Email (Core)', 'QuoteReport payment verified', 'notifyPaymentVerification'],
                ['Finance', 'Documentation flagged', 'In-app + Email (Resend)', 'Quote documentation_status → flagged', 'notifyDocumentationFlagged'],
                ['Finance', 'Trade scheduled (Finance verify 2nd payment)', '⚠️ In-app — BUT only Admin role gets this in code', 'Admin sets trade_start_dates', 'notifyTradeScheduled'],
                ['Finance', 'Weekly missing materials report', 'Email (Resend)', 'Weekly scheduled (no automation confirmed)', 'weeklyMissingMaterialsReport'],
                ['Customer (external)', 'Signed contract copy (HTML attachment)', 'Email (Outlook)', 'Customer e-signs contract', 'sendSignedContractNotification'],
              ]}
            />
          </Section>
        )}

        {/* ─── SOP: ADMIN ─── */}
        {canViewSection('admin') && (
          <Section title="5. SOP: Admin" id="role-admin">
            <div className="grid md:grid-cols-2 gap-4 mb-4">
              <div>
                <SubSection title="Purpose">
                  <p className="text-sm text-slate-600">System administrator with unrestricted access. Responsible for financial oversight, user management, payment verification, quote approvals, and system configuration.</p>
                </SubSection>
                <SubSection title="Access">
                  <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                    <li>All pages including Finance, Admin dropdown (Users, Email Logs, Photo Gallery, Settings)</li>
                    <li>All leads, quotes, customers, reports</li>
                    <li>Payment verification controls in QuoteReport</li>
                    <li>Commission override for documentation-flagged quotes</li>
                    <li>User invitation and role assignment</li>
                    <li>SharePoint integration and CSV import</li>
                    <li>System Documentation (SOPs) — full view</li>
                  </ul>
                </SubSection>
              </div>
              <div>
                <SubSection title="Daily Responsibilities">
                  <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                    <li>Review the Daily Ops Summary email (8am) for pending approvals and overdue payments</li>
                    <li>Approve or reject pending custom line items in Approvals page</li>
                    <li>Verify payments in Finance dashboard → triggers commission calculation</li>
                    <li>Review flagged documentation and override or escalate as needed</li>
                    <li>Monitor the notification bell for all system alerts</li>
                  </ul>
                </SubSection>
              </div>
            </div>
            <SubSection title="Step-by-Step: Approving a Custom Line Item">
              <div className="text-sm text-slate-600 space-y-1 bg-slate-50 p-3 rounded border">
                <p><strong>1.</strong> Receive in-app notification "Custom item is awaiting approval" (via onServiceLineItemChange) or check Approvals page daily</p>
                <p><strong>2.</strong> Go to <strong>Approvals</strong> → review the custom item name, description, quoted price, and any attached drawings/photos</p>
                <p><strong>3.</strong> Set the Approved Unit Price (defaults to original price). Assign trade scopes and per-scope prices if applicable</p>
                <p><strong>4.</strong> Click <strong>Confirm Approval</strong> or <strong>Reject</strong> → system automatically notifies the sales rep via in-app notification</p>
                <p><strong>5.</strong> Activity is logged in the Quote Activity log</p>
              </div>
            </SubSection>
            <SubSection title="Step-by-Step: Verifying a Payment">
              <div className="text-sm text-slate-600 space-y-1 bg-slate-50 p-3 rounded border">
                <p><strong>1.</strong> Go to <strong>Finance</strong> dashboard or open the specific Quote</p>
                <p><strong>2.</strong> In the Reporting panel, find the payment row (Payment 1, 2, or 3)</p>
                <p><strong>3.</strong> Enter the payment amount and date received</p>
                <p><strong>4.</strong> Toggle the <strong>Verified</strong> switch → commission auto-populates proportionally and sales rep is emailed</p>
                <p><strong>5.</strong> Scheduling, PO Orderer, Finance, and Admin roles all receive in-app + email notification</p>
              </div>
            </SubSection>
            <SubSection title="What Admin Should NOT Do">
              <ul className="text-sm text-red-700 list-disc list-inside bg-red-50 p-3 rounded border border-red-200 space-y-1">
                <li>Do not manually edit commission amounts after auto-population unless there is a dispute</li>
                <li>Do not delete quotes — use is_active = false to deactivate instead</li>
                <li>Do not bypass documentation flagging without good reason (commission block exists for compliance)</li>
              </ul>
            </SubSection>
          </Section>
        )}

        {/* ─── SOP: SALES REP ─── */}
        {canViewSection('user') && (
          <Section title="6. SOP: Sales Rep" id="role-salesrep">
            <div className="grid md:grid-cols-2 gap-4 mb-4">
              <div>
                <SubSection title="Purpose">
                  <p className="text-sm text-slate-600">Handles lead-to-quote conversion, customer communication, site visits, quote preparation, and contract signing.</p>
                </SubSection>
                <SubSection title="Access">
                  <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                    <li>Dashboard, Sales page, Leads (own leads only), Customers (own)</li>
                    <li>Quote Builder (own quotes), Quote Preview, Contract signing</li>
                    <li>Escalations, Warranties, My Profile, SOPs</li>
                    <li><strong>Cannot access:</strong> Finance, Admin, Users, Approvals, Operations, Reporting, Sales Manager</li>
                  </ul>
                </SubSection>
              </div>
              <div>
                <SubSection title="Daily Responsibilities">
                  <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                    <li>Check notification bell and email for new lead assignments</li>
                    <li>Update all leads touched (prevents stale lead reminder emails)</li>
                    <li>Follow up on quotes in Sent status</li>
                    <li>Complete material lists on Sold quotes promptly</li>
                    <li>Upload drawings/photos for documentation compliance</li>
                  </ul>
                </SubSection>
              </div>
            </div>
            <SubSection title="Core Workflow: Lead → Quote → Sold">
              <div className="text-sm text-slate-600 space-y-1 bg-slate-50 p-3 rounded border">
                <p><strong>1. Receive Lead:</strong> Leads arrive automatically from email parsing OR manually created. Check Leads page for new assignments.</p>
                <p><strong>2. Contact Customer:</strong> Log all calls/emails via the "Log Call" button on the Lead card. Update lead status to "In Progress".</p>
                <p><strong>3. Schedule Site Visit:</strong> Set the <strong>Site Visit Date</strong> on the lead → Quote and Customer are automatically created.</p>
                <p><strong>4. Build Quote:</strong> Open the auto-created quote in Quote Builder. Add service line items from the catalog. For non-catalog (custom) items, set approval_status to "Pending" — admin will review and approve/reject.</p>
                <p><strong>5. Documentation:</strong> Upload at least one Drawing OR Photo attachment — required for commission payment. Missing docs = quote flagged = commission blocked.</p>
                <p><strong>6. Send to Customer:</strong> Use "Send Quote Email" to email the customer. Status changes to "Sent".</p>
                <p><strong>7. Customer Signs:</strong> Send the customer the signing link or use the in-app signing flow. Once signed, mark quote as <strong>Sold</strong>.</p>
                <p><strong>8. Complete Materials:</strong> After sale, fill in all material details (name, SKU, unit price) for every line item to unlock scheduling.</p>
              </div>
            </SubSection>
            <SubSection title="Notifications Sales Reps Will Receive">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li>📧 <strong>Daily stale lead reminder</strong> — if any of your leads haven't been updated in 3+ days</li>
                <li>📧 <strong>Weekly quote summary</strong> — every Monday with your pending/sent quotes and 7+ day alerts</li>
                <li>🔔 <strong>Custom item approved/rejected</strong> — in-app notification when admin reviews your custom line item</li>
                <li>📧 <strong>Commission update</strong> — email when admin verifies a payment on your quote</li>
                <li>🔔 <strong>Documentation flagged</strong> — in-app + Resend email warning if your quote is flagged for missing docs</li>
                <li>📧 <strong>Signed contract copy</strong> — emailed automatically via Outlook when customer signs</li>
              </ul>
            </SubSection>
            <SubSection title="What Sales Reps Should NOT Do">
              <ul className="text-sm text-red-700 list-disc list-inside bg-red-50 p-3 rounded border border-red-200 space-y-1">
                <li>Do not mark a quote as Sold without a customer signature</li>
                <li>Do not skip uploading drawings/photos — commission will be blocked</li>
                <li>Do not leave leads in "New" status for more than 5 days (triggers sales manager alert)</li>
                <li>Do not leave leads untouched for 3+ days (triggers personal stale lead reminder)</li>
              </ul>
            </SubSection>
          </Section>
        )}

        {/* ─── SOP: SALES MANAGER ─── */}
        {canViewSection('sales_manager') && (
          <Section title="7. SOP: Sales Manager" id="role-salesmanager">
            <SubSection title="Purpose">
              <p className="text-sm text-slate-600">Monitors the sales team's performance, pipeline health, and lead follow-up discipline. Does not create or edit records — oversight role only.</p>
            </SubSection>
            <SubSection title="Access">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li>Dashboard, Sales Manager dashboard, Reporting, Finance (read-only), Contractor Report, SOPs</li>
                <li>Can view all leads and quotes but <strong>cannot edit them</strong></li>
                <li>Receives stale lead alerts, documentation flagged notifications, and stale approval alerts</li>
              </ul>
            </SubSection>
            <SubSection title="Daily Responsibilities">
              <div className="text-sm text-slate-600 space-y-1">
                <p><strong>1.</strong> Review the daily stale lead email — identify which reps need coaching</p>
                <p><strong>2.</strong> Check Sales Manager dashboard for pipeline metrics and conversion rates</p>
                <p><strong>3.</strong> Monitor documentation compliance — flagged quotes block commission</p>
                <p><strong>4.</strong> Escalate unresolved issues to Admin as needed</p>
              </div>
            </SubSection>
            <SubSection title="Notifications Received">
              <ul className="text-sm text-slate-600 list-disc list-inside">
                <li>📧 Stale "New" leads (5+ days) — daily email via Core.SendEmail</li>
                <li>🔔 Documentation flagged — in-app + Resend email</li>
                <li>🔔 + 📧 Custom item stale approval (&gt;48h) — in-app + Core.SendEmail (every 6 hours)</li>
              </ul>
            </SubSection>
            <SubSection title="Dashboard Metrics">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li><strong>Margin % per Sales Rep per Quote</strong></li>
                <li><strong>POS Sold vs ERP Sold</strong></li>
                <li><strong>Monthly Store Performance</strong></li>
              </ul>
            </SubSection>
          </Section>
        )}

        {/* ─── SOP: SCHEDULING ─── */}
        {canViewSection('scheduling') && (
          <Section title="8. SOP: Scheduling" id="role-scheduling">
            <SubSection title="Purpose">
              <p className="text-sm text-slate-600">Manages the post-sale operational workflow — assigning trades, setting start dates, coordinating contractors, and ensuring materials are ordered before project start.</p>
            </SubSection>
            <SubSection title="Access">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li>Dashboard, Operations, Scheduling Dashboard, Approvals, Contractor Report, SOPs</li>
                <li>Material Orders (read), Materials Status, Sales Reps view, Customers (read)</li>
                <li><strong>Cannot access:</strong> Finance, Admin settings, Reporting, Quote Builder, Sales pages</li>
              </ul>
            </SubSection>
            <SubSection title="Core Workflow">
              <div className="text-sm text-slate-600 space-y-1 bg-slate-50 p-3 rounded border">
                <p><strong>1.</strong> Receive in-app notification: "Quote #XXXX is Ready for Scheduling" (Resend email + in-app)</p>
                <p><strong>2.</strong> Go to <strong>Scheduling Dashboard</strong> → find the quote</p>
                <p><strong>3.</strong> Assign contractors to each trade (Labour, Plumbing, Electrical, HVAC)</p>
                <p><strong>4.</strong> Set trade start dates in the <strong>trade_start_dates</strong> field — this triggers notifyTradeScheduled → PO Orderer notified to order materials 2 days prior</p>
                <p><strong>5.</strong> Monitor the Trade Calendar View for upcoming work</p>
                <p><strong>6.</strong> Confirm materials are received on-site (via Materials Status page)</p>
              </div>
            </SubSection>
            <SubSection title="Notifications Received">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li>🔔 + 📧 Quote ready for scheduling (Resend email + in-app)</li>
                <li>🔔 + 📧 Payment verified (Core.SendEmail + in-app)</li>
              </ul>
            </SubSection>
          </Section>
        )}

        {/* ─── SOP: PO ORDERER ─── */}
        {canViewSection('po_orderer') && (
          <Section title="9. SOP: PO Orderer (Purchasing)" id="role-po-orderer">
            <SubSection title="Purpose">
              <p className="text-sm text-slate-600">Manages material procurement — creating purchase orders, tracking deliveries, managing vendor relationships, and ensuring materials arrive on-site before project start.</p>
            </SubSection>
            <SubSection title="Access">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li>Dashboard, Operations, Material Orders, Materials Status, Vendors, My Profile, SOPs</li>
                <li><strong>Cannot access:</strong> Finance, Admin, Leads, Quote Builder, Sales pages, Reporting</li>
              </ul>
            </SubSection>
            <SubSection title="Core Workflow">
              <div className="text-sm text-slate-600 space-y-1 bg-slate-50 p-3 rounded border">
                <p><strong>1.</strong> Receive in-app + email when a material is added/changed on a Sold quote (Core.SendEmail)</p>
                <p><strong>2.</strong> Receive in-app "Materials Order Reminder" 2 days before project start (Core.SendEmail)</p>
                <p><strong>3.</strong> Go to <strong>Material Orders</strong> → find the relevant order or create a new PO</p>
                <p><strong>4.</strong> Place order at Home Depot (Stock or Online)</p>
                <p><strong>5.</strong> For Online orders: enter the ETA date → System alerts if ETA is overdue or within 48h (in-app only)</p>
                <p><strong>6.</strong> Confirm delivery by marking materials as "Received on site"</p>
                <p><strong>7.</strong> Update Material Order status to "Complete" when all items received</p>
              </div>
            </SubSection>
            <SubSection title="Notifications Received">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li>🔔 + 📧 Material added/updated on a Sold quote (Core.SendEmail)</li>
                <li>🔔 + 📧 Materials order reminder — 2 days before project start (Core.SendEmail)</li>
                <li>🔔 + 📧 Materials complete / Ready for Scheduling (Resend email)</li>
                <li>🔔 Trade scheduled — order by specified date (in-app only)</li>
                <li>🔔 Material ETA overdue or within 48 hours (in-app only — no automation confirmed)</li>
              </ul>
            </SubSection>
          </Section>
        )}

        {/* ─── SOP: FINANCE ─── */}
        {canViewSection('finance') && (
          <Section title="10. SOP: Finance" id="role-finance">
            <SubSection title="Purpose">
              <p className="text-sm text-slate-600">Tracks project revenue, verifies customer payments, ensures commission accuracy, and monitors outstanding balances across all sold projects.</p>
            </SubSection>
            <SubSection title="Access">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li>Dashboard, Finance Dashboard, Sales Manager Dashboard, Contractor Report, Reporting, My Profile, SOPs</li>
                <li><strong>Cannot access:</strong> Admin settings, Users management, Leads, Quote Builder</li>
              </ul>
            </SubSection>
            <SubSection title="Core Workflow">
              <div className="text-sm text-slate-600 space-y-1 bg-slate-50 p-3 rounded border">
                <p><strong>1.</strong> Receive daily payment milestone alert email via Outlook (any pending milestones after site visit)</p>
                <p><strong>2.</strong> When a customer payment comes in: open the Quote → enter amount + date → toggle <strong>Verified</strong></p>
                <p><strong>3.</strong> Commission auto-populates proportionally → sales rep receives email notification</p>
                <p><strong>4.</strong> Scheduling and PO Orderer teams receive notification to proceed</p>
                <p><strong>5.</strong> Receive weekly missing materials report every Monday (via Resend) — coordinate with sales reps to complete</p>
              </div>
            </SubSection>
            <Alert type="warning">
              <strong>Known Issue:</strong> Trade scheduled notifications (notifyTradeScheduled) are intended for Finance but the current code only sends to Admin role users. Finance-role users do NOT receive the trade schedule in-app notification. Escalate to Admin for fix.
            </Alert>
            <SubSection title="Notifications Received">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li>📧 Payment milestone alerts (Outlook) — daily (no automation confirmed)</li>
                <li>📧 Weekly missing materials report — every Monday (Resend)</li>
                <li>🔔 + 📧 Payment verified in-app + Core.SendEmail</li>
                <li>🔔 Documentation flagged — in-app + Resend email</li>
              </ul>
            </SubSection>
          </Section>
        )}

        {/* ─── SOP: CONTRACTOR ─── */}
        {canViewSection('contractor') && (
          <Section title="11. SOP: Contractor" id="role-contractor">
            <SubSection title="Purpose">
              <p className="text-sm text-slate-600">External subcontractor who performs renovation work. Has the most restricted access — can only see their own assigned jobs.</p>
            </SubSection>
            <SubSection title="Access">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li>Contractor Dashboard ("My Work"), My Profile, SOPs only</li>
                <li>Can view assigned jobs, upload photos, confirm materials received</li>
                <li><strong>Cannot access:</strong> Any other page in the system</li>
              </ul>
            </SubSection>
            <SubSection title="Workflow">
              <div className="text-sm text-slate-600 space-y-1 bg-slate-50 p-3 rounded border">
                <p><strong>1.</strong> Log into Tri Coast OS → go to "My Work" (Contractor Dashboard)</p>
                <p><strong>2.</strong> Review assigned quotes/jobs and trade scope of work</p>
                <p><strong>3.</strong> Confirm materials received on site by checking off items</p>
                <p><strong>4.</strong> Upload photos of completed work stages (Before/During/After)</p>
              </div>
            </SubSection>
            <Alert type="info">
              Contractors do not receive automated email or in-app notifications in the current system. No contractor assignment notification exists yet. Communication is handled outside the platform.
            </Alert>
          </Section>
        )}

        {/* ─── WORKFLOW DIAGRAMS ─── */}
        {isAdmin && (
          <Section title="12. Workflow Diagrams (v2.0)" id="workflow-diagrams">
            <SubSection title="A. Lead-to-Quote Workflow">
              <div className="font-mono text-xs bg-slate-900 text-green-400 p-4 rounded overflow-x-auto">
                <pre>{`EMAIL → Leads@tricoastrenos.com
    ↓
[parseOutlookLeadEmail] ← Outlook Webhook
    ↓
Lead Record Created (status: "New")
    ↓ [notifyNewLeadOrSoldQuote] → tricoastos@tricoastrenos.com email
    ↓
Sales Rep updates lead → "In Progress"
    ↓
Sales Rep sets site_visit_date
    ↓ [createQuoteFromLead] ← Entity automation (trigger: site_visit_date changed)
    ↓
Quote Created (status: "Pending")
QuoteReport Created (site_visit_date, lead_id pre-filled)
Customer Record created/linked
Lead.quote_created_from_site_visit = true (prevents duplicates)`}
                </pre>
              </div>
            </SubSection>

            <SubSection title="B. Quote Build → Sale Workflow">
              <div className="font-mono text-xs bg-slate-900 text-green-400 p-4 rounded overflow-x-auto">
                <pre>{`Quote "Pending"
    ↓
Sales Rep adds service + material line items
    ↓ [If custom item created with Pending status]
    ↓ [onServiceLineItemChange] ← Entity automation → Admin/Estimator in-app ✅
    ↓ [notifyAdminCustomLineItemPending] ← Entity automation → ⚠️ 84% failure rate
    ↓ [Every 6h] notifyCustomLineItemStaleApproval → If pending > 48h → Admin/SM/Estimator
    ↓
Admin approves/rejects → [onServiceLineItemChange] → Sales Rep in-app notification
    ↓
Sales Rep uploads Drawing or Photo attachment
    ↓ [If missing and quote marked Sold → documentation_status = "flagged"]
    ↓ [notifyDocumentationFlagged] → Admin + Sales Manager + Finance + Rep (Resend + in-app)
    ↓
Quote status → "Sent"
    ↓
Customer e-signs contract
    ↓
Quote status → "Sold"
    ↓ [sendSignedContractNotification] → HTML contract via Outlook → customer + rep
    ↓ [notifyNewLeadOrSoldQuote] → Admin email ✅ + Teams ⚠️ (broken endpoint)
    ↓
Sales Rep completes ALL material lines (name + SKU + unit_price > 0)
    ↓ [notifySchedulingIfMaterialsComplete] ← Entity automation on MaterialLineItem
    ↓
Quote status → "Ready for Scheduling"
scheduling_notified = true
Scheduling + PO Orderer + Admin receive Resend email + in-app`}
                </pre>
              </div>
            </SubSection>

            <SubSection title="C. Payment & Commission Workflow">
              <div className="font-mono text-xs bg-slate-900 text-green-400 p-4 rounded overflow-x-auto">
                <pre>{`Standard payment split: 40% signing / 40% job start / 20% completion
    ↓
Admin/Finance enters payment amount + date in QuoteReport reporting panel
    ↓
Admin toggles payment_N_verified = true
    ↓ [populateCommissionOnVerification] ← Entity automation
    ↓   → Proportional commission calculated: (payment_amount / total_payments) × commission_total
    ↓   → commission_paid_N saved to QuoteReport
    ↓   → Sales Rep receives Core.SendEmail: "Commission Update"
    ↓
[notifyPaymentVerification] also fires:
    ↓   → Scheduling + PO Orderer + Admin + Finance receive in-app + Core.SendEmail
    ↓
[Daily — unconfirmed schedule] notifyPaymentMilestones
    ↓ → Admin + Finance receive Outlook email for all pending milestones
    ↓ → Milestones flagged overdue after 7 days from site_visit_date`}
                </pre>
              </div>
            </SubSection>

            <SubSection title="D. Scheduling & Materials Workflow">
              <div className="font-mono text-xs bg-slate-900 text-green-400 p-4 rounded overflow-x-auto">
                <pre>{`Quote status = "Ready for Scheduling"
    ↓
Scheduling team assigns contractors to scope line items
    ↓
Scheduling team sets trade_start_dates (JSON object per trade)
    ↓ [notifyTradeScheduled] called from frontend
    ↓   → PO Orderer + Admin in-app:
    ↓       "Order materials by [start_date - 2 days]"
    ↓   → Admin in-app (NOT Finance — ⚠️ code bug):
    ↓       "Verify 2nd payment for [customer]"
    ↓
[Daily at 8am ET] materialOrderReminder
    ↓ → If any trade_start_dates entry = today + 2 days:
    ↓ → PO Orderer + Admin: in-app + Core.SendEmail
    ↓
Contractor arrives → materials received on-site
Photos uploaded → materials marked received`}
                </pre>
              </div>
            </SubSection>
          </Section>
        )}

        {/* ─── PERMISSIONS MATRIX ─── */}
        {isAdmin && (
          <Section title="13. Permissions Matrix" id="permissions-matrix">
            <Table
              headers={['Page / Feature', 'Admin', 'Sales Rep', 'Sales Manager', 'Scheduling', 'PO Orderer', 'Finance', 'Contractor']}
              rows={[
                ['Dashboard', '✅', '✅', '✅', '✅', '✅', '✅', '❌'],
                ['Sales', '✅', '✅', '❌', '❌', '❌', '❌', '❌'],
                ['Sales Manager Dashboard', '✅', '❌', '✅', '❌', '❌', '✅', '❌'],
                ['Leads', '✅', '✅ (own)', '✅ (view)', '❌', '❌', '❌', '❌'],
                ['Customers', '✅', '✅ (own)', '✅ (view)', '✅ (view)', '❌', '❌', '❌'],
                ['Quote Builder', '✅', '✅ (own)', '❌', '❌', '❌', '❌', '❌'],
                ['Approvals', '✅', '❌', '❌', '✅', '❌', '❌', '❌'],
                ['Finance Dashboard', '✅', '❌', '✅ (view)', '❌', '❌', '✅', '❌'],
                ['Operations', '✅', '❌', '❌', '✅', '✅', '❌', '❌'],
                ['Scheduling Dashboard', '✅', '❌', '❌', '✅', '❌', '❌', '❌'],
                ['Material Orders', '✅', '❌', '❌', '✅ (read)', '✅', '❌', '❌'],
                ['Materials Status', '✅', '❌', '❌', '✅', '✅', '❌', '❌'],
                ['Vendors', '✅', '❌', '❌', '❌', '✅', '❌', '❌'],
                ['Reporting', '✅', '❌', '✅', '❌', '❌', '✅', '❌'],
                ['Contractor Report', '✅', '❌', '✅', '✅', '❌', '✅', '❌'],
                ['Contractor Dashboard', '❌', '❌', '❌', '❌', '❌', '❌', '✅'],
                ['Users', '✅', '❌', '❌', '❌', '❌', '❌', '❌'],
                ['Settings', '✅', '❌', '❌', '❌', '❌', '❌', '❌'],
                ['Email Logs', '✅', '❌', '❌', '❌', '❌', '❌', '❌'],
                ['Photo Gallery', '✅', '❌', '❌', '❌', '❌', '❌', '❌'],
                ['SOPs / System Docs', '✅ (full)', '✅ (own SOP)', '✅ (own SOP)', '✅ (own SOP)', '✅ (own SOP)', '✅ (own SOP)', '✅ (own SOP)'],
                ['Sales Reps', '✅', '❌', '❌', '✅', '❌', '❌', '❌'],
                ['Escalations', '✅', '✅', '❌', '❌', '❌', '❌', '❌'],
                ['Warranties', '✅', '✅', '❌', '❌', '❌', '❌', '❌'],
                ['Profile', '✅', '✅', '✅', '✅', '✅', '✅', '✅'],
              ]}
            />
          </Section>
        )}

        {/* ─── INTEGRATIONS ─── */}
        {isAdmin && (
          <Section title="14. Integrations & Tech Stack" id="integrations">
            <Table
              headers={['Integration', 'Type', 'Used For', 'Functions', 'Notes']}
              rows={[
                ['Outlook (Microsoft Graph)', 'Shared OAuth Connector', 'Sending signed contracts, receiving lead emails (webhook), payment milestone alerts', 'sendSignedContractNotification, parseOutlookLeadEmail, notifyPaymentMilestones, notifyNewLeadOrSoldQuote', 'Connector token must remain authorized. Expiry causes silent failures.'],
                ['Microsoft Teams', 'Shared OAuth Connector', 'Sold quote notification (broken)', 'notifyNewLeadOrSoldQuote', '⚠️ Broken — invalid Graph API endpoint used for personal chat.'],
                ['SharePoint', 'Shared OAuth Connector', 'Import quotations, upload documents, sync contractor/service data', 'importSharePointQuotations, exportQuotesToSharePoint, uploadQuoteDocumentsToSharePoint, getSharePointFiles, etc.', 'Full read/write to SharePoint sites.'],
                ['Resend', 'Backend API (RESEND_API_KEY secret)', 'Transactional emails — documentation flagged, ready for scheduling, weekly materials report, daily summary', 'notifyDocumentationFlagged, notifySchedulingIfMaterialsComplete, weeklyMissingMaterialsReport, dailySummaryEmail', 'From: notifications@tricoastrenovations.ca — domain must be verified in Resend.'],
                ['DocRaptor', 'Backend API (DOCRAPTOR_API_KEY secret)', 'PDF generation (key is set but not yet used for contracts)', 'getContractPdfUrl', 'Recommend using DocRaptor to convert HTML contracts to PDF for sendSignedContractNotification.'],
                ['Base44 Core.SendEmail', 'Built-in Platform Integration', 'General email notifications — stale leads, payment verified, PO orderer alerts, etc.', 'staleLadReminder, notifyPaymentVerification, notifyPOOrderers, notifyStaleNewLeads, notifyAdminCustomLineItemPending, populateCommissionOnVerification, weeklyRepSummaryEmail', 'Sends from Base44 shared domain. May land in spam for external recipients.'],
                ['Base44 Core.InvokeLLM', 'Built-in Platform Integration', 'AI-powered features (Needs Review — no confirmed frontend usage found in audit)', 'None confirmed', 'Needs Review'],
                ['Base44 Core.UploadFile', 'Built-in Platform Integration', 'File uploads for quote attachments and photos', 'Various', '✅ In use'],
              ]}
            />
          </Section>
        )}

        {/* ─── RISKS & IMPROVEMENTS ─── */}
        {isAdmin && (
          <Section title="15. Risks, Security & Recommended Improvements (v2.0)" id="risks-improvements">
            <SubSection title="🔴 Critical Issues">
              <Table
                headers={['Issue', 'Impact', 'Recommended Fix']}
                rows={[
                  [
                    'notifyAdminCustomLineItemPending — 84% failure rate (38/45)',
                    'While onServiceLineItemChange now covers this path, the failing automation wastes execution credits and creates confusion. Two systems doing the same job.',
                    'Archive notifyAdminCustomLineItemPending automation. Keep onServiceLineItemChange as the sole handler.',
                  ],
                  [
                    'notifyTradeScheduled sends finance notifications only to Admin role users',
                    'Finance-role users do not receive the "verify 2nd payment" in-app alert when trades are scheduled.',
                    'Update notifyTradeScheduled to filter u.role === "finance" separately from u.role === "admin" for finance notifications.',
                  ],
                  [
                    'Teams notification in notifyNewLeadOrSoldQuote uses invalid endpoint',
                    'All Teams notifications for sold quotes silently fail.',
                    'Use a valid Teams channel webhook or POST to /v1.0/teams/{teamId}/channels/{channelId}/messages instead of /chats/{user.id}/messages.',
                  ],
                ]}
              />
            </SubSection>

            <SubSection title="⚠️ Medium Risk Issues">
              <Table
                headers={['Issue', 'Impact', 'Recommendation']}
                rows={[
                  [
                    '4 backend functions have no confirmed scheduled automations (dailySummaryEmail, notifyPaymentMilestones, weeklyMissingMaterialsReport, notifyMaterialETA)',
                    'These critical functions may not be running. Admins may not receive daily summaries or payment alerts.',
                    'Check Admin → Code → Automations. Create missing scheduled automations if absent.',
                  ],
                  [
                    'Outlook connector token expiry',
                    'sendSignedContractNotification and notifyPaymentMilestones depend on the Outlook shared connector. If the token expires, these fail silently.',
                    'Monitor connector health periodically. Re-authorize via the Base44 dashboard if needed.',
                  ],
                  [
                    'Signed contract sent as HTML, not PDF',
                    'HTML attachments are editable, display inconsistently in email clients, and are not legally robust.',
                    'Use DocRaptor (DOCRAPTOR_API_KEY already set) in sendSignedContractNotification to convert the contract HTML to PDF before attaching.',
                  ],
                  [
                    'No contractor notification system',
                    'Contractors are never automatically notified of job assignments or schedule changes.',
                    'Add in-app notifications for contractor users when assigned_contractor_name is set on a ScopeLineItem or ServiceLineItem.',
                  ],
                  [
                    '"estimator" role referenced but not in navigation',
                    'If no users have role="estimator", the estimator-targeted notification paths silently reach no one.',
                    'Either remove estimator references (redirect to admin) or formally create estimator users and add the role to navigation.',
                  ],
                ]}
              />
            </SubSection>

            <SubSection title="🔒 Security Notes">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-2">
                <li><strong>Public Sign Contract page (/sign-contract/:id)</strong> is unauthenticated by design. Quote IDs are UUIDs — acceptable risk. ✅</li>
                <li><strong>Contractor role correctly restricted</strong> — only sees /contractor-dashboard and /profile. ✅</li>
                <li><strong>Backend functions use base44.auth.me()</strong> for user-facing functions. ✅</li>
                <li><strong>Admin-only backend operations use asServiceRole</strong> — correct pattern. ✅</li>
                <li><strong>RESEND_API_KEY and DOCRAPTOR_API_KEY</strong> are stored as secrets, not hardcoded. ✅</li>
              </ul>
            </SubSection>
          </Section>
        )}

        {/* ─── TROUBLESHOOTING ─── */}
        {isAdmin && (
          <Section title="16. Troubleshooting Guide" id="troubleshooting">
            <Table
              headers={['Symptom', 'Likely Cause', 'How to Fix']}
              rows={[
                ['Admin not receiving custom line item notification', 'notifyAdminCustomLineItemPending is failing. onServiceLineItemChange may also not be triggering.', 'Check automation logs. Verify onServiceLineItemChange automation is active on ServiceLineItem entity. Check Admin → Code → Functions → onServiceLineItemChange logs.'],
                ['Sales rep not receiving commission email', 'populateCommissionOnVerification failed, OR sales_rep_email is blank on the quote.', 'Check QuoteReport for commission_paid_N values. Check quote.sales_rep_email. Manually test the function.'],
                ['Signed contract not received by customer', 'Outlook connector token expired, OR customer_email is blank, OR customer_signature is missing.', 'Check the Outlook connector status. Verify customer_email and customer_signature are set on the quote.'],
                ['Quote not moving to "Ready for Scheduling"', 'Not all materials have name + SKU + unit_price > 0, OR quote status is not exactly "Sold".', 'Open the quote materials list. Check for any empty name, SKU, or zero price. Also verify quote.scheduling_notified is not already true.'],
                ['Materials order reminder not sending', 'No projects have trade_start_dates exactly 2 days from today, OR po_orderer users are missing.', 'Check trade_start_dates format on quotes. Verify po_orderer role users exist in the Users page.'],
                ['Daily ops summary email not received', 'Resend API key expired, OR no scheduled automation exists for dailySummaryEmail.', 'Check RESEND_API_KEY in secrets. Check automation list for dailySummaryEmail scheduled automation.'],
                ['Teams notification not working for sold quotes', 'Invalid Graph API endpoint in notifyNewLeadOrSoldQuote.', 'Known bug — requires code fix to use a valid Teams channel endpoint.'],
                ['Finance user not seeing trade schedule notification', 'notifyTradeScheduled only sends to admin role, not finance role.', 'Known bug — requires code fix. Workaround: ensure Finance user also has admin role (not recommended) or wait for fix.'],
                ['Custom line item still showing Pending after 2 days', 'notifyCustomLineItemStaleApproval should fire every 6 hours. Admin may have missed the in-app notification.', 'Check notification bell. Check automation logs for notifyCustomLineItemStaleApproval. Manually approve from Approvals page.'],
                ['Documentation flagged incorrectly', 'No attachment was uploaded to the quote, or the attachment type is not Drawing or Photo.', 'Open quote → Attachments panel → Upload a drawing or photo with the correct attachment_type. Admin can also use the commission_override_by_finance toggle.'],
              ]}
            />
          </Section>
        )}

        {/* Footer */}
        <div className="border-t border-slate-200 pt-6 mt-8 text-xs text-slate-400 text-center">
          <p>Tri Coast OS — Internal Operations Documentation · <strong>Version 2.0</strong> · Full Audit May 2026</p>
          <p className="mt-1">Covers: 7 roles · 14 automations · 40+ backend functions · 22+ database entities · 3 OAuth connectors · 2 email providers</p>
        </div>

      </main>
    </div>
  );
}