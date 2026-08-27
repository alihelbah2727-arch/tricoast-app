import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Users, FileText, BarChart2, Calendar, Wrench, ClipboardList,
  DollarSign, ShieldCheck, Truck, MessageSquare, Settings, Star,
  ChevronDown, ChevronRight, Home, Package, Bell, Search, Layers,
  UserCheck, Map, BookOpen, Award, CheckSquare, Lock, Mail, Download, Loader2
} from 'lucide-react';

const MODULES = [
  {
    id: 'leads',
    icon: <Users className="w-5 h-5" />,
    color: 'bg-blue-100 text-blue-700',
    title: 'Lead Management (CRM)',
    tagline: 'Full-cycle lead pipeline from intake to close',
    description: 'Centralized lead tracking for all renovation inquiries. Supports automated intake via API, manual entry, and bulk CSV import. Includes parent-child lead hierarchy for repeat customers at multiple addresses.',
    features: [
      'Automated lead intake via API with deduplication logic',
      'Auto-assignment of leads to sales reps based on store number, region, and workload',
      'Lead status pipeline: New → In Progress → On Hold → Pending → Sold / Lost',
      'Site visit scheduling with automatic quote generation on date set',
      'Win/loss reason tracking with category and free-text notes',
      'Activity log: phone calls, emails, follow-ups, status changes',
      'Internal discussion tab for team collaboration per lead',
      'Photo upload and attachment management with transfer-to-quote capability',
      'Email thread viewer linked to all customer quotes',
      'Follow-up calendar with day/week/month views',
      'Renovation type, rep, region, and store filters',
      'Bulk CSV import with automated rep assignment balancing',
      'Parent-child lead linking for multi-address customers',
    ],
    roles: ['Admin', 'Sales Rep', 'Sales Manager', 'Data Admin'],
  },
  {
    id: 'quotes',
    icon: <FileText className="w-5 h-5" />,
    color: 'bg-orange-100 text-orange-700',
    title: 'Quote Builder',
    tagline: 'Detailed renovation quotes with service & material line items',
    description: 'A comprehensive quote creation tool supporting service line items, material costs, optional add-ons, tax, markup, and multiple fees. Quotes are tied to customers and leads with full version history.',
    features: [
      'Service line items from catalog or custom entries with trade scope assignment (Labour, Plumbing, Electrical, HVAC)',
      'Material line items with SKU, vendor, source (Stock/Online), ETA, and allowance tracking',
      'Optional line items gallery for upsell add-ons excluded from base total',
      'Management fee, condo charge, permit, contingency, and materials markup toggles',
      'Tax rate by province (Ontario 13% HST, BC 5% GST, Alberta 5% GST)',
      'Monthly loan estimate calculator',
      'Commission slab auto-calculation',
      'Quote labelling and grouping for related renovation scopes',
      'Merge multiple quotes into a single combined quote',
      'Custom quote approval workflow with admin review',
      'Rep signature capture before contract sending',
      'Customer e-signature via unique public link',
      'Auto-generated quote number (e.g. TC-20260614-XXXX)',
      'Version history with comparison logging',
      'Template save/load for common renovation types',
      'Service catalog integration with trade-specific descriptions',
      'Scope of Work PDF generation with construction trade ordering',
      'Contract PDF generation with payment schedule',
      'Quote status: New → Pending → Sent → Sold → Sold Paid in Full / Cancelled',
      'Quote activity log and comment thread',
      'Attachment upload and photo gallery per quote',
    ],
    roles: ['Admin', 'Sales Rep', 'Sales Manager'],
  },
  {
    id: 'sales-dashboard',
    icon: <BarChart2 className="w-5 h-5" />,
    color: 'bg-purple-100 text-purple-700',
    title: 'Sales Analytics & Dashboards',
    tagline: 'Real-time KPIs, conversion tracking, and rep performance',
    description: 'Multi-level dashboards for sales reps, managers, and admins. Includes pipeline metrics, revenue trends, win/loss analysis, and consultant-level performance breakdowns with regional filtering.',
    features: [
      'Daily Briefing: new leads, sold quotes, pending approvals, expiring credentials',
      'KPI cards: total leads, quotes sent, sold revenue, conversion rate',
      'Monthly sales trend chart by rep or region',
      'Win/Loss analysis by reason category and rep',
      'Lead performance by renovation type and store',
      'Sold jobs progress tracker with documentation status',
      'Commission breakdown by consultant with slab logic',
      'Rep target tracker vs. monthly sales targets',
      'Regional filtering for Sales Managers',
      'Stale quotes alert (quotes inactive for 30+ days)',
      'Quote engagement dashboard: customer view tracking per quote',
      'Manager analytics: store KPIs, margin trends, pipeline coverage',
      'Data Admin access to all metrics across all reps and regions',
    ],
    roles: ['Admin', 'Sales Manager', 'Data Admin'],
  },
  {
    id: 'scheduling',
    icon: <Calendar className="w-5 h-5" />,
    color: 'bg-teal-100 text-teal-700',
    title: 'Scheduling Dashboard',
    tagline: 'Job scheduling, trade start dates, and materials readiness',
    description: 'Operations-focused scheduling dashboard for managing trade start dates, tracking materials arrival, and coordinating contractor assignments. Includes Gantt chart view and daily briefing overview.',
    features: [
      'Data grid of all sold jobs with scheduling status',
      'Trade start dates per job: Labour, Plumbing, Electrical, HVAC, Tile, etc.',
      'Scheduling readiness checker (missing signatures, materials, contractor info)',
      'Called tentative / confirmed start date toggles',
      'Internal scheduling notes log per job',
      'Gantt chart view by trade across time',
      'Capacity planning dashboard by contractor',
      'Daily activity overview and action items panel',
      'Trade calendar view for conflict visualization',
      'Materials status panel: ordered, delivered, arrived on-site',
      'Scope slide-out panel per job for quick trade scope review',
      'District filtering (all districts shown by default)',
      'Slack notifications on trade scheduling events',
    ],
    roles: ['Admin', 'Scheduling', 'Operations'],
  },
  {
    id: 'materials',
    icon: <Package className="w-5 h-5" />,
    color: 'bg-amber-100 text-amber-700',
    title: 'Material Orders & Purchasing',
    tagline: 'PO creation, material tracking, and vendor management',
    description: 'End-to-end material order management from quote to delivery. Supports purchase order generation, vendor routing, online order tracking, and materials arrival confirmation.',
    features: [
      'Material order creation from sold quotes',
      'Purchase order (PO) generation and email sending to store contacts',
      'Finished and rough materials order number tracking',
      'Online order ETA and delivery status (Ordered/Shipped/Delivered)',
      'Materials arrived on-site confirmation',
      'Rough Materials Advisor AI agent for material list recommendations',
      'Material cost balance widget (allowance vs. retail)',
      'PO tracking dashboard with status overview',
      'Vendor directory with credential management (WSIB, liability, license)',
      'Badge tracking with expiry alerts',
      'Invoice reconciliation dashboard',
      'Weekly missing materials report (automated email)',
      'Material order comments log with author attribution',
      'Delivery details: date, time window, buzz code',
      'Materials completion notification to scheduling team',
    ],
    roles: ['Admin', 'Purchasing', 'Operations'],
  },
  {
    id: 'contractors',
    icon: <Wrench className="w-5 h-5" />,
    color: 'bg-red-100 text-red-700',
    title: 'Subcontractor & Installer Management',
    tagline: 'Contractor onboarding, compliance, and job assignment',
    description: 'Full subcontractor lifecycle management from onboarding through compliance tracking and job assignment. Supports multiple installers per vendor company with credential expiry monitoring.',
    features: [
      'Subcontractor profiles with parent/child company structure',
      'Multi-installer support per subcontractor company',
      'Onboarding checklist with step-by-step completion tracking',
      'Compliance status: WSIB, liability insurance, license, and badge',
      'Expiry date tracking with automated alert emails',
      'Restriction flag for non-compliant contractors',
      'Document upload: WSIB certificate, insurance certificate, license, badge',
      'Badge management with Entuitive ID',
      'Bulk installer import from CSV',
      'Installer calendar with job scheduling visualization',
      'Installer matching to subcontractor profiles',
      'Contractor dashboard for job scope review',
      'Scope of Work documents sent per trade via email',
      'Subcontractor payment tracking',
      'Trade scope assignment per service line item',
    ],
    roles: ['Admin', 'Operations', 'Subcontractor'],
  },
  {
    id: 'finance',
    icon: <DollarSign className="w-5 h-5" />,
    color: 'bg-emerald-100 text-emerald-700',
    title: 'Finance & Payments',
    tagline: 'Payment verification, commissions, and financial reporting',
    description: 'Finance hub for tracking customer payments, verifying deposits, calculating consultant commissions, and generating financial reports. Includes payment alerts, overdue tracking, and Stripe card vault.',
    features: [
      'Payment schedule tracking (Payment 1, 2, 3 + add-on)',
      'Payment verification workflow with admin confirmation',
      'Payment verification email notifications to sales reps',
      'Commission calculation on payment verification events',
      'Commission override by finance admin',
      'Consultant paid status and date tracking',
      'Overdue payments report with aging breakdown',
      'Payment holds dashboard',
      'Payment alerts for missed milestones',
      'Credit card vault for customer card storage (Stripe)',
      'Financial operations dashboard with receivables/payables',
      'Weekly finance digest email to finance team',
      'Regional revenue chart',
      'Commission accuracy dashboard',
      'Fee percentage configuration per quote report',
      'Tax rate settings by province',
      'Payroll management: base salary, commissions, bonuses, and deductions per employee per pay period',
      'Payroll workflow: Draft → Approved → Paid with paid date tracking',
      'Monthly payroll KPIs: total gross, net pay, commissions, and paid record count',
    ],
    roles: ['Admin', 'Finance'],
  },
  {
    id: 'hr',
    icon: <UserCheck className="w-5 h-5" />,
    color: 'bg-indigo-100 text-indigo-700',
    title: 'HR & Employee Management',
    tagline: 'Staff directory, onboarding, documents, and compliance',
    description: 'HR portal for managing employee records, onboarding checklists, documents, and compliance status. Includes installer directory with credential tracking and a legal document repository.',
    features: [
      'Employee profiles with department, role, region, and manager',
      'Onboarding checklist with completion tracking',
      'Employee document upload and management',
      'Staff directory with search and filter',
      'Installer directory with credential compliance status',
      'Compliance page for WSIB, insurance, and badge monitoring',
      'Legal document repository',
      'Employee equipment tracking',
      'Absence and leave management',
      'Benefit agreement management with e-signature',
      'HR stats panel and onboarding status widget',
      'Employee audit report generation',
    ],
    roles: ['Admin', 'HR'],
  },
  {
    id: 'operations',
    icon: <ClipboardList className="w-5 h-5" />,
    color: 'bg-cyan-100 text-cyan-700',
    title: 'Operations Dashboard',
    tagline: 'Pipeline KPIs, action items, and project calendar',
    description: 'Centralized operations view covering the full project pipeline from quote to completion. Tracks scheduling readiness, materials status, documentation compliance, and escalations.',
    features: [
      'Pipeline KPI cards: active jobs, pending materials, scheduling gaps',
      'Action required panel for items needing immediate attention',
      'Project calendar with job milestone visualization',
      'Scheduling readiness drill-down with missing item details',
      'Payment milestones section with verification status',
      'Warranty tracking and management',
      'Escalation management with priority levels',
      'Arrived materials report with confirmation workflow',
      'Email logs viewer for all system-sent communications',
      'Signed contracts tracker with upload capability',
    ],
    roles: ['Admin', 'Operations', 'Project Manager'],
  },
  {
    id: 'security',
    icon: <Lock className="w-5 h-5" />,
    color: 'bg-slate-100 text-slate-700',
    title: 'Security & Access Control',
    tagline: 'Role-based access, PIN protection, and audit logging',
    description: 'Multi-layer security system with role-based access control, PIN verification for sensitive actions, lockout protection, and full security audit logging.',
    features: [
      'Role-based access: Admin, Sales Rep, Sales Manager, Finance, Operations, Scheduling, Subcontractor, Data Admin',
      'PIN verification for admin-level actions',
      'Role-specific PIN management with configurable lockout policies',
      'Lockout protection after failed PIN attempts',
      'Security activity audit log with event history',
      'Passcode gate for app entry control',
      'Session inactivity timeout',
    ],
    roles: ['Admin'],
  },
  {
    id: 'notifications',
    icon: <Bell className="w-5 h-5" />,
    color: 'bg-yellow-100 text-yellow-700',
    title: 'Notifications & Automated Emails',
    tagline: 'Event-driven alerts and automated communication workflows',
    description: 'Comprehensive notification system that sends automated emails and Slack alerts based on system events. Covers the full lifecycle from new lead to payment verification.',
    features: [
      'New lead assignment notifications to sales reps',
      'Quote sold notifications to scheduling and operations teams',
      'Payment verification email with rep reply-to routing (Resend API)',
      'Scheduling trade assignment notifications',
      'Materials completion notifications to scheduling',
      'Materials arrival notifications to operations',
      'Badge and credential expiry alerts',
      'Stale new lead reminders',
      'Custom line item approval request notifications',
      'Documentation flagged alerts to finance',
      'Permit requirement notifications',
      'PIN lockout alerts',
      'Daily summary emails',
      'Weekly rep performance summary emails',
      'Weekly missing materials report emails',
      'Finance weekly digest',
      'Slack bot integration for operational alerts',
    ],
    roles: ['All roles (event-driven)'],
  },
  {
    id: 'ai',
    icon: <Star className="w-5 h-5" />,
    color: 'bg-pink-100 text-pink-700',
    title: 'AI Features',
    tagline: 'AI-powered advisors and intelligent automation',
    description: 'Integrated AI capabilities for materials advisory, quote comparison analysis, and support escalation handling.',
    features: [
      'Rough Materials Advisor: autonomous AI agent that builds rough material lists from sold quotes',
      'Quote Comparison Agent: analyzes competing quotes submitted by customers',
      'Support Chat: AI-powered support agent with escalation to human tickets',
      'Competing quote analysis with InvokeLLM integration',
      'AI drawing tracer for renovation layout sketches',
    ],
    roles: ['Admin', 'Sales Rep', 'Purchasing'],
  },
  {
    id: 'integrations',
    icon: <Layers className="w-5 h-5" />,
    color: 'bg-violet-100 text-violet-700',
    title: 'Integrations',
    tagline: 'Connected to external platforms, SharePoint, Outlook, and more',
    description: 'Pre-built integrations with major external platforms to automate data flow and eliminate manual entry.',
    features: [
      'Lead intake API with booking ID deduplication',
      'SharePoint: quote document upload, financial report export, contractor data sync',
      'Outlook Calendar: sales rep appointment viewing via OAuth',
      'Google Sheets: rough material template updates',
      'Resend API: transactional email delivery with reply-to routing',
      'Stripe: customer credit card vault and checkout',
      'Slack Bot: operational alert delivery',
      'DocRaptor: high-fidelity PDF generation for contracts and scope documents',
    ],
    roles: ['Admin'],
  },
  {
    id: 'lead-automation',
    icon: <Map className="w-5 h-5" />,
    color: 'bg-sky-100 text-sky-700',
    title: 'Lead Automation & Routing',
    tagline: 'Auto-assignment engine with store, rep, and capacity rules',
    description: 'Automated lead routing engine that assigns inbound leads to the right sales rep based on store catalog mappings, rep capacity, leave coverage, and lead-type-specific percentage splits.',
    features: [
      'Store catalog: maps store numbers to assigned reps with lead-type filtering',
      'Rep capacity config: max open leads, active toggle, on-leave windows with date bounds',
      'Round-robin distribution among available reps with percentage weighting',
      'Per-lead-type rep percentage overrides on each store',
      'Leave coverage: temporary rep substitution with automatic daily revert',
      'Lead type assignment rules for renovation-type-specific routing',
      'Auto-progression of lead status on customer interaction',
      'Duplicate lead detection with Home Depot booking ID deduplication',
      'Daily lead assignment nudge for unactioned leads',
      'Stale new lead alerts (daily email to admins)',
    ],
    roles: ['Admin', 'Data Admin'],
  },
  {
    id: 'hd-integration',
    icon: <Layers className="w-5 h-5" />,
    color: 'bg-orange-100 text-orange-700',
    title: 'Home Depot Integration',
    tagline: 'Bi-directional lead intake, SFI orders, and survey questionnaires',
    description: 'Enterprise integration with Home Depot APIs for automated lead creation, order status sync, and survey questionnaire ingestion. Includes a full integration dashboard with retry and error tracking.',
    features: [
      'Inbound lead intake (MI_LeadCreateSAM) with XML parsing and idempotency',
      'Lead status sync (MI_LeadStatusSAM) for real-time HD status updates',
      'SFI order creation status (MI_SFIOrderCreateStatus) outbound to HD',
      'Survey questionnaire ingestion (MI_SurveyQuestionnaireSAM)',
      'SFI order creation inbound (MI_SFIOrderCreate) for order tracking',
      'Integration dashboard with per-interface log viewer and retry queue',
      'HD integration config: API keys, endpoint URLs, interface toggles',
      'HD lead intake log with raw XML, parsed JSON, and processing status',
      'Automatic retry with exponential backoff for failed interfaces',
      'Idempotency key tracking to prevent duplicate processing',
    ],
    roles: ['Admin', 'Data Admin'],
  },
  {
    id: 'master-calendar',
    icon: <Calendar className="w-5 h-5" />,
    color: 'bg-teal-100 text-teal-700',
    title: 'Master Calendar & Mentions',
    tagline: 'Unified calendar view and @mention collaboration',
    description: 'Centralized calendar aggregating site visits, job starts, trade schedules, and follow-ups across all reps and regions. Paired with an @mention system for cross-team collaboration on any record.',
    features: [
      'Unified master calendar: site visits, job starts, trade dates, follow-ups',
      'Day/week/month views with rep and region filtering',
      '@mention system across quotes, leads, and job records',
      'Mention notifications with deep-link navigation to the referenced record',
      'Mentions inbox page for tracking all outstanding mentions',
      'Comment threads with mention autocomplete on any entity',
    ],
    roles: ['All roles'],
  },
  {
    id: 'voc',
    icon: <Star className="w-5 h-5" />,
    color: 'bg-pink-100 text-pink-700',
    title: 'VOC (Voice of Customer) Reviews',
    tagline: 'Post-installation customer satisfaction surveys',
    description: 'Voice of Customer review system that sends post-installation satisfaction surveys to customers, tracks responses, and surfaces approval/decline outcomes for management review.',
    features: [
      'Automated VOC review request after job completion',
      'Customer survey via unique public link (VocResponse page)',
      'Review status tracking: none → requested → approved / declined',
      'Customer email notification on review request',
      'VOC response processing with approval/decline workflow',
      'VOC performance card on the dashboard',
    ],
    roles: ['Admin', 'Operations', 'Project Manager'],
  },
  {
    id: 'support',
    icon: <MessageSquare className="w-5 h-5" />,
    color: 'bg-blue-100 text-blue-700',
    title: 'Support & Ticketing',
    tagline: 'AI-powered support chat with human escalation',
    description: 'Customer-facing support system combining an AI chat assistant with a human-managed ticket queue. Tickets can be escalated from chat or submitted directly, with full reply threading.',
    features: [
      'AI-powered support chat agent (SupportChat)',
      'Automatic ticket creation from chat escalation',
      'Support ticket queue with status and priority tracking',
      'Ticket reply threading via backend function',
      'Support request email notifications to admins',
      'Ticket list with filtering by status and date',
    ],
    roles: ['Admin', 'All roles (submit)'],
  },
  {
    id: 'installer-matching',
    icon: <UserCheck className="w-5 h-5" />,
    color: 'bg-indigo-100 text-indigo-700',
    title: 'Installer Matching',
    tagline: 'Matching installers to subcontractor profiles',
    description: 'Automated matching engine that links installer records to subcontractor company profiles based on name, email, and trade compatibility, ensuring accurate job assignment and compliance tracking.',
    features: [
      'Automated installer-to-subcontractor matching algorithm',
      'Name and email fuzzy matching with confidence scoring',
      'Bulk matching with manual override capability',
      'Trade compatibility validation',
      'Unmatched installer report for data cleanup',
    ],
    roles: ['Admin', 'Data Admin', 'Operations'],
  },
  {
    id: 'agent-learning',
    icon: <BookOpen className="w-5 h-5" />,
    color: 'bg-violet-100 text-violet-700',
    title: 'Agent Learning & AI Training',
    tagline: 'Admin-managed notes that steer AI agent behavior',
    description: 'Admin-managed learning notes that inject corrections, updated rules, and product changes into AI agents at runtime. Notes are toggled active/inactive and applied by the relevant agent during conversations.',
    features: [
      'Per-agent learning notes (rough_materials_advisor, support_agent, etc.)',
      'Active/inactive toggle for each note',
      'Notes applied automatically by agents during conversations',
      'Admin-only creation and management',
      'Agent learning dashboard with note history',
    ],
    roles: ['Admin'],
  },
  {
    id: 'addon-contracts',
    icon: <FileText className="w-5 h-5" />,
    color: 'bg-amber-100 text-amber-700',
    title: 'Add-on Contracts (AFS)',
    tagline: 'Manual add-on quote creation linked to parent jobs',
    description: 'Manual add-on contract creation from the Payment Summary finance hub. Supports file attachments, quote detail entry, and automatic linking to the parent quote for consolidated financial tracking.',
    features: [
      'Manual add-on quote creation from Payment Summary',
      'File attachment upload for supporting documentation',
      'Automatic parent quote linking via parent_quote_id',
      'Add-on quote number and financial total entry',
      'Add-on type badge for visual distinction',
      'Consolidated payment tracking across parent and add-on quotes',
    ],
    roles: ['Admin', 'Finance'],
  },
  {
    id: 'material-returns',
    icon: <Package className="w-5 h-5" />,
    color: 'bg-red-100 text-red-700',
    title: 'Material Returns & COGS',
    tagline: 'Return tracking with COGS credit processing',
    description: 'Material return logging system that tracks returned items, calculates COGS credit amounts, and manages the credit approval workflow for accurate cost-of-goods accounting.',
    features: [
      'Material return logging per material line item',
      'Automatic COGS credit calculation (quantity × unit cost)',
      'Return reason categorization (Wrong Item, Damaged, Excess, Cancelled, Other)',
      'Credit status workflow: Pending → Credited / Rejected',
      'Finance approval with credited-by attribution',
      'Integration with material order line items',
    ],
    roles: ['Admin', 'Finance', 'Purchasing'],
  },
  {
    id: 'whats-new',
    icon: <Bell className="w-5 h-5" />,
    color: 'bg-yellow-100 text-yellow-700',
    title: 'What\'s New & System Updates',
    tagline: 'Feature announcements and software update tracking',
    description: 'Admin-managed feature announcement system that surfaces new capabilities to users via a navbar popover. Users see entries published since their last viewed timestamp, with optional role-based visibility.',
    features: [
      'Admin-managed "What\'s New" feature announcements',
      'Navbar hover popover showing unseen entries',
      'Role-based visibility (visible_roles multi-picker)',
      'Per-user last-seen timestamp tracking',
      'Deep-link route for "View" button on each announcement',
      'Software update panel with version history dashboard',
      'System update log for all platform changes',
    ],
    roles: ['Admin (manage), All roles (view)'],
  },
];

