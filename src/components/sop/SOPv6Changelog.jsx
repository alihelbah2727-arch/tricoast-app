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
        <strong>AUDIT DATE:</strong> October 16, 2026 (v9.0). Captures all changes since v8.0: AI Lead Calling (Vapi) with route-aware appointment booking, quote line-item de-duplication, server-side quote search, AFS (After-Signing) configurator with per-user drafts, rough-material list deletion cascade, route planner preferences, lead-type intake controls, manual job archiving, contractor acceptance verification, email normalization, and address validation. 200+ backend functions, 68+ live automations/workflows.
      </Alert>

      <SubSection title="What's New in v9.0 (October 16, 2026)">
        <Table
          headers={['Area', 'Change', 'Impact', 'Status']}
          rows={[
            ['🆕 AI Lead Calling (Vapi)', 'Full automated outbound qualification-call system. AICallQueue + AICallLog entities drive the /ai-calling dashboard. Vapi integration places calls, transcribes, scores qualification (0-100), and routes outcomes (Hot/Qualified/Nurture/Not Qualified). processAICallQueue, startLeadQualificationCall, receiveVapiCallWebhook, processLeadCallOutcome handle the lifecycle. Consultant identified by name and role in calling scripts. Appointment suggestions in day-spread format (up to 3 times, 90-min minimum gaps). Store filters and route-aware scheduling (findBestAppointment) supported.', 'Automated lead qualification at scale without manual dialing.', '✅ Live'],
            ['🆕 Route-Aware Appointment Booking', 'findBestAppointment + vapiCheckAvailability + vapiBookAppointment use OSRM drive-time constraints, consultant working hours, max drive minutes, and existing appointments to suggest viable site-visit slots. AI calling scripts present up to 3 appointment options with 90-minute minimum gaps between starts.', 'Smarter, geographically feasible site-visit scheduling.', '✅ Live'],
            ['🆕 Quote Line-Item De-Duplication', 'saveQuoteLineItems now collapses identical service/material rows (same name, type, price, quantity, optionality) before persisting, and mergeQuotes de-duplicates service and material lines across source quotes before copying into the merged contract. Merged totals computed from the de-duplicated set so shared lines are counted once.', 'Eliminates doubled line items on rapid saves and quote merges.', '✅ Live'],
            ['🆕 Server-Side Quote Search', 'QuotesDashboard switched from loading up to 100,000 records to server-side $regex search capped at 500 results, preventing read-capacity exhaustion (429 errors) that was making quotes slow/inaccessible.', 'Quotes dashboard stays fast and reliable at scale.', '✅ Live'],
            ['🆕 AFS (After-Signing) Configurator', 'Dedicated configurator for creating add-on (AFS) quotes from sold parent contracts. AfsConfiguratorDraft entity autosaves per-user, per-parent drafts. Material changes treated as separate full-credit and full-charge entries (not net price difference). Material headers always show _orig_quantity. Header info decoupled from change inputs. Navigation away from AFS preview restricted. AFS add-ons inherit condo info but exclude parent contingency.', 'Structured post-sale scope adjustments with audit trail.', '✅ Live'],
            ['🆕 Rough Material List Deletion Cascade', 'Admins and Project Managers can delete RoughMaterialList records. Deletion cascades to remove associated RoughMaterialItem and mirror MaterialLineItem records (linked via rough_material_list_id) to prevent orphans.', 'Clean removal of rough material lists without orphaned PO lines.', '✅ Live'],
            ['🆕 Route Planner Preferences', 'Route planner preferences (start/finish times, shortest/furthest order, office return to 4 Abacus Road, toll/highway avoidance) stored in User.route_planner_prefs. Supports saved defaults and per-route overrides. Public OSRM used with explicit notice that toll/highway avoidance toggles are unsupported and unapplied. StoreCatalog store_hours_open/close validate route finish times (fallback 06:00-22:00).', 'Consistent route planning with saved personal defaults.', '✅ Live'],
            ['🆕 Lead-Type Intake Controls', 'LeadTypeIntakeControl entity provides per-lead-type intake toggles (global + store-specific overrides). When a lead type is paused, incoming leads of that type are held out (not created) across all intake routes (Outlook email, Home Depot API). Enforced consistently at every lead-intake entry point.', 'Granular control over which lead types flow into the system.', '✅ Live'],
            ['🆕 Manual Job Archiving', 'Scheduling can manually archive completed jobs (manually_archived flag). Archived jobs leave the active scheduling tree and appear in the Archived tab, independent of the soft-delete flag so the record stays fully recoverable. Unarchive action returns the job to active scheduling.', 'Clean separation of active vs completed jobs in scheduling.', '✅ Live'],
            ['🆕 Contractor Acceptance Verification', 'Contractors acknowledge/accept job assignments (job_accepted_by_contractor). Scheduling team verifies contractor acceptance (contractor_acceptance_verified) — required before scheduling when within 2 weeks of job start. Weekly unaccepted-job alert (notifyUnacceptedJobs) surfaces jobs not yet accepted.', 'No job starts without confirmed contractor buy-in.', '✅ Live'],
            ['🆕 Email Normalization & Address Validation', 'All email input fields normalize to trimmed lowercase automatically. Lead creation flows enforce City and Postal Code presence. Shared addressVariants utility normalizes messy Canadian address strings for geocoding consistency. Nominatim geocoding with GeocodeCache caching.', 'Canonical data and consistent routing across the OS.', '✅ Live'],
            ['🆕 Server-Side KPI Lead Counts', 'Dashboard KPI lead counts switched from list-length to server-side Lead.count() queries to bypass the 200-record page cap, ensuring accurate totals.', 'Accurate dashboard metrics regardless of record volume.', '✅ Live'],
            ['🆕 Scope Condo Charge (Decoupled)', 'scope_condo_charge_enabled on Quote is a scheduling-only condo surcharge toggle, decoupled from the sales-side condo_charge_enabled so scheduling can apply/remove a condo surcharge on a trade scope without flipping the Quote Builder toggle.', 'Scheduling flexibility without affecting sales-side pricing.', '✅ Live'],
            ['🆕 Resolved Carried-Forward Issues', 'notifyAdminCustomLineItemPending (asServiceRole fix), contractor job assignment notifications (notifyContractorJobAssigned), and Lead status sync on Quote Sold (syncLeadStatusOnQuoteSold) are now live. Remaining open: notifyTradeScheduled finance notifications, signed contract PDF conversion.', 'Three long-standing open issues closed.', '✅ Live'],
          ]}
        />
      </SubSection>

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
            ['v9.0', 'Oct 16, 2026', 'AI Calling & Data Reliability', 'AI Lead Calling (Vapi) with route-aware appointment booking, quote line-item de-duplication, server-side quote search, AFS configurator with per-user drafts, rough-material list deletion cascade, route planner preferences, lead-type intake controls, manual job archiving, contractor acceptance verification, email normalization, address validation, server-side KPI counts, 68+ live automations, 200+ backend functions'],
          ]}
        />
      </SubSection>

      <SubSection title="Version Summary">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
          {[
            { label: 'Roles', value: '12' },
            { label: 'Live Automations', value: '68+' },
            { label: 'Backend Functions', value: '200+' },
            { label: 'Known Issues', value: '2' },
          ].map(stat => (
            <div key={stat.label} className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-center">
              <div className="text-2xl font-bold text-orange-500">{stat.value}</div>
              <div className="text-xs text-slate-500 mt-1">{stat.label}</div>
            </div>
          ))}
        </div>
        <Alert type="success">
          <strong>v9.0 Audit (October 16, 2026):</strong> AI Lead Calling (Vapi) with route-aware appointment booking, quote line-item de-duplication (saveQuoteLineItems + mergeQuotes), server-side quote search, AFS configurator with per-user drafts, rough-material list deletion cascade, route planner preferences, lead-type intake controls, manual job archiving, contractor acceptance verification, email normalization, address validation, and server-side KPI counts. 68+ live automations, 200+ backend functions confirmed. Three carried-forward issues resolved (custom line item notifications, contractor job assignment notifications, lead status sync on sold).
        </Alert>
      </SubSection>

      <SubSection title="Open Issues (Carried Forward + New)">
        <Alert type="success">
          <strong>Resolved in v9.0:</strong>
          <ul className="list-disc list-inside mt-1 space-y-0.5">
            <li>✅ notifyAdminCustomLineItemPending — switched to base44.asServiceRole.integrations.Core.SendEmail (fixed July 21, 2026).</li>
            <li>✅ Contractor job assignment notifications — notifyContractorJobAssigned now fires when a trade is assigned with a start date.</li>
            <li>✅ Lead status sync on Quote Sold — syncLeadStatusOnQuoteSold automation now updates the linked Lead status when a Quote becomes Sold.</li>
          </ul>
        </Alert>
        <ol className="text-sm text-slate-700 space-y-2 list-decimal list-inside bg-slate-50 p-4 rounded border">
          <li><strong>[OPEN] Fix notifyTradeScheduled finance notifications</strong> — Add <code>u.role === 'finance'</code> to the financeUsers filter so Finance role users receive the 2nd-payment verification reminder.</li>
          <li><strong>[OPEN] Convert signed contract email to PDF</strong> — DOCRAPTOR_API_KEY is set — wire into sendSignedContractNotification so customers receive a PDF instead of an .html attachment.</li>
          <li><strong>[NEW] Scheduler badges missing for some users</strong> — Some users assigned to districts are missing badges in the Scheduling Hub despite being assigned to districts. Under investigation.</li>
          <li><strong>[NEW] Inbound email capture inactive since Sept 23</strong> — Outlook lead-email parsing stopped capturing new leads around September 23. Requires connector re-authorization or webhook re-registration. Leads continue to flow via the Home Depot API path in the interim.</li>
        </ol>
      </SubSection>
    </div>
  );
}