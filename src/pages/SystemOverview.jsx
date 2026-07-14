import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Users, FileText, BarChart2, Calendar, Wrench, ClipboardList,
  DollarSign, ShieldCheck, Truck, MessageSquare, Settings, Star,
  ChevronDown, ChevronRight, Home, Package, Bell, Search, Layers,
  UserCheck, Map, BookOpen, Award, CheckSquare, Lock, Mail
} from 'lucide-react';

const MODULES = [
  {
    id: 'leads',
    icon: <Users className="w-5 h-5" />,
    color: 'bg-blue-100 text-blue-700',
    title: 'Lead Management (CRM)',
    tagline: 'Full-cycle lead pipeline from intake to close',
    description: 'Centralized lead tracking for all renovation inquiries. Supports automated intake from Home Depot, manual entry, and bulk CSV import. Includes parent-child lead hierarchy for repeat customers at multiple addresses.',
    features: [
      'Automated lead intake via Home Depot API with deduplication logic',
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
    description: 'End-to-end material order management from quote to delivery. Supports purchase order generation, Home Depot vendor routing, online order tracking, and materials arrival confirmation.',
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
      'Home Depot badge tracking with expiry alerts',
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
      'Compliance status: WSIB, liability insurance, license, HD badge',
      'Expiry date tracking with automated alert emails',
      'Restriction flag for non-compliant contractors',
      'Document upload: WSIB certificate, insurance certificate, license, HD badge',
      'Home Depot badge management with Entuitive ID',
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
      'HD fee percentage configuration per quote report',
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
    tagline: 'Connected to Home Depot, SharePoint, Outlook, and more',
    description: 'Pre-built integrations with major external platforms to automate data flow and eliminate manual entry.',
    features: [
      'Home Depot lead intake API with booking ID deduplication',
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

  const filtered = MODULES.filter(m =>
    !search ||
    m.title.toLowerCase().includes(search.toLowerCase()) ||
    m.tagline.toLowerCase().includes(search.toLowerCase()) ||
    m.features.some(f => f.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="max-w-5xl mx-auto py-10 px-6 space-y-10">
      {/* Header */}
      <div className="text-center space-y-3">
        <div className="inline-flex items-center gap-2 bg-primary/10 text-primary text-sm font-semibold px-4 py-1.5 rounded-full">
          <BookOpen className="w-4 h-4" /> System Documentation
        </div>
        <h1 className="text-4xl font-bold tracking-tight">Tri Coast OS</h1>
        <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
          An end-to-end renovation sales operating system built for Home Depot renovation contractors —
          covering lead management, quoting, scheduling, materials, finance, HR, and subcontractor coordination.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          {['14 Modules', '10 User Roles', 'AI-Powered', 'Real-Time', 'Multi-Region'].map(tag => (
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
                items: ['Base44 BaaS (entities, auth, functions)', 'Deno-based serverless functions', 'Real-time entity subscriptions', 'Role-based data access (RLS)', '30+ backend automation functions', 'Scheduled cron automations'],
              },
              {
                title: 'Integrations',
                items: ['Resend API (transactional email)', 'Stripe (payments, card vault)', 'SharePoint / Microsoft Graph', 'Home Depot Lead API', 'Google Sheets API', 'Slack Bot', 'DocRaptor (PDF generation)', 'Outlook Calendar OAuth'],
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
        Tri Coast OS · Renovation Sales Platform · Document generated July 2026
      </div>
    </div>
  );
}