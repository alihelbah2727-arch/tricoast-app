import React from 'react';
import { SOPChecklist, SOPAlert, SOPWorkflowDiagram } from '@/components/sop/SOPComponents';

const SubSection = ({ title, children }) => (
  <div className="mb-6">
    <h3 className="text-base font-semibold text-slate-700 mb-2">{title}</h3>
    {children}
  </div>
);

const InlineLink = ({ to, label }) => (
  <a href={to} className="inline-flex items-center gap-1 text-orange-600 hover:text-orange-700 underline font-medium text-sm" onClick={e => { e.preventDefault(); window.location.href = to; }}>
    {label} →
  </a>
);

const ScreenshotPlaceholder = ({ label, page }) => (
  <div className="border-2 border-dashed border-slate-300 rounded-lg p-6 text-center bg-slate-50 mb-4">
    <div className="text-slate-400 text-sm mb-1">📷 Screenshot / GIF Placeholder</div>
    <div className="text-slate-600 text-xs font-medium">{label}</div>
    {page && <div className="mt-2"><InlineLink to={page} label="Open this page" /></div>}
  </div>
);

// ─── MODULE: QUOTE BUILDER ────────────────────────────────────────────────────
export function SOPModuleQuoteBuilder() {
  return (
    <div>
      <SOPAlert type="info">
        <strong>Pages:</strong> <InlineLink to="/quote/new" label="New Quote" /> · <InlineLink to="/quotes" label="Quotes Dashboard" /> · <InlineLink to="/quote-preview/:id" label="Quote Preview" />
      </SOPAlert>

      <SubSection title="Overview">
        <p className="text-sm text-slate-600 mb-2">
          The Quote Builder is the central tool for creating renovation quotes, managing service and material line items, applying pricing, generating contracts, and tracking quote status through the full sales lifecycle.
        </p>
      </SubSection>

      <SubSection title="Key Features (v6.0)">
        <ul className="text-sm text-slate-700 space-y-1 list-disc list-inside bg-slate-50 p-3 rounded border">
          <li><strong>Service Line Items:</strong> Catalog-backed + custom items. Custom items require admin approval (Pending → Approved/Rejected). Scope assignments (Labour/Plumbing/Electrical/HVAC) per line item.</li>
          <li><strong>Material Line Items:</strong> Finished and Rough Materials tabs. SKU lookup via Home Depot search. AFS (After-Signing) price tracking for material cost reconciliation.</li>
          <li><strong>Quote Label Editor:</strong> Add a custom nickname to any quote for easier identification.</li>
          <li><strong>Rep Assign Picker:</strong> Admin can reassign a quote to a different consultant via searchable dropdown.</li>
          <li><strong>Concurrent Save Guard:</strong> Save is blocked if a previous save is still in progress — prevents line item duplication.</li>
          <li><strong>Version History:</strong> Save named version snapshots. Restore any prior version.</li>
          <li><strong>Merge Quotes:</strong> Combine multiple quotes into a single merged contract (for multi-scope projects).</li>
          <li><strong>Add-On Contracts:</strong> Create add-on contracts from the Quotes Dashboard. Parent quote linked via parent_quote_id.</li>
          <li><strong>Credit Back Flow:</strong> When creating an add-on, select existing line items to credit (negate) — creates "CREDIT —" prefixed negative lines.</li>
          <li><strong>Optional Line Items:</strong> Items in the Optional section are excluded from totals but shown in the quote preview with a monthly loan estimate.</li>
          <li><strong>Strata/Condo Permit:</strong> Toggle "Condo Property" → prompts to add a General Permit line item (BC region only).</li>
          <li><strong>Documentation Compliance:</strong> Sold quotes without a Drawing or Photo attachment are flagged. Blocks commission until resolved or overridden by admin.</li>
          <li><strong>Approval Gate:</strong> Reps flagged as "requires_quote_approval" cannot send quotes until admin approves.</li>
          <li><strong>AFS Difference:</strong> When price_per_unit_sold is set on a material, the difference from original is added to the subtotal and excluded from commission calculation.</li>
        </ul>
      </SubSection>

      <ScreenshotPlaceholder label="Quote Builder — Service Lines Section with Scope Assignments" page="/quote/new" />
      <ScreenshotPlaceholder label="Quotes Dashboard — Add-On & Credit Back Flow" page="/quotes" />

      <SubSection title="Quote Status Flow">
        <div className="font-mono text-xs bg-slate-900 text-green-400 p-4 rounded overflow-x-auto">
          <pre>{`New → Pending → Sent → Sold → Sold Paid in Full
                              ↓ (also)
                           Merged / Cancelled`}</pre>
        </div>
        <ul className="text-sm text-slate-700 space-y-1 list-disc list-inside mt-2">
          <li><strong>Pending:</strong> Quote created from site visit. Being built by consultant.</li>
          <li><strong>Sent:</strong> Quote emailed to customer. Blocked if custom items are Pending approval.</li>
          <li><strong>Sold:</strong> Both consultant and customer signatures present. Triggers contract notification.</li>
          <li><strong>Sold Paid in Full:</strong> All three payment milestones verified.</li>
          <li><strong>Merged:</strong> Quote was merged into another quote (parent/child relationship).</li>
          <li><strong>Cancelled:</strong> Quote cancelled via admin-only Cancel Quote dialog.</li>
        </ul>
      </SubSection>

      <SOPChecklist
        title="Quote Builder Checklist (Consultant)"
        items={[
          'Select correct Renovation Type and Region',
          'Confirm store number (or mark as Private Lead)',
          'Set site visit date',
          'Add all service line items (catalog preferred over custom)',
          'Set scope assignments for each line item (Labour/Plumbing/Electrical/HVAC)',
          'Custom items: ensure approval_status = Pending',
          'Add all material line items with name, SKU, unit price, quantity',
          'Upload at least one Drawing OR Photo attachment',
          'Review calculations panel — verify totals and tax',
          'Add optional line items if presenting financing options',
          'Save quote before sending',
          'Send via "Send PDF Link" using connected Outlook account',
          'After customer signs: ensure both signatures present before marking Sold',
        ]}
        downloadable
        templateName="quote-builder-checklist"
      />
    </div>
  );
}