const ROLE_SUMMARY = [
  { role: 'Admin', access: 'Full system access across all modules', color: 'bg-red-50 text-red-700 border-red-200' },
  { role: 'Sales Rep', access: 'Leads, quotes, customers, activity log, email', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  { role: 'Sales Manager', access: 'All sales data, analytics, regional filtering, team oversight', color: 'bg-purple-50 text-purple-700 border-purple-200' },
  { role: 'Finance', access: 'Payments, commissions, financial reports, tax settings', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { role: 'Operations', access: 'Scheduling, materials, contractors, escalations, warranties', color: 'bg-cyan-50 text-cyan-700 border-cyan-200' },
  { role: 'Scheduling', access: 'Job scheduling grid, trade dates, materials, contractor coordination', color: 'bg-teal-50 text-teal-700 border-teal-200' },
  { role: 'Purchasing', access: 'Material orders, PO generation, vendor directory, rough materials', color: 'bg-amber-50 text-amber-700 border-amber-200' },
  { role: 'HR', access: 'Employee records, onboarding, documents, compliance', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  { role: 'Subcontractor', access: 'Contractor portal: job scope documents, credential uploads', color: 'bg-orange-50 text-orange-700 border-orange-200' },
  { role: 'Data Admin', access: 'Read-only access to analytics, reports, and KPIs across all reps', color: 'bg-slate-50 text-slate-700 border-slate-200' },
  { role: 'Project Manager', access: 'Job scheduling, PM checklist, rough materials, scope review', color: 'bg-green-50 text-green-700 border-green-200' },
  { role: 'PO Orderer', access: 'Material orders, PO generation, vendor directory, material returns', color: 'bg-amber-50 text-amber-700 border-amber-200' },
];

function ModuleCard({ module }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <Card className="border hover:shadow-md transition-shadow">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${module.color}`}>
              {module.icon}
            </div>
            <div>
              <CardTitle className="text-base">{module.title}</CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">{module.tagline}</p>
            </div>
          </div>
          <button
            onClick={() => setExpanded(e => !e)}
            className="text-muted-foreground hover:text-foreground transition-colors mt-1 shrink-0"
          >
            {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        <p className="text-sm text-muted-foreground leading-relaxed">{module.description}</p>
        <div className="flex flex-wrap gap-1.5 mt-3">
          {module.roles.map(r => (
            <Badge key={r} variant="outline" className="text-xs">{r}</Badge>
          ))}
        </div>
        {expanded && (
          <div className="mt-4 border-t pt-4">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Key Features</p>
            <ul className="space-y-1.5">
              {module.features.map((f, i) => (
                <li key={i} className="flex items-start gap-2 text-sm">
                  <CheckSquare className="w-3.5 h-3.5 text-primary mt-0.5 shrink-0" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function SystemOverview() {
  const [search, setSearch] = useState('');
  const [downloading, setDownloading] = useState(false);

  const handleDownloadPdf = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const { default: jsPDF } = await import('jspdf');

      const pdf = new jsPDF('p', 'mm', 'a4');
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const margin = 18;
      const maxW = pageW - margin * 2;
      let y = margin;
      let pageNum = 1;

      const ORANGE = [232, 99, 44];
      const DARK = [30, 41, 59];
      const GREY = [100, 116, 139];
      const LIGHT_GREY = [148, 163, 184];

      const addPageFooter = () => {
        pdf.setFontSize(7.5);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(...LIGHT_GREY);
        pdf.text('Tri Coast OS · System Overview', margin, pageH - 8);
        pdf.text(`Page ${pageNum}`, pageW - margin - 14, pageH - 8);
      };

      const newPage = () => {
        addPageFooter();
        pdf.addPage();
        y = margin;
        pageNum++;
      };

      const ensureSpace = (needed) => {
        if (y + needed > pageH - margin - 6) newPage();
      };

      const addText = (text, size, style = 'normal', color = DARK, lineGap = 1.45, indent = 0) => {
        pdf.setFontSize(size);
        pdf.setFont('helvetica', style);
        pdf.setTextColor(color[0], color[1], color[2]);
        const lines = pdf.splitTextToSize(text, maxW - indent);
        const lineHeight = (size * 0.3528) * lineGap;
        for (const line of lines) {
          ensureSpace(lineHeight);
          pdf.text(line, margin + indent, y);
          y += lineHeight;
        }
      };

      const addSpacer = (h = 3) => { y += h; };

      const addSectionHeader = (label) => {
        addSpacer(3);
        ensureSpace(14);
        // Orange accent bar
        pdf.setFillColor(...ORANGE);
        pdf.rect(margin, y - 3, 1.5, 6, 'F');
        pdf.setFontSize(13);
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(...DARK);
        pdf.text(label, margin + 5, y + 1.5);
        y += 7;
        addSpacer(2);
      };

      const addModuleBlock = (m) => {
        ensureSpace(25);
        // Module title with accent
        pdf.setFillColor(...ORANGE);
        pdf.rect(margin, y - 3.5, 1.5, 5, 'F');
        pdf.setFontSize(11);
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(...DARK);
        pdf.text(m.title, margin + 5, y);
        y += 4.5;

        // Tagline
        pdf.setFontSize(8.5);
        pdf.setFont('helvetica', 'italic');
        pdf.setTextColor(...GREY);
        pdf.text(m.tagline, margin, y);
        y += 4;

        // Description
        addText(m.description, 8.5, 'normal', [71, 85, 105], 1.45);
        addSpacer(1.5);

        // Roles
        pdf.setFontSize(7.5);
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(...ORANGE);
        pdf.text('Roles:', margin, y);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(...GREY);
        const rolesText = m.roles.join('  ·  ');
        const rolesLines = pdf.splitTextToSize(rolesText, maxW - 12);
        pdf.text(rolesLines, margin + 12, y);
        y += rolesLines.length * 3.2;
        addSpacer(2);

        // Features header
        pdf.setFontSize(8);
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(...DARK);
        pdf.text('Key Features', margin, y);
        y += 4;

        // Feature list
        pdf.setFontSize(8.5);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor([71, 85, 105]);
        for (const f of m.features) {
          // Bullet dot
          ensureSpace(4);
          pdf.setFillColor(...ORANGE);
          pdf.circle(margin + 1.5, y - 1.2, 0.7, 'F');
          pdf.text(pdf.splitTextToSize(f, maxW - 6), margin + 4, y);
          const fLines = pdf.splitTextToSize(f, maxW - 6);
          y += fLines.length * 3.6;
        }
        addSpacer(4);
      };

      // ===== COVER / HEADER =====
      // Top orange bar
      pdf.setFillColor(...ORANGE);
      pdf.rect(0, 0, pageW, 3, 'F');

      // Title
      pdf.setFontSize(26);
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(...DARK);
      pdf.text('Tri Coast OS', margin, y + 6);
      y += 12;

      pdf.setFontSize(11);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(...ORANGE);
      pdf.text('SYSTEM DOCUMENTATION', margin, y);
      y += 7;

      // Description
      addText('An end-to-end renovation sales operating system built for renovation contractors — covering lead management, quoting, scheduling, materials, finance, HR, and subcontractor coordination.', 9.5, 'normal', GREY, 1.5);
      addSpacer(3);

      // Tags
      pdf.setFontSize(8);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(...LIGHT_GREY);
      pdf.text('24 Modules    ·    10 User Roles    ·    AI-Powered    ·    Real-Time    ·    Multi-Region', margin, y);
      y += 5;

      // Divider line
      pdf.setDrawColor(...ORANGE);
      pdf.setLineWidth(0.6);
      pdf.line(margin, y, pageW - margin, y);
      y += 6;

      // ===== HIGHLIGHTS =====
      addSectionHeader('System Highlights');
      const highlights = [
        { label: 'Lead Pipeline', value: 'Full CRM' },
        { label: 'Quote Builder', value: 'Automated' },
        { label: 'Scheduling', value: 'Trade-Level' },
        { label: 'Finance Hub', value: 'Commissions + Payments' },
      ];
      const colW = maxW / 2;
      for (let i = 0; i < highlights.length; i += 2) {
        ensureSpace(10);
        const pair = highlights.slice(i, i + 2);
        for (let j = 0; j < pair.length; j++) {
          const h = pair[j];
          const x = margin + j * colW;
          // Light box
          pdf.setFillColor(248, 250, 252);
          pdf.roundedRect(x, y - 3, colW - 4, 10, 1.5, 1.5, 'F');
          pdf.setFontSize(7.5);
          pdf.setFont('helvetica', 'normal');
          pdf.setTextColor(...LIGHT_GREY);
          pdf.text(h.label.toUpperCase(), x + 3, y + 0.5);
          pdf.setFontSize(9.5);
          pdf.setFont('helvetica', 'bold');
          pdf.setTextColor(...DARK);
          pdf.text(h.value, x + 3, y + 4.5);
        }
        y += 12;
      }
      addSpacer(2);

      // ===== MODULES =====
      addSectionHeader('System Modules');
      addText('Complete catalog of all platform modules with key features and role access.', 8.5, 'italic', GREY);
      addSpacer(2);

      for (const m of MODULES) {
        addModuleBlock(m);
        // Light divider between modules
        ensureSpace(3);
        pdf.setDrawColor(230, 232, 236);
        pdf.setLineWidth(0.2);
        pdf.line(margin, y, pageW - margin, y);
        y += 3;
      }

      // ===== ROLE ACCESS =====
      addSectionHeader('Role Access Summary');
      for (const r of ROLE_SUMMARY) {
        ensureSpace(8);
        pdf.setFillColor(248, 250, 252);
        pdf.roundedRect(margin, y - 3.5, maxW, 8, 1.5, 1.5, 'F');
        pdf.setFontSize(9);
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(...DARK);
        pdf.text(r.role, margin + 3, y);
        pdf.setFontSize(8);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(...GREY);
        const accessLines = pdf.splitTextToSize(r.access, maxW - 40);
        pdf.text(accessLines, margin + 30, y);
        y += 8 + (accessLines.length > 1 ? 3 : 0);
        addSpacer(1);
      }
      addSpacer(3);

      // ===== TECHNICAL OVERVIEW =====
      addSectionHeader('Technical Overview');
      const techSections = [
        { title: 'Frontend', items: ['React 18 + Vite', 'Tailwind CSS + shadcn/ui', 'TanStack Query (real-time data)', 'React Router v6', 'Recharts for analytics', 'Framer Motion for animations'] },
        { title: 'Backend & Data', items: ['Base44 BaaS (entities, auth, functions)', 'Deno-based serverless functions', 'Real-time entity subscriptions', 'Role-based data access (RLS)', '120+ backend automation functions', '50+ scheduled workflow automations'] },
        { title: 'Integrations', items: ['Resend API (transactional email)', 'Stripe (payments, card vault)', 'SharePoint / Microsoft Graph', 'Home Depot Lead & Order APIs', 'Google Sheets API', 'Slack Bot', 'DocRaptor (PDF generation)', 'Outlook Calendar + Inbox OAuth', 'Twilio (SMS notifications)'] },
      ];
      for (const s of techSections) {
        ensureSpace(8);
        pdf.setFontSize(9.5);
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(...ORANGE);
        pdf.text(s.title, margin, y);
        y += 4.5;
        pdf.setFontSize(8.5);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor([71, 85, 105]);
        for (const item of s.items) {
          ensureSpace(4);
          pdf.setFillColor(...ORANGE);
          pdf.circle(margin + 1.5, y - 1.2, 0.7, 'F');
          pdf.text(pdf.splitTextToSize(item, maxW - 6), margin + 4, y);
          const iLines = pdf.splitTextToSize(item, maxW - 6);
          y += iLines.length * 3.6;
        }
        addSpacer(3);
      }

      // Footer
      addSpacer(4);
      pdf.setDrawColor(230, 232, 236);
      pdf.setLineWidth(0.3);
      pdf.line(margin, y, pageW - margin, y);
      y += 4;
      pdf.setFontSize(7.5);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(...LIGHT_GREY);
      pdf.text('Tri Coast OS · Renovation Sales Platform · Document generated August 2026', margin, y);

      addPageFooter();
      pdf.save('Tri-Coast-OS-System-Overview.pdf');
    } catch (err) {
      console.error('PDF generation failed:', err);
    } finally {
      setDownloading(false);
    }
  };

  const filtered = MODULES.filter(m =>
    !search ||
    m.title.toLowerCase().includes(search.toLowerCase()) ||
    m.tagline.toLowerCase().includes(search.toLowerCase()) ||
    m.features.some(f => f.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="max-w-5xl mx-auto py-10 px-6 space-y-10 bg-white">
      {/* Download button - excluded from PDF */}
      <div className="flex justify-end no-print">
        <Button onClick={handleDownloadPdf} disabled={downloading} variant="outline" className="gap-2">
          {downloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          {downloading ? 'Generating PDF...' : 'Download PDF'}
        </Button>
      </div>

      {/* Header */}
      <div className="text-center space-y-3">
        <div className="inline-flex items-center gap-2 bg-primary/10 text-primary text-sm font-semibold px-4 py-1.5 rounded-full">
          <BookOpen className="w-4 h-4" /> System Documentation
        </div>
        <h1 className="text-4xl font-bold tracking-tight">Tri Coast OS</h1>
        <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
          An end-to-end renovation sales operating system built for renovation contractors —
          covering lead management, quoting, scheduling, materials, finance, HR, and subcontractor coordination.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          {['24 Modules', '10 User Roles', 'AI-Powered', 'Real-Time', 'Multi-Region'].map(tag => (
            <span key={tag} className="text-xs bg-muted text-muted-foreground px-3 py-1 rounded-full font-medium">{tag}</span>
          ))}
        </div>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <input
          type="text"
          placeholder="Search features and modules..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring"
        />
      </div>

      {/* System Highlights */}
      {!search && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { icon: <Users className="w-5 h-5" />, label: 'Lead Pipeline', value: 'Full CRM', color: 'text-blue-600' },
            { icon: <FileText className="w-5 h-5" />, label: 'Quote Builder', value: 'Automated', color: 'text-orange-600' },
            { icon: <Calendar className="w-5 h-5" />, label: 'Scheduling', value: 'Trade-Level', color: 'text-teal-600' },
            { icon: <DollarSign className="w-5 h-5" />, label: 'Finance Hub', value: 'Commissions + Payments', color: 'text-emerald-600' },
          ].map(item => (
            <div key={item.label} className="bg-card border rounded-xl p-4 flex flex-col items-center text-center gap-1">
              <div className={item.color}>{item.icon}</div>
              <p className="text-xs text-muted-foreground">{item.label}</p>
              <p className="text-sm font-semibold">{item.value}</p>
            </div>
          ))}
        </div>
      )}

      {/* Modules */}
      <div>
        <h2 className="text-xl font-bold mb-4">System Modules</h2>
        <p className="text-sm text-muted-foreground mb-5">Click any module to expand its full feature list.</p>
        <div className="space-y-4">
          {filtered.map(m => <ModuleCard key={m.id} module={m} />)}
          {filtered.length === 0 && (
            <div className="text-center py-12 text-muted-foreground">
              <Search className="w-8 h-8 mx-auto mb-2 opacity-30" />
              <p>No modules match your search.</p>
            </div>
          )}
        </div>
      </div>

      {/* Role Access Summary */}
      {!search && (
        <div>
          <h2 className="text-xl font-bold mb-4">Role Access Summary</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {ROLE_SUMMARY.map(r => (
              <div key={r.role} className={`flex items-start gap-3 p-4 rounded-xl border ${r.color}`}>
                <Award className="w-4 h-4 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-semibold">{r.role}</p>
                  <p className="text-xs mt-0.5 opacity-80">{r.access}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Technical Stack */}
      {!search && (
        <div>
          <h2 className="text-xl font-bold mb-4">Technical Overview</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                title: 'Frontend',
                items: ['React 18 + Vite', 'Tailwind CSS + shadcn/ui', 'TanStack Query (real-time data)', 'React Router v6', 'Recharts for analytics', 'Framer Motion for animations'],
              },
              {
                title: 'Backend & Data',
                items: ['Base44 BaaS (entities, auth, functions)', 'Deno-based serverless functions', 'Real-time entity subscriptions', 'Role-based data access (RLS)', '120+ backend automation functions', '50+ scheduled workflow automations'],
              },
              {
                title: 'Integrations',
                items: ['Resend API (transactional email)', 'Stripe (payments, card vault)', 'SharePoint / Microsoft Graph', 'Home Depot Lead & Order APIs', 'Google Sheets API', 'Slack Bot', 'DocRaptor (PDF generation)', 'Outlook Calendar + Inbox OAuth', 'Twilio (SMS notifications)'],
              },
            ].map(section => (
              <div key={section.title} className="bg-muted/30 rounded-xl p-5 border">
                <p className="text-sm font-bold mb-3">{section.title}</p>
                <ul className="space-y-1.5">
                  {section.items.map(i => (
                    <li key={i} className="text-xs text-muted-foreground flex items-center gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
                      {i}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="text-center text-xs text-muted-foreground border-t pt-6">
        Tri Coast OS · Renovation Sales Platform · Document generated August 2026
      </div>
    </div>
  );
}