/**
 * The central reporting catalog.
 *
 * One place that lists every report the OS already produces, grouped into the
 * categories the business actually reports on. Each entry is a pointer to the
 * existing screen that owns that report — no figures, filters or rules are
 * re-implemented here, so a report opened from the hub is exactly the same
 * report it opens from its own hub.
 *
 * `roles` (optional) limits an entry to the roles that own that data. An entry
 * without `roles` is available to every internal staff role. Admins always see
 * everything; contractor and subcontractor logins never see the hub.
 */
import {
  TrendingUp, DollarSign, PieChart, Users, CalendarClock, Settings,
} from 'lucide-react';

export const REPORT_CATEGORIES = [
  {
    key: 'sales',
    title: 'Sales & Pipeline',
    description: 'Sold revenue, quote volume and everything still in the pipeline.',
    icon: TrendingUp,
    entries: [
      { label: 'Sales Dashboard', description: 'Daily briefing, pipeline and record search', path: '/sales' },
      { label: 'Quotes Dashboard', description: 'Every quote by status, lifecycle and archive', path: '/quotes' },
      { label: 'Lead Performance', description: 'Lead volume, conversion and rep activity', path: '/lead-performance' },
      { label: 'Quote Engagement', description: 'Views, opens and customer engagement per quote', path: '/quote-engagement' },
      { label: 'Stale Quotes', description: 'Quotes sitting unsent or unwon for too long', path: '/stale-quotes' },
      { label: 'Sales Manager', description: 'Rep and region performance for the sales floor', path: '/sales-manager', roles: ['sales_manager'] },
    ],
  },
  {
    key: 'finance',
    title: 'Finance & Profitability',
    description: 'Revenue, cost, margin and the money still owed or paid out.',
    icon: DollarSign,
    entries: [
      { label: 'Finance Hub', description: 'Payments, payables and job-level finance', path: '/finance', roles: ['finance', 'contract_admin', 'operations_manager', 'data_admin'] },
      { label: 'Reporting — Profitability', description: 'Revenue, profit, trade costs and margin per job', path: '/reporting?tab=sales', roles: ['finance', 'contract_admin'] },
      { label: 'Reporting — Finance', description: 'Payments collected, disposal fees and cost balance', path: '/reporting?tab=finance', roles: ['finance', 'contract_admin'] },
      { label: 'Payment Summary', description: 'Payment milestones verified across sold jobs', path: '/payment-summary', roles: ['finance', 'contract_admin', 'operations_manager'] },
      { label: 'Overdue Payments', description: 'Jobs behind on a payment milestone', path: '/overdue-payments', roles: ['finance', 'contract_admin', 'operations_manager'] },
      { label: 'Payment Holds', description: 'Accounts currently held from further work', path: '/payment-holds', roles: ['finance', 'contract_admin'] },
      { label: 'Invoice Reconciliation', description: 'Subcontractor invoices against released payouts', path: '/invoice-reconciliation', roles: ['finance', 'contract_admin'] },
      { label: 'Receipts', description: 'Receipt and expense breakdown by job', path: '/receipts', roles: ['finance', 'contract_admin'] },
    ],
  },
  {
    key: 'commissions',
    title: 'Commissions',
    description: 'What consultants have earned, been paid and had deducted.',
    icon: PieChart,
    entries: [
      { label: 'Commission Report', description: 'Earned, verified and paid commission by rep', path: '/reporting?tab=commissions', roles: ['finance', 'contract_admin'] },
      { label: 'Sales Reps', description: 'Rep roster with commission rates and totals', path: '/sales-reps', roles: ['finance', 'contract_admin', 'sales_manager', 'operations_manager'] },
    ],
  },
  {
    key: 'leads',
    title: 'Leads & Intake',
    description: 'Where leads come from, who owns them and what happens next.',
    icon: Users,
    entries: [
      { label: 'Leads', description: 'Full lead book with status, rep and region filters', path: '/leads' },
      { label: 'Lead Automation', description: 'Intake rules, assignment and routing health', path: '/lead-automation', roles: ['data_admin'] },
      { label: 'Home Depot Lead Intake', description: 'Inbound lead intake volume and import log', path: '/hd-intake', roles: ['data_admin', 'sales_manager'] },
      { label: 'Customers', description: 'Customer records and their job history', path: '/customers' },
    ],
  },
  {
    key: 'operations',
    title: 'Operations',
    description: 'Scheduling, purchasing and materials across every active job.',
    icon: CalendarClock,
    entries: [
      { label: 'Operations Dashboard', description: 'Active jobs, readiness and operational load', path: '/operations' },
      { label: 'Ops Manager', description: 'Escalations, delays and operational risk', path: '/operations-manager', roles: ['operations_manager', 'data_admin'] },
      { label: 'Scheduling Hub', description: 'Schedule, trade scopes and job start tracking', path: '/scheduling' },
      { label: 'Purchasing Hub', description: 'Purchase orders, rough materials and sourcing', path: '/purchasing' },
      { label: 'Materials Status', description: 'Material status per job and outstanding items', path: '/materials-status' },
      { label: 'Material Orders', description: 'All purchase orders with delivery tracking', path: '/material-orders' },
      { label: 'PO Tracking', description: 'Purchase order approval and fulfilment timing', path: '/po-tracking' },
      { label: 'Arrived Materials', description: 'What has arrived on site and what has not', path: '/arrived-materials' },
      { label: 'Reporting — Scheduling', description: 'Schedule adherence and start-date performance', path: '/reporting?tab=scheduling', roles: ['finance', 'contract_admin'] },
      { label: 'Reporting — Purchasing', description: 'PO volume, sourcing and purchasing performance', path: '/reporting?tab=purchasing', roles: ['finance', 'contract_admin'] },
      { label: 'Waste Management', description: 'Disposal fees charged and recovered per job', path: '/reporting?tab=disposal', roles: ['finance', 'contract_admin'] },
      { label: 'Escalations', description: 'Open escalations and their resolution status', path: '/escalations', roles: ['operations_manager', 'data_admin'] },
      { label: 'Warranties', description: 'Registered warranties and claim status', path: '/warranties', roles: ['operations_manager', 'data_admin'] },
    ],
  },
  {
    key: 'system',
    title: 'System & Admin',
    description: 'System health, data quality and the audit trail.',
    icon: Settings,
    entries: [
      { label: 'System Overview', description: 'Record counts, integrations and health checks', path: '/system-overview', roles: ['data_admin', 'operations_manager'] },
      { label: 'Role Accountability', description: 'What each role owns and where work is stuck', path: '/role-accountability', roles: ['sales_manager'] },
      { label: 'QA', description: 'Test cases, bug log and regression results', path: '/qa' },
      { label: 'Email Logs', description: 'Every outbound email with delivery status', path: '/email-logs' },
      { label: 'Security Logs', description: 'Sign-in, PIN and access activity', path: '/security-logs', roles: ['data_admin'] },
      { label: 'Database Backup', description: 'Backup runs, recovery points and restore drills', path: '/database-backup', roles: ['data_admin'] },
      { label: 'Reassignment Tool', description: 'Move leads and jobs between reps in bulk', path: '/reassignment-tool', roles: ['data_admin', 'sales_manager'] },
    ],
  },
];

/** Whether this role may open a catalog entry. */
export function canSeeEntry(entry, role) {
  if (role === 'contractor' || role === 'subcontractor') return false;
  if (role === 'admin') return true;
  if (!entry?.roles || entry.roles.length === 0) return true;
  return entry.roles.includes(role);
}

/** The catalog cut down to what this role may open, empty categories dropped. */
export function categoriesForRole(role) {
  return REPORT_CATEGORIES
    .map(category => ({
      ...category,
      entries: category.entries.filter(entry => canSeeEntry(entry, role)),
    }))
    .filter(category => category.entries.length > 0);
}