// ─── MODULE: SCHEDULING ────────────────────────────────────────────────────────
export function SOPModuleScheduling() {
  return (
    <div>
      <SOPAlert type="info">
        <strong>Page:</strong> <InlineLink to="/scheduling" label="Scheduling Dashboard" /> · <InlineLink to="/operations" label="Operations Dashboard" />
      </SOPAlert>

      <SubSection title="Call Actions (v6.0 New)">
        <p className="text-sm text-slate-600 mb-2">Three call-tracking actions are now available on each quote in the Scheduling Dashboard:</p>
        <div className="grid md:grid-cols-3 gap-3 mb-3">
          {[
            { label: '📞 Call Customer', field: 'called_customer', desc: 'Initial contact after quote is sold. Log that you have reached out to the customer to introduce the project.' },
            { label: '📞 Tentative Start Call', field: 'called_tentative_start', desc: 'Called customer to communicate a tentative project start date. Moves quote to "Needs Action" grid so follow-up is tracked.' },
            { label: '📞 Confirmed Start Call', field: 'called_confirmed_start', desc: 'Called customer to confirm the final project start date. All parties aligned.' },
          ].map(action => (
            <div key={action.label} className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div className="font-semibold text-slate-800 text-sm mb-1">{action.label}</div>
              <div className="text-xs text-slate-500 font-mono mb-1">Quote.{action.field}</div>
              <div className="text-xs text-slate-600">{action.desc}</div>
            </div>
          ))}
        </div>
      </SubSection>

      <SubSection title="Scheduling Notes">
        <p className="text-sm text-slate-600">Each quote now has a <strong>Scheduling Notes</strong> log (array of timestamped entries). Use this to document communication, site access issues, material delays, contractor changes, or any scheduling decisions. Notes are visible to all scheduling team members and admins.</p>
      </SubSection>

      <SubSection title="Scheduling Actions — Full Reference">
        <p className="text-sm text-slate-600 mb-3">Each quote in the Scheduling Dashboard has an <strong>Actions</strong> dropdown with the following steps, executed in order. Some steps are locked until prior steps are completed.</p>
        <div className="space-y-2">
          {[
            {
              step: 1,
              label: 'Call Customer',
              field: 'called_customer',
              lock: null,
              desc: 'Initial contact with the customer after the quote is sold. Toggles called_customer = true. No email sent — call-log action only.',
              badge: 'Action',
            },
            {
              step: 2,
              label: 'Contact Customer — Tentative Start Date',
              field: 'called_tentative_start',
              lock: null,
              desc: 'Log that you have communicated a tentative start week to the customer. Automatically sends the Tentative Start email to the customer (see below). Also triggers the trade schedule dialog to set start dates.',
              badge: 'Action + Auto Email',
            },
            {
              step: 3,
              label: 'Assign Project Manager',
              field: 'project_manager_name',
              lock: 'Requires "Contact Customer — Tentative Start Date" first',
              desc: 'Opens a dialog to assign a Project Manager (role = project_manager) to the quote. Sets project_manager_name and project_manager_email on the Quote.',
              badge: 'Assignment',
            },
            {
              step: 4,
              label: 'Contact Customer — Confirmed Start Date',
              field: 'called_confirmed_start',
              lock: 'Requires "Contact Customer — Tentative Start Date" first',
              desc: 'Log that you have confirmed the exact start date with the customer. Automatically sends the Confirmed Start email (see below) plus the ISM weekly job starts email to all ISM recipients configured in Settings → Notifications.',
              badge: 'Action + Auto Email',
            },
            {
              step: 5,
              label: 'Send Scope to Contractor',
              field: null,
              lock: 'Requires "Contact Customer — Confirmed Start Date" first',
              desc: 'Opens the Send Scope dialog to send the trade scope document to a contractor. Select trade (Labour, Plumbing, Electrical, HVAC), assign/select a contractor from the active subcontractor list, choose a price visibility option (All Options, Totals & Mgmt Fee, Totals Only, Mgmt Fee Only, or General Labour PDF), and send via the sendScopePDF backend function.',
              badge: 'Dialog',
            },
            {
              step: 6,
              label: 'Send Tentative Start Email',
              field: null,
              lock: 'Requires "Contact Customer — Tentative Start Date" first',
              desc: 'Manually re-sends the Tentative Start email to the customer. The email includes the tentative start week, renovation package instructions (scope, materials, drawings), customer home guidelines, installation service schedule (9 AM–4 PM Mon–Fri), and washroom access policy.',
              badge: 'Email',
            },
            {
              step: 7,
              label: 'Send Confirmation Email',
              field: null,
              lock: 'Requires "Contact Customer — Confirmed Start Date" first',
              desc: 'Manually re-sends the Confirmed Start email to the customer. Includes confirmed start date, delivery details, elevator booking instructions (for condos), lockbox notice, and customer home/installation/washroom guidelines. Also auto-sends the ISM weekly job starts table email.',
              badge: 'Email',
            },
            {
              step: 8,
              label: 'Notes',
              field: 'scheduling_notes',
              lock: null,
              desc: 'Opens the Scheduling Notes panel to add, view, or delete timestamped internal notes on the quote. Notes are visible to all scheduling team members and admins. Each note records the author and timestamp.',
              badge: 'Notes Log',
            },
            {
              step: 9,
              label: 'Send Email to ISM',
              field: null,
              lock: null,
              desc: 'Manually sends the Weekly Job Starts table email to all ISM recipients configured in Settings → Notifications → ISM Recipients. The email shows all jobs starting in the same week as this quote\'s trade start date. Recipients are configured via AppSettings key "ism_email_recipients".',
              badge: 'Manual Email',
            },
          ].map(action => (
            <div key={action.step} className="flex gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="w-6 h-6 rounded-full bg-orange-500 text-white flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">{action.step}</div>
              <div className="flex-1">
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span className="font-semibold text-slate-800 text-sm">{action.label}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 font-medium">{action.badge}</span>
                  {action.lock && <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 font-medium">🔒 {action.lock}</span>}
                </div>
                {action.field && <p className="text-[10px] text-slate-400 font-mono mb-1">Quote.{action.field}</p>}
                <p className="text-xs text-slate-600">{action.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </SubSection>

      <ScreenshotPlaceholder label="Scheduling Dashboard — Call Actions & Notes Panel" page="/scheduling" />
      <ScreenshotPlaceholder label="Scheduling Dashboard — Gantt Chart View" page="/scheduling" />

      <SubSection title="Gantt Chart & Project Timeline">
        <p className="text-sm text-slate-600">The Gantt Chart (accessible from the Scheduling Dashboard) shows all active jobs plotted by trade start date across a rolling week/month window. Hover over any bar to see the GanttJobPopover with job details. Use this to visually identify scheduling conflicts before booking.</p>
      </SubSection>

      <SOPChecklist
        title="Scheduling Daily Checklist"
        items={[
          'Review notification bell for new "Ready for Scheduling" alerts',
          'Open Scheduling Dashboard → check "Needs Action" tab',
          'For each new job: review Scheduling Readiness Badge before booking',
          'Check Capacity Planning heat-map before setting trade start dates',
          'Check Gantt chart for conflicts in target week',
          'Set trade start dates and assign contractors per scope',
          'Log "Call Customer" action for newly scheduled jobs',
          'Log "Tentative Start Call" once date is communicated to customer',
          'Log "Confirmed Start Call" once date is finalized',
          'Add scheduling notes for any special instructions or issues',
          'Mark quote as "Actioned" once all trades are booked',
          'Coordinate with PO Orderer on material delivery deadlines',
        ]}
        downloadable
        templateName="scheduling-daily-checklist"
      />
    </div>
  );
}

// ─── MODULE: PURCHASING ────────────────────────────────────────────────────────
export function SOPModulePurchasing() {
  return (
    <div>
      <SOPAlert type="info">
        <strong>Pages:</strong> <InlineLink to="/purchasing" label="Purchasing Dashboard" /> · <InlineLink to="/material-orders" label="Material Orders" /> · <InlineLink to="/materials-status" label="Materials Status" /> · <InlineLink to="/vendors" label="Vendors" />
      </SOPAlert>

      <SubSection title="Purchasing Dashboard (v6.0 New)">
        <p className="text-sm text-slate-600 mb-2">The new Purchasing Dashboard consolidates all procurement activities into one hub:</p>
        <ul className="text-sm text-slate-700 space-y-1 list-disc list-inside bg-slate-50 p-3 rounded border">
          <li><strong>PO Tracking:</strong> Status of all open purchase orders across vendors.</li>
          <li><strong>Vendor Pending Orders:</strong> Items waiting to be ordered per vendor.</li>
          <li><strong>Purchasing Checklist:</strong> Daily procurement checklist with auto-progress tracking.</li>
          <li><strong>Action Items Panel:</strong> All materials requiring immediate action (no ETA, overdue, etc.).</li>
          <li><strong>Daily Briefing Summary:</strong> AI-generated summary of today's procurement priorities.</li>
        </ul>
      </SubSection>

      <ScreenshotPlaceholder label="Purchasing Dashboard — Daily Briefing & Action Items" page="/purchasing" />

      <SOPChecklist
        title="PO Orderer Daily Checklist"
        items={[
          'Review notification bell for material updates on Sold quotes',
          'Open Purchasing Dashboard → check Daily Briefing Summary',
          'Review Action Items panel for urgent orders',
          'Place orders at Home Depot for all pending Stock items',
          'For Online items: enter ETA date after ordering',
          'Check Materials Status page for overdue ETAs',
          'Confirm receipt of delivered materials — mark as "Received on site"',
          'Update Material Order status to "Complete" when all items received',
          'Check trade start dates — order materials 2+ days before start',
          'Review PO Tracking for any outstanding orders',
        ]}
        downloadable
        templateName="po-orderer-daily-checklist"
      />
    </div>
  );
}

// ─── MODULE: VOC REVIEWS ────────────────────────────────────────────────────────
export function SOPModuleVOC() {
  return (
    <div>
      <SOPAlert type="new">
        <strong>New in v6.0.</strong> The VOC (Voice of Customer) Review workflow automates post-project customer satisfaction collection.
      </SOPAlert>
      <SOPAlert type="info">
        <strong>Pages:</strong> Dashboard (VocPerformanceCard) · Quote Builder (VOC section after Sold) · Public: <InlineLink to="/voc-response/:id" label="/voc-response/:id" />
      </SOPAlert>

      <SubSection title="How It Works">
        <div className="text-sm text-slate-600 space-y-1 bg-slate-50 p-3 rounded border mb-3">
          <p><strong>1. PM Requests Review:</strong> After project completion, the Project Manager clicks "Request VOC Review" on the quote. Sets voc_review_status = "requested".</p>
          <p><strong>2. Consultant Responds:</strong> The assigned consultant receives an in-app notification. They can Approve or Decline the VOC request. Sets voc_review_status = "approved" or "declined".</p>
          <p><strong>3. Survey Email Sent:</strong> If approved, the system sends a survey email to the customer with a personalized link to /voc-response/:quoteId. Sets voc_customer_email_sent = true.</p>
          <p><strong>4. Customer Submits:</strong> Customer opens the public VocResponse page and fills out the satisfaction survey. Calls processVocResponse backend function.</p>
          <p><strong>5. Results Visible:</strong> VOC response data appears in the VocPerformanceCard on the admin/sales manager dashboard.</p>
        </div>
      </SubSection>

      <ScreenshotPlaceholder label="VOC Review Request — PM initiates, Consultant approves" page="/scheduling" />
      <ScreenshotPlaceholder label="VocPerformanceCard on Dashboard" page="/" />

      <SubSection title="VOC Status Values">
        <ul className="text-sm text-slate-700 space-y-1 list-disc list-inside">
          <li><strong>none:</strong> No VOC review initiated yet.</li>
          <li><strong>requested:</strong> PM has requested a review.</li>
          <li><strong>approved:</strong> Consultant approved — survey email sent to customer.</li>
          <li><strong>declined:</strong> Consultant declined the VOC request.</li>
        </ul>
      </SubSection>

      <SOPAlert type="warning">
        The VOC survey email can only be sent once per quote (voc_customer_email_sent flag prevents re-sends). If the customer did not receive it, check Email Logs and re-send manually if needed.
      </SOPAlert>
    </div>
  );
}

// ─── MODULE: AI FEATURES ────────────────────────────────────────────────────────
export function SOPModuleAI() {
  return (
    <div>
      <SOPAlert type="info">
        <strong>Pages:</strong> <InlineLink to="/rough-materials-advisor" label="Rough Materials Advisor" /> · <InlineLink to="/agent-learning" label="Agent Learning" /> · <InlineLink to="/support" label="Support Chat" />
      </SOPAlert>

      <SubSection title="AI Agents in Tri Coast OS">
        <div className="grid md:grid-cols-3 gap-3 mb-4">
          {[
            {
              name: 'Rough Materials Advisor',
              path: '/rough-materials-advisor',
              desc: 'Analyzes sold quotes and generates rough material lists using AI. Reads ServiceCatalog, MaterialLineItem, Material, Quote, and ServiceLineItem entities. Output saved to RoughMaterialList/RoughMaterialItem. CSV export available.',
              access: 'Admin, PO Orderer',
            },
            {
              name: 'Support Agent',
              path: '/support',
              desc: 'In-app AI support chat. Answers questions about the OS, workflows, and SOPs. Escalates to a human support ticket if needed. Backed by AgentLearningNote entity for continuous improvement.',
              access: 'All roles',
            },
            {
              name: 'Quote Comparison Agent',
              path: '/visualizer/comparison',
              desc: 'Analyzes competing quotes uploaded by consultants. Identifies strengths, weaknesses, and pricing gaps. Results stored in QuoteComparisonLog entity.',
              access: 'Admin, Consultant',
            },
          ].map(agent => (
            <div key={agent.name} className="bg-slate-50 border border-slate-200 rounded-lg p-4">
              <div className="font-semibold text-slate-800 text-sm mb-1">{agent.name}</div>
              <div className="text-xs text-orange-600 mb-2"><InlineLink to={agent.path} label="Open" /></div>
              <div className="text-xs text-slate-600 mb-2">{agent.desc}</div>
              <div className="text-xs text-slate-500"><strong>Access:</strong> {agent.access}</div>
            </div>
          ))}
        </div>
      </SubSection>

      <SubSection title="Agent Learning Page (v6.0 New)">
        <p className="text-sm text-slate-600 mb-2">
          The Agent Learning page (<InlineLink to="/agent-learning" label="/agent-learning" />) allows admins to capture operational lessons that feed back into AI agents. Each AgentLearningNote has a category, content, and is tagged to a specific agent. Use this to correct agent mistakes, add domain knowledge, or document edge cases the agents should handle.
        </p>
        <ul className="text-sm text-slate-700 list-disc list-inside space-y-1">
          <li>Notes are retrieved by agents at query time as additional context.</li>
          <li>Add notes whenever an agent gives an incorrect or incomplete answer.</li>
          <li>Tag notes to the correct agent (support_agent, rough_materials_advisor, etc.).</li>
        </ul>
      </SubSection>

      <SubSection title="AI Drawing Trace">
        <p className="text-sm text-slate-600">
          The <strong>traceDrawing</strong> backend function uses InvokeLLM with image analysis to extract wall segments and room measurements from uploaded floor plan photos. Accessible from the Drawing Pad in the Quote Builder (admin only). Results are displayed in a review panel before saving to the quote.
        </p>
      </SubSection>

      <ScreenshotPlaceholder label="Rough Materials Advisor — AI-generated material list" page="/rough-materials-advisor" />
    </div>
  );
}

// ─── MODULE: HR & COMPLIANCE ────────────────────────────────────────────────────
export function SOPModuleHR() {
  return (
    <div>
      <SOPAlert type="info">
        <strong>Pages:</strong> <InlineLink to="/hr" label="HR Portal" /> · <InlineLink to="/hr/staff" label="Staff Directory" /> · <InlineLink to="/hr/installers" label="Installer Directory" /> · <InlineLink to="/hr/compliance" label="Compliance" /> · <InlineLink to="/hr/legal" label="Legal" /> · <InlineLink to="/hr/documents" label="Documents" />
      </SOPAlert>

      <SubSection title="HR Sub-Modules (v6.0 Expanded)">
        <div className="grid md:grid-cols-2 gap-3 mb-4">
          {[
            { label: 'Staff Directory', path: '/hr/staff', desc: 'Full employee directory with role, department, contact info, and compliance status. Linked to Employee entity.' },
            { label: 'Installer Directory', path: '/hr/installers', desc: 'Directory of all registered installers/subcontractors. Filter by trade, region, compliance status.' },
            { label: 'Compliance', path: '/hr/compliance', desc: 'Track credential expiries (WSIB, Liability Insurance, HST, Red Seal, Electrical/Plumbing/HVAC License, Business License, HD Badge). checkCredentialExpiry automation runs daily.' },
            { label: 'Legal', path: '/hr/legal', desc: 'Legal documents, agreements, and policy records. Linked to HRDocument entity.' },
            { label: 'Document Repository', path: '/hr/documents', desc: 'Centralized document storage for employee documents, signed agreements, and HR records.' },
          ].map(m => (
            <div key={m.label} className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div className="font-semibold text-slate-800 text-sm mb-1">{m.label} <InlineLink to={m.path} label="→" /></div>
              <div className="text-xs text-slate-600">{m.desc}</div>
            </div>
          ))}
        </div>
      </SubSection>

      <SubSection title="Credential Expiry Monitoring">
        <p className="text-sm text-slate-600 mb-2">
          The <strong>checkCredentialExpiry</strong> scheduled automation runs daily and flags credentials expiring within 30 days. The <strong>notifyBadgeExpiry</strong> function sends alerts when Home Depot badges are about to expire. Admin receives in-app + email notifications.
        </p>
        <ul className="text-sm text-slate-700 list-disc list-inside">
          <li>Credential types tracked: Red Seal, Electrical/Plumbing/HVAC License, WSIB/WCB, Liability Insurance, Vehicle Insurance, HST Registration, Business License, Home Depot Badge.</li>
          <li>Each credential has: expiry_date, status (Active/Expiring Soon/Expired/No Expiry), alert_sent flag.</li>
          <li>Alert prevents double-notifications (alert_sent flag).</li>
        </ul>
      </SubSection>
    </div>
  );
}

// ─── MODULE: FINANCE HUB ────────────────────────────────────────────────────────
export function SOPModuleFinanceHub() {
  return (
    <div>
      <SOPAlert type="info">
        <strong>Pages:</strong> <InlineLink to="/finance" label="Finance Hub" /> · <InlineLink to="/payroll" label="Payroll" /> · <InlineLink to="/invoice-reconciliation" label="Invoice Reconciliation" /> · <InlineLink to="/payment-alerts" label="Payment Alerts" /> · <InlineLink to="/payment-holds" label="Payment Holds" />
      </SOPAlert>

      <SubSection title="Finance Hub (v8.0 Updated)">
        <p className="text-sm text-slate-600 mb-2">The Finance Hub consolidates all financial operations into a single page with a header icon card, a clean tab bar that wraps into multiple rows, and these tabs (role-restricted — <strong>contract_admin</strong> sees only Overview, Payments Summary, Contracts, Compliance, Credits, Quotes):</p>
        <ul className="text-sm text-slate-700 space-y-1 list-disc list-inside bg-slate-50 p-3 rounded border">
          <li><strong>Overview:</strong> Quick-access links to pages without a dedicated tab, plus finance pulse metrics.</li>
          <li><strong>Payments Summary:</strong> All sold quotes with payment milestone status. Filter by paid/unpaid.</li>
          <li><strong>Overdue Payments:</strong> Quotes with payment milestones overdue by 7+ days.</li>
          <li><strong>Payment Alerts:</strong> Automated alerts for upcoming payment deadlines.</li>
          <li><strong>Payment Holds:</strong> Quotes manually placed on hold pending payment resolution.</li>
          <li><strong>Contracts (Signed Contracts):</strong> Monitor signed/unsigned contracts. Finance, Admin, and Contract Admin can <strong>manually mark unsigned sold jobs as signed</strong> (audit logged via SignedContractUploadLog).</li>
          <li><strong>Compliance:</strong> Subcontractor compliance tracker (WSIB, liability insurance, license, HD badges).</li>
          <li><strong>Credits:</strong> Credits-applied reporting and commission deductions.</li>
          <li><strong>Quotes:</strong> Sold quotes with commission and margin detail (rep aggregated by email).</li>
          <li><strong>Subcontractor Payments:</strong> Subcontractor payment tracking and payout management.</li>
          <li><strong>Invoice Reconciliation:</strong> Match invoices to quotes and verify accuracy.</li>
          <li><strong>Reports (ERP & POS Analytics):</strong> Embedded tile with ERP vs POS payment status, store performance, and QuickBooks invoice-sync status.</li>
        </ul>
      </SubSection>

      <SubSection title="Payroll Module (v6.0 New)">
        <p className="text-sm text-slate-600 mb-2">
          The Payroll page (<InlineLink to="/payroll" label="/payroll" />) manages employee payroll records per pay period:
        </p>
        <ul className="text-sm text-slate-700 space-y-1 list-disc list-inside">
          <li>PayrollRecord entity: employee_id, pay_period_month/year, base_salary, commission_amount, bonuses, deductions, gross_pay, net_pay.</li>
          <li>Commission_amount can be pulled from QuoteReport data for the period.</li>
          <li>Status: Draft → Approved → Paid.</li>
          <li>Admin approves individual records, marks as paid with paid_date.</li>
          <li>Supports CSV export of payroll run.</li>
          <li>approved_by and approved_at fields track the approval chain.</li>
        </ul>
      </SubSection>

      <ScreenshotPlaceholder label="Finance Hub — Payment Summary Tab" page="/finance" />
      <ScreenshotPlaceholder label="Payroll — Draft → Approved → Paid workflow" page="/payroll" />

      <SOPChecklist
        title="Finance Daily Checklist"
        items={[
          'Check Finance Hub for overdue payment milestones',
          'Verify any received customer payments (enter amount + date + toggle Verified)',
          'Review Payment Alerts for upcoming deadlines',
          'Check Payment Holds for any resolution needed',
          'Review Invoice Reconciliation for unmatched invoices',
          'Monitor Contractor Payments for upcoming subcontractor payouts',
          'Weekly: Run payroll for the period — review commission_amount from quotes',
          'Weekly: Approve payroll records before marking as Paid',
        ]}
        downloadable
        templateName="finance-daily-checklist"
      />
    </div>
  );
}

// ─── SOP: PROJECT MANAGER ────────────────────────────────────────────────────────
export function SOPProjectManager() {
  return (
    <div>
      <SOPAlert type="new">
        <strong>New in v6.0.</strong> Project Manager responsibilities are now formally documented. The PM role operates within the Scheduling module.
      </SOPAlert>

      <SubSection title="Role Overview">
        <p className="text-sm text-slate-600 mb-2">
          The Project Manager (PM) oversees active projects post-sale. They track operational milestones, request VOC reviews after project completion, and coordinate between scheduling and on-site trades. The PM role uses the same system role as scheduling but has additional responsibilities tracked via the pm_checklist field on the Quote entity.
        </p>
      </SubSection>

      <SubSection title="PM Checklist">
        <p className="text-sm text-slate-600 mb-2">Each quote has a <strong>PM Checklist</strong> (pm_checklist object) that tracks key operational milestones. The ProjectManagerView component in the Scheduling Dashboard displays this checklist. Checklist items are boolean toggles stored as a key-value map.</p>
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-sm text-slate-700">
          <p className="font-semibold mb-2">PM Job Start Checklist (in order):</p>
          <ol className="list-decimal list-inside space-y-1">
            <li>Introduce yourself and provide a business card to customer</li>
            <li>Carry a pen, measuring tape, and a knife</li>
            <li>Cover floors from entrance/s to area being worked on + storage areas and staff use washroom</li>
            <li>Walk through job and scope of work with client &amp; contractor</li>
            <li>Take pre-construction job photos, upload to BT Pre Construction Images (include walkways and material storage areas)</li>
            <li>Check all finish and rough materials — if anything is missing, report to office to resolve ASAP</li>
            <li>Discuss garbage pick up time with contractor and schedule with Logistics immediately</li>
            <li>Collect second payment from client</li>
            <li>Schedule necessary contractors (e.g. plumbers, electricians) for upcoming days — discuss with on-site contractors for accurate dates</li>
            <li>Discuss daily job access — if a lockbox is required, enter code into Buildertred</li>
            <li>Post a Project Start Daily log outlining your start with images</li>
            <li>Ensure check is submitted to Admin team as soon as possible</li>
          </ol>
        </div>
      </SubSection>

      <SubSection title="VOC Review Initiation">
        <p className="text-sm text-slate-600">After project completion, the PM clicks <strong>"Request VOC Review"</strong> on the quote. This notifies the assigned consultant to approve or decline the survey. If approved, a satisfaction email is automatically sent to the customer.</p>
      </SubSection>

      <SOPChecklist
        title="Project Manager — Job Start Checklist"
        items={[
          'Introduce yourself and provide a business card to customer',
          'Carry a pen, measuring tape, and a knife',
          'Cover floors from entrance/s to area being worked on + storage areas and staff use washroom',
          'Walk through job and scope of work with client & contractor',
          'Take pre-construction photos and upload to BT Pre Construction Images (include walkways and storage areas)',
          'Check all finish and rough materials — report anything missing to office immediately',
          'Discuss garbage pick-up time with contractor and schedule with Logistics',
          'Collect second payment from client',
          'Schedule necessary contractors (plumbers, electricians, etc.) for upcoming days',
          'Discuss daily job access — enter lockbox code into Buildertred if required',
          'Post a Project Start Daily log with images',
          'Ensure check is submitted to Admin team as soon as possible',
        ]}
        downloadable
        templateName="pm-job-start-checklist"
      />
    </div>
  );
}