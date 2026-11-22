// Shared configuration and lookups for the TriCoast OS QA module.

export const DEFAULT_MODULES = [
  'Dashboard',
  'Leads',
  'Lead Automation',
  'Customers',
  'Quotes',
  'Quote Builder',
  'Approvals',
  'Contracts',
  'Scheduling',
  'Purchasing',
  'Material Orders',
  'Finance',
  'Reporting',
  'Users & Roles',
  'Settings',
  'AI Calling',
  'HR Portal',
  'Contractors',
  'QA Dashboard',
  'Other',
];

export const TEST_PRIORITIES = ['Critical', 'High', 'Medium', 'Low'];
export const TEST_STATUSES = ['Draft', 'Ready', 'In Progress', 'Passed', 'Failed', 'Blocked', 'Skipped'];
export const TEST_TYPES = ['Manual', 'Automated'];
export const RUN_RESULTS = ['Passed', 'Failed', 'Blocked', 'Skipped'];
export const BUG_SEVERITIES = ['Critical', 'High', 'Medium', 'Low'];
export const BUG_STATUSES = [
  'Open',
  'Triaged',
  'In Progress',
  'Ready for Retest',
  'Resolved',
  'Closed',
  'Reopened',
  'Blocked',
];
export const ENVIRONMENTS = ['Staging', 'Production'];

// Statuses that mean the bug is still someone's problem.
export const OPEN_BUG_STATUSES = [
  'Open',
  'Triaged',
  'In Progress',
  'Ready for Retest',
  'Reopened',
  'Blocked',
];

export const TEST_STATUS_STYLE = {
  Draft: 'bg-slate-100 text-slate-600',
  Ready: 'bg-sky-100 text-sky-700',
  'In Progress': 'bg-amber-100 text-amber-700',
  Passed: 'bg-emerald-100 text-emerald-700',
  Failed: 'bg-red-100 text-red-700',
  Blocked: 'bg-orange-100 text-orange-700',
  Skipped: 'bg-slate-100 text-slate-500',
};

export const BUG_STATUS_STYLE = {
  Open: 'bg-red-100 text-red-700',
  Triaged: 'bg-amber-100 text-amber-700',
  'In Progress': 'bg-sky-100 text-sky-700',
  'Ready for Retest': 'bg-violet-100 text-violet-700',
  Resolved: 'bg-emerald-100 text-emerald-700',
  Closed: 'bg-slate-100 text-slate-600',
  Reopened: 'bg-rose-100 text-rose-700',
  Blocked: 'bg-orange-100 text-orange-700',
};

export const SEVERITY_STYLE = {
  Critical: 'bg-red-600 text-white',
  High: 'bg-orange-100 text-orange-700',
  Medium: 'bg-amber-100 text-amber-700',
  Low: 'bg-slate-100 text-slate-600',
};

export const PRIORITY_STYLE = SEVERITY_STYLE;

export const RESULT_STYLE = {
  passed: 'bg-emerald-100 text-emerald-700',
  failed: 'bg-red-100 text-red-700',
  skipped: 'bg-slate-100 text-slate-500',
  timedout: 'bg-orange-100 text-orange-700',
  flaky: 'bg-amber-100 text-amber-700',
  interrupted: 'bg-slate-100 text-slate-600',
  Passed: 'bg-emerald-100 text-emerald-700',
  Failed: 'bg-red-100 text-red-700',
  Blocked: 'bg-orange-100 text-orange-700',
  Skipped: 'bg-slate-100 text-slate-500',
};

