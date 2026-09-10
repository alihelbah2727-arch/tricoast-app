import React from 'react';

const Table = ({ headers, rows }) => (
  <div className="overflow-x-auto mb-4">
    <table className="w-full text-xs border-collapse border border-slate-200">
      <thead>
        <tr className="bg-slate-700 text-white">
          {headers.map((h, i) => <th key={i} className="border border-slate-600 px-3 py-2 text-left font-semibold whitespace-nowrap">{h}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
            {row.map((cell, j) => <td key={j} className="border border-slate-200 px-3 py-2 text-slate-700 align-top">{cell}</td>)}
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
  return <div className={`border-l-4 p-3 rounded mb-3 text-sm ${styles[type] || styles.info}`}>{children}</div>;
};

const SubSection = ({ title, children }) => (
  <div className="mb-6">
    <h3 className="text-base font-semibold text-slate-700 mb-2">{title}</h3>
    {children}
  </div>
);

export default function SOPv6Changelog() {
  return (
    <div>
      <Alert type="new">
        <strong>AUDIT DATE:</strong> September 10, 2026 (v8.0). Captures all changes since v7.0: contract_admin & senior_project_manager roles, unified Messages inbox, Finance Hub tab restructure with manual contract-sign override and QuickBooks sync, Manager Overview tabbed analytics (Leads/Revenue/Profitability/Regions), decoupled contractor assignment, scope-change flagging, automated rough-materials generation on P1 verification and scope change, HR time-off/leave coverage, and ~35 live automations/workflows.
      </Alert>

      <SubSection title="What's New in v8.0 (September 10, 2026)">
        <Table
          headers={['Area', 'Change', 'Impact', 'Status']}
          rows={[
            ['🆕 New Roles: contract_admin & senior_project_manager', 'contract_admin shares Finance nav access with a restricted tab set (Overview, Payments Summary, Contracts, Compliance, Credits, Quotes) and can manually mark unsigned sold jobs as signed with an audit log. senior_project_manager mirrors project_manager nav and is assigned via senior_project_manager_name/email on Quote.', 'Contract administration and senior on-site oversight are now first-class roles.', '✅ Live'],
            ['🆕 Unified Messages Inbox (/messages)', 'Consolidates @mentions, discussion comments, and inbound customer replies (Resend Inbound) into one threaded inbox available to all roles. Sidebar badge driven by Notification records (mention/comment).', 'Single place to triage all internal + customer conversation, replacing the old mentions route.', '✅ Live'],
            ['🆕 Finance Hub Restructure', 'Header icon card, multi-row wrapping tab bar, Credits & Compliance tabs, ERP & POS Analytics embedded as a Reports tile, Overview Quick Access replaced with links, and manual unsigned-contract sign override (audit logged via SignedContractUploadLog) for Finance/Admin/Contract Admin.', 'Cleaner finance workflow; contract compliance gaps closed without waiting for uploads.', '✅ Live'],
            ['🆕 QuickBooks Invoice Sync', 'Shared QuickBooks connector polls sold quotes on a schedule and syncs them to QuickBooks invoices. Status surfaced in Manager Overview Reports tab.', 'Removes manual double-entry of sold jobs into QuickBooks.', '✅ Live'],
            ['🆕 Manager Overview Tabbed Analytics', 'SalesManagerDashboard analytics reorganized into four segmented pill tabs: Leads, Revenue, Profitability, Regions. Consultant performance sorted by # sales and aggregated by email (no more "Unknown" bucket). Avg Cycle Time KPI now Lead Created → Sold Paid in Full (90-day threshold). Unsigned tab removed.', 'Less scrolling, consistent deal counts across Finance Hub and Analytics.', '✅ Live'],
            ['🆕 Decoupled Contractor Assignment', 'Contractor assignment moved out of JobDetailDrawer and is now managed via scope line items (ScopeLineItem.assigned_contractor_name). Trade contractors set per scope, with per-trade scope-send version history.', 'Single source of truth for who covers each trade scope; cleaner scheduling.', '✅ Live'],
            ['🆕 Scope-Change Flagging for Scheduling', 'Editing after_sold_notes sets scope_change_for_scheduling=true (with snapshot, author, timestamp) and triggers generateRoughMaterialDelta to append only the added materials as a delta list.', 'Scheduling is automatically alerted to post-sale scope changes; rough materials stay current.', '✅ Live'],
            ['🆕 Automated Rough Materials Generation', 'Baseline rough material list auto-generates when payment_1_verified becomes true (generateRoughMaterialsOnP1). Rough Materials Advisor runs end-to-end without pausing for confirmation. Home Depot price cache (MaterialPriceCache, 7-day TTL) speeds re-runs. Low-confidence items routed to a purchasing review queue.', 'Eliminates manual PM trigger for rough materials; faster, more reliable POs.', '✅ Live'],
            ['🆕 HR Time-Off & Leave Coverage', 'TimeOffRecord entity + Who\'s Out widget. assignLeaveCoverage reassigns leads during leave; revertLeaveCoverage (daily) restores capacity after leave ends; syncTimeOffToRepCapacity updates RepCapacityConfig.', 'Pipeline coverage maintained automatically when reps are on leave.', '✅ Live'],
            ['🆕 Customer Delivery Date → Job Start', 'QuoteReport.customer_delivery_date (customer-requested completion) is independent of PO material delivery_date and unlocks the Job Start Date for scheduling.', 'Decouples customer target date from material logistics.', '✅ Live'],
            ['🆕 Daily Material ETA & ETA-Change Notifications', 'notifyMaterialETA (daily) and notifyETAChange (on change) alert scheduling/purchasing when Online material ETAs are overdue, within 48h, or revised.', 'Fewer material-delay surprises before job start.', '✅ Live'],
            ['🆕 What\'s New Announcements (role-filtered)', 'WhatsNewFeature entries with visible_roles multi-picker; navbar popover shows entries published after the user\'s last_seen_whats_new_at.', 'Targeted feature rollouts per role.', '✅ Live'],
            ['🆕 Master Calendar with Map View', 'Master Calendar plots all jobs geographically using cached geocodes (GeocodeCache).', 'Visual territory planning across all active jobs.', '✅ Live'],
            ['🆕 Tax Rate Settings & Passcode Gate', 'Admin-managed tax rates per region; RolePIN / PasscodeGate security for sensitive actions with PIN lockout tracking.', 'Region-accurate taxes; elevated-action security.', '✅ Live'],
          ]}
        />
      </SubSection>

      <SubSection title="What's New in v7.0 (July 21, 2026)">
        <Table
          headers={['Area', 'Change', 'Impact', 'Status']}
          rows={[
            ['🆕 Lead Auto-Progression on Interaction', 'New "Auto-Progress Lead on Interaction" workflow triggers on LeadActivity creation. If the activity type is phone_call, email, or follow_up AND the lead\'s current status is "New", it is automatically updated to "In Progress" via the autoProgressLead backend function.', 'Leads advance automatically on first contact — no manual status update required.', '✅ Live Jul 21, 2026'],
            ['🆕 Quote Footer Text Updates', 'Two changes to the quote preview footer and printed scope PDF: (1) Removed "Taxes may apply based on your jurisdiction" line. (2) Changed "Home Depot Authorized Contractor" to "Home Depot\'s National Renovator". Both the on-screen footer and the emailed/printed HTML scope document were updated.', 'Branding alignment with correct Home Depot partnership designation.', '✅ Live Jul 21, 2026'],
            ['🆕 Filter Result Count — Quotes & Leads Tables', 'When any filter is active on the Quotes Dashboard (/quotes) or Leads page (/leads), a result count is now displayed above the table: e.g. "Showing 12 quotes matching your filters". Count updates live as filters change. Hidden when no filters are active.', 'Users instantly see how many records match their active filters.', '✅ Live Jul 21, 2026'],
          ]}
        />
      </SubSection>

      <SubSection title="What's New in v6.0 (July 2026)">
        <Table
          headers={['Area', 'Change', 'Impact', 'Status']}
          rows={[
            ['🆕 VOC Review Workflow', 'Full Voice-of-Customer review system. PM can request VOC review after project completion. Consultant approves/declines. If approved, system sends a survey email to the customer. Public VocResponse page (/voc-response/:id) lets customers submit survey responses. processVocResponse and requestVocReview backend functions added. Quote entity updated with voc_review_status, voc_review_requested_at, voc_review_responded_at, voc_customer_email_sent fields.', 'Automated customer satisfaction collection — no manual follow-up required.', '✅ Live'],
            ['🆕 Payroll Module (/payroll)', 'New Payroll page for admins. Manages PayrollRecord entity per employee per pay period. Tracks base_salary, commission_amount (pulled from quote reports), bonuses, deductions, gross_pay, net_pay. Status: Draft → Approved → Paid. Admin can approve and mark as paid. Includes pay period filtering and CSV export.', 'End-to-end payroll management integrated with commission data.', '✅ Live'],
            ['🆕 HD Lead Intake Dashboard (/hd-intake)', 'New Home Depot Lead Intake Dashboard. Displays all HDLeadIntakeLog records showing lead import history, status, and errors. Admin can view parsed lead emails, import counts, and failures. Replaces manual SharePoint checking for lead intake status.', 'Visibility into lead pipeline health from HD email parsing.', '✅ Live'],
            ['🆕 Quotes Dashboard (/quotes)', 'Dedicated Quotes Dashboard page separate from the main dashboard. Supports advanced filtering, status grouping, and bulk operations. Includes "Credit Back" dialog flow for creating negative-value adjustment lines on add-on contracts. Add-on contract creation from any sold quote.', 'Dedicated quote management hub for admin and sales managers.', '✅ Live'],
            ['🆕 Add-On Contracts & Credit Back Flow', 'Add-on contracts are created from the Quotes Dashboard by duplicating a sold parent quote and resetting totals. A "Credit Back" dialog lets users select existing line items to credit (negate) on the new add-on quote. Negative line items are created with "CREDIT —" prefix and marked is_custom: true. parent_quote_id links the two contracts.', 'Complex scope amendments and partial refunds can be managed as add-on contracts.', '✅ Live'],
            ['🆕 Scheduling Call Actions', 'Three new call-tracking fields on Quote: called_customer (initial contact), called_tentative_start (communicated tentative date), called_confirmed_start (confirmed date). Scheduling dashboard updated with "Call Customer", "Tentative Start Call", and "Confirmed Start Call" action buttons. Scheduling notes log (array) stores timestamped notes per quote. Triggering Tentative Start Call now moves quote to "Needs Action" grid.', 'Full call log for scheduling communications — no external call tracking needed.', '✅ Live'],
            ['🆕 Project Manager Role & PM Checklist', 'PM checklist (pm_checklist object on Quote) tracks operational milestones for each project. Project Manager view in Scheduling Dashboard shows PM-specific checklist items. VOC review request initiated by PM. ProjectManagerView component added.', 'Project Managers now have a dedicated workflow within the scheduling module.', '✅ Live'],
            ['🆕 Agent Learning Page (/agent-learning)', 'New page for admins to manage AgentLearningNote entity — capture lessons learned that feed back into AI agents (support agent, rough materials advisor, etc.). Notes are tagged by category and visible to relevant agents.', 'Continuous improvement loop for AI agents based on real operational experience.', '✅ Live'],
            ['🆕 System Overview Page (/system-overview)', 'New admin-only page showing a high-level visual overview of the entire OS: entity counts, automation status, backend function inventory, connector health, and a live system health summary.', 'Single-pane glass for system administrators to monitor platform health.', '✅ Live'],
            ['🆕 Save Race Condition Guard (Quote Builder)', 'Added a concurrent-save guard to QuoteBuilder.saveQuote: if saving is already in progress (saving === true), any subsequent save call returns false immediately. Prevents parallel delete/create cycles that caused line item duplication (confirmed: Kim Porter TC-7084 case).', 'Eliminates service line item duplication on rapid saves or double-clicks.', '✅ Live July 20, 2026'],
            ['🆕 VocResponse Public Page (/voc-response/:id)', 'Public (no-auth) page for customers to submit VOC survey responses. Accessed via a link sent in the VOC survey email. Calls processVocResponse backend function.', 'Customers can submit survey responses without creating an account.', '✅ Live'],
            ['🆕 Scheduling Notes Log', 'scheduling_notes array field on Quote. Each entry has text, author, timestamp. Scheduling team can add notes to any quote from the scheduling dashboard. Notes are timestamped and author-tagged.', 'Full internal communication log per project within the scheduling workflow.', '✅ Live'],
            ['🆕 Gantt Chart & Project Timeline', 'GanttChart and ProjectTimeline components added to Scheduling Dashboard. Visualize all scheduled jobs across a week/month view. GanttJobPopover shows job details on hover.', 'Visual capacity planning for scheduling team.', '✅ Live'],
            ['🆕 HR Portal Expanded (/hr/*)', 'HR Portal now has sub-pages: Staff Directory (/hr/staff), Installer Directory (/hr/installers), Compliance (/hr/compliance), Legal (/hr/legal), Document Repository (/hr/documents). Each managed by dedicated page components.', 'Full HR sub-module with dedicated pages for each HR function.', '✅ Live'],
            ['🆕 Finance Hub (/finance)', 'Consolidated Finance Hub replacing FinanceDashboard. Includes sub-tabs: Payment Summary, Overdue Payments, Payment Alerts, Payment Holds, Financial Operations, Contractor Payments, Invoice Reconciliation.', 'Single hub for all finance operations.', '✅ Live'],
            ['🆕 Purchasing Dashboard (/purchasing)', 'Dedicated Purchasing Dashboard with PO tracking, vendor management, purchasing checklist, action items, and daily briefing summary. Separate from Material Orders page.', 'Dedicated procurement hub for PO Orderers.', '✅ Live'],
            ['🆕 Backend Function Count — 85+ Confirmed', 'New functions added since v5.0: processVocResponse, requestVocReview, notifyBadgeExpiry, notifyPermitRequired, notifyPmRoughMaterialsReady, sendOnboardingEmail, hdLeadIntake, saveRoughMaterials, cancelQuote, getTradeScopePdfUrl, notifyETAChange, checkSchedulingReadiness, backfillLeadNumbers, migrateSubcontractorTrades, notifyScopeReviewApproved. Total: 85+.', 'Function inventory updated. New functions formally documented.', '✅ Verified July 20, 2026'],
            ['🆕 Quote Label Editor', 'Consultants and admins can add a custom label/nickname to any quote (quote_label field). Displayed next to the quote number in all list views and in the quote builder header.', 'Easier quote identification in large pipelines.', '✅ Live'],
            ['🆕 Rep Assign Picker', 'Admin can reassign a quote to a different sales rep via a searchable dropdown (RepAssignPicker component) in the Quote Builder details section. Syncs sales_rep_name, sales_rep_email, sales_rep_phone fields.', 'Quote reassignment without having to manually edit three fields.', '✅ Live'],
            ['🆕 VOC Performance Card (Dashboard)', 'VocPerformanceCard component on main Dashboard showing VOC response rate, average satisfaction score, and pending VOC requests.', 'At-a-glance VOC metrics on the main dashboard.', '✅ Live'],
            ['🆕 Notification Bell Improvements', 'NotificationBell component updated with categorized notification types, unread count badge, and quick-action links directly to the relevant quote or workflow step.', 'Faster navigation from notification to action.', '✅ Live'],
            ['🆕 Stale Quotes Page (/stale-quotes)', 'Admin-only page to identify and bulk-delete stale Pending quotes. Configurable age threshold. Supports bulk-select and cascading removal of associated line items. (Carried forward from v5.0 — now fully documented.)', 'Proactive pipeline hygiene for admins.', '✅ Live'],
          ]}
        />
      </SubSection>

      <SubSection title="What's New in v5.0 (June 19, 2026)">
        <Table
          headers={['Area', 'Change', 'Impact', 'Status']}
          rows={[
            ['🆕 Role Rename: Sales Rep → Consultant', '"Sales Rep" label renamed to "Consultant" across all UI. Underlying role key stays "user". No database migration required.', 'All UI references now show "Consultant". Functionally identical.', '✅ Live Jun 19, 2026'],
            ['🆕 Stale Quotes Admin Page (/stale-quotes)', 'Admin-only page for identifying and bulk-deleting stale Pending quotes older than a configurable threshold. Cascading removal of associated service/material line items.', 'Admins can proactively clean up abandoned pipelines.', '✅ Live'],
            ['🆕 Support Ticket System', 'SupportChat (/support) for users to submit tickets. SupportTickets (/support-tickets) for admin tracking. notifySupportRequest routes tickets to techsupport@. replySupportTicket for admin responses.', 'Users can escalate issues in-app. Admin has a full ticket dashboard.', '✅ Live'],
            ['🆕 Rough Materials Advisor (AI Agent)', 'AI agent (rough_materials_advisor) at /rough-materials-advisor. Analyzes sold quotes and generates rough material lists saved to RoughMaterialList/RoughMaterialItem entities. CSV export available.', 'Automates rough material estimation.', '✅ Live'],
            ['🆕 SharePoint Material Orders Export', 'exportMaterialOrdersToSharePoint function syncs material line items to a "MaterialOrders" SharePoint list. Supports incremental updates.', 'Material procurement data is now exportable to SharePoint.', '✅ Live'],
            ['🆕 Commission Tracker (Sales Dashboard)', 'CommissionTracker component for Consultants. Shows commission earned per quote, paid/unpaid status, and totals.', 'Consultants can self-track their commission pipeline.', '✅ Live'],
            ['🆕 Consultant Paid Tracking (Finance)', 'consultant_paid, consultant_paid_date, consultant_paid_by fields on Quote. PaymentSummary updated with Consultant Payout column.', 'End-to-end commission payout tracking.', '✅ Live'],
            ['🆕 Private Leads (PL-XXXXXX)', 'Consultants can mark leads as "Private" — auto-generates PL-XXXXXX booking ID. Supports referral leads alongside HD leads.', 'Unified workflow for all lead sources.', '✅ Live'],
            ['🆕 Optional Line Items + Loan Estimate', 'Quote Builder supports an "Optional" section with monthly loan estimates shown in QuotePreview and print documents.', 'Consultants can present financing options.', '✅ Live'],
            ['🆕 Backend Function Count — 72 Confirmed', 'exportMaterialOrdersToSharePoint, notifySupportRequest, replySupportTicket, saveRoughMaterials added since v4.0. Total: 72.', 'Function inventory updated.', '✅ Verified Jun 19, 2026'],
          ]}
        />
      </SubSection>

      <SubSection title="Cumulative Version History">
        <Table
          headers={['Version', 'Date', 'Key Theme', 'Major Additions']}
          rows={[
            ['v1.0', 'Initial build', 'Core Platform', 'Lead intake, Quote Builder, Contract signing, Payment tracking, Scheduling'],
            ['v2.0', 'May 14, 2026', 'Automation Audit', 'ScopePanel bug fix, stale approval alerts, weekly rep summary, automation audit'],
            ['v3.0', 'Jun 12, 2026 (AM)', 'Analytics & AI', 'Win/Loss tracking, Competing Quote analytics, DocRaptor PDFs, data_admin role, Action Pins, AI feed summaries'],
            ['v4.0', 'Jun 12, 2026 (PM)', 'Full Inventory Audit', '69 backend functions verified, Stripe vault, VendorCredential tracking, all undocumented features captured'],
            ['v5.0', 'Jun 19, 2026', 'Consultant Ops & Support', 'Role rename to Consultant, stale quotes, support tickets, rough materials advisor, SharePoint material orders, commission payout, private leads'],
            ['v6.0', 'Jul 20, 2026', 'VOC, Payroll & Scheduling Ops', 'VOC review workflow, Payroll module, HD Intake dashboard, Quotes Dashboard, Add-On/Credit Back, PM role, scheduling call actions, agent learning, save guard, 85+ functions'],
            ['v7.0', 'Jul 21, 2026', 'Automation & UX Polish', 'Lead auto-progression on interaction, quote footer branding update, filter result counts on Quotes & Leads tables, autoProgressLead backend function added'],
            ['v8.0', 'Sep 10, 2026', 'Roles, Messages & Operational Automation', 'contract_admin & senior_project_manager roles, unified Messages inbox, Finance Hub restructure + manual contract sign override + QuickBooks sync, Manager Overview tabbed analytics (Leads/Revenue/Profitability/Regions), decoupled contractor assignment, scope-change flagging + delta rough materials, automated rough materials on P1, HR time-off/leave coverage, daily ETA & ETA-change alerts, What\'s New role-filtered announcements, Master Calendar map view, 35+ live automations, 150+ backend functions'],
          ]}
        />
      </SubSection>

      <SubSection title="Version Summary">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
          {[
            { label: 'Roles', value: '12' },
            { label: 'Live Automations', value: '35+' },
            { label: 'Backend Functions', value: '150+' },
            { label: 'Known Issues', value: '5' },
          ].map(stat => (
            <div key={stat.label} className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-center">
              <div className="text-2xl font-bold text-orange-500">{stat.value}</div>
              <div className="text-xs text-slate-500 mt-1">{stat.label}</div>
            </div>
          ))}
        </div>
        <Alert type="success">
          <strong>v8.0 Audit (September 10, 2026):</strong> Two new roles (contract_admin, senior_project_manager), unified Messages inbox, Finance Hub tab restructure with manual contract-sign override and QuickBooks invoice sync, Manager Overview tabbed analytics (Leads/Revenue/Profitability/Regions), decoupled contractor assignment via scope line items, scope-change flagging with delta rough-materials regeneration, automated rough materials on P1 verification, HR time-off/leave coverage, daily material ETA & ETA-change alerts, role-filtered What's New announcements, Master Calendar map view, and tax rate / passcode security. 35+ live automations, 150+ backend functions confirmed.
        </Alert>
      </SubSection>

      <SubSection title="Open Issues (Carried Forward + New)">
        <ol className="text-sm text-slate-700 space-y-2 list-decimal list-inside bg-slate-50 p-4 rounded border">
          <li><strong>[CARRIED] Fix notifyAdminCustomLineItemPending</strong> — Replace <code>base44.integrations.Core.SendEmail</code> with <code>base44.asServiceRole.integrations.Core.SendEmail</code>.</li>
          <li><strong>[CARRIED] Fix notifyTradeScheduled finance notifications</strong> — Add <code>u.role === 'finance'</code> to the financeUsers filter.</li>
          <li><strong>[CARRIED] Convert signed contract email to PDF</strong> — DOCRAPTOR_API_KEY is set — wire into sendSignedContractNotification.</li>
          <li><strong>[CARRIED] Add contractor job assignment notifications</strong> — No notifications when assigned_contractor_name changes on ScopeLineItem.</li>
          <li><strong>[CARRIED] Lead status not synced when Quote is Sold</strong> — The linked Lead status stays at its last value when a Quote becomes Sold. Add entity automation on Quote update (status=Sold) to update Lead.status = "Sold". (Note: Lead auto-progression from New → In Progress on interaction was added in v7.0, but Sold sync remains open.)</li>
        </ol>
      </SubSection>
    </div>
  );
}