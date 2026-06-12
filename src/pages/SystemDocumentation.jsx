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

const Alert = ({ type, children }) => {
  const styles = {
    warning: 'bg-amber-50 border-amber-400 text-amber-800',
    error: 'bg-red-50 border-red-400 text-red-800',
    info: 'bg-blue-50 border-blue-400 text-blue-800',
    success: 'bg-green-50 border-green-400 text-green-800',
    new: 'bg-purple-50 border-purple-400 text-purple-800',
  };
  return (
    <div className={`border-l-4 p-3 rounded mb-3 text-sm ${styles[type] || styles.info}`}>{children}</div>
  );
};

const TOC_ITEMS = [
  { id: 'changelog', label: '🆕 v3.0 Change Log' },
  { id: 'exec-summary', label: 'Executive Summary' },
  { id: 'roles-overview', label: 'Roles & Permissions Matrix' },
  { id: 'automations-inventory', label: 'Automation Inventory (Live)' },
  { id: 'notifications-matrix', label: 'Notifications Matrix' },
  { id: 'email-channels', label: 'Email Channels & Integrations' },
  { id: 'role-admin', label: 'SOP: Admin' },
  { id: 'role-salesrep', label: 'SOP: Sales Rep' },
  { id: 'role-salesmanager', label: 'SOP: Sales Manager' },
  { id: 'role-scheduling', label: 'SOP: Scheduling' },
  { id: 'role-po-orderer', label: 'SOP: PO Orderer' },
  { id: 'role-finance', label: 'SOP: Finance' },
  { id: 'role-contractor', label: 'SOP: Contractor' },
  { id: 'workflow-diagrams', label: 'Workflow Diagrams' },
  { id: 'broken-flags', label: '🚨 Flags & Issues' },
  { id: 'onboarding', label: 'Onboarding & Training' },
  { id: 'troubleshooting', label: 'Troubleshooting Guide' },
  { id: 'testing-checklist', label: 'Testing Checklist' },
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

  const adminOnlyIds = ['changelog', 'exec-summary', 'roles-overview', 'automations-inventory', 'notifications-matrix', 'email-channels', 'workflow-diagrams', 'broken-flags', 'onboarding', 'troubleshooting', 'testing-checklist'];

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
          <p className="text-xs text-slate-400 mt-0.5">Version 3.0 · June 2026</p>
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
              <p className="text-sm text-slate-500">Internal Operations Manual · Version 3.0 · Re-audited June 12, 2026</p>
            </div>
          </div>
        </div>

        {/* ─── CHANGE LOG ─── */}
        {isAdmin && (
          <Section title="🆕 Version 3.0 — Change Log & Audit Summary" id="changelog">
            <Alert type="new">
              <strong>AUDIT DATE:</strong> June 12, 2026. Full re-audit performed against all live features, backend functions, entity schemas, UI pages, and automation configurations. All new features added since May 14, 2026 are documented below.
            </Alert>

            <SubSection title="What Changed Since v2.0 (May 14 → June 12, 2026)">
              <Table
                headers={['Area', 'Change', 'Impact', 'Status']}
                rows={[
                  ['🆕 Lead Win/Loss Reason Tracking', 'Added closing_reason_category and closing_reason_notes fields to the Lead entity. When a lead is marked Sold or Lost, a contextual panel appears in the LeadDetailDialog with a category dropdown (win reasons vs. loss reasons) and optional free-text notes. Both fields auto-save on change/blur.', 'Sales team can now log structured reasons for winning or losing deals. Enables trend analysis and coaching.', '✅ New — June 2026'],
                  ['🆕 Win/Loss Analysis Chart — Sales Dashboard', 'New WinLossChart component added to the Sales Dashboard (visible to admin and sales_manager roles). Shows horizontal bar charts of win reasons and loss reasons. Toggle between "Both", "Wins Only", and "Losses Only" views. Includes a close rate % badge.', 'Sales managers can now spot win/loss trends at a glance from the Sales Dashboard.', '✅ New — June 2026'],
                  ['🆕 Design Sketch Canvas Enlarged', 'DrawingPad dialog widened from max-w-4xl to max-w-7xl (95vw). Canvas resolution increased from 800×480 to 1200×640 pixels. Gives sales reps significantly more drawing room for accurate floor plan sketches.', 'Improved usability for reps who use the Design Sketch tool during site visits.', '✅ Updated — June 2026'],
                  ['🆕 Competitor Name Captured in Quote Comparison', 'analyzeCompetingQuote backend function and QuoteComparisonLog entity now capture the competitor\'s name from the uploaded quote document (Pass 1 extraction). CompetingQuoteAnalyticsPanel displays competitor name in the recent comparisons table and in a new "Top Competing Contractors" analytics section.', 'Operations can now identify which specific competitors are being encountered most often and what their win rate is against each.', '✅ New — June 2026'],
                  ['🆕 QuoteComparisonAnalytics — Competitor Leaderboard', 'New "Top Competing Contractors" table in Reporting → Competing Quote Analytics tab. Shows each competitor\'s name, times seen, times they were cheaper, times we won, and an overall win rate bar.', 'Direct competitive intelligence now available from the Reporting dashboard.', '✅ New — June 2026'],
                  ['🆕 HR Portal Restructured', 'HR Portal redesigned with a hierarchical tabbed layout: Internal/External high-level tabs, regional filtering, and sub-tabs for Directory, Documentation, Legal, and Compliance workflows. Sales staff (Renovation Consultants) now correctly classified as Field employees.', 'Cleaner HR navigation for both internal employees and external installer management.', '✅ Updated — June 2026'],
                  ['🆕 Approvals Page — Metrics Dashboard', 'ApprovalsMetrics component added to the top of the Approvals page. Shows KPI cards: Pending count, Approved (last 30 days), Average Approval Age (days), and Rejection Rate %.', 'Admins now have at-a-glance insight into approval pipeline health.', '✅ New — June 2026'],
                  ['🆕 Contract PDF — Bullet Point Formatting', 'Contract PDF buildContractHTML updated to auto-format lines starting with hyphens (-) or bullets into structured HTML bullet lists. Applied to both Description of Materials and service scope items. Matches the QuotePreview UI\'s bullet formatting behavior.', 'Contract PDFs now render line item descriptions as proper bulleted lists, improving readability for customers.', '✅ Updated — June 2026'],
                  ['🆕 Contract PDF — Grouped Navy Headers', 'Contract PDF output now groups services by trade category with navy-colored section headers and clean card containers — visually matching the QuotePreview UI. Services are sorted by construction order before grouping.', 'Customer-facing contracts now match the in-app preview layout exactly.', '✅ Updated — June 2026'],
                  ['🆕 Payment Verification PDF — DocRaptor', 'sendPaymentVerificationEmail and notifyPaymentVerification now use DocRaptor for PDF generation instead of HTML attachment. Dynamic coordinator assignment: "Lori" or "Olivia" assigned based on the quote\'s district. Email includes detailed quote table, payment details, and coordinator signature.', 'Payment verification emails are now professional PDFs with dynamic coordinator info.', '✅ Updated — June 2026'],
                  ['🆕 EmailLog — payment_verification Type', 'EmailLog entity and UI filter dropdown now include "payment_verification" as a tracked email type. Both sendPaymentVerificationEmail and notifyPaymentVerification automatically create EmailLog entries on send.', 'All payment verification emails are now auditable from the Email Logs page.', '✅ Updated — June 2026'],
                  ['🆕 Job Activity Feed — Action Pins', 'ActionPin entity created. Admins and managers can now "pin" action items to specific roles from the JobActivityFeed. Pinned items persist and are visible to targeted roles. Includes PinActionDialog and AssigneePopover components for role targeting.', 'Role-specific accountability — relevant action items are highlighted for the right people.', '✅ New — June 2026'],
                  ['🆕 Job Activity Feed — AI Activity Summary', 'ActivitySummaryCard component added to JobActivityFeed. Uses InvokeLLM to generate a plain-English AI summary of the job\'s current status, outstanding action items, and risks. Lazy-loaded on demand.', 'Admins and managers can get a one-paragraph project status briefing without reading through all activity logs.', '✅ New — June 2026'],
                  ['🆕 Job Activity Feed — Dependency Chains', 'JobActivityFeed now shows blocking/waiting-on dependency relationships between action items. Each action item can display what it is blocked by and what it is unblocking.', 'Clearer project flow visibility — teams can see what is holding up downstream tasks.', '✅ New — June 2026'],
                  ['🆕 Purchasing Vendors — Separate Page', 'New PurchasingVendors page created at /purchasing-vendors. Separates material vendor management from subcontractor management. Includes GeneratePODialog for auto-populating POs from MaterialLineItem records.', 'Cleaner separation of concerns between purchasing (materials) and operations (subcontractors).', '✅ New — June 2026'],
                  ['🆕 AppSettings — Competing Quote Standards', 'New AppSettings entity and CompetingQuoteStandardsSettings tab in Settings page. Admins can dynamically update the prompt data used by the AI Competing Quote Comparison tool — offerings description, comparison categories, and key advantages.', 'No code deployments needed to update the AI comparison criteria.', '✅ New — June 2026'],
                  ['🆕 Auto Lead from Quote Automation', 'autoCreateLeadFromQuote backend function and entity automation now automatically create a Lead record when a new Quote is created. SalesManagerDashboard includes a "Quotes w/ Lead" column to display linkage status.', 'Every quote is now traceable back to a lead — eliminates orphaned quotes.', '✅ New — June 2026'],
                  ['🆕 Quote Engagement — Days Since Sent Column', 'QuoteEngagementDashboard now includes a "Days Since Sent" column for quotes with "Sent" status. Helps identify quotes that have gone cold and need follow-up.', 'Reps and managers can now quickly prioritize which sent quotes need attention.', '✅ Updated — June 2026'],
                  ['🆕 Margin Calculation Alignment', 'Quote Builder margin % calculation now matches the Reporting Dashboard logic — includes HD fees (12.5%), trade minimums, and material costs. Previously the two values disagreed.', 'Sales reps now see an accurate margin % in the Quote Builder that matches what Finance sees in Reporting.', '✅ Fixed — June 2026'],
                  ['🆕 SharePoint Folder Auto-Creation', 'createSharePointCustomerFolder backend function now triggers automatically when a Quote is marked "Sold". Creates and syncs a customer folder in SharePoint with quote documents.', 'Sold quotes are automatically filed in SharePoint — no manual upload needed.', '✅ New — June 2026'],
                  ['🆕 Electrical Permit Auto-Population Fix', 'Electrical permit auto-add logic now checks service_number to prevent redundant permit additions when the same restricted electrical item is already present.', 'No more duplicate permit line items being added to quotes.', '✅ Fixed — June 2026'],
                  ['🆕 Blank Service Row Auto-Append', 'Quote Builder now automatically appends a blank service row when the last row is filled. Blank rows are stripped on save — only rows with a line_item_name are persisted.', 'Smoother quote building UX — no need to manually click "Add Row".', '✅ Updated — June 2026'],
                  ['🆕 data_admin Role Added', '"data_admin" role added to the User entity and Layout. Data admins can access Vendors, Contractors, Leads, and Customers tabs but are restricted from financial, reporting, and operational dashboards.', 'Enables a restricted read-only data management role without full admin access.', '✅ New — June 2026'],
                  ['🆕 Finance Non-Compliance Notifications', 'notifyFinanceOfNonCompliance backend function implemented. When an Installer or Vendor is flagged as non-compliant (is_restricted=true), Finance is notified. A Payment Holds warning card appears on relevant dashboards. Non-compliant contractors are filtered out of QuoteBuilder assignment dropdowns.', 'Finance and Operations are immediately aware when a contractor\'s compliance lapses.', '✅ New — June 2026'],
                  ['🆕 Profit Margin Trend Chart', 'ProfitMarginTrendChart component added to the Reporting dashboard. Visualizes historical profit margins for sold quotes over the past 6 months, grouped by month or sales representative.', 'Management can now track profitability trends over time at a glance.', '✅ New — June 2026'],
                ]}
              />
            </SubSection>

            <SubSection title="Version Summary">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {[
                  { label: 'Roles', value: '8' },
                  { label: 'Live Automations', value: '16+' },
                  { label: 'Backend Functions', value: '55+' },
                  { label: 'Known Issues', value: '4' },
                ].map(stat => (
                  <div key={stat.label} className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-center">
                    <div className="text-2xl font-bold text-orange-500">{stat.value}</div>
                    <div className="text-xs text-slate-500 mt-1">{stat.label}</div>
                  </div>
                ))}
              </div>
              <Alert type="success">
                <strong>Latest Additions (June 2026):</strong> Win/Loss reason tracking, AI activity summaries, Competing Quote competitor analytics, DocRaptor payment PDFs, Design Sketch canvas expansion, and a new data_admin role.
              </Alert>
            </SubSection>

            <SubSection title="Remaining Open Issues (Carried Forward from v2.0)">
              <ol className="text-sm text-slate-700 space-y-2 list-decimal list-inside bg-slate-50 p-4 rounded border">
                <li><strong>Fix notifyAdminCustomLineItemPending</strong> — Replace <code>base44.integrations.Core.SendEmail</code> with <code>base44.asServiceRole.integrations.Core.SendEmail</code>. The 6-hour stale alert compensates but does not fix the root cause.</li>
                <li><strong>Fix notifyTradeScheduled finance notifications</strong> — Add <code>u.role === 'finance'</code> to the financeUsers filter so finance role users receive trade-scheduled alerts.</li>
                <li><strong>Convert signed contract email to PDF</strong> — Customers still receive a .html attachment. DOCRAPTOR_API_KEY is already set — just needs to be wired into <code>sendSignedContractNotification</code>.</li>
                <li><strong>Add contractor job assignment notifications</strong> — Contractors are still not notified when assigned to a job. An entity automation on ScopeLineItem update (assigned_contractor_name changes) would resolve this.</li>
              </ol>
            </SubSection>
          </Section>
        )}

        {/* ─── EXECUTIVE SUMMARY ─── */}
        {isAdmin && (
          <Section title="1. Executive Summary" id="exec-summary">
            <p className="text-sm text-slate-600 mb-4">
              Tri Coast OS is a full-stack renovation operations platform for Tri Coast Renovations Ltd., an authorized contractor for The Home Depot of Canada. The system manages the complete lifecycle: lead intake → quote building → contract signing → payment tracking → materials procurement → scheduling → project execution.
            </p>
            <SubSection title="Core Integrations">
              <Table
                headers={['Integration', 'Purpose', 'Auth Method', 'Used In']}
                rows={[
                  ['Outlook (shared connector)', 'Send signed contracts, payment milestone alerts', 'OAuth — shared builder account', 'sendSignedContractNotification, notifyPaymentMilestones'],
                  ['Outlook Sales Rep Connector (app-user)', 'Send quote emails and scope PDFs on behalf of individual reps', 'OAuth — per-user', 'sendQuoteEmail, sendEmail, sendScopePDF, getOutlookCalendarEvents'],
                  ['Microsoft Teams (shared connector)', 'Post sold-quote notifications to admin chat', 'OAuth — shared builder account', 'notifyNewLeadOrSoldQuote (partially broken)'],
                  ['SharePoint (shared connector)', 'Import/export quotes, fetch contractors, stores, services, upload documents', 'OAuth — shared builder account', 'importSharePointQuotations, exportQuotesToSharePoint, getSharePointFiles, etc.'],
                  ['Resend (API key)', 'High-deliverability transactional email — scheduling, materials, documentation flags, daily summary', 'RESEND_API_KEY secret', 'notifySchedulingIfMaterialsComplete, notifyDocumentationFlagged, dailySummaryEmail, weeklyMissingMaterialsReport'],
                  ['Base44 Core SendEmail', 'Internal notifications — stale leads, PO alerts, commission updates', 'Built-in integration', 'staleLadReminder, notifyStaleNewLeads, notifyPOOrderers, populateCommissionOnVerification, notifyAdminCustomLineItemPending, notifyCustomLineItemStaleApproval'],
                  ['DocRaptor (API key)', 'PDF generation for quotes (DOCRAPTOR_API_KEY set but contract still sent as HTML)', 'DOCRAPTOR_API_KEY secret', 'generateQuotePDF, getContractPdfUrl'],
                ]}
              />
            </SubSection>
          </Section>
        )}

        {/* ─── ROLES & PERMISSIONS ─── */}
        {isAdmin && (
          <Section title="2. Roles & Permissions Matrix" id="roles-overview">
            <Table
              headers={['Role Key', 'Display', 'Nav Pages (accessible)', 'Cannot Access', 'Notes']}
              rows={[
                ['admin', 'Admin', 'All pages + Admin dropdown (Users, Email Logs, Photo Gallery, Settings)', '—', 'Full system access. Sees all records regardless of assignment.'],
                ['user', 'Sales Rep', 'Dashboard, Sales, Leads (own), Customers (own), Quote Builder (own), Escalations, Warranties, My Profile, SOPs', 'Finance, Admin, Users, Approvals, Operations, Reporting, Scheduling, Material Orders', 'Default role. Filtered to own leads/quotes by assignment.'],
                ['sales_manager', 'Sales Manager', 'Dashboard, Sales Manager, Reporting, Finance (read via nav), Contractor Report, SOPs, My Profile', 'Admin, Users, Settings, Quote Builder, Leads (edit), Material Orders', 'View-only oversight role. Receives stale lead alerts.'],
                ['scheduling', 'Scheduling', 'Dashboard, Operations, Scheduling, Approvals, Contractor Report, Sales Reps, Material Orders (read), Customers (read), Materials Status, My Profile, SOPs', 'Finance, Admin, Reporting, Quote Builder, Leads', 'Ops role. Assigns contractors and trade start dates.'],
                ['po_orderer', 'PO Orderer', 'Dashboard, Operations, Material Orders, Materials Status, Vendors, My Profile, SOPs', 'Finance, Admin, Leads, Quote Builder, Scheduling, Sales pages, Reporting', 'Purchasing role. Manages material procurement.'],
                ['finance', 'Finance', 'Dashboard, Finance, Sales Manager, Contractor Report, Reporting, My Profile, SOPs', 'Admin, Users, Leads, Quote Builder, Material Orders', 'Financial oversight. Verifies payments, tracks commissions.'],
                ['contractor', 'Contractor', 'Contractor Dashboard (My Work), My Profile, SOPs', 'All other pages', 'Most restricted. External subcontractors only.'],
                ['data_admin', 'Data Admin', 'Dashboard, Leads, Customers, Vendors, Contractors, My Profile, SOPs', 'Finance, Admin, Quote Builder, Scheduling, Reporting, Material Orders', 'Read-only data management role. Can view leads/customers/vendor data but not financial or operational records.'],
              ]}
            />
            <Alert type="warning">
              <strong>⚠️ Permission Gap:</strong> The Layout.jsx nav filter for <code>isFinance</code> allows Finance to access <code>/finance</code>, <code>/sales-manager</code>, <code>/contractor-report</code>, <code>/reporting</code>. However, Finance cannot access <code>/material-orders</code>, <code>/scheduling</code>, <code>/approvals</code>, or <code>/leads</code> — this is by design.
            </Alert>
            <Alert type="warning">
              <strong>⚠️ "Estimator" Role:</strong> The role <code>estimator</code> is referenced in <code>notifyAdminCustomLineItemPending</code>, <code>onServiceLineItemChange</code>, and <code>notifyCustomLineItemStaleApproval</code> but does NOT appear in the nav filter logic. If any user has role=estimator, they would land on an empty nav. Estimator is treated as a sub-role of admin for approval purposes only.
            </Alert>
          </Section>
        )}

        {/* ─── AUTOMATION INVENTORY ─── */}
        {isAdmin && (
          <Section title="3. Automation Inventory (Live — Audited June 2026)" id="automations-inventory">
            <Alert type="info">All data sourced from live automation configs. Run counts reflect actual execution history.</Alert>

            <SubSection title="3a. Connector Automations">
              <Table
                headers={['Name', 'Trigger', 'Function', 'Runs', 'Status']}
                rows={[
                  ['Parse Incoming Lead Emails', 'New email to Leads@tricoastrenos.com (Outlook webhook)', 'parseOutlookLeadEmail', '56/56 ✅', 'Fully operational. Creates Lead record from Home Depot email format.'],
                ]}
              />
            </SubSection>

            <SubSection title="3b. Entity Automations">
              <Table
                headers={['Name', 'Entity', 'Trigger Condition', 'Function', 'Runs', 'Status']}
                rows={[
                  ['Auto-Create Quote on Site Visit Date', 'Lead', 'site_visit_date changes AND is not empty AND quote_created_from_site_visit ≠ true', 'createQuoteFromLead', '11/11 ✅', 'Fully working. Also creates Customer record if needed.'],
                  ['Send Signed Contract Notification', 'Quote', 'status field changes AND status = "Sold"', 'sendSignedContractNotification', '4/4 ✅', 'Working. Sends HTML attachment (not PDF) via Outlook connector to customer + sales rep. Only fires if customer_signature is present.'],
                  ['Notify on Documentation Flagged', 'Quote', 'documentation_status changes AND becomes "flagged"', 'notifyDocumentationFlagged', '8/8 ✅', 'Fully working. Sends Resend email + in-app to sales rep, admins, sales managers, finance.'],
                  ['Notify Admin Custom Line Item Pending', 'ServiceLineItem', 'is_custom = true AND approval_status = "Pending" (on create)', 'notifyAdminCustomLineItemPending', '7/45 ✅ 38 ❌', '🔴 PARTIALLY BROKEN. Root cause: uses base44.integrations.Core.SendEmail (user-scoped call) — fails when no user token available. Fix: switch to base44.asServiceRole.integrations.Core.SendEmail.'],
                  ['Auto-populate Commission on Payment Verification', 'QuoteReport', 'payment_1_verified OR payment_2_verified OR payment_3_verified field changes (OR logic)', 'populateCommissionOnVerification', '1/1 ✅', 'Working. Calculates proportional commission splits. Sends plain-text email to sales rep. Does NOT trigger notifyPaymentVerification automatically.'],
                  ['Notify on Service Line Item Change', 'ServiceLineItem', 'create or update on custom items (is_custom=true)', 'onServiceLineItemChange', 'Active', 'Working. Notifies admins/estimators on Pending; notifies sales rep when Approved/Rejected. Separate from notifyAdminCustomLineItemPending.'],
                  ['Notify New Lead / Sold Quote', 'Lead (create) / Quote (update)', 'Lead created OR Quote status = Sold/Sold Paid in Full', 'notifyNewLeadOrSoldQuote', 'Active', '⚠️ Partially working. Email to tricoastos@tricoastrenos.com works. Teams notification uses invalid endpoint (/chats/{user.id}/messages — not a valid personal chat API). Teams alerts silently fail.'],
                  ['Notify PO Orderers on Material Changes', 'MaterialLineItem', 'create or update on material line items of Sold quotes', 'notifyPOOrderers', 'Active', 'Working. Only notifies po_orderer users (not admin). Sends in-app + email. Minor edge case: if no PO orderers, function may error.'],
                  ['Notify Scheduling If Materials Complete', 'MaterialLineItem', 'create or update — checks all materials have name + SKU + unit_price > 0', 'notifySchedulingIfMaterialsComplete', 'Active', 'Working. Auto-upgrades quote to "Ready for Scheduling" + sets scheduling_notified=true. Uses Resend for email. Notifies scheduling, po_orderer, admin.'],
                ]}
              />
            </SubSection>

            <SubSection title="3c. Scheduled Automations">
              <Table
                headers={['Name', 'Schedule', 'Function', 'Recipients', 'Runs', 'Email Method', 'Status']}
                rows={[
                  ['Stale Lead Reminder', 'Daily cron (9 AM UTC / 5 AM ET)', 'staleLadReminder', 'Each assigned sales rep', '5/5 ✅', 'Core.SendEmail', 'Working. Sends per-rep email listing leads not updated in 3+ days. Skips Lost/Sold/No Opportunity.'],
                  ['Stale New Lead Alert (Daily)', 'Daily at 8 AM ET', 'notifyStaleNewLeads', 'All sales_manager users', '5/5 ✅', 'Core.SendEmail', 'Working. Emails sales managers with leads in "New" status for 5+ days.'],
                  ['Materials Order Reminder (2 Days Before Start)', 'Daily at 8 AM ET', 'materialOrderReminder', 'All po_orderer + admin users', '0 runs', 'Core.SendEmail + in-app', 'Configured but 0 runs yet. Triggers when any trade_start_date matches today+2.'],
                  ['Custom Line Item Stale Approval Alert', 'Every 6 hours', 'notifyCustomLineItemStaleApproval', 'admin, estimator, sales_manager', '1/1 ✅', 'Core.SendEmail + in-app', '🆕 NEW. Checks for custom items pending >48 hours. Compensates for broken primary notification.'],
                  ['Weekly Rep Summary Email', 'Every Monday 9 AM UTC', 'weeklyRepSummaryEmail', 'Each sales rep (role=user)', '0 runs', 'Core.SendEmail', '🆕 NEW. Sends per-rep weekly summary of pending quotes + quotes stuck >7 days in Sent.'],
                  ['Daily Operations Summary', 'Daily (Resend)', 'dailySummaryEmail', 'Admin only', 'Active', 'Resend', 'Working. Sends pending approvals count + overdue payment milestones. Admin only (not finance).'],
                  ['Payment Milestone Alerts', 'Needs Review — no scheduled automation found in list', 'notifyPaymentMilestones', 'Admin + Finance (Outlook)', '—', 'Outlook Graph API', '⚠️ NEEDS REVIEW: Function exists and uses Outlook connector. No scheduled automation found. May be manually triggered or triggered via another path.'],
                  ['Material ETA Notifications', 'Needs Review — no scheduled automation found in list', 'notifyMaterialETA', 'All po_orderer users', '—', 'In-app only', '⚠️ NEEDS REVIEW: Function exists. No scheduled automation found. In-app only (no email). Checks Online materials with ETA overdue or within 48h.'],
                  ['Weekly Missing Materials Report', 'Every Monday', 'weeklyMissingMaterialsReport', 'Admin + Finance', 'Active', 'Resend', 'Working. Lists Sold quotes missing material name, SKU, or unit price.'],
                ]}
              />
            </SubSection>
          </Section>
        )}

        {/* ─── NOTIFICATIONS MATRIX ─── */}
        {isAdmin && (
          <Section title="4. Notifications Matrix by Role (Audited)" id="notifications-matrix">
            <Alert type="info">✅ = confirmed in code | ⚠️ = partially working | ❌ = broken | 🆕 = new since v1.0</Alert>
            <Table
              headers={['Role', 'Notification', 'Channel', 'Trigger', 'Status']}
              rows={[
                ['Admin', 'New lead created', 'Email → tricoastos@tricoastrenos.com', 'Lead record created', '✅'],
                ['Admin', 'Quote Sold notification', 'Email → first admin user', 'Quote status → Sold', '✅'],
                ['Admin', 'Quote Sold — Teams notification', 'Teams chat', 'Quote status → Sold', '❌ Broken endpoint'],
                ['Admin', 'Payment verified — proceed', 'In-app + Email', 'QuoteReport payment_N_verified → true', '✅'],
                ['Admin', 'Daily ops summary (approvals + overdue payments)', 'Email (Resend)', 'Daily 8 AM', '✅ Admin only'],
                ['Admin', 'Payment milestone alerts', 'Email (Outlook)', 'Scheduled — unconfirmed', '⚠️ Needs Review'],
                ['Admin', 'Documentation flagged', 'In-app + Email (Resend)', 'Quote documentation_status → flagged', '✅'],
                ['Admin', 'Custom line item pending', 'In-app + Email (Core)', 'Custom ServiceLineItem created Pending', '⚠️ 38/45 fail'],
                ['Admin', 'Custom line item pending >48h', 'In-app + Email (Core)', 'Every 6 hours', '🆕 ✅'],
                ['Admin', 'Materials ready for scheduling', 'In-app + Email (Resend)', 'All materials complete on Sold quote', '✅'],
                ['Admin', 'Materials order reminder', 'In-app + Email (Core)', 'Trade start date 2 days away', '✅ (0 runs yet)'],
                ['Admin', 'Weekly missing materials report', 'Email (Resend)', 'Every Monday', '✅'],
                ['Admin', 'Trade scheduled — materials reminder', 'In-app only', 'Admin sets trade start date', '✅ (in-app only)'],
                ['Admin', 'Trade scheduled — verify 2nd payment', 'In-app only', 'Admin sets trade start date', '✅ (in-app only)'],
                ['Sales Rep', 'Commission update', 'Email (Core)', 'Admin verifies payment', '✅'],
                ['Sales Rep', 'Documentation flagged', 'In-app + Email (Resend)', 'Quote documentation_status → flagged', '✅'],
                ['Sales Rep', 'Custom item approved/rejected', 'In-app', 'Admin changes approval_status', '✅'],
                ['Sales Rep', 'Stale lead reminder (3+ days)', 'Email (Core)', 'Daily cron', '✅'],
                ['Sales Rep', 'Signed contract copy', 'Email (Outlook) with .html attachment', 'Customer signs contract', '✅ (HTML not PDF)'],
                ['Sales Rep', 'Weekly pending quote summary', 'Email (Core)', 'Every Monday 9 AM UTC', '🆕 ✅ (0 runs yet)'],
                ['Sales Manager', 'Stale "New" leads (5+ days)', 'Email (Core)', 'Daily 8 AM', '✅'],
                ['Sales Manager', 'Documentation flagged', 'In-app + Email (Resend)', 'Quote documentation_status → flagged', '✅'],
                ['Sales Manager', 'Custom line item pending >48h', 'In-app + Email (Core)', 'Every 6 hours', '🆕 ✅'],
                ['Scheduling', 'Materials complete / Ready for Scheduling', 'In-app + Email (Resend)', 'All materials filled on Sold quote', '✅'],
                ['Scheduling', 'Payment verified', 'In-app + Email (Core)', 'QuoteReport payment verified', '✅'],
                ['PO Orderer', 'Material added/updated on sold quote', 'In-app + Email (Core)', 'MaterialLineItem create/update on Sold quote', '✅'],
                ['PO Orderer', 'Materials order reminder', 'In-app + Email (Core)', 'Trade start date 2 days away', '✅ (0 runs yet)'],
                ['PO Orderer', 'Materials complete / Ready for Scheduling', 'In-app + Email (Resend)', 'All materials filled on Sold quote', '✅'],
                ['PO Orderer', 'Material ETA overdue or within 48h', 'In-app only', 'Scheduled — unconfirmed', '⚠️ Needs Review'],
                ['PO Orderer', 'Trade scheduled — order materials by date', 'In-app only', 'Admin sets trade start date', '✅ (in-app only)'],
                ['Finance', 'Payment milestone alerts', 'Email (Outlook)', 'Scheduled — unconfirmed', '⚠️ Needs Review'],
                ['Finance', 'Payment verified', 'In-app + Email (Core)', 'QuoteReport payment verified', '✅'],
                ['Finance', 'Documentation flagged', 'In-app + Email (Resend)', 'Quote documentation_status → flagged', '✅'],
                ['Finance', 'Trade scheduled — verify 2nd payment', 'In-app only', 'Admin sets trade start date', '❌ Bug: financeUsers filter only grabs admin role'],
                ['Finance', 'Weekly missing materials report', 'Email (Resend)', 'Every Monday', '✅'],
                ['Contractor', 'Any notification', '—', '—', '❌ No notifications implemented'],
                ['Customer (external)', 'Signed contract copy (.html)', 'Email (Outlook)', 'Customer e-signs contract', '✅ (HTML not PDF)'],
              ]}
            />
          </Section>
        )}

        {/* ─── EMAIL CHANNELS ─── */}
        {isAdmin && (
          <Section title="5. Email Channels & Delivery Methods" id="email-channels">
            <Table
              headers={['Method', 'From Address', 'Use Cases', 'Limitations']}
              rows={[
                ['Outlook Connector (Graph API /me/sendMail)', 'Shared builder Outlook account', 'Signed contracts, payment milestone alerts', 'Supports attachments. Sends from builder\'s personal Outlook — appears personal, not branded.'],
                ['Outlook App-User Connector', 'Individual sales rep\'s Outlook account', 'Quote emails, scope PDFs, calendar events', 'Requires each rep to connect their own Outlook account. Falls back gracefully if not connected.'],
                ['Resend API (RESEND_API_KEY)', 'notifications@tricoastrenovations.ca', 'Scheduling alerts, documentation flags, daily summary, weekly missing materials', 'Domain must be verified with Resend. Best deliverability. No attachments in current usage.'],
                ['Base44 Core.SendEmail', 'no-reply@base44-apps.com (default) or custom domain', 'Stale leads, stale new leads, PO orderer alerts, commission updates, custom line item alerts', 'Shared sending domain by default — higher spam risk. Cannot send to non-app-users.'],
              ]}
            />
            <Alert type="warning">
              <strong>⚠️ Spam Risk:</strong> Base44 Core.SendEmail uses a shared sending domain by default. Emails from staleLadReminder, notifyStaleNewLeads, commission updates, and PO alerts may land in spam. Setting up a custom domain in Base44 settings will improve deliverability for these functions.
            </Alert>
          </Section>
        )}

        {/* ─── SOP: ADMIN ─── */}
        {canViewSection('admin') && (
          <Section title="6. SOP: Admin" id="role-admin">
            <div className="grid md:grid-cols-2 gap-4 mb-4">
              <div>
                <SubSection title="Purpose">
                  <p className="text-sm text-slate-600">System administrator with unrestricted access. Responsible for financial oversight, user management, payment verification, quote approvals, and system configuration.</p>
                </SubSection>
                <SubSection title="Daily Responsibilities">
                  <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                    <li>Review Daily Ops Summary email (8 AM) — pending approvals + overdue payments</li>
                    <li>Check notification bell for pending custom line items (backup: 6-hour stale alert)</li>
                    <li>Approve or reject custom line items in Approvals page</li>
                    <li>Verify customer payments in Finance dashboard</li>
                    <li>Review flagged documentation and override or escalate</li>
                    <li>Monitor stale lead alerts forwarded from the daily summary</li>
                  </ul>
                </SubSection>
              </div>
              <div>
                <SubSection title="Key Workflows">
                  <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                    <li>Custom line item approval → Approvals page → Approve/Reject/Override price</li>
                    <li>Payment verification → Finance dashboard → QuoteReport → toggle Verified</li>
                    <li>Trade scheduling → Operations/Scheduling → assign trade start dates</li>
                    <li>Documentation override → Quote Builder → toggle commission_override_by_finance</li>
                    <li>User management → Admin → Users → Invite user / change role</li>
                    <li>SharePoint sync → Settings → SharePoint Import Panel</li>
                  </ul>
                </SubSection>
              </div>
            </div>
            <SubSection title="Step-by-Step: Approving a Custom Line Item">
              <div className="text-sm text-slate-600 space-y-1 bg-slate-50 p-3 rounded border">
                <p><strong>1.</strong> Receive in-app notification OR check Approvals page (notification may be delayed up to 6 hours due to known bug)</p>
                <p><strong>2.</strong> Go to <strong>Approvals</strong> → review line item name, description, quoted price, and attached drawings</p>
                <p><strong>3.</strong> Optionally adjust the approved unit price and assign trade scopes with scope-level pricing</p>
                <p><strong>4.</strong> Click <strong>Approve</strong> or <strong>Reject</strong> → system automatically notifies the sales rep via in-app notification</p>
                <p><strong>5.</strong> If rejected, contact the sales rep directly to revise the item</p>
              </div>
            </SubSection>
            <SubSection title="Step-by-Step: Verifying a Payment">
              <div className="text-sm text-slate-600 space-y-1 bg-slate-50 p-3 rounded border">
                <p><strong>1.</strong> Go to <strong>Finance</strong> dashboard or open the specific Quote → Reporting panel</p>
                <p><strong>2.</strong> Enter payment amount and date received for the appropriate payment (1st/2nd/3rd)</p>
                <p><strong>3.</strong> Toggle the <strong>Verified</strong> switch → commission proportionally auto-calculates</p>
                <p><strong>4.</strong> Sales rep receives email: "Commission Update – [customer]"</p>
                <p><strong>5.</strong> Scheduling, PO Orderer, and Finance users receive in-app + email notification</p>
              </div>
            </SubSection>
            <Alert type="error">
              <strong>Known Issue:</strong> Finance role users do NOT receive the "trade scheduled — verify 2nd payment" in-app notification. Only admin role users receive this. Bug in notifyTradeScheduled function.
            </Alert>
          </Section>
        )}

        {/* ─── SOP: SALES REP ─── */}
        {canViewSection('user') && (
          <Section title="7. SOP: Sales Rep" id="role-salesrep">
            <div className="grid md:grid-cols-2 gap-4 mb-4">
              <div>
                <SubSection title="Purpose">
                  <p className="text-sm text-slate-600">Handles lead-to-quote conversion, customer communication, site visits, quote preparation, and contract signing. Primary revenue-generating role.</p>
                </SubSection>
                <SubSection title="Access">
                  <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                    <li>Dashboard, Sales page, Leads (own), Customers (own)</li>
                    <li>Quote Builder (own quotes), Quote Preview, Contract signing</li>
                    <li>Escalations, Warranties, My Profile, SOPs</li>
                    <li><strong>Cannot access:</strong> Finance, Admin, Users, Approvals, Operations, Scheduling, Reporting</li>
                  </ul>
                </SubSection>
              </div>
              <div>
                <SubSection title="Daily Responsibilities">
                  <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                    <li>Check notification bell for custom item approvals/rejections</li>
                    <li>Update all touched leads (prevents stale lead reminder emails)</li>
                    <li>Follow up on quotes in "Sent" status</li>
                    <li>Complete material lists on Sold quotes promptly</li>
                    <li>Upload drawings/photos for documentation compliance</li>
                    <li>Review weekly summary email (Mondays) for pipeline health</li>
                  </ul>
                </SubSection>
              </div>
            </div>
            <SubSection title="Core Workflow: Lead → Quote → Sold">
              <div className="text-sm text-slate-600 space-y-1 bg-slate-50 p-3 rounded border">
                <p><strong>1. Receive Lead:</strong> Leads arrive automatically via email parsing OR manual creation. Check Leads page for new assignments.</p>
                <p><strong>2. Contact Customer:</strong> Log all calls/emails via the "Log Call" button. Update lead status to "In Progress".</p>
                <p><strong>3. Schedule Site Visit:</strong> Set the <strong>Site Visit Date</strong> on the lead → Quote is automatically created + Customer record auto-created.</p>
                <p><strong>4. Build Quote:</strong> Open auto-created quote in Quote Builder. Add service line items from catalog. For custom (non-catalog) items: set approval_status to "Pending" — admin will be notified (may take up to 6 hours for notification).</p>
                <p><strong>5. Documentation:</strong> Upload at least one Drawing OR Photo attachment — required for commission. Missing docs = flagged quote = blocked commission.</p>
                <p><strong>6. Send to Customer:</strong> Use "Send Quote Email" — sends via your connected Outlook account. Status changes to "Sent".</p>
                <p><strong>7. Customer Signs:</strong> Send the customer the signing link OR use in-app signing flow. Once signed, quote auto-marks as <strong>Sold</strong>.</p>
                <p><strong>8. Complete Materials:</strong> After sale, fill all material details (name, SKU, unit price) → triggers scheduling workflow automatically.</p>
              </div>
            </SubSection>
            <SubSection title="Notifications You Will Receive">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li>📧 <strong>Daily stale lead reminder</strong> — if any of your leads haven't been updated in 3+ days</li>
                <li>📧 <strong>Weekly pipeline summary</strong> — every Monday with pending quotes and alerts (new)</li>
                <li>🔔 <strong>Custom item approved/rejected</strong> — in-app when admin reviews your item</li>
                <li>📧 <strong>Commission update</strong> — email when a payment is verified on your quote</li>
                <li>🔔 + 📧 <strong>Documentation flagged</strong> — if your quote is missing drawings/photos</li>
                <li>📧 <strong>Signed contract copy</strong> — emailed automatically when customer signs (as .html file)</li>
              </ul>
            </SubSection>
            <SubSection title="What Sales Reps Should NOT Do">
              <ul className="text-sm text-red-700 list-disc list-inside bg-red-50 p-3 rounded border border-red-200 space-y-1">
                <li>Do not mark a quote as Sold without both sales rep and customer signatures — the system will prevent this</li>
                <li>Do not skip uploading drawings/photos — commission will be blocked</li>
                <li>Do not leave leads in "New" status for more than 5 days (triggers sales manager alert)</li>
                <li>Do not leave leads untouched for 3+ days (triggers daily stale lead email)</li>
              </ul>
            </SubSection>
          </Section>
        )}

        {/* ─── SOP: SALES MANAGER ─── */}
        {canViewSection('sales_manager') && (
          <Section title="8. SOP: Sales Manager" id="role-salesmanager">
            <SubSection title="Purpose">
              <p className="text-sm text-slate-600">Monitors the sales team's performance, pipeline health, and lead follow-up discipline. Receives documentation and stale-approval alerts. View-only role — cannot edit records.</p>
            </SubSection>
            <SubSection title="Access">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li>Dashboard, Sales Manager dashboard, Reporting, Contractor Report, SOPs, My Profile</li>
                <li>Can view (but not edit) all leads and quotes</li>
                <li>Receives stale lead alerts, documentation flagged notifications, and stale approval alerts</li>
                <li><strong>Cannot access:</strong> Admin settings, Quote Builder, Material Orders, Scheduling</li>
              </ul>
            </SubSection>
            <SubSection title="Dashboard Metrics Available">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li><strong>Margin % per Sales Rep per Quote</strong> — profitability by rep</li>
                <li><strong>POS Sold vs ERP Sold</strong> — data consistency checks</li>
                <li><strong>Monthly Store Performance</strong> — track sales by store location</li>
                <li><strong>Pipeline overview</strong> — quotes by status across all reps</li>
              </ul>
            </SubSection>
            <SubSection title="Notifications Received">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li>📧 Stale "New" leads (5+ days) — daily email</li>
                <li>🔔 + 📧 Documentation flagged — in-app + Resend email</li>
                <li>🔔 + 📧 Custom line item pending &gt;48 hours — in-app + email (new, every 6 hours)</li>
              </ul>
            </SubSection>
          </Section>
        )}

        {/* ─── SOP: SCHEDULING ─── */}
        {canViewSection('scheduling') && (
          <Section title="9. SOP: Scheduling" id="role-scheduling">
            <SubSection title="Purpose">
              <p className="text-sm text-slate-600">Manages the post-sale operational workflow — assigning trades, setting start dates, coordinating contractors, and ensuring materials are ordered before project start.</p>
            </SubSection>
            <SubSection title="Access">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li>Dashboard, Operations, Scheduling Dashboard, Approvals, Contractor Report</li>
                <li>Material Orders (read), Materials Status, Sales Reps view, Customers (read), SOPs, My Profile</li>
                <li><strong>Cannot access:</strong> Finance, Admin settings, Reporting, Quote Builder, Leads</li>
              </ul>
            </SubSection>
            <SubSection title="Core Workflow">
              <div className="text-sm text-slate-600 space-y-1 bg-slate-50 p-3 rounded border">
                <p><strong>1.</strong> Receive in-app + email notification: "Quote #XXXX is Ready for Scheduling" (all materials complete)</p>
                <p><strong>2.</strong> Go to <strong>Scheduling Dashboard</strong> → find the quote → review scope of work</p>
                <p><strong>3.</strong> Assign contractors to each trade scope (Labour, Plumbing, Electrical, HVAC)</p>
                <p><strong>4.</strong> Set the trade start date → System sends in-app notifications to PO Orderer (order by date -2) and Admin (verify 2nd payment)</p>
                <p><strong>5.</strong> Monitor Trade Calendar View for upcoming work</p>
                <p><strong>6.</strong> Confirm materials received on-site via Materials Status page</p>
              </div>
            </SubSection>
            <SubSection title="Notifications Received">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li>🔔 + 📧 Quote ready for scheduling (all materials complete) — Resend email</li>
                <li>🔔 + 📧 Payment verified — in-app + Core.SendEmail</li>
              </ul>
            </SubSection>
          </Section>
        )}

        {/* ─── SOP: PO ORDERER ─── */}
        {canViewSection('po_orderer') && (
          <Section title="10. SOP: PO Orderer (Purchasing)" id="role-po-orderer">
            <SubSection title="Purpose">
              <p className="text-sm text-slate-600">Manages material procurement — creating purchase orders, tracking deliveries, managing vendor relationships, and ensuring materials arrive on-site before project start.</p>
            </SubSection>
            <SubSection title="Access">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li>Dashboard, Operations, Material Orders, Materials Status, Vendors, My Profile, SOPs</li>
                <li><strong>Cannot access:</strong> Finance, Admin, Leads, Quote Builder, Sales, Scheduling, Reporting</li>
              </ul>
            </SubSection>
            <SubSection title="Core Workflow">
              <div className="text-sm text-slate-600 space-y-1 bg-slate-50 p-3 rounded border">
                <p><strong>1.</strong> Receive in-app + email when a material is added/changed on a Sold quote</p>
                <p><strong>2.</strong> Receive in-app notification: "Materials Order Reminder" 2 days before project start</p>
                <p><strong>3.</strong> Go to <strong>Material Orders</strong> → find order or create new PO</p>
                <p><strong>4.</strong> Place order at Home Depot (Stock or Online)</p>
                <p><strong>5.</strong> For Online orders: enter ETA date → system checks ETA daily and alerts if overdue or within 48h</p>
                <p><strong>6.</strong> Confirm delivery by marking materials as "Received on site"</p>
                <p><strong>7.</strong> Update Material Order status to "Complete" when all items received</p>
              </div>
            </SubSection>
            <SubSection title="Notifications Received">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li>🔔 + 📧 Material added/updated on a Sold quote — in-app + Core.SendEmail</li>
                <li>🔔 + 📧 Materials order reminder (2 days before project start) — in-app + Core.SendEmail</li>
                <li>🔔 + 📧 Materials complete / Ready for Scheduling — in-app + Resend email</li>
                <li>🔔 Trade scheduled — order by date specified — in-app only</li>
                <li>🔔 Material ETA overdue or within 48 hours — in-app only (schedule unconfirmed)</li>
              </ul>
            </SubSection>
          </Section>
        )}

        {/* ─── SOP: FINANCE ─── */}
        {canViewSection('finance') && (
          <Section title="11. SOP: Finance" id="role-finance">
            <SubSection title="Purpose">
              <p className="text-sm text-slate-600">Tracks project revenue, verifies customer payments, ensures commission accuracy, and monitors outstanding balances across all sold projects.</p>
            </SubSection>
            <SubSection title="Access">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li>Dashboard, Finance Dashboard, Sales Manager Dashboard, Contractor Report, Reporting, My Profile, SOPs</li>
                <li><strong>Cannot access:</strong> Admin settings, Users, Leads, Quote Builder, Material Orders</li>
              </ul>
            </SubSection>
            <SubSection title="Core Workflow">
              <div className="text-sm text-slate-600 space-y-1 bg-slate-50 p-3 rounded border">
                <p><strong>1.</strong> Receive daily payment milestone alert email (admin also receives this)</p>
                <p><strong>2.</strong> When customer payment received: open Quote → Finance tab → enter amount + date → toggle <strong>Verified</strong></p>
                <p><strong>3.</strong> Commission auto-populates proportionally → sales rep receives email</p>
                <p><strong>4.</strong> Scheduling + PO Orderer + Admin notified to proceed</p>
                <p><strong>5.</strong> Receive weekly missing materials report (Mondays) — coordinate with sales reps</p>
              </div>
            </SubSection>
            <SubSection title="Notifications Received">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li>📧 Payment milestone alerts (Outlook) — schedule unconfirmed</li>
                <li>📧 Weekly missing materials report (Resend) — every Monday</li>
                <li>🔔 + 📧 Payment verified — in-app + Core.SendEmail</li>
                <li>🔔 + 📧 Documentation flagged — in-app + Resend email</li>
              </ul>
            </SubSection>
            <Alert type="warning">
              <strong>Known Bug:</strong> The "trade scheduled — verify 2nd payment" in-app notification only goes to admin role users, NOT finance role users. This is a bug in notifyTradeScheduled. Escalate to admin for fix.
            </Alert>
          </Section>
        )}

        {/* ─── SOP: CONTRACTOR ─── */}
        {canViewSection('contractor') && (
          <Section title="12. SOP: Contractor" id="role-contractor">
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
                <p><strong>3.</strong> Confirm materials received on site</p>
                <p><strong>4.</strong> Upload photos of completed work (Before/During/After)</p>
                <p><strong>5.</strong> Contact scheduling team for any issues (direct communication — not in-app)</p>
              </div>
            </SubSection>
            <Alert type="warning">
              Contractors receive no automated email or in-app notifications. Job assignment communication happens outside the platform. This is a planned improvement.
            </Alert>
          </Section>
        )}

        {/* ─── WORKFLOW DIAGRAMS ─── */}
        {isAdmin && (
          <Section title="13. Workflow Diagrams" id="workflow-diagrams">
            <SubSection title="A. Lead → Quote Workflow">
              <div className="font-mono text-xs bg-slate-900 text-green-400 p-4 rounded overflow-x-auto">
                <pre>{`EMAIL → Leads@tricoastrenos.com
    ↓ [Outlook Webhook → parseOutlookLeadEmail]
Lead Record Created (status: "New")
    ↓ [notifyNewLeadOrSoldQuote] → email to tricoastos@tricoastrenos.com
    ↓ [notifyNewLeadOrSoldQuote] → Teams notification ❌ BROKEN
    ↓
Sales Rep sets site_visit_date on Lead
    ↓ [Entity Automation: createQuoteFromLead]
Quote Created (status: "Pending") + Customer record created
    ↓ Lead.quote_created_from_site_visit = true (prevents duplicates)
    ↓ QuoteReport record created (site_visit_date, lead_id)`}</pre>
              </div>
            </SubSection>

            <SubSection title="B. Quote Build → Sale Workflow">
              <div className="font-mono text-xs bg-slate-900 text-green-400 p-4 rounded overflow-x-auto">
                <pre>{`Quote "Pending"
    ↓ Sales Rep adds service + material line items
    ↓ [If custom item created with Pending status]
        → [notifyAdminCustomLineItemPending] ⚠️ 38/45 failures
        → [onServiceLineItemChange] → in-app to admins/estimators ✅
        → [notifyCustomLineItemStaleApproval] every 6h if >48h pending ✅
    ↓ Admin approves/rejects in Approvals page
        → [onServiceLineItemChange] → in-app to sales rep ✅
    ↓
Sales Rep uploads Drawing or Photo attachment
    ↓ (if missing → documentation_status = "flagged")
        → [notifyDocumentationFlagged] → Resend email + in-app to rep, admin, sales mgr, finance ✅
    ↓
Sales Rep sends quote → status = "Sent"
    ↓ (quote sent via Outlook app-user connector)
    ↓
Sales rep and customer both sign contract
    ↓ Quote status can now be changed to "Sold" (requires both signatures)
    ↓ [Entity Automation: sendSignedContractNotification]
        → Contract emailed as .html to customer + sales rep via Outlook ✅
    ↓ [Entity Automation: notifyNewLeadOrSoldQuote]
        → Email to admin ✅
        → Teams notification ❌ BROKEN
    ↓
Sales Rep completes material list (name + SKU + unit price for ALL items)
    ↓ [Entity Automation: notifySchedulingIfMaterialsComplete]
Quote status → "Ready for Scheduling"
    ↓ scheduling + po_orderer + admin notified (in-app + Resend email) ✅`}</pre>
              </div>
            </SubSection>

            <SubSection title="C. Payment & Commission Workflow">
              <div className="font-mono text-xs bg-slate-900 text-green-400 p-4 rounded overflow-x-auto">
                <pre>{`Customer pays (40% signing / 40% job start / 20% completion)
    ↓ Admin/Finance enters amount + date → toggles payment_N_verified = true
    ↓ [Entity Automation: populateCommissionOnVerification]
        → Commission proportionally calculated + saved to QuoteReport ✅
        → Sales rep emailed plain-text commission update ✅
    ↓ [notifyPaymentVerification triggered separately]
        → scheduling, po_orderer, admin, finance notified (in-app + Core.SendEmail) ✅

[Daily — schedule unconfirmed] notifyPaymentMilestones
    ↓ Checks all Sold quotes for pending payment milestones post site-visit
    ↓ Flags overdue after 7 days
    ↓ Sends Outlook email to admin + finance ⚠️ NEEDS REVIEW (no scheduled automation found)`}</pre>
              </div>
            </SubSection>

            <SubSection title="D. Scheduling & Materials Workflow">
              <div className="font-mono text-xs bg-slate-900 text-green-400 p-4 rounded overflow-x-auto">
                <pre>{`Quote status = "Ready for Scheduling"
    ↓ Scheduling team assigns trade start dates via TradeScheduleDialog
    ↓ [notifyTradeScheduled called from frontend]
        → PO Orderer in-app: "Order materials by [start date - 2 days]" ✅
        → Admin in-app: "Verify 2nd payment for [trade]" ✅
        → Finance: ❌ BUG — financeUsers filter only checks role=admin

[Daily at 8 AM] materialOrderReminder
    ↓ Finds quotes with trade_start_date = today+2
    ↓ PO orderer + admin notified (in-app + Core.SendEmail) ✅ (0 runs yet)

[Daily — schedule unconfirmed] notifyMaterialETA
    ↓ Checks Online materials with ETA overdue or within 48h
    ↓ In-app notifications to po_orderer only ⚠️ NEEDS REVIEW`}</pre>
              </div>
            </SubSection>
          </Section>
        )}

        {/* ─── BROKEN FLAGS ─── */}
        {isAdmin && (
          <Section title="14. 🚨 Flags, Issues & Security Notes" id="broken-flags">
            <SubSection title="🔴 Critical Issues">
              <Table
                headers={['Issue', 'Impact', 'Fix']}
                rows={[
                  [
                    'notifyAdminCustomLineItemPending — 38/45 failures',
                    'Admins not reliably notified of pending custom items. Approval workflow depends on 6-hour backup alert.',
                    'Replace base44.integrations.Core.SendEmail with base44.asServiceRole.integrations.Core.SendEmail in the function.',
                  ],
                  [
                    'Teams notification in notifyNewLeadOrSoldQuote — broken endpoint',
                    'Admin Teams messages for sold quotes silently fail. POST to /chats/{user.id}/messages is invalid.',
                    'Use a valid Teams channel webhook or a proper chat ID obtained via GET /v1.0/me/chats.',
                  ],
                  [
                    'Finance users missing "trade scheduled — verify 2nd payment" notification',
                    'Finance role users never receive the 2nd payment reminder when a trade date is set. Only admin does.',
                    'In notifyTradeScheduled, change financeUsers filter to: u.role === "admin" || u.role === "finance".',
                  ],
                ]}
              />
            </SubSection>
            <SubSection title="⚠️ Medium Risk Issues">
              <Table
                headers={['Issue', 'Impact', 'Recommendation']}
                rows={[
                  ['notifyPaymentMilestones — no scheduled automation found', 'Payment milestone alerts may not be running automatically.', 'Confirm schedule exists elsewhere or create a daily scheduled automation.'],
                  ['notifyMaterialETA — no scheduled automation found', 'PO Orderers may miss ETA alerts.', 'Create a daily scheduled automation for notifyMaterialETA.'],
                  ['Signed contract sent as .html, not PDF', 'Customers receive an HTML file. Poor rendering in many email clients and easily editable.', 'Use DOCRAPTOR_API_KEY (already set) to convert HTML → PDF in sendSignedContractNotification.'],
                  ['trade_start_dates format inconsistency', 'notifyTradeScheduled may write a plain string, but materialOrderReminder handles both string and {date:} object formats.', 'Standardize trade_start_dates to always store as plain ISO date string.'],
                  ['No "estimator" role in navigation but referenced in 3 functions', 'Users with role=estimator would have no accessible nav pages.', 'Either remove estimator references (treat as admin) or add estimator to nav filtering.'],
                  ['notifyPOOrderers — email edge case', 'If emailTo[0] is undefined (no PO orderers), SendEmail call fails.', 'Add guard: if (emailTo.length === 0) return early before SendEmail calls.'],
                  ['Base44 Core.SendEmail deliverability', 'Emails from stale lead reminders, PO alerts, commission updates may land in spam.', 'Set up a custom email domain in Base44 dashboard settings.'],
                  ['No notifications for contractor role', 'Contractors are not notified when assigned to a job.', 'Add in-app + email notifications when assigned_contractor_name changes on a ScopeLineItem.'],
                  ['Lead status not synced when Quote is Sold', 'The linked Lead status stays as its last value when a Quote becomes Sold.', 'Add entity automation on Quote update (status=Sold) to update linked Lead.status = "Sold".'],
                ]}
              />
            </SubSection>
            <SubSection title="🔒 Security Notes">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-2">
                <li><strong>Public Sign Contract page (/sign-contract/:id):</strong> Accessible without authentication — intentional for customer signing. Quote IDs are UUIDs so not easily guessable. ✅</li>
                <li><strong>Sales reps see all customers/quotes in Global Search</strong> — Global Search fetches all customers and quotes, not just the rep's own. Consider filtering by role.</li>
                <li><strong>Contractor role is correctly restricted</strong> — Only /contractor-dashboard and /profile accessible. ✅</li>
                <li><strong>Backend functions use base44.auth.me()</strong> — Most user-facing functions are properly authenticated. ✅</li>
                <li><strong>SharePoint credentials</strong> — Shared connector (builder's account). All users who trigger SharePoint functions share the builder's SharePoint access.</li>
              </ul>
            </SubSection>
          </Section>
        )}

        {/* ─── ONBOARDING ─── */}
        {isAdmin && (
          <Section title="15. Onboarding & Training Guide" id="onboarding">
            <SubSection title="New Sales Rep Onboarding">
              <div className="text-sm text-slate-600 space-y-2 bg-slate-50 p-3 rounded border">
                <p><strong>Step 1:</strong> Admin invites user via Admin → Users → Invite with role = "user"</p>
                <p><strong>Step 2:</strong> User signs in for the first time → system calls <code>recordFirstSignIn</code> to log the date</p>
                <p><strong>Step 3:</strong> Joyride onboarding tour auto-launches (sales rep role only) — covers dashboard, create quote button, and quote builder sections</p>
                <p><strong>Step 4:</strong> Rep can restart tour at any time from the Dashboard via "Start Tour" button</p>
                <p><strong>Step 5:</strong> Rep should connect their Outlook account via My Profile → Outlook integration (required to send quote emails and scope PDFs)</p>
                <p><strong>Step 6:</strong> Direct rep to the SOPs section (navigation → SOPs) for their role-specific guide</p>
              </div>
            </SubSection>
            <SubSection title="New Admin Onboarding">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li>Review all sections of this documentation (you have full access)</li>
                <li>Set up CommissionSlabs in Settings for accurate commission calculation</li>
                <li>Configure StoreCatalog for correct store/district assignments on leads</li>
                <li>Verify RESEND_API_KEY, DOCRAPTOR_API_KEY are set in environment variables</li>
                <li>Confirm Outlook, Teams, and SharePoint connectors are authorized</li>
                <li>Check Automation Inventory section — note the two "Needs Review" scheduled functions</li>
              </ul>
            </SubSection>
          </Section>
        )}

        {/* ─── TROUBLESHOOTING ─── */}
        {isAdmin && (
          <Section title="16. Troubleshooting Guide" id="troubleshooting">
            <Table
              headers={['Problem', 'Likely Cause', 'Resolution']}
              rows={[
                ['Admin not receiving custom line item approval notification', 'notifyAdminCustomLineItemPending fails ~84% of the time (38/45)', 'Check the Approvals page directly. Wait up to 6 hours for the stale approval backup alert. Long-term: fix the function (see Flags section).'],
                ['Sales rep not receiving quote emails', 'Outlook Sales Rep Connector not connected for that rep', 'Rep must go to My Profile and connect their Outlook account.'],
                ['Contract email not received by customer', 'Customer email may be wrong, or Outlook connector token expired', 'Check Email Logs page. Re-authorize the shared Outlook connector if token expired.'],
                ['Quote stuck in "Sold" — not moving to "Ready for Scheduling"', 'Material list incomplete — all items need name, SKU, and unit_price > 0', 'Open the quote materials section. Fill all missing fields. System will auto-upgrade status when complete.'],
                ['Commission not auto-populated after payment verification', 'payment_N_verified field not toggled (just entering date is not enough)', 'Ensure the Verified toggle is switched ON, not just the date entered.'],
                ['Teams notification not working for sold quotes', 'Known broken endpoint in notifyNewLeadOrSoldQuote', 'Admin receives email notification as backup. Teams fix requires code update.'],
                ['Stale lead emails not arriving', 'Sales rep email may be wrong, or Core.SendEmail going to spam', 'Check email address in the User record. Check spam folder. Consider custom domain setup.'],
                ['Documentation flagged incorrectly', 'No drawing/photo attachment on quote', 'Upload at least one attachment in the Quote Builder Attachments section. Admin can override via commission_override_by_finance toggle.'],
                ['Finance user not receiving trade-scheduled notification', 'Known bug — notifyTradeScheduled only notifies admin role, not finance role', 'Finance users should check in with admin for scheduling updates until bug is fixed.'],
              ]}
            />
          </Section>
        )}

        {/* ─── TESTING CHECKLIST ─── */}
        {isAdmin && (
          <Section title="17. Testing Checklist" id="testing-checklist">
            <SubSection title="After Any System Update — Verify These:">
              <div className="space-y-2">
                {[
                  'Lead email parsing: Send a test email to Leads@tricoastrenos.com — confirm Lead record is created',
                  'Quote auto-creation: Set a site_visit_date on a Lead — confirm Quote + Customer record created',
                  'Custom line item notification: Create a custom service line item with status=Pending — check admin receives in-app notification within minutes',
                  'Documentation flagging: Save a Sold quote with no attachments — confirm documentation_status = "flagged" and notifications sent',
                  'Contract signing: Complete a contract signing flow — confirm both customer and rep receive HTML email with attachment',
                  'Payment verification: Toggle payment_1_verified = true — confirm commission auto-populated + sales rep email sent',
                  'Materials complete: Fill all material fields on a Sold quote — confirm quote upgrades to "Ready for Scheduling"',
                  'Trade scheduling: Set a trade start date — confirm PO orderer and admin receive in-app notifications',
                  'Stale lead reminder: Manually trigger staleLadReminder function — confirm email sent to rep with stale leads',
                  'Daily summary: Manually trigger dailySummaryEmail — confirm admin receives Resend email with KPI strip',
                  'Stale approval alert: Manually trigger notifyCustomLineItemStaleApproval — confirm notifications to admin/sales_manager',
                  'Outlook connector health: Verify shared Outlook connector token is not expired (re-authorize if needed)',
                  'Resend deliverability: Check that notifications@tricoastrenovations.ca domain is verified in Resend dashboard',
                ].map((item, i) => (
                  <label key={i} className="flex items-start gap-2 p-2 rounded hover:bg-slate-50 cursor-pointer">
                    <input type="checkbox" className="mt-0.5 rounded" />
                    <span className="text-sm text-slate-700">{item}</span>
                  </label>
                ))}
              </div>
            </SubSection>
          </Section>
        )}

        {/* Footer */}
        <div className="border-t border-slate-200 pt-6 mt-8 text-xs text-slate-400 text-center">
          <p>Tri Coast OS — Internal Operations Documentation · Version 3.0 · Re-audited June 12, 2026</p>
          <p className="mt-1">8 roles · 16+ automations · 55+ backend functions · 25+ database entities · 3 OAuth connectors · 2 email providers</p>
        </div>

      </main>
    </div>
  );
}