// Route prefixes → module, so the Report Bug button can capture the module
// without asking the reporter.
const ROUTE_MODULES = [
  [/^\/qa/, 'QA Dashboard'],
  [/^\/quotes/, 'Quotes'],
  [/^\/quote(-preview)?\//, 'Quote Builder'],
  [/^\/quote-engagement/, 'Quotes'],
  [/^\/leads/, 'Leads'],
  [/^\/lead-automation/, 'Lead Automation'],
  [/^\/lead-performance/, 'Lead Automation'],
  [/^\/customers/, 'Customers'],
  [/^\/approvals/, 'Approvals'],
  [/^\/signed-contracts/, 'Contracts'],
  [/^\/stale-quotes/, 'Quotes'],
  [/^\/scheduling/, 'Scheduling'],
  [/^\/scheduling-templates/, 'Scheduling'],
  [/^\/master-calendar/, 'Scheduling'],
  [/^\/purchasing/, 'Purchasing'],
  [/^\/material-order/, 'Material Orders'],
  [/^\/materials-status/, 'Material Orders'],
  [/^\/arrived-materials/, 'Material Orders'],
  [/^\/po-tracking/, 'Purchasing'],
  [/^\/receipts/, 'Finance'],
  [/^\/finance/, 'Finance'],
  [/^\/financial-operations/, 'Finance'],
  [/^\/invoice-reconciliation/, 'Finance'],
  [/^\/overdue-payments/, 'Finance'],
  [/^\/payment/, 'Finance'],
  [/^\/payroll/, 'Finance'],
  [/^\/reporting/, 'Reporting'],
  [/^\/users/, 'Users & Roles'],
  [/^\/role-accountability/, 'Users & Roles'],
  [/^\/security-logs/, 'Users & Roles'],
  [/^\/role-pin-management/, 'Users & Roles'],
  [/^\/settings/, 'Settings'],
  [/^\/tax-rates/, 'Settings'],
  [/^\/template-library/, 'Settings'],
  [/^\/document-templates/, 'Settings'],
  [/^\/system-overview/, 'Settings'],
  [/^\/system-docs/, 'Settings'],
  [/^\/system-wireframe/, 'Settings'],
  [/^\/database-backup/, 'Settings'],
  [/^\/ai-calling/, 'AI Calling'],
  [/^\/hr/, 'HR Portal'],
  [/^\/contractors/, 'Contractors'],
  [/^\/contractor/, 'Contractors'],
  [/^\/installer-matching/, 'Contractors'],
  [/^\/escalations/, 'Other'],
  [/^\/warranties/, 'Other'],
  [/^\/messages/, 'Other'],
  [/^\/support/, 'Other'],
  [/^\/profile/, 'Other'],
  [/^\/email-logs/, 'Other'],
  [/^\/operations/, 'Dashboard'],
  [/^\/project-manager/, 'Dashboard'],
  [/^\/sales/, 'Dashboard'],
];

export function moduleFromPath(pathname) {
  if (!pathname) return 'Other';
  const match = ROUTE_MODULES.find(([re]) => re.test(pathname));
  return match ? match[1] : 'Other';
}

export function pageLabelFromPath(pathname) {
  if (!pathname || pathname === '/') return 'Dashboard';
  const last = pathname.replace(/\/+$/, '').split('/').filter(Boolean).pop() || 'Dashboard';
  return last
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function percent(part, total) {
  if (!total) return 0;
  return Math.round((part / total) * 1000) / 10;
}

export function formatDuration(ms) {
  if (!ms) return '0s';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${Math.round(seconds % 60)}s`;
}

// Release readiness is derived from the release's own test cases and bugs —
// never from business data.
export function readinessVerdict({ passRate, openCritical, openHigh, blocked, failed }) {
  if (openCritical > 0) return { label: 'Not ready', tone: 'bg-red-100 text-red-700', reason: `${openCritical} critical bug(s) open` };
  if (failed > 0) return { label: 'At risk', tone: 'bg-orange-100 text-orange-700', reason: `${failed} test(s) failing` };
  if (blocked > 0) return { label: 'At risk', tone: 'bg-orange-100 text-orange-700', reason: `${blocked} test(s) blocked` };
  if (openHigh > 0 || passRate < 90) return { label: 'Watch', tone: 'bg-amber-100 text-amber-700', reason: openHigh > 0 ? `${openHigh} high bug(s) open` : `Pass rate ${passRate}%` };
  if (passRate >= 95) return { label: 'Ready', tone: 'bg-emerald-100 text-emerald-700', reason: `Pass rate ${passRate}%` };
  return { label: 'Watch', tone: 'bg-amber-100 text-amber-700', reason: `Pass rate ${passRate}%` };
}