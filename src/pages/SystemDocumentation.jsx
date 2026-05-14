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
  { id: 'exec-summary', label: 'Executive Summary' },
  { id: 'roles-overview', label: 'Roles Overview' },
  { id: 'automations-inventory', label: 'System Automation Inventory' },
  { id: 'notifications-matrix', label: 'Notifications Matrix by Role' },
  { id: 'role-admin', label: 'SOP: Admin' },
  { id: 'role-salesrep', label: 'SOP: Sales Rep' },
  { id: 'role-salesmanager', label: 'SOP: Sales Manager' },
  { id: 'role-scheduling', label: 'SOP: Scheduling' },
  { id: 'role-po-orderer', label: 'SOP: PO Orderer' },
  { id: 'role-finance', label: 'SOP: Finance' },
  { id: 'role-contractor', label: 'SOP: Contractor' },
  { id: 'workflow-diagrams', label: 'Workflow Diagrams' },
  { id: 'risks-improvements', label: 'Risks & Improvements' },
];

export default function SystemDocumentation() {
  const { user } = useAuth();
  const userRole = user?.role || 'user';
  const isAdmin = userRole === 'admin';
  const [activeSection, setActiveSection] = useState(isAdmin ? 'exec-summary' : 'role-salesrep');

  const scrollTo = (id) => {
    setActiveSection(id);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Helper function to check if a section should be visible based on role
  const canViewSection = (sectionRole) => {
    if (userRole === 'admin') return true; // Admins see everything
    return userRole === sectionRole;
  };

  // Admin-only section IDs
  const adminOnlyIds = ['exec-summary', 'roles-overview', 'automations-inventory', 'notifications-matrix', 'workflow-diagrams', 'risks-improvements'];

  // Filter TOC items based on user role
  const visibleTOC = TOC_ITEMS.filter(item => {
    // Admin-only sections — hide from non-admins
    if (adminOnlyIds.includes(item.id)) return isAdmin;
    // Show role-specific SOPs only if they match or user is admin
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
              <p className="text-sm text-slate-500">Internal Operations Manual · Version 1.0 · Generated May 2026</p>
            </div>
          </div>
        </div>

        {/* ─── EXECUTIVE SUMMARY ─── */}
        {isAdmin && <Section title="1. Executive Summary" id="exec-summary">
          <p className="text-sm text-slate-600 mb-4">
            Tri Coast OS is a full-stack renovation operations platform for Tri Coast Renovations Ltd., an authorized contractor for The Home Depot of Canada. The system manages the complete lifecycle from lead intake through quote building, contract signing, payment tracking, scheduling, and materials procurement.
          </p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            {[
              { label: 'Roles', value: '7' },
              { label: 'Automations', value: '13' },
              { label: 'Backend Functions', value: '35+' },
              { label: 'Entities/Tables', value: '20+' },
            ].map(stat => (
              <div key={stat.label} className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-center">
                <div className="text-2xl font-bold text-orange-500">{stat.value}</div>
                <div className="text-xs text-slate-500 mt-1">{stat.label}</div>
              </div>
            ))}
          </div>
          <SubSection title="Key Workflow Summary">
            <div className="text-sm text-slate-600 space-y-1">
              <p>① Email arrives at <code className="bg-slate-100 px-1 rounded">Leads@tricoastrenos.com</code> → Auto-parsed and Lead record created → Assigned to sales rep</p>
              <p>② Sales rep sets a site visit date → Quote auto-created + Customer record created</p>
              <p>③ Sales rep builds quote → Custom line items need admin/estimator approval</p>
              <p>④ Quote sent to customer → Customer signs contract (digital) → Status set to "Sold"</p>
              <p>⑤ Materials list completed → Quote moves to "Ready for Scheduling" → Scheduling team notified</p>
              <p>⑥ Trade start dates set → Materials order reminder sent 2 days before start</p>
              <p>⑦ Payments collected → Admin verifies → Commission auto-calculated → Sales rep notified</p>
            </div>
          </SubSection>
          <Alert type="error">
            <strong>⚠️ BROKEN AUTOMATION DETECTED:</strong> "Notify Admin Custom Line Item Pending" has failed 38/38 times (100% failure rate). Custom line item approval notifications to admins and estimators are NOT being delivered. Requires immediate fix.
          </Alert>
          <Alert type="warning">
            <strong>⚠️ Teams notification logic in notifyNewLeadOrSoldQuote is likely broken</strong> — it attempts to POST to <code>/chats/{"{user.id}"}/messages</code> which is not a valid Graph API endpoint for personal chats. Teams notifications for sold quotes may silently fail.
          </Alert>
        </Section>}

        {/* ─── ROLES OVERVIEW ─── */}
        {isAdmin && <Section title="2. Roles Overview" id="roles-overview">
          <Table
            headers={['Role (system key)', 'Display Name', 'Access Level', 'Primary Purpose']}
            rows={[
              ['admin', 'Admin', 'Full access', 'System administration, finance oversight, all records'],
              ['user (default)', 'Sales Rep', 'Own leads/quotes', 'Lead management, quote creation, customer interaction'],
              ['sales_manager', 'Sales Manager', 'View-only + reporting', 'Monitor team performance, review stale leads, pipeline oversight'],
              ['scheduling', 'Scheduling', 'Operations + scheduling', 'Assign trade start dates, manage contractor workflow'],
              ['po_orderer', 'PO Orderer', 'Operations + purchasing', 'Order materials, manage material orders and vendors'],
              ['finance', 'Finance', 'Finance dashboard + reporting', 'Verify payments, manage commissions, financial reporting'],
              ['contractor', 'Contractor', 'Own work dashboard only', 'View assigned jobs, upload photos, track project progress'],
            ]}
          />
          <Alert type="info">
            There is no "estimator" role defined in the navigation/layout code, but <code>notifyAdminCustomLineItemPending</code> and <code>onServiceLineItemChange</code> reference <code>role === 'estimator'</code>. If no users have this role assigned, custom line item approval notifications will only reach admins.
          </Alert>
        </Section>}

        {/* ─── AUTOMATION INVENTORY ─── */}
        {isAdmin && <Section title="3. System Automation Inventory" id="automations-inventory">
          <p className="text-sm text-slate-500 mb-3">All 13 active automations detected in the system, organized by type.</p>

          <SubSection title="3a. Connector Automations (Event-Driven)">
            <Table
              headers={['Name', 'Trigger', 'Function', 'Status', 'Runs', 'Failure Risk']}
              rows={[
                [
                  'Parse Incoming Lead Emails',
                  'New email arrives at Leads@tricoastrenos.com (Outlook webhook)',
                  'parseOutlookLeadEmail',
                  '✅ Active (56/56 success)',
                  '56 total',
                  'Email parsing relies on specific email format from Home Depot. Format changes could break lead creation.',
                ],
              ]}
            />
          </SubSection>

          <SubSection title="3b. Entity Automations (Database-Triggered)">
            <Table
              headers={['Name', 'Entity', 'Trigger Condition', 'Function', 'Status', 'Notes']}
              rows={[
                [
                  'Auto-Create Quote on Site Visit Date',
                  'Lead',
                  'site_visit_date field changes AND is not empty AND quote_created_from_site_visit ≠ true',
                  'createQuoteFromLead',
                  '✅ 11/11 success',
                  'Also auto-creates a Customer record if one doesn\'t exist.',
                ],
                [
                  'Send Signed Contract Notification',
                  'Quote',
                  'status field changes AND status = "Sold"',
                  'sendSignedContractNotification',
                  '✅ 4/4 success',
                  'Sends signed contract PDF to customer + sales rep via Outlook. Only fires if customer_signature is present.',
                ],
                [
                  'Notify on Documentation Flagged',
                  'Quote',
                  'documentation_status changes AND becomes "flagged"',
                  'notifyDocumentationFlagged',
                  '✅ 8/8 success',
                  'Sends email + in-app to sales rep, admins, and sales managers via Resend.',
                ],
                [
                  'Notify Admin Custom Line Item Pending',
                  'ServiceLineItem',
                  'is_custom = true AND approval_status = "Pending" (on create)',
                  'notifyAdminCustomLineItemPending',
                  '🔴 BROKEN — 0/38 success',
                  'All 38 runs have failed. Admins and estimators are NOT being notified of pending custom items. Needs immediate investigation.',
                ],
                [
                  'Auto-populate Commission on Payment Verification',
                  'QuoteReport',
                  'payment_1_verified OR payment_2_verified OR payment_3_verified field changes',
                  'populateCommissionOnVerification',
                  '✅ Active (0 runs yet)',
                  'Calculates proportional commission per payment and emails the sales rep.',
                ],
                [
                  'Notify on Service Line Item Change',
                  'ServiceLineItem',
                  'Any create or update on custom service line items',
                  'onServiceLineItemChange',
                  'ℹ️ Active',
                  'Notifies admins/estimators on Pending; notifies sales rep when Approved/Rejected.',
                ],
                [
                  'Notify New Lead / Sold Quote',
                  'Lead (create) / Quote (update)',
                  'Lead created OR Quote status = Sold/Sold Paid in Full',
                  'notifyNewLeadOrSoldQuote',
                  '⚠️ Partially working',
                  'Email to admin works. Teams notification logic is likely broken (invalid Graph API endpoint).',
                ],
                [
                  'Notify PO Orderers on Material Changes',
                  'MaterialLineItem',
                  'Any create or update on material line items of Sold quotes',
                  'notifyPOOrderers',
                  '✅ Active',
                  'Sends in-app + email to all po_orderer users. Only applies to Sold, Sold Paid in Full, Ready for Scheduling quotes.',
                ],
                [
                  'Notify Scheduling If Materials Complete',
                  'MaterialLineItem',
                  'Any create or update — checks if ALL materials have name + SKU + unit price',
                  'notifySchedulingIfMaterialsComplete',
                  '✅ Active',
                  'Auto-upgrades quote status to "Ready for Scheduling" when all materials are complete. Also sets scheduling_notified = true.',
                ],
              ]}
            />
          </SubSection>

          <SubSection title="3c. Scheduled Automations (Time-Based)">
            <Table
              headers={['Name', 'Schedule', 'Function', 'Recipients', 'Status', 'Notes']}
              rows={[
                [
                  'Stale Lead Reminder (to sales reps)',
                  'Daily at 9:00 AM UTC (cron: 0 13 * * *)',
                  'staleLadReminder',
                  'Each assigned sales rep (per-rep email)',
                  '✅ 5/5 success',
                  'Sends email to each rep listing their leads not updated in 3+ days. Skips Lost/Sold/No Opportunity leads.',
                ],
                [
                  'Stale New Lead Alert (to sales managers)',
                  'Daily at 8:00 AM UTC',
                  'notifyStaleNewLeads',
                  'All sales_manager role users',
                  '✅ 5/5 success',
                  'Emails sales managers with leads stuck in "New" status for 5+ days.',
                ],
                [
                  'Materials Order Reminder',
                  'Daily at 8:00 AM UTC',
                  'materialOrderReminder',
                  'All po_orderer + admin users',
                  '✅ Active',
                  'Alerts purchasing team about projects with a trade start date exactly 2 days from today.',
                ],
                [
                  'Daily Operations Summary',
                  'Daily at 8:00 AM (Resend)',
                  'dailySummaryEmail',
                  'All admin role users',
                  '✅ Active',
                  'Sends admins a summary of pending custom line item approvals + overdue payment milestones.',
                ],
                [
                  'Payment Milestone Alerts',
                  'Needs confirmation — likely daily',
                  'notifyPaymentMilestones',
                  'Admin + finance users (via Outlook)',
                  '✅ Active',
                  'Lists all sold quotes with pending payment milestones after site visit date. Flags overdue after 7 days.',
                ],
                [
                  'Weekly Missing Materials Report',
                  'Every Monday',
                  'weeklyMissingMaterialsReport',
                  'Admin + finance users (via Resend)',
                  '✅ Active',
                  'Lists all Sold quotes missing material name, SKU, or unit price.',
                ],
                [
                  'Material ETA Notifications',
                  'Needs confirmation — likely daily/scheduled',
                  'notifyMaterialETA',
                  'All po_orderer users',
                  '✅ Active',
                  'In-app notifications only. Alerts PO orderers of Online materials with ETA overdue or within 48 hours.',
                ],
              ]}
            />
          </SubSection>
        </Section>}

        {/* ─── NOTIFICATIONS MATRIX ─── */}
        {isAdmin && <Section title="4. Notifications Matrix by Role" id="notifications-matrix">
          <Table
            headers={['Role', 'Email Received', 'In-App Received', 'Teams', 'Condition']}
            rows={[
              ['Admin', 'New lead created', '—', '—', 'Any new Lead record created'],
              ['Admin', 'Quote Sold notification', '—', '⚠️ Teams (broken)', 'Quote status → Sold'],
              ['Admin', 'Payment verified for scheduling', '✅ in-app', '—', 'QuoteReport payment_1_verified → true'],
              ['Admin', 'Daily ops summary (approvals + overdue payments)', '—', '—', 'Every day 8 AM'],
              ['Admin', 'Payment milestone alerts', '—', '—', 'Sold quotes with pending milestones post site-visit'],
              ['Admin', 'Documentation flagged', '✅ in-app', '—', 'Quote documentation_status → flagged'],
              ['Admin', 'Custom line item pending (BROKEN)', '✅ in-app (BROKEN)', '—', 'Custom ServiceLineItem created with Pending status'],
              ['Admin', 'Materials ready for scheduling', '✅ in-app', '—', 'All material lines complete on Sold quote'],
              ['Admin', 'Materials order reminder', '✅ in-app', '—', 'Trade start date 2 days away'],
              ['Admin', 'Weekly missing materials report', '—', '—', 'Every Monday'],
              ['Sales Rep (user)', 'Commission update email', '—', '—', 'Admin verifies a payment on their quote'],
              ['Sales Rep (user)', 'Documentation flagged', '✅ in-app', '—', 'Quote documentation_status → flagged'],
              ['Sales Rep (user)', 'Custom item approved/rejected', '✅ in-app', '—', 'Admin/estimator changes approval_status'],
              ['Sales Rep (user)', 'Stale lead reminder', '—', '—', 'Daily if lead not updated in 3+ days'],
              ['Sales Rep (user)', 'Signed contract copy', '—', '—', 'Customer signs contract (Quote → Sold)'],
              ['Sales Manager', 'Stale "New" leads alert', '—', '—', 'Daily if leads in New status for 5+ days'],
              ['Sales Manager', 'Documentation flagged', '✅ in-app', '—', 'Quote documentation_status → flagged'],
              ['Scheduling', 'Materials complete / Ready for Scheduling', '✅ in-app', '—', 'All materials filled on Sold quote'],
              ['Scheduling', 'Payment verified', '✅ in-app', '—', 'QuoteReport payment verified'],
              ['Scheduling', 'Trade scheduled notification', '✅ in-app', '—', 'Admin sets trade start date'],
              ['PO Orderer', 'Material added/updated on sold quote', '✅ in-app', '—', 'MaterialLineItem created/updated on Sold quote'],
              ['PO Orderer', 'Materials order reminder', '✅ in-app', '—', 'Trade start date 2 days away'],
              ['PO Orderer', 'Materials complete / Ready for Scheduling', '✅ in-app', '—', 'All materials filled on Sold quote'],
              ['PO Orderer', 'Material ETA overdue or within 48h', '✅ in-app', '—', 'Online material ETA approaching'],
              ['PO Orderer', 'Trade scheduled — order materials by date', '✅ in-app', '—', 'Admin sets trade start date'],
              ['Finance', 'Payment milestone alerts', '—', '—', 'Sold quotes with pending milestones'],
              ['Finance', 'Payment verified for scheduling', '✅ in-app', '—', 'QuoteReport payment verified'],
              ['Finance', 'Documentation flagged', '✅ in-app', '—', 'Quote documentation_status → flagged'],
              ['Finance', 'Trade scheduled — verify 2nd payment reminder', '✅ in-app', '—', 'Admin sets trade start date'],
              ['Finance', 'Weekly missing materials report', '—', '—', 'Every Monday'],
              ['Customer (external)', 'Signed contract copy (HTML attachment)', '—', '—', 'Customer e-signs contract'],
            ]}
          />
        </Section>}

        {/* ─── SOP: ADMIN ─── */}
        {canViewSection('admin') && <Section title="5. SOP: Admin" id="role-admin">
          <div className="grid md:grid-cols-2 gap-4 mb-4">
            <div>
              <SubSection title="Purpose">
                <p className="text-sm text-slate-600">System administrator with unrestricted access. Responsible for financial oversight, user management, payment verification, quote approvals, and system configuration.</p>
              </SubSection>
              <SubSection title="Access">
                <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                  <li>All pages including Finance, Admin dropdown (Users, Email Logs, Photo Gallery, Settings)</li>
                  <li>All leads, quotes, customers, reports</li>
                  <li>Payment verification controls</li>
                  <li>Commission override for documentation-flagged quotes</li>
                  <li>User invitation and role assignment</li>
                  <li>SharePoint integration and CSV import</li>
                </ul>
              </SubSection>
            </div>
            <div>
              <SubSection title="Daily Responsibilities">
                <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                  <li>Review the Daily Ops Summary email (8 AM) for pending approvals and overdue payments</li>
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
              <p><strong>1.</strong> Receive in-app notification (when fixed) or check Approvals page daily</p>
              <p><strong>2.</strong> Go to <strong>Approvals</strong> → review the custom item name, description, and quoted price</p>
              <p><strong>3.</strong> Click <strong>Approve</strong> (or enter an override price) or <strong>Reject</strong></p>
              <p><strong>4.</strong> System automatically notifies the sales rep of the decision via in-app notification</p>
              <p><strong>5.</strong> If rejected, contact the sales rep to revise the item</p>
            </div>
          </SubSection>
          <SubSection title="Step-by-Step: Verifying a Payment">
            <div className="text-sm text-slate-600 space-y-1 bg-slate-50 p-3 rounded border">
              <p><strong>1.</strong> Go to <strong>Finance</strong> dashboard or open the specific Quote</p>
              <p><strong>2.</strong> In the Reporting panel, find the payment row (Payment 1, 2, or 3)</p>
              <p><strong>3.</strong> Enter the payment amount and date received</p>
              <p><strong>4.</strong> Toggle the <strong>Verified</strong> switch → commission auto-populates and sales rep is notified</p>
              <p><strong>5.</strong> Scheduling, PO Orderer, and Finance roles receive an in-app + email notification</p>
            </div>
          </SubSection>
          <SubSection title="What Admin Should NOT Do">
            <ul className="text-sm text-red-700 list-disc list-inside bg-red-50 p-3 rounded border border-red-200 space-y-1">
              <li>Do not manually edit commission amounts after auto-population unless there is a dispute</li>
              <li>Do not delete quotes — use "is_active = false" to deactivate instead</li>
              <li>Do not bypass documentation flagging without good reason (commission block exists for compliance)</li>
            </ul>
          </SubSection>
          <SubSection title="Common Mistakes">
            <ul className="text-sm text-amber-700 list-disc list-inside bg-amber-50 p-3 rounded border border-amber-200 space-y-1">
              <li>Forgetting to verify payments — blocks commission and scheduling workflow</li>
              <li>Approving custom items without reviewing the price — may affect quote profitability</li>
            </ul>
          </SubSection>
        </Section>}

        {/* ─── SOP: SALES REP ─── */}
        {canViewSection('user') && <Section title="6. SOP: Sales Rep" id="role-salesrep">
          <div className="grid md:grid-cols-2 gap-4 mb-4">
            <div>
              <SubSection title="Purpose">
                <p className="text-sm text-slate-600">Handles lead-to-quote conversion, customer communication, site visits, quote preparation, and contract signing.</p>
              </SubSection>
              <SubSection title="Access">
                <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                  <li>Dashboard, Sales page, Leads (own leads only), Customers (own)</li>
                  <li>Quote Builder (own quotes), Quote Preview, Contract signing</li>
                  <li>Escalations, Warranties, My Profile</li>
                  <li><strong>Cannot access:</strong> Finance, Admin, Users, Approvals, Operations, Reporting</li>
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
              <p><strong>3. Schedule Site Visit:</strong> Set the <strong>Site Visit Date</strong> on the lead → Quote is automatically created and pre-filled.</p>
              <p><strong>4. Build Quote:</strong> Open the auto-created quote in Quote Builder. Add service line items and materials. For custom (non-catalog) items, set approval_status to "Pending" — admin will review.</p>
              <p><strong>5. Documentation:</strong> Upload at least one Drawing OR Photo attachment — required for commission payment. If missing, quote gets flagged and commission is blocked.</p>
              <p><strong>6. Send to Customer:</strong> Use "Send Quote Email" to email the customer. Status changes to "Sent".</p>
              <p><strong>7. Customer Signs:</strong> Send the customer the signing link or use the in-app signing flow. Once signed, mark quote as <strong>Sold</strong>.</p>
              <p><strong>8. Complete Materials:</strong> After sale, fill in all material details (name, SKU, unit price) to unlock scheduling.</p>
            </div>
          </SubSection>
          <SubSection title="Notifications Sales Reps Will Receive">
            <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
              <li>📧 <strong>Daily stale lead reminder</strong> — if any of your leads haven't been updated in 3+ days</li>
              <li>🔔 <strong>Custom item approved/rejected</strong> — in-app notification when admin reviews your custom line item</li>
              <li>📧 <strong>Commission update</strong> — email when admin verifies a payment on your quote</li>
              <li>🔔 <strong>Documentation flagged</strong> — in-app + email warning if your quote is flagged for missing docs</li>
              <li>📧 <strong>Signed contract copy</strong> — emailed automatically when customer signs</li>
            </ul>
          </SubSection>
          <SubSection title="What Sales Reps Should NOT Do">
            <ul className="text-sm text-red-700 list-disc list-inside bg-red-50 p-3 rounded border border-red-200 space-y-1">
              <li>Do not mark a quote as Sold without a customer signature</li>
              <li>Do not skip uploading drawings/photos — commission will be blocked</li>
              <li>Do not leave leads in "New" status for more than 5 days (triggers sales manager alert)</li>
            </ul>
          </SubSection>
        </Section>}

        {/* ─── SOP: SALES MANAGER ─── */}
        {canViewSection('sales_manager') && <Section title="7. SOP: Sales Manager" id="role-salesmanager">
          <SubSection title="Purpose">
            <p className="text-sm text-slate-600">Monitors the sales team's performance, pipeline health, and lead follow-up discipline. Does not create or edit records — oversight role only.</p>
          </SubSection>
          <SubSection title="Access">
            <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
              <li>Dashboard, Sales Manager dashboard, Reporting, Finance (read-only), Contractor Report</li>
              <li>Can view all leads and quotes but <strong>cannot edit them</strong></li>
              <li>Receives stale lead alerts and documentation flagged notifications</li>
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
              <li>📧 Stale "New" leads (5+ days) — daily email</li>
              <li>🔔 Documentation flagged in-app notification</li>
            </ul>
          </SubSection>
          <SubSection title="Dashboard Metrics">
            <p className="text-sm text-slate-600 mb-2">The Sales Manager dashboard provides key analytics:</p>
            <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
              <li><strong>Margin % per Sales Rep per Quote:</strong> View profitability by rep and individual quote to identify pricing trends and optimize margins.</li>
              <li><strong>POS Sold vs ERP Sold:</strong> Compare Point-of-Sale status against Enterprise Resource Planning to ensure data consistency and identify sync issues.</li>
              <li><strong>Monthly Store Performance:</strong> Track sales by store location month-over-month to identify top performers and areas needing support.</li>
            </ul>
          </SubSection>
          </Section>}

        {/* ─── SOP: SCHEDULING ─── */}
        {canViewSection('scheduling') && <Section title="8. SOP: Scheduling" id="role-scheduling">
          <SubSection title="Purpose">
            <p className="text-sm text-slate-600">Manages the post-sale operational workflow — assigning trades, setting start dates, coordinating contractors, and ensuring materials are ordered before project start.</p>
          </SubSection>
          <SubSection title="Access">
            <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
              <li>Dashboard, Operations, Scheduling Dashboard, Approvals, Contractor Report</li>
              <li>Material Orders (read), Materials Status, Sales Reps view, Customers (read)</li>
              <li><strong>Cannot access:</strong> Finance, Admin settings, Reporting, Quote Builder</li>
            </ul>
          </SubSection>
          <SubSection title="Core Workflow">
            <div className="text-sm text-slate-600 space-y-1 bg-slate-50 p-3 rounded border">
              <p><strong>1.</strong> Receive in-app notification: "Quote #XXXX is Ready for Scheduling" (materials complete)</p>
              <p><strong>2.</strong> Go to <strong>Scheduling Dashboard</strong> → find the quote</p>
              <p><strong>3.</strong> Assign contractors to each trade (Labour, Plumbing, Electrical, HVAC)</p>
              <p><strong>4.</strong> Set the trade start date → System notifies PO Orderer to order materials 2 days prior and notifies Finance to verify 2nd payment</p>
              <p><strong>5.</strong> Monitor the Trade Calendar View for upcoming work</p>
              <p><strong>6.</strong> Confirm materials are received on-site (via Materials Status page)</p>
            </div>
          </SubSection>
          <SubSection title="Notifications Received">
            <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
              <li>🔔 Quote ready for scheduling (materials complete)</li>
              <li>🔔 Payment verified by admin</li>
              <li>🔔 Trade start date scheduled confirmation</li>
            </ul>
          </SubSection>
          </Section>}

          {/* ─── SOP: PO ORDERER ─── */}
          {canViewSection('po_orderer') && <Section title="9. SOP: PO Orderer (Purchasing)" id="role-po-orderer">
          <SubSection title="Purpose">
            <p className="text-sm text-slate-600">Manages material procurement — creating purchase orders, tracking deliveries, managing vendor relationships, and ensuring materials arrive on-site before project start.</p>
          </SubSection>
          <SubSection title="Access">
            <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
              <li>Dashboard, Operations, Material Orders, Materials Status, Vendors, My Profile</li>
              <li><strong>Cannot access:</strong> Finance, Admin, Leads, Quote Builder, Sales pages, Reporting</li>
            </ul>
          </SubSection>
          <SubSection title="Core Workflow">
            <div className="text-sm text-slate-600 space-y-1 bg-slate-50 p-3 rounded border">
              <p><strong>1.</strong> Receive in-app + email notification when a material is added/changed on a Sold quote</p>
              <p><strong>2.</strong> Receive "Materials Order Reminder" 2 days before project start</p>
              <p><strong>3.</strong> Go to <strong>Material Orders</strong> → find the relevant order or create a new PO</p>
              <p><strong>4.</strong> Place order at Home Depot (Stock or Online)</p>
              <p><strong>5.</strong> For Online orders: enter the ETA date → System alerts if ETA is overdue or within 48h</p>
              <p><strong>6.</strong> Confirm delivery by marking materials as "Received on site"</p>
              <p><strong>7.</strong> Update Material Order status to "Complete" when all items received</p>
            </div>
          </SubSection>
          <SubSection title="Notifications Received">
            <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
              <li>🔔 + 📧 Material added/updated on a Sold quote</li>
              <li>🔔 + 📧 Materials order reminder (2 days before project start)</li>
              <li>🔔 Materials complete / Ready for Scheduling</li>
              <li>🔔 Trade scheduled — order by date specified</li>
              <li>🔔 Material ETA overdue or within 48 hours</li>
            </ul>
          </SubSection>
          </Section>}

          {/* ─── SOP: FINANCE ─── */}
          {canViewSection('finance') && <Section title="10. SOP: Finance" id="role-finance">
          <SubSection title="Purpose">
            <p className="text-sm text-slate-600">Tracks project revenue, verifies customer payments, ensures commission accuracy, and monitors outstanding balances across all sold projects.</p>
          </SubSection>
          <SubSection title="Access">
            <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
              <li>Dashboard, Finance Dashboard, Sales Manager Dashboard, Contractor Report, Reporting, My Profile</li>
              <li><strong>Cannot access:</strong> Admin settings, Users management, Leads, Quote Builder</li>
            </ul>
          </SubSection>
          <SubSection title="Core Workflow">
            <div className="text-sm text-slate-600 space-y-1 bg-slate-50 p-3 rounded border">
              <p><strong>1.</strong> Receive daily payment milestone alert email (any pending milestones after site visit)</p>
              <p><strong>2.</strong> When a customer payment comes in: open the Quote in Finance Dashboard → enter amount + date → toggle <strong>Verified</strong></p>
              <p><strong>3.</strong> Commission auto-populates proportionally → sales rep receives email notification</p>
              <p><strong>4.</strong> Scheduling and PO Orderer teams receive notification to proceed</p>
              <p><strong>5.</strong> Receive weekly missing materials report every Monday — coordinate with sales reps to complete</p>
              <p><strong>6.</strong> Trade scheduled: receive in-app reminder to verify 2nd payment before work starts</p>
            </div>
          </SubSection>
          <SubSection title="Notifications Received">
            <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
              <li>📧 Payment milestone alerts (Outlook) — daily</li>
              <li>📧 Weekly missing materials report — every Monday</li>
              <li>🔔 Payment verified in-app notification</li>
              <li>🔔 Trade scheduled — verify 2nd payment reminder</li>
              <li>🔔 Documentation flagged</li>
            </ul>
          </SubSection>
          </Section>}

          {/* ─── SOP: CONTRACTOR ─── */}
          {canViewSection('contractor') && <Section title="11. SOP: Contractor" id="role-contractor">
          <SubSection title="Purpose">
            <p className="text-sm text-slate-600">External subcontractor who performs renovation work. Has the most restricted access — can only see their own assigned jobs.</p>
          </SubSection>
          <SubSection title="Access">
            <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
              <li>Contractor Dashboard ("My Work"), My Profile only</li>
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
              <p><strong>5.</strong> Flag any issues to scheduling team (via escalation — Needs confirmation: direct communication method unclear)</p>
            </div>
          </SubSection>
          <Alert type="info">
            Contractors do not receive automated email or in-app notifications in the current system. Communication appears to be handled outside the platform. This is a recommended improvement area.
          </Alert>
          </Section>}

        {/* ─── WORKFLOW DIAGRAMS ─── */}
        {isAdmin && <Section title="12. Workflow Diagrams" id="workflow-diagrams">
          <SubSection title="A. Lead-to-Quote Workflow">
            <div className="font-mono text-xs bg-slate-900 text-green-400 p-4 rounded overflow-x-auto">
              <pre>{`EMAIL → Leads@tricoastrenos.com
    ↓
[parseOutlookLeadEmail] ← Outlook Webhook
    ↓
Lead Record Created (status: "New")
    ↓ (auto-assigned to rep by store/region)
    ↓ [notifyNewLeadOrSoldQuote] → Admin email
    ↓
Sales Rep updates lead status → "In Progress"
    ↓
Sales Rep sets site_visit_date
    ↓ [createQuoteFromLead] ← Entity automation
    ↓
Quote Created (status: "Pending") + Customer record created
    ↓
Quote.quote_created_from_site_visit = true (prevents duplicates)`}</pre>
            </div>
          </SubSection>

          <SubSection title="B. Quote Build → Sale Workflow">
            <div className="font-mono text-xs bg-slate-900 text-green-400 p-4 rounded overflow-x-auto">
              <pre>{`Quote "Pending" 
    ↓
Sales Rep adds service + material line items
    ↓ [If custom item]
    ↓ [notifyAdminCustomLineItemPending] ← BROKEN (0/38 success)
    ↓ Admin approves/rejects → [onServiceLineItemChange] → Rep notified
    ↓
Sales Rep uploads drawing/photo attachment
    ↓ (if missing → documentation_status = "flagged")
    ↓ [notifyDocumentationFlagged] → Admin + Sales Manager + Rep emailed
    ↓
Quote status → "Sent"
    ↓
Customer e-signs contract
    ↓
Quote status → "Sold"
    ↓ [sendSignedContractNotification] → Contract emailed to customer + rep
    ↓ [notifyNewLeadOrSoldQuote] → Admin emailed + Teams (broken)
    ↓
Sales Rep completes material list (name + SKU + unit price for all items)
    ↓ [notifySchedulingIfMaterialsComplete]
    ↓
Quote status → "Ready for Scheduling"
    ↓ Scheduling + PO Orderer + Admin notified (in-app + email)`}</pre>
            </div>
          </SubSection>

          <SubSection title="C. Payment & Commission Workflow">
            <div className="font-mono text-xs bg-slate-900 text-green-400 p-4 rounded overflow-x-auto">
              <pre>{`Customer pays (40% on signing / 40% job start / 20% completion)
    ↓
Admin/Finance enters payment amount + date in QuoteReport
    ↓
Admin toggles payment_N_verified = true
    ↓ [populateCommissionOnVerification] ← Entity automation
    ↓
Commission proportionally calculated and saved to QuoteReport
    ↓
Sales Rep receives email: "Commission Update – [customer]"
    ↓
Scheduling + PO Orderer + Finance notified (in-app + email)
    ↓
[Daily] notifyPaymentMilestones → Admin + Finance emailed if milestones pending`}</pre>
            </div>
          </SubSection>

          <SubSection title="D. Scheduling & Materials Workflow">
            <div className="font-mono text-xs bg-slate-900 text-green-400 p-4 rounded overflow-x-auto">
              <pre>{`Quote status = "Ready for Scheduling"
    ↓
Scheduling team assigns trade start dates
    ↓ [notifyTradeScheduled]
    ↓
PO Orderer notified: "Order materials by [start date - 2 days]"
Finance notified: "Verify 2nd payment — [trade] starting [date]"
    ↓
[Daily at 8 AM] materialOrderReminder
    ↓ If any project starts in exactly 2 days:
    ↓ PO Orderer + Admin emailed + in-app
    ↓
Contractor arrives on site, materials received, work completed
    ↓
Photos uploaded, materials marked received`}</pre>
            </div>
          </SubSection>
        </Section>}

        {/* ─── RISKS & IMPROVEMENTS ─── */}
        {isAdmin && <Section title="13. Risks, Security & Recommended Improvements" id="risks-improvements">
          <SubSection title="🔴 Critical Issues (Fix Immediately)">
            <Table
              headers={['Issue', 'Impact', 'Recommended Fix']}
              rows={[
                [
                  '"Notify Admin Custom Line Item Pending" automation is BROKEN (38/38 failures)',
                  'Admins and estimators are never notified when a custom line item needs approval. Approval workflow is completely broken.',
                  'Check the function logs in Admin → Code → Functions → notifyAdminCustomLineItemPending. The error is likely an API call format issue or missing field. Test the function directly.',
                ],
                [
                  'Microsoft Teams notification in notifyNewLeadOrSoldQuote uses invalid Graph API endpoint',
                  'Teams notifications for new sales are silently failing. Admin may miss sold quote alerts.',
                  'Replace /chats/{user.id}/messages with a valid chat ID obtained via GET /v1.0/me/chats. Or switch to posting to a Teams channel instead of a personal chat.',
                ],
              ]}
            />
          </SubSection>

          <SubSection title="⚠️ Medium Risk Issues">
            <Table
              headers={['Issue', 'Impact', 'Recommendation']}
              rows={[
                [
                  'No "estimator" role exists in the navigation/layout but is referenced in 2 backend functions',
                  'If no users have role="estimator", custom item approvals only go to admins. The Approvals page filtering may also be affected.',
                  'Either create estimator users with role="estimator" or remove the estimator references from the functions if the role is not needed.',
                ],
                [
                  'notifyPaymentMilestones has no scheduled automation registered in the automation list',
                  'Payment milestone alerts may not be running automatically. Needs confirmation.',
                  'Verify if this function is scheduled elsewhere, or create a scheduled automation for it.',
                ],
                [
                  'notifyMaterialETA has no visible scheduled automation in the list',
                  'PO Orderers may not be receiving overdue ETA alerts automatically.',
                  'Confirm whether this function is scheduled and add a daily automation if missing.',
                ],
                [
                  'Contract attachment sent as HTML file, not PDF',
                  'Customers receive the signed contract as an .html file. Many email clients may not display this well and it is easily editable.',
                  'Use the existing DocRaptor integration (DOCRAPTOR_API_KEY is set) to convert the HTML contract to PDF before attaching.',
                ],
                [
                  'No notification system for contractors',
                  'Contractors have no way to receive alerts about new job assignments, schedule changes, or material arrivals.',
                  'Add in-app notifications for contractors when they are assigned to a scope line item.',
                ],
                [
                  'Lead "Sold" status is not automatically synced when a quote is sold',
                  'If a lead\'s linked quote becomes Sold, the lead status remains unchanged. The system relies on the rep to manually update the lead.',
                  'Add an entity automation on Quote update (status = Sold) to update the linked Lead status to Sold via lead_id.',
                ],
              ]}
            />
          </SubSection>

          <SubSection title="💡 Recommended New Automations">
            <Table
              headers={['Automation Name', 'Trigger', 'Function Needed', 'Recipients', 'Priority']}
              rows={[
                ['Auto-update Lead to Sold when Quote Sold', 'Quote status → Sold', 'New: updateLeadOnQuoteSold', 'Internal/system', 'High'],
                ['Notify Contractor on Job Assignment', 'ScopeLineItem assigned_contractor_name updated', 'New: notifyContractorAssigned', 'Contractor (by email)', 'High'],
                ['Contract PDF Generation (not HTML)', 'Quote status → Sold', 'Modify sendSignedContractNotification', 'Customer + Sales Rep', 'Medium'],
                ['Notify Sales Rep When Quote Viewed by Customer', 'Needs confirmation — no tracking exists yet', '—', 'Sales Rep', 'Low'],
                ['Monthly Commission Summary to Sales Reps', 'Scheduled: 1st of each month', 'New: monthlyCommissionSummary', 'All Sales Reps', 'Medium'],
                ['Alert Admin When Quote Stays in Sent for 7+ Days', 'Scheduled: daily check', 'New: checkUnacceptedQuotes', 'Admin + Sales Manager', 'Medium'],
              ]}
            />
          </SubSection>

          <SubSection title="🔒 Security & Permission Notes">
            <ul className="text-sm text-slate-600 list-disc list-inside space-y-2">
              <li><strong>Sales Reps see all customers</strong> — the Customers page filters by assigned_to_email for non-admins, but leads and quotes filtering is also by assigned rep. Confirm this is intentional.</li>
              <li><strong>The public Sign Contract page (/sign-contract/:id) is accessible without authentication</strong> — this is intentional for customer signing but the contract ID should not be guessable. Quote IDs appear to be UUIDs which is acceptable.</li>
              <li><strong>Admin can view all records</strong> — this is correct but there is no audit trail for admin edits beyond QuoteActivityLog. Consider logging all admin payment verifications.</li>
              <li><strong>Contractor role is correctly restricted</strong> — only sees /contractor-dashboard and /profile. ✅</li>
              <li><strong>PO Orderer and Scheduling are correctly scoped</strong> — navigation filtering in Layout.jsx is well implemented. ✅</li>
              <li><strong>Backend functions use base44.auth.me() for user-facing functions</strong> — most functions are properly authenticated. ✅</li>
            </ul>
          </SubSection>
        </Section>}

        {/* Footer */}
        <div className="border-t border-slate-200 pt-6 mt-8 text-xs text-slate-400 text-center">
          <p>Tri Coast OS — Internal Operations Documentation · Generated May 2026 · Based on live app audit</p>
          <p className="mt-1">Document covers: 7 roles · 13 automations · 35+ backend functions · 20+ database entities</p>
        </div>

      </main>
    </div>
  );
}