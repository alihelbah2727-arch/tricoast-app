import React, { useState } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import SoftwareUpdatePanel from '@/components/settings/SoftwareUpdatePanel';
import TemplateLibrary from '@/components/settings/TemplateLibrary';
import UpdateHistoryDashboard from '@/components/settings/UpdateHistoryDashboard';
import { SOPChecklist, SOPWorkflowDiagram, SOPVideoTutorial, SOPDownloadableTemplate, SOPAlert, SOPQuickReference } from '@/components/sop/SOPComponents';
import SOPv6Changelog from '@/components/sop/SOPv6Changelog';
import { SOPModuleQuoteBuilder, SOPModuleScheduling, SOPModulePurchasing, SOPModuleVOC, SOPModuleAI, SOPModuleHR, SOPModuleFinanceHub, SOPProjectManager } from '@/components/sop/SOPModules';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

const Section = ({ title, children, id }) => (
  <div id={id} className="mb-10 sop-section">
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
  { id: 'changelog', label: '🆕 v8.0 Change Log' },
  { id: 'exec-summary', label: 'Executive Summary' },
  { id: 'roles-overview', label: 'Roles & Permissions Matrix' },
  { id: 'automations-inventory', label: 'Automation Inventory (Live)' },
  { id: 'notifications-matrix', label: 'Notifications Matrix' },
  { id: 'email-channels', label: 'Email Channels & Integrations' },
  { id: 'role-admin', label: 'SOP: Admin' },
  { id: 'role-salesrep', label: 'SOP: Consultant' },
  { id: 'role-salesmanager', label: 'SOP: Sales Manager' },
  { id: 'role-scheduling', label: 'SOP: Scheduling' },
  { id: 'role-po-orderer', label: 'SOP: PO Orderer / Purchasing' },
  { id: 'role-finance', label: 'SOP: Finance' },
  { id: 'role-contractor', label: 'SOP: Contractor' },
  { id: 'role-data-admin', label: 'SOP: Data Admin' },
  { id: 'role-pm', label: 'SOP: Project Manager' },
  { id: 'module-quotes', label: 'Module: Quote Builder' },
  { id: 'module-scheduling', label: 'Module: Scheduling' },
  { id: 'module-purchasing', label: 'Module: Purchasing' },
  { id: 'module-voc', label: 'Module: VOC Reviews' },
  { id: 'module-ai', label: 'Module: AI Features' },
  { id: 'module-hr', label: 'Module: HR & Compliance' },
  { id: 'module-finance', label: 'Module: Finance Hub' },
  { id: 'workflow-diagrams', label: 'Workflow Diagrams' },
  { id: 'broken-flags', label: '🚨 Flags & Issues' },
  { id: 'onboarding', label: 'Onboarding & Training' },
  { id: 'troubleshooting', label: 'Troubleshooting Guide' },
  { id: 'testing-checklist', label: 'Testing Checklist' },
  { id: 'undocumented-flags', label: '🔍 Undocumented Features' },
];

