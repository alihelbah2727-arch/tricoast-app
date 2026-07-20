import React, { useState } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import SoftwareUpdatePanel from '@/components/settings/SoftwareUpdatePanel';
import TemplateLibrary from '@/components/settings/TemplateLibrary';
import UpdateHistoryDashboard from '@/components/settings/UpdateHistoryDashboard';
import { SOPChecklist, SOPWorkflowDiagram, SOPVideoTutorial, SOPDownloadableTemplate, SOPAlert, SOPQuickReference } from '@/components/sop/SOPComponents';
import SOPv6Changelog from '@/components/sop/SOPv6Changelog';
import { SOPModuleQuoteBuilder, SOPModuleScheduling, SOPModulePurchasing, SOPModuleVOC, SOPModuleAI, SOPModuleHR, SOPModuleFinanceHub, SOPProjectManager } from '@/components/sop/SOPModules';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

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
  { id: 'changelog', label: '🆕 v6.0 Change Log' },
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
  const [activeSection, setActiveSection] = useState(isAdmin ? 'changelog' : 'role-salesrep');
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
          <p className="text-xs text-slate-400 mt-0.5">Version 6.0 · July 20, 2026</p>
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
              <p className="text-sm text-slate-500">Internal Operations Manual · Version 6.0 · Updated July 20, 2026</p>
            </div>
          </div>
        </div>

        {/* ─── SOFTWARE UPDATES SECTION ─── */}
        {isAdmin && (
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
        )}

        {/* ─── CHANGE LOG ─── */}
        {isAdmin && (
          <Section title="🆕 Version 6.0 — Change Log & Audit Summary" id="changelog">
            <SOPv6Changelog />
            <Alert type="new">
              <strong>ARCHIVE — v5.0 AUDIT DATE:</strong> June 19, 2026. Captures all changes since v4.0: role rename (Sales Rep → Consultant), stale quotes admin tool, support ticket system, rough materials advisor, SharePoint material orders export, and updated backend function count (72 confirmed). This version supersedes v4.0.
            </Alert>

            <SubSection title="What's New in v5.0 (June 19, 2026)">
              <Table
                headers={['Area', 'Change', 'Impact', 'Status']}
                rows={[
                  ['🆕 Role Rename: Sales Rep → Consultant', '"Sales Rep" role label renamed to "Consultant" across the entire application (UI labels, nav, dashboards, notifications). The underlying role key remains "user". No database migration required.', 'All UI references now show "Consultant" instead of "Sales Rep". Functionally identical.', '✅ Live June 19, 2026'],
                  ['🆕 Stale Quotes Admin Page (/stale-quotes)', 'New admin-only page at /stale-quotes for identifying and bulk-deleting stale Pending quotes older than a configurable age threshold. Supports bulk-select and mass delete including cascading removal of associated service/material line items.', 'Admins can now proactively clean up abandoned quote pipelines without manual record-by-record deletion.', '✅ Live'],
                  ['🆕 Support Ticket System', 'Full in-app support system: SupportChat page (/support) for users to submit tickets with category selection (bug, operations, sales, finance, hr, general). SupportTickets admin page (/support-tickets) for tracking and managing all tickets. notifySupportRequest backend function routes tickets by category to techsupport@tricoastrenos.com and techadmin@tricoastrenos.com. replySupportTicket backend function for admin responses.', 'Users can escalate issues directly from within the app. Admin has full ticket management dashboard with category filtering and status tracking.', '✅ Live'],
                  ['🆕 Rough Materials Advisor (AI Agent)', 'New AI agent (rough_materials_advisor) accessible at /rough-materials-advisor. Uses LLM to analyze sold quotes and generate rough material lists. Output is saved to RoughMaterialList and RoughMaterialItem database entities. Includes CSV export. Agent has read access to ServiceCatalog, MaterialLineItem, Material, Quote, ServiceLineItem entities. Triggered via "Rough Materials" button in QuoteBuilder bottom actions.', 'Automating rough material estimation reduces manual effort and improves procurement accuracy.', '✅ Live'],
                  ['🆕 SharePoint Material Orders Export', 'New exportMaterialOrdersToSharePoint backend function syncs material line items for all Sold quotes to a "MaterialOrders" list in the QuotationsManagement SharePoint site. Creates the list if it does not exist. Supports incremental updates (patch existing items). Accessible from Settings → System → SharePoint Export panel.', 'Material procurement data is now exportable to SharePoint alongside quotes and documents.', '✅ Live'],
                  ['🆕 SharePoint Export Panel (Settings)', 'New SharePointExportPanel component added to Settings → System tab. Provides manual trigger buttons for three export categories: Sold Quotes List, Signed Contracts & Documents, and Material Orders. Admin-only.', 'Centralizes all SharePoint export operations in one UI location.', '✅ Live'],
                  ['🆕 Backend Function Count — 72 Confirmed', 'Three new backend functions added since v4.0: exportMaterialOrdersToSharePoint, notifySupportRequest, replySupportTicket. saveRoughMaterials also confirmed new. Total confirmed: 72.', 'Function inventory updated.', '✅ Verified June 19, 2026'],
                  ['🆕 Commission Tracker (Sales Dashboard)', 'New CommissionTracker component on the Sales Dashboard visible to Consultants. Shows commission earned per quote, paid/unpaid status, and totals.', 'Consultants can self-track their commission pipeline without admin involvement.', '✅ Live'],
                  ['🆕 Consultant Paid Tracking (Finance)', 'New consultant_paid, consultant_paid_date, consultant_paid_by fields on the Quote entity. PaymentSummary page updated with "Consultant Payout" column and filter for paid/unpaid status. Finance/admin can mark commissions as paid.', 'End-to-end commission payout tracking from earned to disbursed.', '✅ Live'],
                  ['🆕 Private Leads (PL-XXXXXX)', 'Consultants can mark a lead as "Private" when creating a customer. Private leads auto-generate a PL-XXXXXX booking ID. Available in both Customers page and QuoteBuilder new customer dialog.', 'Supports off-system referral leads alongside Home Depot leads in one unified workflow.', '✅ Live'],
                  ['🆕 Optional Line Items + Loan Estimate', 'Quote Builder now supports an "Optional Line Items" section with monthly loan estimates calculated independently of the main quote total. Displayed in QuotePreview and printed quote documents.', 'Consultants can present financing options alongside the base quote.', '✅ Live'],
                  ['🆕 Backend Function Count — 69 Confirmed', 'Live backend function inventory re-counted: analyzeCompetingQuote, autoCreateLeadFromQuote, autoPopulatePayments, bulkUpdateSharePointServices, checkCredentialExpiry, createQuoteFromLead, createSetupIntent, createSharePointCustomerFolder, dailySummaryEmail, exportQuotesToSharePoint, fixServiceNumbers, flipServiceNumbers, generateQuotePDF, getContractPdfUrl, getOutlookCalendarEvents, getPublicQuoteComments, getPublicQuoteData, getQuotePdfUrl, getSharePointContractors, getSharePointFiles, getSharePointServices, getSharePointStores, getStripePublishableKey, importAlbertaServices, importSharePointQuotations, logMaterialLineItemChange, logQuoteActivity, materialOrderReminder, mergeQuotes, notifyAdminCustomLineItemPending, notifyCustomLineItemStaleApproval, notifyDocumentationFlagged, notifyFinanceOfNonCompliance, notifyMaterialETA, notifyMaterialsCompletion, notifyNewLeadOrSoldQuote, notifyOnCustomLineItemChange, notifyPOOrderers, notifyPaymentMilestones, notifyPaymentVerification, notifyQuoteSold, notifySchedulingIfMaterialsComplete, notifySchedulingMaterialsArrived, notifyStaleNewLeads, notifyTradeScheduled, onServiceLineItemChange, parseOutlookLeadEmail, populateCommissionOnVerification, recordFirstSignIn, recordQuoteView, saveCardToVault, searchHomeDepotProduct, sendContractPDF, sendEmail, sendMaterialChangeSummary, sendPaymentVerificationEmail, sendQuoteEmail, sendScopePDF, sendSignedContractNotification, sendSoftwareUpdate, staleLadReminder, submitCustomerSignature, submitPublicQuoteComment, syncCustomerNameToQuotes, traceDrawing, trackAndRedirectPdf, uploadQuoteDocumentsToSharePoint, weeklyMissingMaterialsReport, weeklyRepSummaryEmail.', 'Complete function inventory now documented. Useful for onboarding new developers.', '✅ Verified June 12, 2026'],
                  ['🆕 New Backend Functions vs v3.0', 'Several functions present in the live system were not previously documented: notifyMaterialsCompletion (separate from notifySchedulingIfMaterialsComplete), notifyOnCustomLineItemChange (in addition to onServiceLineItemChange), notifyQuoteSold (separate sold notification), sendMaterialChangeSummary, syncCustomerNameToQuotes, trackAndRedirectPdf (URL redirect tracker for quote PDFs), uploadQuoteDocumentsToSharePoint (document sync on Sold).', 'These functions are now formally documented for the first time.', '✅ Newly Documented'],
                  ['🆕 Stripe Integration — Vault & Setup Intent', 'Two Stripe-related backend functions confirmed: createSetupIntent (creates a Stripe SetupIntent for card tokenization on the customer portal) and saveCardToVault (saves the tokenized PaymentMethod to the CustomerCardVault entity). CustomerCardVault entity has RLS restricting reads to admin and finance roles only.', 'Payment card tokenization flow is live and auditable. Finance and admin can view saved cards; other roles cannot.', '✅ Confirmed'],
                  ['🆕 Lead Closing Reason — Full Implementation Confirmed', 'Lead entity confirmed to include closing_reason_category (enum: Price, Timeline, Scope/Design, Went with Competitor, No Response, Budget Cut, Project Cancelled, Strong Relationship, Best Value, Referral, Other) and closing_reason_notes (free text). LeadDetailDialog updated with conditional UI panels for Sold/Lost leads. WinLossChart on Sales Dashboard now live and reading this data.', 'Win/Loss tracking is fully end-to-end operational.', '✅ Fully Live'],
                  ['🆕 VendorCredential Entity — Compliance Tracking', 'VendorCredential entity confirmed in production with full credential lifecycle tracking: Red Seal, Electrical/Plumbing/HVAC License, WSIB/WCB, Liability Insurance, Vehicle Insurance, HST Registration, Business License, Home Depot Badge. Includes expiry_date, status (Active/Expiring Soon/Expired/No Expiry/Home Depot Badged), and alert_sent flag. checkCredentialExpiry automation runs to flag soon-to-expire credentials.', 'Contractor compliance is now tracked at the individual credential level with automated expiry monitoring.', '✅ Confirmed'],
                  ['🆕 Quote Engagement Dashboard — Full Feature Set', 'QuoteEngagementDashboard at /quote-engagement includes: Sent quotes list with Days Since Sent column, QuoteView tracking (recordQuoteView + QuoteView entity), and public quote trackAndRedirectPdf for tracking PDF link opens. Full engagement analytics available to all authenticated users with role-based data filtering at the backend.', 'Complete quote engagement funnel is trackable from send → view → PDF open → customer response.', '✅ Confirmed'],
                  ['🆕 Warranty & Escalation Entities Live', 'Warranty and Escalation entities confirmed with dedicated pages (/warranties, /escalations). Sales reps have access to both. Escalations include EscalationQuoteSummary component for linking escalations to specific quotes.', 'Post-sale warranty and escalation workflows are fully operational.', '✅ Confirmed'],
                  ['🆕 Lead Conversation Thread', 'Lead entity includes a conversation array field for internal dialog history between sales rep and client (sender, sender_role, content, timestamp). Visible in the LeadDetailDialog conversation tab.', 'Full in-app messaging thread per lead — no need for external email to track client conversations.', '✅ Confirmed'],
                  ['🆕 Quote Versions & Activity Log', 'QuoteVersion and QuoteActivityLog entities confirmed. QuoteVersionHistory component in Quote Builder creates version snapshots on save. QuoteActivityPanel and QuoteActivityLog components render the audit trail. logQuoteActivity backend function writes entries on key state changes.', 'Full version history and activity audit trail per quote is live.', '✅ Confirmed'],
                  ['🆕 Material Line Item Change Log', 'MaterialLineItemLog entity and logMaterialLineItemChange backend function confirmed. Records every change to a material line item (field changed, old value, new value, changed by). Visible in the material order history UI.', 'Full audit trail for all material changes on sold quotes.', '✅ Confirmed'],
                  ['🆕 AI Drawing Trace (traceDrawing)', 'traceDrawing backend function confirmed operational. Uses InvokeLLM with file_urls to analyze uploaded floor plan photos and extract wall segments and room measurements. Results displayed in the DrawingPad review panel.', 'AI-assisted floor plan tracing is live for sales reps during site visits.', '✅ Confirmed'],
                  ['🆕 Software Update Broadcast', 'sendSoftwareUpdate backend function confirmed. Admin can broadcast software update notifications to all app users from the Settings → Software Update panel. Uses Core.SendEmail.', 'Admin can announce new features or system updates to all users in one action.', '✅ Confirmed'],
                  ['🆕 Merged Quotes Support', 'mergeQuotes backend function confirmed. Allows merging multiple quotes into one combined quote (parent/child relationship via parent_quote_id and merged_from_quote_ids fields on the Quote entity). MergeQuotesDialog component available in the Quote Builder.', 'Complex renovation projects spanning multiple scopes can be managed as a single merged contract.', '✅ Confirmed'],
                  ['🆕 Customer Card Vault — Public Portal', 'CustomerPortal page at /customer-portal (no auth required) allows customers to submit their card details via Stripe Elements. Flow: createSetupIntent → Stripe tokenizes card → saveCardToVault stores PaymentMethod ID. CardVaultSection and CardVaultViewer components for customer-side and admin-side respectively.', 'Contactless card collection from customers is live — no card data stored directly in the app.', '✅ Confirmed'],
                  ['🆕 Home Depot Product Search', 'searchHomeDepotProduct backend function confirmed. Used within the material line items to look up product details (name, SKU, price) from Home Depot catalog. Called from MaterialLines component.', 'Sales reps and PO orderers can look up HD product data without leaving the app.', '✅ Confirmed'],
                  ['🆕 Alberta Services Import', 'importAlbertaServices backend function confirmed. Imports service catalog data from SharePoint for Alberta-region pricing, separate from the standard importSharePointQuotations flow.', 'Alberta-specific pricing is supported and importable from SharePoint.', '✅ Confirmed'],
                ]}
              />
            </SubSection>

            <SubSection title="Cumulative Version History">
              <Table
                headers={['Version', 'Date', 'Key Theme', 'Major Additions']}
                rows={[
                  ['v1.0', 'Initial build', 'Core Platform', 'Lead intake, Quote Builder, Contract signing, Payment tracking, Scheduling'],
                  ['v2.0', 'May 14, 2026', 'Automation Audit', 'ScopePanel bug fix, stale approval alerts, weekly rep summary, automation audit'],
                  ['v3.0', 'June 12, 2026 (AM)', 'Analytics & AI', 'Win/Loss tracking, Competing Quote analytics, DocRaptor PDFs, data_admin role, Action Pins, AI feed summaries'],
                  ['v4.0', 'June 12, 2026 (PM)', 'Full Inventory Audit', '69 backend functions verified, Stripe vault, VendorCredential tracking, all undocumented features captured'],
                  ['v5.0', 'June 19, 2026', 'Consultant Ops & Support', 'Role rename to Consultant, stale quotes tool, support ticket system, rough materials advisor, SharePoint material orders export, commission payout tracking, private leads, optional line items'],
                ]}
              />
            </SubSection>

            <SubSection title="Version Summary">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {[
                  { label: 'Roles', value: '9' },
                  { label: 'Live Automations', value: '16+' },
                  { label: 'Backend Functions', value: '72' },
                  { label: 'Known Issues', value: '4' },
                ].map(stat => (
                  <div key={stat.label} className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-center">
                    <div className="text-2xl font-bold text-orange-500">{stat.value}</div>
                    <div className="text-xs text-slate-500 mt-1">{stat.label}</div>
                  </div>
                ))}
              </div>
              <Alert type="success">
                <strong>v5.0 Audit (June 19, 2026):</strong> 72 backend functions confirmed. Consultant role rename, stale quotes admin tool, support ticket system, rough materials advisor agent, SharePoint material orders export, commission payout tracking, private leads, and optional line items all live.
              </Alert>
            </SubSection>

            <SubSection title="Remaining Open Issues (All Versions)">
              <ol className="text-sm text-slate-700 space-y-2 list-decimal list-inside bg-slate-50 p-4 rounded border">
                <li><strong>Fix notifyAdminCustomLineItemPending</strong> — Replace <code>base44.integrations.Core.SendEmail</code> with <code>base44.asServiceRole.integrations.Core.SendEmail</code>. 6-hour stale alert compensates but does not fix the root cause.</li>
                <li><strong>Fix notifyTradeScheduled finance notifications</strong> — Add <code>u.role === 'finance'</code> to the financeUsers filter so finance role users receive trade-scheduled alerts.</li>
                <li><strong>Convert signed contract email to PDF</strong> — Customers still receive a .html attachment. DOCRAPTOR_API_KEY is already set — wire into <code>sendSignedContractNotification</code>.</li>
                <li><strong>Add contractor job assignment notifications</strong> — Contractors are not notified when assigned to a job. Add entity automation on ScopeLineItem update (assigned_contractor_name changes).</li>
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
                ['user', 'Consultant', 'Dashboard, Sales, Leads (own), Customers (own), Quote Builder (own), Escalations, Warranties, Template Library, Support, My Profile, SOPs', 'Finance, Admin, Users, Approvals, Operations, Reporting, Scheduling, Material Orders', 'Default role. Filtered to own leads/quotes by assignment. Previously labelled "Sales Rep".'],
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

            <SOPAlert type="error" title="Known Issues">
              <ul className="list-disc list-inside space-y-1">
                <li>Finance users do NOT receive "trade scheduled — verify 2nd payment" notification (bug in notifyTradeScheduled)</li>
                <li>Custom line item notifications fail ~84% of the time — rely on 6-hour stale alert backup</li>
                <li>Teams notifications for sold quotes silently fail — email notification works as backup</li>
              </ul>
            </SOPAlert>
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
                  description: 'Log all calls/emails via "Log Call" button. Update lead status to "In Progress".',
                  trigger: 'Within 24 hours of lead assignment',
                  outcome: 'Lead status updated, conversation logged',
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

        {/* ─── SOP: PROJECT MANAGER ─── */}
        {canViewSection('scheduling') && (
          <Section title="13. SOP: Project Manager" id="role-pm">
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
                  ['Competed Quote Analytics', '/visualizer/comparison', '⚠️ Draft', 'analyzeCompetingQuote backend function. Consultant uploads a competitor PDF → AI extracts scope/pricing. Results in QuoteComparisonLog. Needs full consultant SOP.'],
                  ['Action Pins', 'Activity Feed / Dashboard', '⚠️ Draft', 'ActionPin entity. Admins can pin specific activity feed items for team attention. Needs SOP covering when and how to use pins vs. escalations.'],
                  ['Customer Portal (/customer-portal)', '/customer-portal', '⚠️ Draft', 'Public card vault page. Customer submits card via Stripe Elements. createSetupIntent → saveCardToVault. Needs customer-facing guide.'],
                  ['Quote Engagement Dashboard', '/quote-engagement', '⚠️ Draft', 'Tracks quote views (recordQuoteView), PDF opens (trackAndRedirectPdf), and days since sent. Needs consultant SOP for interpreting engagement signals.'],
                  ['Escalations & Warranties', '/escalations · /warranties', '⚠️ Draft', 'Full entities and pages exist. Consultants can create escalations and warranties. Needs post-sale SOP covering when to escalate vs. create a warranty.'],
                  ['Lead Conversation Thread', 'Lead Detail Dialog', '⚠️ Draft', 'Conversation array on Lead entity. In-app messaging per lead. Needs consultant SOP on using conversation thread vs. external email.'],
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
          <p>Tri Coast OS — Internal Operations Documentation · Version 6.0 · Updated July 20, 2026</p>
          <p className="mt-1">10+ roles · 18+ automations · 85+ backend functions · 30+ database entities · 3 OAuth connectors · 2 email providers</p>
        </div>

      </main>
    </div>
  );
}