export default function SystemDocumentation() {
  const { user } = useAuth();
  const userRole = user?.role || 'user';
  const isAdmin = userRole === 'admin';
  const [activeSection, setActiveSection] = useState(isAdmin ? 'changelog' : userRole === 'data_admin' ? 'role-data-admin' : 'role-salesrep');
  const [updatesTab, setUpdatesTab] = useState('send');

  const scrollTo = (id) => {
    setActiveSection(id);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const canViewSection = (sectionRole) => {
    if (userRole === 'admin') return true;
    return userRole === sectionRole;
  };

  const adminOnlyIds = ['changelog', 'exec-summary', 'roles-overview', 'automations-inventory', 'notifications-matrix', 'email-channels', 'workflow-diagrams', 'broken-flags', 'onboarding', 'troubleshooting', 'testing-checklist'];

  const adminOnlyModuleIds = ['module-quotes', 'module-voc', 'module-ai', 'module-hr', 'undocumented-flags'];

  const visibleTOC = TOC_ITEMS.filter(item => {
    if (adminOnlyIds.includes(item.id)) return isAdmin;
    if (adminOnlyModuleIds.includes(item.id)) return isAdmin;
    if (item.id === 'role-admin') return canViewSection('admin');
    if (item.id === 'role-salesrep') return canViewSection('user');
    if (item.id === 'role-salesmanager') return canViewSection('sales_manager');
    if (item.id === 'role-scheduling') return canViewSection('scheduling');
    if (item.id === 'role-po-orderer') return canViewSection('po_orderer');
    if (item.id === 'role-finance') return canViewSection('finance');
    if (item.id === 'role-contractor') return canViewSection('contractor');
    if (item.id === 'role-data-admin') return canViewSection('data_admin');
    if (item.id === 'role-pm') return isAdmin || userRole === 'scheduling';
    if (item.id === 'module-scheduling') return isAdmin || userRole === 'scheduling';
    if (item.id === 'module-purchasing') return isAdmin || userRole === 'po_orderer';
    if (item.id === 'module-finance') return isAdmin || userRole === 'finance';
    return false;
  });

  return (
    <div className="flex gap-0 min-h-screen -m-4 sm:-m-6 lg:-m-8">
      {/* Sidebar TOC */}
      <aside className="hidden lg:block w-64 shrink-0 bg-slate-800 text-white sticky top-14 h-[calc(100vh-3.5rem)] overflow-y-auto">
        <div className="p-4 border-b border-slate-700">
          <p className="text-xs font-bold uppercase text-orange-400 tracking-widest">Documentation</p>
          <p className="text-sm font-semibold mt-1">Tri Coast OS</p>
          <p className="text-xs text-slate-400 mt-0.5">Version 9.0 · October 16, 2026</p>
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

        {/* ─── PRINT-ONLY TABLE OF CONTENTS ─── */}
        <div className="hidden print:block mb-8 pb-6 border-b-2 border-slate-800">
          <h2 className="text-lg font-bold text-slate-900 mb-1">Tri Coast OS — Standard Operating Procedures</h2>
          <p className="text-xs text-slate-500 mb-4">Internal Operations Manual · Version 9.0 · October 16, 2026</p>
          <h3 className="text-sm font-bold text-slate-800 uppercase tracking-widest mb-3 border-b border-slate-300 pb-1">Table of Contents</h3>
          <div className="columns-2 gap-8 text-xs text-slate-700">
            {visibleTOC.map((item, i) => (
              <div key={item.id} className="flex items-baseline gap-1 py-0.5">
                <span className="text-slate-400 shrink-0 mr-1">{i + 1}.</span>
                <span className="font-medium">{item.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Header */}
        <div className="mb-8 pb-6 border-b border-slate-200">
          <div className="flex items-center justify-between gap-3 mb-2">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-orange-500 flex items-center justify-center text-white font-bold text-lg">TC</div>
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Tri Coast OS — System Documentation</h1>
                <p className="text-sm text-slate-500">Internal Operations Manual · Version 9.0 · Updated October 16, 2026</p>
              </div>
            </div>
            <Button variant="outline" onClick={() => window.print()} className="print-hide gap-2 shrink-0">
              <Printer className="w-4 h-4" />
              Print
            </Button>
          </div>
        </div>

        {/* ─── SOFTWARE UPDATES SECTION ─── */}
        {isAdmin && (
          <div className="print-admin-only">
          <Section title="📢 Software Updates" id="software-updates">
            <Tabs value={updatesTab} onValueChange={setUpdatesTab} className="w-full">
              <TabsList className="grid w-full grid-cols-3 mb-4">
                <TabsTrigger value="send">Send Update</TabsTrigger>
                <TabsTrigger value="history">Update History</TabsTrigger>
                <TabsTrigger value="templates">Template Library</TabsTrigger>
              </TabsList>
              
              <TabsContent value="send" className="mt-0">
                <SoftwareUpdatePanel />
              </TabsContent>
              
              <TabsContent value="history" className="mt-0">
                <UpdateHistoryDashboard />
              </TabsContent>
              
              <TabsContent value="templates" className="mt-0">
                <TemplateLibrary />
              </TabsContent>
            </Tabs>
          </Section>
          </div>
        )}

        {/* ─── CHANGE LOG ─── */}
        {isAdmin && (
          <Section title="🆕 Version 9.0 — Change Log & Audit Summary" id="changelog">
            <SOPv6Changelog />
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
                ['user', 'Consultant', 'Dashboard, Sales, Leads (own), Customers (own), Quote Builder (own), Escalations, Warranties, Template Library, Support, My Profile, SOPs', 'Finance, Admin, Users, Approvals, Operations, Reporting, Scheduling, Material Orders', 'Default role. Filtered to own leads/quotes by assignment. Previously labelled "Sales Rep".'],
                ['sales_manager', 'Sales Manager', 'Dashboard, Sales Manager, Reporting, Finance (read via nav), Contractor Report, SOPs, My Profile', 'Admin, Users, Settings, Quote Builder, Leads (edit), Material Orders', 'View-only oversight role. Receives stale lead alerts.'],
                ['scheduling', 'Scheduling', 'Dashboard, Operations, Scheduling, Approvals, Contractor Report, Sales Reps, Material Orders (read), Customers (read), Materials Status, My Profile, SOPs', 'Finance, Admin, Reporting, Quote Builder, Leads', 'Ops role. Assigns contractors and trade start dates.'],
                ['po_orderer', 'PO Orderer', 'Dashboard, Operations, Material Orders, Materials Status, Vendors, My Profile, SOPs', 'Finance, Admin, Leads, Quote Builder, Scheduling, Sales pages, Reporting', 'Purchasing role. Manages material procurement.'],
                ['finance', 'Finance', 'Dashboard, Finance, Sales Manager, Contractor Report, Reporting, My Profile, SOPs', 'Admin, Users, Leads, Quote Builder, Material Orders', 'Financial oversight. Verifies payments, tracks commissions.'],
                ['contractor', 'Contractor', 'Contractor Dashboard (My Work), My Profile, SOPs', 'All other pages', 'Most restricted. External subcontractors only.'],
                ['project_manager', 'Project Manager', 'Dashboard, Operations, Scheduling, Materials Status, Customers (read), My Profile, SOPs', 'Finance, Admin, Quote Builder, Leads, Reporting', 'On-site oversight role. Manages PM checklist, coordinates with scheduling and contractors. VOC review requests routed through this role.'],
                ['data_admin', 'Data Admin', 'Dashboard, Leads, Customers, Vendors, HR Portal, Lead Automation, Messages, My Profile, SOPs', 'Finance, Admin, Quote Builder, Scheduling, Reporting, Material Orders', 'Read-only data management role. Can view leads/customers/vendor data but not financial or operational records.'],
                ['contract_admin', 'Contract Admin', 'Dashboard, Finance Hub (limited tabs: Overview, Payments Summary, Contracts, Compliance, Credits, Quotes), Operations, Subcontractors, Vendors, Signed Contracts, Reporting, Messages, My Profile, SOPs', 'Admin settings, Users, Leads, Quote Builder, Scheduling, Sales pages', 'Contract administration role. Reviews signed contracts, can manually mark unsigned sold jobs as signed (audit logged), manages credits and compliance. Shares Finance nav access with restricted tab set.'],
                ['senior_project_manager', 'Senior Project Manager', 'Dashboard, Project Manager, Master Calendar, Messages, My Profile, SOPs', 'All other pages', 'Senior on-site oversight. Same nav access as Project Manager. Assigned via senior_project_manager_name/email on Quote. VOC review requests may route through this role.'],
                ]}
            />
            <Alert type="info">
              <strong>🆕 Messages (v8.0):</strong> A unified <code>/messages</code> page is now available to <strong>all roles</strong>. It consolidates @mentions, discussion comments, and inbound customer replies (captured via Resend Inbound) into a single threaded inbox. The sidebar shows an unread badge driven by Notification records of type <code>mention</code> / <code>comment</code>.
            </Alert>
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
          <Section title="3. Automation Inventory (Live — Audited October 2026)" id="automations-inventory">
            <Alert type="info">All data sourced from live automation configs. Run counts reflect actual execution history. v9.0 additions marked 🆕.</Alert>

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
                  ['Notify on Documentation Flagged', 'Quote', 'documentation_status changes AND becomes "flagged"', 'notifyDocumentationFlagged', '8/8 ✅', 'Fully working. Resend email goes to the sales rep only; admins, sales managers and finance receive the in-app notification (no email).'],
                  ['Notify Admin Custom Line Item Pending', 'ServiceLineItem', 'is_custom = true AND approval_status = "Pending" (on create)', 'notifyAdminCustomLineItemPending', '✅ Fixed', '✅ FIXED (July 21, 2026). Switched to base44.asServiceRole.integrations.Core.SendEmail — no longer fails when no user token available.'],
                  ['Auto-Progress Lead on Interaction 🆕', 'LeadActivity', 'LeadActivity created with type = phone_call, email, or follow_up AND linked Lead.status = "New"', 'autoProgressLead', 'Active', 'New in v7.0. Automatically updates Lead status from "New" to "In Progress" on first logged interaction. Prevents leads from sitting in "New" after contact is made.'],
                  ['Auto-populate Commission on Payment Verification', 'QuoteReport', 'payment_1_verified OR payment_2_verified OR payment_3_verified field changes (OR logic)', 'populateCommissionOnVerification', '1/1 ✅', 'Working. Calculates proportional commission splits. Sends plain-text email to sales rep. Does NOT trigger notifyPaymentVerification automatically.'],
                  ['Notify on Service Line Item Change', 'ServiceLineItem', 'create or update on custom items (is_custom=true)', 'onServiceLineItemChange', 'Active', 'Working. Notifies admins/estimators on Pending; notifies sales rep when Approved/Rejected. Separate from notifyAdminCustomLineItemPending.'],
                  ['Notify New Lead / Sold Quote', 'Lead (create) / Quote (update)', 'Lead created OR Quote status = Sold/Sold Paid in Full', 'notifyNewLeadOrSoldQuote', 'Active', '⚠️ Partially working. Email to tricoastos@tricoastrenos.com works. Teams notification uses invalid endpoint (/chats/{user.id}/messages — not a valid personal chat API). Teams alerts silently fail.'],
                  ['Notify PO Orderers on Material Changes', 'MaterialLineItem', 'create or update on material line items of Sold quotes', 'notifyPOOrderers', 'Active', 'Working. Only notifies po_orderer users (not admin). Sends in-app + email. Minor edge case: if no PO orderers, function may error.'],
                  ['Notify Scheduling If Materials Complete', 'MaterialLineItem', 'create or update — checks all materials have name + SKU + unit_price > 0', 'notifySchedulingIfMaterialsComplete', 'Active', 'Working. Auto-upgrades quote to "Ready for Scheduling" + sets scheduling_notified=true. Uses Resend for email. Notifies scheduling, po_orderer, admin.'],
                  ['Flag Scheduling on After-Sold Notes Change 🆕', 'Quote', 'after_sold_notes updated on a Sold job → sets scope_change_for_scheduling=true', 'flagSchedulingScopeChange', 'Active', 'v8.0. Snapshots the note + author + timestamp so scheduling knows the scope changed post-sale.'],
                  ['Regenerate Rough Materials on Scope Change 🆕', 'Quote', 'scope_change_for_scheduling becomes true', 'generateRoughMaterialDelta', 'Active', 'v8.0. Produces a delta RoughMaterialList (only added materials) appended to the job\'s MaterialOrder.'],
                  ['Generate Rough Materials on P1 Verified 🆕', 'QuoteReport', 'payment_1_verified → true', 'generateRoughMaterialsOnP1', 'Active', 'v8.0. Auto-generates the baseline rough material list once the deposit is verified — no manual PM trigger needed.'],
                  ['Notify PM — Rough Materials Ready 🆕', 'RoughMaterialList', 'RoughMaterialList approved/finalized', 'notifyPmRoughMaterialsReady', 'Active', 'v8.0. Decoupled from the advisor — fires when the list is ready for PM review.'],
                  ['Sync Customer Name to Quotes 🆕', 'Customer', 'Customer name updated', 'syncCustomerNameToQuotes', 'Active', 'v8.0. Keeps quote.customer_name in sync when a Customer record is edited.'],
                  ['Service Line Item Change Audit 🆕', 'ServiceLineItem', 'create or update', 'onServiceLineItemChange + logQuoteActivity', 'Active', 'v8.0. Logs every scope change to QuoteActivityLog and ScopeAuditLog.'],
                  ['Notify Site Visit Date to Consultant 🆕', 'Lead', 'site_visit_date set → createQuoteFromLead', 'notifySiteVisit', 'Active', 'v8.0. Confirms the site visit date with the assigned consultant.'],
                  ['Auto-Enqueue New Lead for AI Call 🆕', 'Lead', 'Lead created with phone + consent + eligible store/lead type', 'enqueueLeadForAICall', 'Active', 'v9.0. Eligible new leads are auto-enqueued in the AI Call Queue for outbound qualification.'],
                  ['Sync Lead Status on Quote Sold 🆕', 'Quote', 'Quote status → Sold/Sold Paid in Full', 'syncLeadStatusOnQuoteSold', 'Active', 'v9.0. Updates linked Lead status to "Sold" when the quote is sold. Resolves carried-forward open issue.'],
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
                  ['Daily Material ETA Notifications 🆕', 'Daily', 'notifyMaterialETA', 'po_orderer + scheduling', 'Active', 'In-app + Email (Resend)', 'v8.0. Alerts on Online materials with ETA overdue or within 48h.'],
                  ['Notify Scheduling — ETA Date Changed 🆕', 'On change', 'notifyETAChange', 'scheduling', 'Active', 'In-app + Email', 'v8.0. Fires when an existing ETA date is changed on a MaterialLineItem.'],
                  ['Daily Operations Summary Email 🆕', 'Daily', 'dailySummaryEmail', 'Admin', 'Active', 'Resend', 'v8.0. Pending approvals + overdue payment milestones. Admin only.'],
                  ['Weekly Delivery & Start Date Reminder 🆕', 'Weekly', 'weeklyDeliveryStartReminder', 'po_orderer', 'Active', 'In-app + Email', 'v8.0. Reminds purchasing of upcoming customer delivery / job start dates.'],
                  ['Revert Leave Coverage (Daily) 🆕', 'Daily', 'revertLeaveCoverage', 'Affected reps', 'Active', 'In-app', 'v8.0. Auto-restores rep capacity after a TimeOffRecord ends.'],
                  ['Duplicate Leads Alert (Daily) 🆕', 'Daily', 'notifyDataAdminDuplicates', 'data_admin + admin', 'Active', 'In-app + Email', 'v8.0. Flags near-identical leads for review.'],
                  ['Lead Assignment Nudge (Daily) 🆕', 'Daily', 'notifyLeadNudge', 'Unassigned lead owners', 'Active', 'In-app + Email', 'v8.0. Nudges when leads sit unassigned.'],
                  ['Daily Credential Expiry Check 🆕', 'Daily', 'checkCredentialExpiry', 'Admin + HR', 'Active', 'In-app + Email', 'v8.0. Flags WSIB / liability / license / HD badge expiries within 30 days.'],
                  ['Daily Home Depot Badge Expiry Alerts 🆕', 'Daily', 'notifyBadgeExpiry', 'Admin + HR', 'Active', 'In-app + Email', 'v8.0. Per-installer HD badge expiry warnings.'],
                  ['Weekly Unaccepted Job Alert 🆕', 'Weekly', 'notifyUnacceptedJobs', 'Scheduling + Admin', 'Active', 'In-app + Email', 'v8.0. Lists sold jobs where the contractor has not accepted the assignment.'],
                  ['QuickBooks Invoice Sync 🆕', 'Scheduled polling', '(QuickBooks shared connector)', 'Finance', 'Active', 'QuickBooks API', 'v8.0. Syncs sold quotes to QuickBooks invoices on a recurring poll. Connector-backed.'],
                  ['AI Call Queue Processor 🆕', 'Scheduled (frequent)', 'processAICallQueue', 'Consultant (via assignment)', 'Active', 'In-app + Vapi', 'v9.0. Picks eligible queued leads, starts Vapi qualification calls, respects calling hours/days and retry spacing.'],
                  ['Revert Leave Coverage (Daily) 🆕', 'Daily', 'revertLeaveCoverage', 'Affected reps', 'Active', 'In-app', 'v9.0. Auto-restores rep capacity + store rep pool after a TimeOffRecord ends.'],
                  ['Daily Home Depot Badge Expiry Alerts 🆕', 'Daily', 'notifyBadgeExpiry', 'Admin + HR', 'Active', 'In-app + Email', 'v9.0. Per-installer HD badge expiry warnings.'],
                  ['Weekly Unaccepted Job Alert 🆕', 'Weekly', 'notifyUnacceptedJobs', 'Scheduling + Admin', 'Active', 'In-app + Email', 'v9.0. Lists sold jobs where the contractor has not accepted the assignment.'],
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
                ['Admin', 'Documentation flagged', 'In-app only', 'Quote documentation_status → flagged', '✅ No email to admin'],
                ['Admin', 'Custom line item pending', 'In-app + Email (Core)', 'Custom ServiceLineItem created Pending', '✅ Fixed (asServiceRole)'],
                ['Admin', 'Custom line item pending {'>'}48h', 'In-app + Email (Core)', 'Every 6 hours', '🆕 ✅'],
                ['Admin', 'Materials ready for scheduling', 'In-app + Email (Resend)', 'All materials complete on Sold quote', '✅'],
                ['Admin', 'Materials order reminder', 'In-app + Email (Core)', 'Trade start date 2 days away', '✅ (0 runs yet)'],
                ['Admin', 'Weekly missing materials report', 'Email (Resend)', 'Every Monday', '✅'],
                ['Admin', 'Trade scheduled — materials reminder', 'In-app only', 'Admin sets trade start date', '✅ (in-app only)'],
                ['Admin', 'Trade scheduled — verify 2nd payment', 'In-app only', 'Admin sets trade start date', '✅'],

                ['Sales Rep', 'Documentation flagged', 'In-app + Email (Resend)', 'Quote documentation_status → flagged', '✅'],
                ['Sales Rep', 'Custom item approved/rejected', 'In-app', 'Admin changes approval_status', '✅'],
                ['Sales Rep', 'Stale lead reminder (3+ days)', 'Email (Core)', 'Daily cron', '✅'],
                ['Sales Rep', 'Signed contract copy', 'Email (Outlook) with .html attachment', 'Customer signs contract', '✅ (HTML not PDF)'],
                ['Sales Rep', 'Weekly pending quote summary', 'Email (Core)', 'Every Monday 9 AM UTC', '🆕 ✅ (0 runs yet)'],
                ['Sales Manager', 'Stale "New" leads (5+ days)', 'Email (Core)', 'Daily 8 AM', '✅'],
                ['Sales Manager', 'Documentation flagged', 'In-app only', 'Quote documentation_status → flagged', '✅ No email to sales manager'],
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
                ['Finance', 'Documentation flagged', 'In-app only', 'Quote documentation_status → flagged', '✅ No email to finance'],
                ['Finance', 'Trade scheduled — verify 2nd payment', 'In-app only', 'Admin sets trade start date', '❌ Bug: financeUsers filter only grabs admin role'],
                ['Finance', 'Weekly missing materials report', 'Email (Resend)', 'Every Monday', '✅'],
                ['Contractor', 'New job assignment (trade assigned + start date set)', 'Email (Resend)', 'Scheduling sets a trade start date with contractor assigned', '✅ notifyContractorJobAssigned'],
                ['Project Manager', 'Assigned to a sold quote', 'In-app + Email', 'Scheduling assigns PM via TradeScheduleDialog', '🆕 ✅ notifyProjectManagerAssigned'],
                ['Project Manager', 'Rough materials list ready for review', 'In-app + Email', 'Rough Materials Advisor completes generation', '🆕 ✅ notifyPmRoughMaterialsReady'],
                ['Scheduling / PM', 'Scope change flagged (Sold job, after-sold notes updated)', 'In-app', 'Sold job after_sold_notes updated → scope_change_for_scheduling = true', '🆕 ✅ flagSchedulingScopeChange'],
                ['Scheduling', 'Material ETA date changed', 'In-app + Email', 'MaterialLineItem eta changed from existing value', '🆕 ✅ notifyETAChange'],
                ['Scheduling', 'Daily material ETA notifications (overdue / within 48h)', 'In-app + Email (Resend)', 'Daily scheduled', '🆕 ✅ notifyMaterialETA'],
                ['Scheduling', 'Upcoming task due-date reminder', 'In-app + Email', 'Daily — ScheduleTask end_date approaching', '🆕 ✅ notifyUpcomingTaskDue'],
                ['Scheduling', 'Unsent trade scopes alert', 'In-app + Email', 'Weekly — Sold quotes with un-sent scope PDFs', '🆕 ✅ alertUnsentTradeScopes'],
                ['Consultant', 'Inbound customer reply (email thread)', 'In-app (Messages)', 'Customer replies to a quote/scope/PO email (Resend Inbound)', '🆕 ✅ inboundEmail → Notification'],
                ['Consultant', 'Site visit date confirmed / auto-quote created', 'In-app + Email', 'Lead site_visit_date set → createQuoteFromLead', '🆕 ✅ notifySiteVisit'],
                ['Consultant', 'Quote follow-up reminder (Sent 3+ days)', 'In-app + Email', 'Scheduled', '🆕 ✅ sendQuoteFollowUp'],
                ['Consultant', 'Customer delivery date set (unlocks job start)', 'In-app + Email', 'QuoteReport customer_delivery_date set', '🆕 ✅ notifyCustomerDeliveryDate'],
                ['Consultant', 'AI call requires attention (qualification outcome)', 'In-app (Notification type: ai_call)', 'AI qualification call completes with actionable outcome', '🆕 ✅ processLeadCallOutcome'],
                ['Consultant', 'New lead auto-enqueued for AI call', 'In-app', 'Lead created with phone + consent + eligible store/type', '🆕 ✅ enqueueLeadForAICall'],
                ['Finance / Admin / Contract Admin', 'Manual sign override audit log', 'In-app', 'Unsigned sold job marked signed in Signed Contracts page', '🆕 ✅ SignedContractUploadLog'],
                ['Finance', 'QuickBooks invoice sync status', 'In-app', 'Scheduled polling — sold quotes → QuickBooks invoices', '🆕 ✅ (QuickBooks shared connector)'],
                ['All Roles', 'Software update / What\'s New announcement', 'In-app (popover)', 'Admin publishes a WhatsNewFeature (role-filtered)', '🆕 ✅ sendSoftwareUpdate'],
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
            <SOPQuickReference items={[
              { icon: 'clock', label: 'Daily Time Commitment', value: '2-3 hours' },
              { icon: 'email', label: 'Key Email', value: 'tricoastos@tricoastrenos.com' },
              { icon: 'user', label: 'Reports To', value: 'Business Owner' },
              { icon: 'calendar', label: 'Peak Hours', value: '8-10 AM (review daily summaries)' },
            ]} />

            <div className="grid md:grid-cols-2 gap-4 mb-6">
              <div>
                <h3 className="text-lg font-semibold text-slate-800 mb-3">Role Overview</h3>
                <p className="text-sm text-slate-600 mb-4">
                  System administrator with unrestricted access. Responsible for financial oversight, user management, payment verification, quote approvals, and system configuration.
                </p>
                <SOPAlert type="info" title="Access Level">
                  Full system access to all pages, entities, and backend functions. Can view and edit all records regardless of assignment.
                </SOPAlert>
              </div>
              <div>
                <h3 className="text-lg font-semibold text-slate-800 mb-3">Daily Priorities</h3>
                <ul className="text-sm text-slate-700 space-y-2">
                  <li className="flex items-start gap-2">
                    <span className="text-orange-500 font-bold mt-0.5">1.</span>
                    <span>Review Daily Ops Summary email (8 AM) — pending approvals + overdue payments</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-orange-500 font-bold mt-0.5">2.</span>
                    <span>Check notification bell for pending custom line items</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-orange-500 font-bold mt-0.5">3.</span>
                    <span>Approve/reject custom line items in Approvals page</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-orange-500 font-bold mt-0.5">4.</span>
                    <span>Verify customer payments in Finance dashboard</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-orange-500 font-bold mt-0.5">5.</span>
                    <span>Review flagged documentation and override or escalate</span>
                  </li>
                </ul>
              </div>
            </div>

            <SOPWorkflowDiagram
              title="Core Admin Workflow"
              steps={[
                {
                  title: 'Daily Operations Review',
                  description: 'Check Daily Ops Summary email and notification bell',
                  trigger: 'Daily at 8 AM',
                  outcome: 'Identify pending approvals and overdue payments',
                },
                {
                  title: 'Custom Line Item Approval',
                  description: 'Review pending custom items in Approvals page',
                  trigger: 'As notified',
                  outcome: 'Approve/Reject → Sales rep notified automatically',
                },
                {
                  title: 'Payment Verification',
                  description: 'Enter payment details and toggle Verified in Finance dashboard',
                  trigger: 'Upon customer payment receipt',
                  outcome: 'Commission calculated, team notified to proceed',
                },
                {
                  title: 'Trade Scheduling',
                  description: 'Assign trade start dates in Operations/Scheduling',
                  trigger: 'When quote is Ready for Scheduling',
                  outcome: 'PO Orderer and Finance notified with deadlines',
                },
                {
                  title: 'System Maintenance',
                  description: 'SharePoint sync, user management, stale quote cleanup',
                  trigger: 'Weekly or as needed',
                  outcome: 'Data consistency and system hygiene maintained',
                },
              ]}
            />

            <SOPChecklist
              title="Daily Admin Checklist"
              items={[
                'Review Daily Ops Summary email (8 AM)',
                'Check notification bell for new alerts',
                'Approve/reject any pending custom line items',
                'Verify any received customer payments',
                'Review flagged documentation quotes',
                'Monitor stale lead alerts from sales managers',
                'Check support tickets queue',
                'Verify trade start dates are set for ready quotes',
              ]}
              downloadable
              templateName="admin-daily-checklist"
            />

            <SOPChecklist
              title="Weekly Admin Checklist"
              items={[
                'Run SharePoint export for Sold Quotes',
                'Review and clean up stale quotes (90+ days in Pending)',
                'Check automation execution logs for failures',
                'Review support ticket resolution rate',
                'Verify commission payouts for the week',
                'Check contractor compliance expiries',
                'Send software update notification if applicable',
              ]}
              downloadable
              templateName="admin-weekly-checklist"
            />

            <h3 className="text-lg font-semibold text-slate-800 mt-6 mb-4">Detailed Procedures</h3>
            
            <SOPDownloadableTemplate
              title="Admin Templates & Resources"
              description="Downloadable templates for common admin tasks"
              templates={[
                {
                  name: 'Custom Line Item Approval Checklist',
                  description: 'Step-by-step guide for reviewing custom items',
                  filename: 'custom-line-item-checklist.txt',
                  content: `CUSTOM LINE ITEM APPROVAL CHECKLIST

1. Review the line item details:
   - Item name and description
   - Requested unit price
   - Attached drawings/photos
   
2. Verify pricing:
   - Compare against similar catalog items
   - Check if 25% management fee applies
   - Validate against budget constraints
   
3. Assign trade scopes (if applicable):
   - Labour, Plumbing, Electrical, HVAC
   - Set scope-specific pricing
   
4. Make decision:
   - Approve: Sales rep notified immediately
   - Reject: Contact sales rep with feedback
   - Request revision: Add notes and return
   
5. Document decision in approval notes field`,
                },
                {
                  name: 'Payment Verification SOP',
                  description: 'Standard procedure for verifying customer payments',
                  filename: 'payment-verification-sop.txt',
                  content: `PAYMENT VERIFICATION STANDARD OPERATING PROCEDURE

PAYMENT SCHEDULE:
- Payment 1: 40% upon contract signing
- Payment 2: 40% upon job start (trade start date)
- Payment 3: 20% upon job completion

VERIFICATION STEPS:

1. Confirm payment receipt:
   - Check bank account or payment processor
   - Verify amount matches quote milestone
   - Note payment method (credit, e-transfer, etc.)

2. Enter payment in system:
   - Navigate to Finance dashboard or specific Quote
   - Enter exact amount received
   - Enter payment date
   - Toggle "Verified" switch ON

3. System automation:
   - Commission automatically calculated proportionally
   - Sales rep receives email notification
   - Scheduling, PO Orderer, Finance notified to proceed

4. Documentation:
   - Save payment receipt to quote attachments
   - Add notes if partial payment or discrepancy
   - Flag any issues for follow-up

TROUBLESHOOTING:
- Payment doesn't match: Contact sales rep immediately
- Commission seems incorrect: Check CommissionSlabs configuration
- Notification not sent: Check Email Logs page`,
                },
              ]}
            />

            <SOPVideoTutorial
              title="Admin Dashboard Walkthrough"
              description="Complete tour of admin features, dashboards, and key workflows"
              videoUrl="https://www.loom.com/share/tricoast-admin-guide"
              duration="12 min"
            />

            <div className="print-hide">
            <SOPAlert type="error" title="Known Issues">
              <ul className="list-disc list-inside space-y-1">
                <li>Finance users do NOT receive "trade scheduled — verify 2nd payment" notification (bug in notifyTradeScheduled)</li>
                <li>Custom line item notifications fail ~84% of the time — rely on 6-hour stale alert backup</li>
                <li>Teams notifications for sold quotes silently fail — email notification works as backup</li>
              </ul>
            </SOPAlert>
            </div>
          </Section>
        )}

        {/* ─── SOP: CONSULTANT ─── */}
        {canViewSection('user') && (
          <Section title="7. SOP: Consultant" id="role-salesrep">
            <SOPAlert type="info">
              <strong>Role Update:</strong> Previously called "Sales Rep". The underlying role key is still <code>user</code>. All functionality unchanged — only display label updated.
            </SOPAlert>

            <SOPQuickReference items={[
              { icon: 'clock', label: 'Daily Time Commitment', value: '6-8 hours' },
              { icon: 'email', label: 'Key Email', value: 'Your Outlook account' },
              { icon: 'user', label: 'Reports To', value: 'Sales Manager' },
              { icon: 'calendar', label: 'Peak Hours', value: '9 AM - 6 PM (client calls)' },
            ]} />

            <div className="grid md:grid-cols-2 gap-6 mb-6">
              <div className="bg-white border border-slate-200 rounded-lg p-6">
                <h3 className="text-lg font-semibold text-slate-800 mb-3">Role Overview</h3>
                <p className="text-sm text-slate-600 mb-4">
                  Handles lead-to-quote conversion, customer communication, site visits, quote preparation, and contract signing. Primary revenue-generating role.
                </p>
                <h4 className="text-sm font-semibold text-slate-700 mb-2">Access Permissions</h4>
                <ul className="text-xs text-slate-600 space-y-1 mb-3">
                  <li>✅ Dashboard, Sales, Leads (own), Customers (own)</li>
                  <li>✅ Quote Builder, Quote Preview, Contract signing</li>
                  <li>✅ Escalations, Warranties, Template Library, Support</li>
                  <li>❌ Finance, Admin, Users, Approvals, Operations, Scheduling</li>
                </ul>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-6">
                <h3 className="text-lg font-semibold text-slate-800 mb-3">Daily Priorities</h3>
                <ul className="text-sm text-slate-700 space-y-2">
                  <li className="flex items-start gap-2">
                    <span className="text-orange-500 font-bold mt-0.5">1.</span>
                    <span>Check notification bell for custom item approvals</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-orange-500 font-bold mt-0.5">2.</span>
                    <span>Update all touched leads (prevent stale alerts)</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-orange-500 font-bold mt-0.5">3.</span>
                    <span>Follow up on quotes in "Sent" status</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-orange-500 font-bold mt-0.5">4.</span>
                    <span>Complete material lists on Sold quotes</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-orange-500 font-bold mt-0.5">5.</span>
                    <span>Upload drawings/photos for compliance</span>
                  </li>
                </ul>
              </div>
            </div>

            <SOPWorkflowDiagram
              title="Core Workflow: Lead → Quote → Sold"
              steps={[
                {
                  title: 'Receive Lead',
                  description: 'Leads arrive via email parsing or manual creation. Check Leads page for new assignments.',
                  trigger: 'Daily',
                  outcome: 'Lead record created with status "New"',
                },
                {
                  title: 'Contact Customer',
                  description: 'Log all calls/emails via "Log Call" button. Lead status automatically advances from "New" to "In Progress" when a phone call, email, or follow-up is logged.',
                  trigger: 'Within 24 hours of lead assignment',
                  outcome: 'Lead status auto-updated to "In Progress", conversation logged',
                },
                {
                  title: 'Schedule Site Visit',
                  description: 'Set Site Visit Date on the lead → auto-creates Quote + Customer record',
                  trigger: 'After initial customer contact',
                  outcome: 'Quote created in "Pending" status',
                },
                {
                  title: 'Build Quote',
                  description: 'Add service/material line items. For custom items: set approval_status to "Pending"',
                  trigger: 'After site visit',
                  outcome: 'Quote ready to send to customer',
                },
                {
                  title: 'Upload Documentation',
                  description: 'Upload at least one Drawing OR Photo attachment — required for commission',
                  trigger: 'Before sending quote',
                  outcome: 'Documentation status = "Complete"',
                },
                {
                  title: 'Send to Customer',
                  description: 'Use "Send PDF Link" — sends via your connected Outlook account',
                  trigger: 'When quote is complete',
                  outcome: 'Quote status = "Sent"',
                },
                {
                  title: 'Customer Signs',
                  description: 'Use "Send Contract Link" or in-app signing. Upload manual signatures if needed',
                  trigger: 'Customer approval',
                  outcome: 'Quote status = "Sold"',
                },
                {
                  title: 'Complete Materials',
                  description: 'Fill all material details (name, SKU, unit price) for all items',
                  trigger: 'After quote is Sold',
                  outcome: 'Triggers scheduling workflow automatically',
                },
              ]}
            />

            <SOPChecklist
              title="Daily Consultant Checklist"
              items={[
                'Check notification bell for custom item approvals/rejections',
                'Update all leads touched yesterday (prevent stale alerts)',
                'Follow up on quotes in "Sent" status (older than 3 days)',
                'Complete material lists for any Sold quotes from yesterday',
                'Upload drawings/photos for all active quotes',
                'Review weekly summary email (Mondays only)',
                'Connect Outlook account if not already connected (My Profile)',
                'Log all customer calls and emails in lead conversation thread',
              ]}
              downloadable
              templateName="consultant-daily-checklist"
            />

            <SOPDownloadableTemplate
              title="Consultant Templates & Resources"
              description="Downloadable templates for common consultant tasks"
              templates={[
                {
                  name: 'Site Visit Checklist',
                  description: 'What to measure and document during site visits',
                  filename: 'site-visit-checklist.txt',
                  content: `SITE VISIT CHECKLIST

PRE-VISIT PREPARATION:
[ ] Review lead details and customer requirements
[ ] Confirm appointment time with customer
[ ] Prepare measurement tools (laser measure, tape, notepad)
[ ] Bring tablet/laptop for Quote Builder access

ON-SITE MEASUREMENTS:
[ ] Measure room dimensions (length, width, height)
[ ] Document door and window locations/sizes
[ ] Note existing plumbing locations (drains, supply lines)
[ ] Identify electrical panel location
[ ] Check HVAC vent and register locations
[ ] Photograph all angles of the space
[ ] Note any access restrictions (stairs, elevators, narrow halls)

CUSTOMER CONSULTATION:
[ ] Review scope of work with customer
[ ] Discuss material preferences and budget
[ ] Identify any special requirements (accessibility, timeline)
[ ] Explain payment schedule (40/40/20)
[ ] Answer questions about the process

DOCUMENTATION:
[ ] Upload all photos to lead record
[ ] Sketch floor plan if needed
[ ] Note any potential challenges (structural, access, etc.)
[ ] Record customer contact preferences
[ ] Set follow-up date in system

NEXT STEPS:
[ ] Build quote within 24 hours
[ ] Send quote within 48 hours
[ ] Schedule follow-up call 3 days after sending`,
                },
                {
                  name: 'Quote Building Best Practices',
                  description: 'Guidelines for creating accurate and complete quotes',
                  filename: 'quote-building-guide.txt',
                  content: `QUOTE BUILDING BEST PRACTICES

SERVICE LINE ITEMS:
1. Use catalog items whenever possible (faster approval)
2. For custom items:
   - Write detailed descriptions
   - Set approval_status to "Pending"
   - Attach drawings or reference photos
   - Expect 6-hour notification delay to admin

MATERIAL LINE ITEMS:
1. Fill ALL fields for each material:
   - Material name (specific product)
   - SKU (Home Depot product code)
   - Unit price (actual cost or allowance)
   - Quantity
2. Use "Online" source for special orders
3. Add ETA for online orders

PRICING:
1. Verify all totals before sending
2. Management fee (25%) applies to services
3. Materials markup as configured
4. Tax rate auto-applies based on region

DOCUMENTATION REQUIREMENTS:
1. Minimum 1 drawing OR photo required
2. More documentation = faster approval
3. Missing docs = flagged quote = blocked commission

COMMON MISTAKES TO AVOID:
- Leaving material fields blank
- Forgetting to upload attachments
- Not setting custom items to "Pending"
- Sending quote without both signatures`,
                },
              ]}
            />

            <SOPVideoTutorial
              title="Quote Builder Masterclass"
              description="Complete guide to building accurate quotes, adding line items, and managing documentation"
              videoUrl="https://www.loom.com/share/tricoast-quote-builder"
              duration="15 min"
            />

            <SOPAlert type="warning" title="Critical Reminders">
              <ul className="list-disc list-inside space-y-1">
                <li>Do NOT mark a quote as Sold without both signatures — system will prevent this</li>
                <li>Do NOT skip uploading drawings/photos — required for commission payment</li>
                <li>Do NOT leave leads in "New" status {'>'}5 days — triggers sales manager alert</li>
                <li>Lead status moves from "New" → "In Progress" automatically when you log a call, email, or follow-up</li>
                <li>Do NOT leave leads untouched {'>'}3 days — triggers daily stale lead email to you</li>
                <li>Complete ALL material fields on Sold quotes — scheduling cannot proceed without this</li>
              </ul>
            </SOPAlert>
          </Section>
        )}

        {/* ─── SOP: SALES MANAGER ─── */}
        {canViewSection('sales_manager') && (
          <Section title="8. SOP: Sales Manager" id="role-salesmanager">
            <SOPQuickReference items={[
              { icon: 'clock', label: 'Daily Time Commitment', value: '4-6 hours' },
              { icon: 'email', label: 'Key Email', value: 'Sales Manager inbox' },
              { icon: 'user', label: 'Manages', value: 'All Consultants' },
              { icon: 'calendar', label: 'Review Cadence', value: 'Daily pipeline, weekly team' },
            ]} />
            
            <div className="grid md:grid-cols-2 gap-6 mb-6">
              <Card>
                <CardHeader><CardTitle>Role Overview</CardTitle></CardHeader>
                <CardContent>
                  <p className="text-sm text-slate-600 mb-4">Monitors sales team performance, pipeline health, and lead follow-up discipline. View-only oversight role.</p>
                  <h4 className="text-sm font-semibold text-slate-700 mb-2">Key Responsibilities</h4>
                  <ul className="text-xs text-slate-600 space-y-1">
                    <li>✅ Monitor pipeline health across all reps</li>
                    <li>✅ Review stale lead alerts and follow up</li>
                    <li>✅ Track documentation compliance</li>
                    <li>✅ Review margin % per rep per quote</li>
                    <li>✅ Monitor POS vs ERP consistency</li>
                    <li>❌ Cannot edit leads, quotes, or settings</li>
                  </ul>
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle>Dashboard Metrics</CardTitle></CardHeader>
                <CardContent>
                  <div className="space-y-3 text-sm">
                    <div className="flex justify-between items-center p-2 bg-slate-50 rounded">
                      <span className="text-slate-600">Margin % per Rep</span>
                      <span className="font-semibold text-slate-800">Profitability</span>
                    </div>
                    <div className="flex justify-between items-center p-2 bg-slate-50 rounded">
                      <span className="text-slate-600">POS Sold vs ERP</span>
                      <span className="font-semibold text-slate-800">Data Sync</span>
                    </div>
                    <div className="flex justify-between items-center p-2 bg-slate-50 rounded">
                      <span className="text-slate-600">Store Performance</span>
                      <span className="font-semibold text-slate-800">Monthly</span>
                    </div>
                    <div className="flex justify-between items-center p-2 bg-slate-50 rounded">
                      <span className="text-slate-600">Pipeline Overview</span>
                      <span className="font-semibold text-slate-800">All Reps</span>
                    </div>
                    <div className="flex justify-between items-center p-2 bg-slate-50 rounded">
                      <span className="text-slate-600">Region & Store Heat-Map</span>
                      <span className="font-semibold text-slate-800">Regions tab 🆕</span>
                    </div>
                    <div className="flex justify-between items-center p-2 bg-slate-50 rounded">
                      <span className="text-slate-600">QuickBooks Sync Status</span>
                      <span className="font-semibold text-slate-800">Reports tab 🆕</span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            <SOPChecklist
              title="Sales Manager Daily Checklist"
              items={[
                'Review stale "New" leads report (5+ days old)',
                'Check documentation flagged notifications',
                'Review custom line items pending >48 hours',
                'Monitor pipeline metrics on Sales Manager dashboard',
                'Follow up with consultants on overdue leads',
                'Review margin reports for accuracy',
                'Escalate systemic issues to admin',
              ]}
              downloadable
              templateName="sales-manager-daily-checklist"
            />

            <SOPAlert type="info" title="Manager Overview (v8.0)">
              <ul className="list-disc list-inside space-y-1 text-sm">
                <li>The Manager Overview now uses a modern segmented pill-style tab bar with four analytics sub-views: <strong>Leads, Revenue, Profitability, Regions</strong> — minimizing vertical scrolling.</li>
                <li>Consultant performance is sorted by <strong>number of sales</strong> and aggregated by <strong>email</strong> so deals with missing rep names are not dropped into an "Unknown" bucket.</li>
                <li>Average Cycle Time KPI now measures <strong>Lead Created → Sold Paid in Full</strong> (latest payment date) with a 90-day threshold.</li>
                <li>QuickBooks invoice-sync status is surfaced in the Reports tab.</li>
              </ul>
            </SOPAlert>
            <SOPAlert type="warning" title="Key Reminders">
              <ul className="list-disc list-inside space-y-1 text-sm">
                <li>You have VIEW-ONLY access — cannot edit leads, quotes, or settings</li>
                <li>Stale lead alerts are sent daily at 8 AM ET — review and follow up same day</li>
                <li>Documentation flagged alerts require immediate consultant follow-up</li>
                <li>Custom line items pending {'>'}48 hours may indicate approval workflow issues</li>
              </ul>
            </SOPAlert>
          </Section>
        )}

        {/* ─── SOP: SCHEDULING ─── */}
        {canViewSection('scheduling') && (
          <Section title="9. SOP: Scheduling" id="role-scheduling">
            <div className="grid md:grid-cols-2 gap-4 mb-4">
              <div>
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
              </div>
              <div>
                <SubSection title="Daily Responsibilities">
                  <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                    <li>Check notification bell for new "Ready for Scheduling" quotes</li>
                    <li>Review Capacity Planning dashboard for trade overload warnings before booking</li>
                    <li>Confirm upcoming trade start dates are still on track</li>
                    <li>Follow up on quotes in "Needs Action" tab that have not been actioned</li>
                    <li>Coordinate with PO Orderer on material delivery timelines</li>
                  </ul>
                </SubSection>
              </div>
            </div>

            <SubSection title="Core Workflow: Quote → Scheduled">
              <div className="text-sm text-slate-600 space-y-1 bg-slate-50 p-3 rounded border">
                <p><strong>1.</strong> Receive in-app + email notification: "Quote #XXXX is Ready for Scheduling" (triggered when all materials are complete on a Sold quote)</p>
                <p><strong>2.</strong> Go to <strong>Scheduling Dashboard</strong> → quote appears in the <strong>"Needs Action"</strong> tab</p>
                <p><strong>3.</strong> Review the <strong>Scheduling Readiness Badge</strong> on each quote card — it shows whether the contract is signed, scopes are defined, and drawings are attached. Click the badge to re-run the audit if needed.</p>
                <p><strong>4.</strong> Open the quote and review scope details. Expand <strong>"Scope Documents"</strong> for full trade breakdown.</p>
                <p><strong>5.</strong> Check the <strong>Capacity Planning Dashboard</strong> (collapsible section at the top) to verify trade availability in the target week before booking.</p>
                <p><strong>6.</strong> Assign contractors to each trade scope (Labour, Plumbing, Electrical, HVAC) via the Scope Documents panel</p>
                <p><strong>7.</strong> Set the trade start date(s) → System automatically sends in-app notifications to PO Orderer ("order by start date -2 days") and Admin ("verify 2nd payment")</p>
                <p><strong>8.</strong> Click <strong>"Mark Actioned"</strong> to move the quote to the Actioned tab — this confirms scheduling has been handled</p>
                <p><strong>9.</strong> Monitor the <strong>Job Start Date Calendar</strong> (collapsible section) for a monthly view of all scheduled trades</p>
                <p><strong>10.</strong> Confirm materials received on-site via <strong>Materials Status</strong> page once the project starts</p>
              </div>
            </SubSection>

            <SubSection title="Capacity Planning Dashboard">
              <div className="text-sm text-slate-600 space-y-1 bg-slate-50 p-3 rounded border">
                <p>The Capacity Planning section (collapsible, at the top of the Scheduling Dashboard) provides a 6-week utilization overview across all four trades.</p>
                <p className="mt-2"><strong>Trade Summary Cards:</strong> Show total jobs scheduled per trade across the visible window and the peak jobs/week. An amber ⚠️ alert appears when a trade hits 3+ jobs in one week.</p>
                <p className="mt-2"><strong>Trade Utilization Heat-Map:</strong> A table with trades as rows and weeks as columns. Each cell shows the job count with a proportional fill bar. High-load cells (≥3 jobs) are highlighted amber.</p>
                <p className="mt-2"><strong>Drill-Down:</strong> Click any cell to see exactly which jobs are scheduled for that trade + week, including tentative vs confirmed dates.</p>
                <p className="mt-2"><strong>Navigation:</strong> Use the ← → arrows to scroll through future or past weeks. "This Week" resets the view.</p>
                <Alert type="warning">
                  Before setting a trade start date, always check Capacity Planning to avoid stacking too many jobs in the same week. Three or more jobs per trade per week is the warning threshold — coordinate with the team before proceeding.
                </Alert>
              </div>
            </SubSection>

            <SubSection title="Scheduling Readiness Badge">
              <div className="text-sm text-slate-600 space-y-1 bg-slate-50 p-3 rounded border">
                <p>Each quote card in the Scheduling Dashboard shows a <strong>Readiness Badge</strong> that reflects whether the job is fully prepared for scheduling. The badge is set automatically when a quote becomes "Sold" via a backend audit.</p>
                <p className="mt-2"><strong>✅ Ready:</strong> Signed contract present, at least one scope line item defined, at least one drawing/photo attached.</p>
                <p className="mt-2"><strong>⚠️ Missing Items:</strong> Badge shows an amber list of what's incomplete (e.g., "Missing: signed contract, drawings"). Click <strong>"Re-check"</strong> to re-run the audit after the sales rep uploads missing documents.</p>
                <p className="mt-2"><strong>🔄 Pending:</strong> Badge has not yet been evaluated — click to trigger the readiness check.</p>
              </div>
            </SubSection>

            <SubSection title="Notifications Received">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li>🔔 + 📧 Quote ready for scheduling (all materials complete on a Sold quote) — Resend email</li>
                <li>🔔 + 📧 Payment verified — in-app + Core.SendEmail</li>
              </ul>
            </SubSection>

            <SubSection title="What Scheduling Should NOT Do">
              <ul className="text-sm text-red-700 list-disc list-inside bg-red-50 p-3 rounded border border-red-200 space-y-1">
                <li>Do not schedule a trade start date without first confirming the Scheduling Readiness Badge is green</li>
                <li>Do not book a trade in a week where that trade is already at or above 3 active jobs without confirming capacity</li>
                <li>Do not mark a quote as "Actioned" unless trade dates and contractors have actually been assigned</li>
                <li>Do not skip the Capacity Planning check — overbooking trades causes project delays and contractor conflicts</li>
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
                <li>🔔 Documentation flagged — in-app notification only (email goes to the sales rep)</li>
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
              <p className="text-sm text-slate-600">External subcontractor who performs renovation work. Has the most restricted access — can only see their own assigned jobs. The Contractor Dashboard is a streamlined work queue showing only Active (Sold / Paid in Full) jobs assigned to you.</p>
            </SubSection>

            <SubSection title="Access">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li>Contractor Dashboard ("My Work"), My Profile, SOPs only</li>
                <li>Can view assigned jobs, upload photos, confirm materials received, log work, submit invoices, and report issues</li>
                <li><strong>Cannot access:</strong> Any other page in the system</li>
              </ul>
            </SubSection>

            <SubSection title="Core Workflow: Job Assignment → Completion">
              <div className="text-sm text-slate-600 space-y-1 bg-slate-50 p-3 rounded border">
                <p><strong>1. Log In</strong> → navigate to "My Work" (Contractor Dashboard)</p>
                <p><strong>2. Accept the Job</strong> → click the amber <strong>"Accept Job"</strong> button on any new assignment. This confirms you have acknowledged the job. The button turns into a green "Accepted ✓" badge once clicked. Jobs not yet accepted are flagged in the KPI strip ("Not Yet Accepted" count).</p>
                <p><strong>3. Review Scope of Work</strong> → click a job card to expand it. Each trade you are assigned to (Labour, Plumbing, Electrical, HVAC) is shown with its specific scope description and any contractor notes.</p>
                <p><strong>4. Review Project Documents &amp; Materials</strong> → expand the "Project Documents &amp; Materials" section on a job card to view:
                  <ul className="list-disc list-inside ml-4 mt-1 space-y-0.5">
                    <li>Scope PDFs sent to you by email</li>
                    <li>Project attachments and drawings</li>
                    <li>Signed contract (if uploaded)</li>
                    <li>Purchase Orders (POs) and material line items with status and ETA</li>
                  </ul>
                </p>
                <p><strong>5. Confirm Materials Received</strong> → in the Materials section on each job card, check the checkbox next to each material item once it arrives on site. Received items are highlighted green.</p>
                <p><strong>6. Log Daily Work Activity</strong> → use the <strong>Daily Work Log</strong> section to document what was done each day. Enter a title, work date, trade, notes, and optionally attach a file. This creates a timestamped activity record for the job.</p>
                <p><strong>7. Upload Site Photos</strong> → use the <strong>Site Photos</strong> section to upload Before / During / After photos directly to the job. Photos are visible to the scheduling and operations team.</p>
                <p><strong>8. Report Issues</strong> → if there is a blocked access, material issue, safety concern, or any other problem, use the <strong>Job Issues</strong> section to report it. Select category, priority, and describe the issue. Issues are tracked and visible to the operations team.</p>
                <p><strong>9. Assign Installers</strong> → if you subcontract individual trades, use the <strong>Installer Assignment</strong> section to assign a specific installer to each trade. You can also send a trade-specific scope document directly to the installer from this section.</p>
                <p><strong>10. Complete Job Checklist</strong> → as the job progresses, mark off completion milestones in the <strong>Job Completion Checklist</strong> section. When the job is done, submit a <strong>Final Walkthrough Deficiency</strong> report if any items require follow-up.</p>
                <p><strong>11. Submit Invoice</strong> → use the <strong>Invoice Submission</strong> section (at the top of the dashboard) to upload and submit your invoice. See invoice submission rules below.</p>
                <p><strong>12. Message Scheduling Team</strong> → use the <strong>Job Messages</strong> thread (at the bottom of each expanded job card) to communicate directly with the scheduling team about that specific job.</p>
              </div>
            </SubSection>

            <SubSection title="Invoice Submission Rules">
              <div className="text-sm text-slate-600 space-y-1 bg-amber-50 p-3 rounded border border-amber-200">
                <p>Invoices follow a <strong>bi-weekly pay cycle</strong>. The submission window opens after each pay period ends.</p>
                <p className="mt-1"><strong>Deadline:</strong> Invoices must be submitted by <strong>Monday 11:59 PM</strong> to be included in the current pay cycle.</p>
                <p className="mt-1"><strong>Weekend reminder:</strong> A blue banner is shown on weekends during active pay weeks reminding you to submit before the Monday deadline.</p>
                <p className="mt-1"><strong>Monday warning:</strong> An amber urgent banner appears on Mondays (the final day of the submission window) — submit before midnight.</p>
                <p className="mt-1"><strong>Late submissions:</strong> Invoices uploaded after Monday 11:59 PM will be processed in the <em>next</em> pay cycle.</p>
              </div>
            </SubSection>

            <SubSection title="KPI Summary (Top of Dashboard)">
              <Table
                headers={['Metric', 'What It Shows']}
                rows={[
                  ['Total Assigned', 'All projects currently assigned to you (all statuses)'],
                  ['Active Jobs', 'Jobs with status Sold or Paid in Full — your current work queue'],
                  ['Not Yet Accepted', 'Jobs assigned to you that you have not yet clicked "Accept Job" on'],
                ]}
              />
            </SubSection>

            <SubSection title="Search & Filter">
              <p className="text-sm text-slate-600">Use the search bar and dropdowns to filter your active job list by customer name, quote number, address, trade (Labour / Plumbing / Electrical / HVAC), or renovation type.</p>
            </SubSection>

            <SubSection title="Timeline & Availability Views">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li><strong>Timeline:</strong> Click the "Timeline" button to see a 4-week visual calendar of your scheduled trade start dates across all assigned jobs.</li>
                <li><strong>Availability:</strong> Click "Availability" to manage your installer availability, view workload by week, and set any override dates (e.g., vacation, unavailable weeks).</li>
              </ul>
            </SubSection>

            <Alert type="success">
              Contractors now receive an <strong>automated email notification</strong> when they are assigned to a job trade. The email includes the customer name, address, trade, start date, and a direct link to the Contractor Dashboard. Check your inbox (and spam) when a new assignment is made.
            </Alert>
            <Alert type="warning">
              If you are not receiving job assignment emails, contact your administrator to ensure your email address is correctly entered in your subcontractor profile (under Contacts or Installer Email).
            </Alert>

            <Alert type="info">
              If your name does not match your system profile, your assigned jobs may not appear. Contact your administrator to ensure your subcontractor profile name matches your Tri Coast OS user account name exactly.
            </Alert>
          </Section>
        )}

        {/* ─── SOP: DATA ADMIN ─── */}
        {canViewSection('data_admin') && (
          <Section title="13. SOP: Data Admin" id="role-data-admin">
            <SubSection title="Purpose">
              <p className="text-sm text-slate-600">Maintains data quality across leads, customers, vendors, and contractors. Read-only access to core data entities — no financial or operational edit access.</p>
            </SubSection>
            <SubSection title="Access">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                <li>Dashboard, Leads, Customers, Subcontractors, Contractors, My Profile, SOPs</li>
                <li><strong>Cannot access:</strong> Finance, Admin, Quote Builder, Scheduling, Reporting, Material Orders, Sales pages</li>
              </ul>
            </SubSection>
            <SubSection title="Core Responsibilities">
              <div className="text-sm text-slate-600 space-y-1 bg-slate-50 p-3 rounded border">
                <p><strong>1.</strong> Review and clean up duplicate lead or customer records — flag to admin for merging or deletion</p>
                <p><strong>2.</strong> Verify customer contact details are accurate (address, phone, email) across Leads and Customers</p>
                <p><strong>3.</strong> Audit vendor/subcontractor profiles for missing information (contact, region, trade, compliance status)</p>
                <p><strong>4.</strong> Ensure contractor profiles are complete with correct trade assignments and installer details</p>
                <p><strong>5.</strong> Report data quality issues or inconsistencies to admin for correction</p>
              </div>
            </SubSection>
            <SOPChecklist
              title="Data Admin Weekly Checklist"
              items={[
                'Review leads for duplicates (same customer name or phone in multiple records)',
                'Verify customer addresses match what is on signed contracts',
                'Check subcontractor profiles for missing email, phone, or region',
                'Review contractor compliance status — flag expired or missing documents',
                'Confirm all active vendors have at least one contact on file',
                'Report any data inconsistencies to admin',
              ]}
              downloadable
              templateName="data-admin-weekly-checklist"
            />
            <Alert type="info">
              <strong>Note:</strong> Data Admin is a read-only oversight role. If you need to correct a record, contact an admin or the relevant team member who owns the data (e.g., sales rep for lead/customer updates, HR for contractor/vendor updates).
            </Alert>
          </Section>
        )}

        {/* ─── SOP: PROJECT MANAGER ─── */}
        {canViewSection('scheduling') && (
          <Section title="14. SOP: Project Manager" id="role-pm">
            <SOPProjectManager />
          </Section>
        )}

        {/* ─── MODULE: QUOTE BUILDER ─── */}
        {isAdmin && (
          <Section title="Module: Quote Builder" id="module-quotes">
            <SOPModuleQuoteBuilder />
          </Section>
        )}

        {/* ─── MODULE: SCHEDULING ─── */}
        {(isAdmin || userRole === 'scheduling') && (
          <Section title="Module: Scheduling Dashboard" id="module-scheduling">
            <SOPModuleScheduling />
          </Section>
        )}

        {/* ─── MODULE: PURCHASING ─── */}
        {(isAdmin || userRole === 'po_orderer') && (
          <Section title="Module: Purchasing" id="module-purchasing">
            <SOPModulePurchasing />
          </Section>
        )}

        {/* ─── MODULE: VOC ─── */}
        {isAdmin && (
          <Section title="Module: VOC Reviews" id="module-voc">
            <SOPModuleVOC />
          </Section>
        )}

        {/* ─── MODULE: AI ─── */}
        {isAdmin && (
          <Section title="Module: AI Features" id="module-ai">
            <SOPModuleAI />
          </Section>
        )}

        {/* ─── MODULE: HR ─── */}
        {isAdmin && (
          <Section title="Module: HR & Compliance" id="module-hr">
            <SOPModuleHR />
          </Section>
        )}

        {/* ─── MODULE: FINANCE HUB ─── */}
        {(isAdmin || userRole === 'finance') && (
          <Section title="Module: Finance Hub" id="module-finance">
            <SOPModuleFinanceHub />
          </Section>
        )}

        {/* ─── UNDOCUMENTED FEATURES FLAG ─── */}
        {isAdmin && (
          <Section title="🔍 Features Without Full Documentation (Draft SOPs)" id="undocumented-flags">
            <Alert type="warning">
              The following features exist in the live system but have not yet received full SOP documentation. Draft notes are included below for each. These should be reviewed and expanded by the operations team.
            </Alert>
            <SubSection title="Features Requiring Documentation">
              <Table
                headers={['Feature', 'Page/Location', 'Status', 'Draft Notes']}
                rows={[
                  ['🆕 AI Lead Calling (Vapi)', '/ai-calling', '✅ Documented (v9.0)', 'Full SOP added to Module: AI Features. Queue, call lifecycle, qualification scoring, route-aware booking, and consultant notification documented.'],
                  ['🆕 AFS (After-Signing) Configurator', 'Quote Builder → AFS tab', '✅ Documented (v9.0)', 'Full SOP added to Module: Quote Builder. Per-user drafts, material change tracking, header decoupling, and condo/contingency inheritance documented.'],
                  ['🆕 Route Planner Preferences', 'Scheduling → Route Planner', '✅ Documented (v9.0)', 'Full SOP added to Module: Scheduling. Saved defaults, per-route overrides, OSRM limitations, and store-hours validation documented.'],
                  ['🆕 Lead-Type Intake Controls', 'Lead Automation', '✅ Documented (v9.0)', 'Per-lead-type intake toggles with store-specific overrides. Enforced across all intake routes. Documented in changelog.'],
                  ['🆕 Manual Job Archiving', 'Scheduling Hub', '✅ Documented (v9.0)', 'Full SOP added to Module: Scheduling. manually_archived flag, Archived tab, Unarchive action.'],
                  ['🆕 Contractor Acceptance Verification', 'Scheduling Hub + Contractor Dashboard', '✅ Documented (v9.0)', 'Full SOP added to Module: Scheduling. Accept Job, verification requirement within 2 weeks, weekly unaccepted alert.'],
                  ['Competed Quote Analytics', '/visualizer/comparison', '⚠️ Draft', 'analyzeCompetingQuote backend function. Consultant uploads a competitor PDF → AI extracts scope/pricing. Results in QuoteComparisonLog. Needs full consultant SOP.'],
                  ['Action Pins', 'Activity Feed / Dashboard', '⚠️ Draft', 'ActionPin entity. Admins can pin specific activity feed items for team attention. Needs SOP covering when and how to use pins vs. escalations.'],
                  ['Customer Portal (/customer-portal)', '/customer-portal', '⚠️ Draft', 'Public card vault page. Customer submits card via Stripe Elements. createSetupIntent → saveCardToVault. Needs customer-facing guide.'],
                  ['Quote Engagement Dashboard', '/quote-engagement', '⚠️ Draft', 'Tracks quote views (recordQuoteView), PDF opens (trackAndRedirectPdf), and days since sent. Needs consultant SOP for interpreting engagement signals.'],
                  ['Escalations & Warranties', '/escalations · /warranties', '⚠️ Draft', 'Full entities and pages exist. Consultants can create escalations and warranties. Needs post-sale SOP covering when to escalate vs. create a warranty.'],
                  ['Lead Conversation Thread', 'Lead Detail Dialog', '✅ Documented (v9.0)', 'Conversation thread now referenced in the Consultant SOP daily checklist (log all customer calls and emails in lead conversation thread).'],
                  ['Installer Matching', '/installer-matching', '⚠️ Draft', 'matchInstallersToSubcontractors AI function. Suggests contractor matches based on trade, region, availability. Needs scheduling SOP.'],
                  ['Document Templates', '/document-templates', '⚠️ Draft', 'DocumentTemplate entity. Admin-managed templates for contracts, scope docs, etc. Needs admin SOP for creating and managing templates.'],
                  ['Security Activity Log', '/security-logs', '⚠️ Draft', 'SecurityAuditLog entity. Tracks sensitive actions (PIN attempts, role changes, etc.). Admin-only. Needs security review SOP.'],
                  ['Role PIN Management', '/role-pin-management', '⚠️ Draft', 'RolePIN entity. Admin sets PINs for role-specific actions (e.g., override actions requiring elevated access). Needs admin SOP.'],
                  ['System Overview', '/system-overview', '⚠️ Draft', 'Admin-only health dashboard showing entity counts, automation status, connector health. Needs admin maintenance SOP.'],
                  ['Subcontractor Payments', '/subcontractor-payments', '⚠️ Draft', 'Dedicated page for tracking contractor invoice payments. Needs finance SOP.'],
                  ['Vendor Onboarding Wizard', '/subcontractors', '⚠️ Draft', 'VendorOnboardingWizard component for onboarding new subcontractors with compliance document collection. Needs HR/admin SOP.'],
                ]}
              />
            </SubSection>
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
Sales Rep logs a call/email/follow-up (LeadActivity)
    ↓ [Entity Automation: autoProgressLead] 🆕 v7.0
    Lead.status → "In Progress" (only if was "New")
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
        → [notifyDocumentationFlagged] → Resend email to rep; in-app to rep, admin, sales mgr, finance ✅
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
                    'notifyAdminCustomLineItemPending — ✅ FIXED (July 21, 2026)',
                    'Previously 38/45 failures. Root cause was user-scoped SendEmail call failing without a user token.',
                    'Fixed: switched to base44.asServiceRole.integrations.Core.SendEmail. All new custom item notifications should fire reliably.',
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
                  [
                    'Contractor job assignment notifications — ✅ FIXED (v9.0)',
                    'Previously no notifications fired when assigned_contractor_name changed on a ScopeLineItem.',
                    'Fixed: notifyContractorJobAssigned now sends in-app + email (Resend) when a trade is assigned with a start date.',
                  ],
                  [
                    'Lead status not synced when Quote is Sold — ✅ FIXED (v9.0)',
                    'The linked Lead status stayed at its last value when a Quote became Sold.',
                    'Fixed: syncLeadStatusOnQuoteSold automation now updates the linked Lead status to "Sold" when the quote is sold.',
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
                  ['No notifications for contractor role — ✅ FIXED (v9.0)', 'Previously contractors were not notified when assigned to a job. Now resolved.', 'Fixed: notifyContractorJobAssigned sends in-app + email (Resend) when a trade is assigned with a start date.'],
                  ['Lead status not synced when Quote is Sold — ✅ FIXED (v9.0)', 'Previously the linked Lead status stayed as its last value when a Quote became Sold. Now resolved.', 'Fixed: syncLeadStatusOnQuoteSold automation updates the linked Lead status to "Sold".'],
                  ['Inbound email capture inactive since Sept 23 🆕', 'Outlook lead-email parsing stopped capturing new leads around September 23. Leads continue via the Home Depot API path.', 'Re-authorize the Outlook connector or re-register the webhook. Connector token may have expired.'],
                  ['Scheduler badges missing for some users 🆕', 'Some users assigned to districts are missing badges in the Scheduling Hub despite being assigned to districts.', 'Investigate district-ownership badge logic in the Scheduling Hub dropdown rendering.'],
                ]}
              />
            </SubSection>
            <SubSection title="🔒 Security Notes">
              <ul className="text-sm text-slate-600 list-disc list-inside space-y-2">
                <li><strong>Public Sign Contract page (/sign-contract/:id/:token):</strong> Accessible without authentication — intentional for customer signing. The page and the signature endpoint both validate the link's random token server-side, so a quote id on its own can never open or sign a contract. ✅</li>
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
          <p>Tri Coast OS — Internal Operations Documentation · Version 9.0 · Updated October 16, 2026</p>
          <p className="mt-1">12 roles · 68+ live automations/workflows · 200+ backend functions · 45+ database entities · 3 OAuth connectors · 2 email providers · 5 AI agents</p>
        </div>

      </main>
    </div>
  );
}