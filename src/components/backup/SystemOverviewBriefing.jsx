import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { base44 } from '@/api/base44Client';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  Clock,
  Database,
  FileText,
  Loader2,
  Package,
  PhoneCall,
  ShieldCheck,
  XCircle,
} from 'lucide-react';

const OVERVIEW_KEY = ['systemOverview'];

function ageLabel(days) {
  if (days === null || days === undefined) return 'never';
  if (days === 0) return 'today';
  if (days === 1) return '1 day ago';
  return `${days} days ago`;
}

function StatusDot({ tone }) {
  const map = {
    healthy: 'bg-emerald-500',
    warning: 'bg-amber-500',
    critical: 'bg-red-500',
    unknown: 'bg-slate-300',
  };
  return <span className={`inline-block w-2.5 h-2.5 rounded-full ${map[tone] || map.unknown}`} />;
}

function AreaCard({ icon: Icon, title, tone, items, footnote }) {
  const toneRing = {
    healthy: 'border-emerald-200',
    warning: 'border-amber-200',
    critical: 'border-red-200',
    unknown: 'border-slate-200',
  }[tone];
  return (
    <Card className={`border ${toneRing} shadow-sm`}>
      <CardContent className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Icon className="w-4 h-4 text-muted-foreground shrink-0" />
            <span className="font-semibold text-sm truncate">{title}</span>
          </div>
          <StatusDot tone={tone} />
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
          {items.map((item) => (
            <div key={item.label} className="flex items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground truncate">{item.label}</span>
              <span className={`font-semibold tabular-nums ${item.tone === 'bad' ? 'text-red-600' : item.tone === 'warn' ? 'text-amber-600' : 'text-foreground'}`}>
                {item.value}
              </span>
            </div>
          ))}
        </div>
        {footnote ? <p className="text-[11px] text-muted-foreground pt-1 border-t border-border/60">{footnote}</p> : null}
      </CardContent>
    </Card>
  );
}

function deriveTone(checks) {
  if (checks.includes('critical')) return 'critical';
  if (checks.includes('warning')) return 'warning';
  if (checks.includes('healthy')) return 'healthy';
  return 'unknown';
}

export default function SystemOverviewBriefing() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: OVERVIEW_KEY,
    queryFn: async () => {
      const res = await base44.functions.invoke('getSystemOverview', {});
      return res.data;
    },
    staleTime: 60_000,
  });

  const areas = useMemo(() => {
    if (!data?.areas) return null;
    const a = data.areas;

    const salesChecks = [];
    if (a.sales_leads.new > 0) salesChecks.push('warning');
    if (a.sales_leads.lost > 0 || a.sales_leads.no_opportunity > 0) salesChecks.push('healthy');

    const quoteChecks = [];
    if (a.quotes_contracts.pending_approval > 0) quoteChecks.push('warning');
    if (a.quotes_contracts.approval_rejected > 0) quoteChecks.push('critical');
    if (a.quotes_contracts.sold + a.quotes_contracts.sold_paid_in_full > 0) quoteChecks.push('healthy');

    const schedChecks = [];
    if (a.scheduling.missing_start_date > 0) schedChecks.push('critical');
    if (a.scheduling.not_ready > 0 || a.scheduling.scope_change_flagged > 0) schedChecks.push('warning');
    if (a.scheduling.missing_start_date === 0 && a.scheduling.not_ready === 0) schedChecks.push('healthy');

    const purchChecks = [];
    if (a.purchasing_materials.material_requests_open > 0) purchChecks.push('warning');
    if (a.purchasing_materials.po_incomplete > 0) purchChecks.push('warning');
    if (a.purchasing_materials.po_incomplete === 0 && a.purchasing_materials.po_total > 0) purchChecks.push('healthy');

    const finChecks = [];
    if (a.finance.consultant_unpaid > 0) finChecks.push('warning');
    if (a.finance.sold_outstanding > 0) finChecks.push('healthy');

    const qaChecks = [];
    if (a.qa.bug_critical > 0) qaChecks.push('critical');
    else if (a.qa.bug_open > 0 || a.qa.bug_ready_retest > 0) qaChecks.push('warning');
    else qaChecks.push('healthy');

    const backupChecks = [];
    if (a.backups_recovery.health === 'critical') backupChecks.push('critical');
    else if (a.backups_recovery.health === 'warning' || a.backups_recovery.runs_failed > 0 || a.backups_recovery.recovery_tests_failed > 0) backupChecks.push('warning');
    else if (a.backups_recovery.health === 'healthy') backupChecks.push('healthy');

    const autoChecks = [];
    if (a.automations_alerts.scheduled_email_failed > 0) autoChecks.push('critical');
    if (a.automations_alerts.escalation_open > 0 || a.automations_alerts.job_issue_open > 0) autoChecks.push('warning');
    if (a.automations_alerts.recent_audit_warnings.length > 0) autoChecks.push('warning');
    if (autoChecks.length === 0) autoChecks.push('healthy');

    return {
      sales: { tone: deriveTone(salesChecks), items: [
        { label: 'Total leads', value: a.sales_leads.total },
        { label: 'New', value: a.sales_leads.new, tone: a.sales_leads.new > 0 ? 'warn' : undefined },
        { label: 'In progress', value: a.sales_leads.in_progress },
        { label: 'Pending', value: a.sales_leads.pending },
        { label: 'Sold', value: a.sales_leads.sold, tone: 'good' },
        { label: 'Lost', value: a.sales_leads.lost },
      ]},
      quotes: { tone: deriveTone(quoteChecks), items: [
        { label: 'Total', value: a.quotes_contracts.total },
        { label: 'Sent', value: a.quotes_contracts.sent },
        { label: 'Sold', value: a.quotes_contracts.sold, tone: 'good' },
        { label: 'Paid in full', value: a.quotes_contracts.sold_paid_in_full, tone: 'good' },
        { label: 'Pending approval', value: a.quotes_contracts.pending_approval, tone: a.quotes_contracts.pending_approval > 0 ? 'warn' : undefined },
        { label: 'Rejected', value: a.quotes_contracts.approval_rejected, tone: a.quotes_contracts.approval_rejected > 0 ? 'bad' : undefined },
      ]},
      scheduling: { tone: deriveTone(schedChecks), items: [
        { label: 'Missing start date', value: a.scheduling.missing_start_date, tone: a.scheduling.missing_start_date > 0 ? 'bad' : undefined },
        { label: 'Not ready', value: a.scheduling.not_ready, tone: a.scheduling.not_ready > 0 ? 'warn' : undefined },
        { label: 'Scope change', value: a.scheduling.scope_change_flagged, tone: a.scheduling.scope_change_flagged > 0 ? 'warn' : undefined },
      ]},
      purchasing: { tone: deriveTone(purchChecks), items: [
        { label: 'POs total', value: a.purchasing_materials.po_total },
        { label: 'Incomplete', value: a.purchasing_materials.po_incomplete, tone: a.purchasing_materials.po_incomplete > 0 ? 'warn' : undefined },
        { label: 'Complete', value: a.purchasing_materials.po_complete, tone: 'good' },
        { label: 'Mat. requests open', value: a.purchasing_materials.material_requests_open, tone: a.purchasing_materials.material_requests_open > 0 ? 'warn' : undefined },
      ]},
      finance: { tone: deriveTone(finChecks), items: [
        { label: 'Sold outstanding', value: a.finance.sold_outstanding },
        { label: 'Paid in full', value: a.finance.paid_in_full, tone: 'good' },
        { label: 'Consultant unpaid', value: a.finance.consultant_unpaid, tone: a.finance.consultant_unpaid > 0 ? 'warn' : undefined },
      ]},
      qa: { tone: deriveTone(qaChecks), items: [
        { label: 'Open bugs', value: a.qa.bug_open, tone: a.qa.bug_open > 0 ? 'warn' : undefined },
        { label: 'Critical', value: a.qa.bug_critical, tone: a.qa.bug_critical > 0 ? 'bad' : undefined },
        { label: 'High', value: a.qa.bug_high },
        { label: 'Ready for retest', value: a.qa.bug_ready_retest },
        { label: 'Test cases', value: a.qa.tests_total },
      ]},
      backups: { tone: deriveTone(backupChecks), items: [
        { label: 'Last success', value: ageLabel(a.backups_recovery.last_success_age_days), tone: a.backups_recovery.health === 'critical' ? 'bad' : a.backups_recovery.health === 'warning' ? 'warn' : 'good' },
        { label: 'Latest run', value: a.backups_recovery.latest_run_status || '—' },
        { label: 'Runs partial', value: a.backups_recovery.runs_partial },
        { label: 'Runs failed', value: a.backups_recovery.runs_failed, tone: a.backups_recovery.runs_failed > 0 ? 'bad' : undefined },
        { label: 'Recovery tests', value: a.backups_recovery.recovery_tests_total },
        { label: 'Restore drills', value: a.backups_recovery.restore_drills_total },
      ], footnote: a.backups_recovery.latest_recovery_status ? `Latest recovery test: ${a.backups_recovery.latest_recovery_status}` : undefined },
      automations: { tone: deriveTone(autoChecks), items: [
        { label: 'Emails queued', value: a.automations_alerts.scheduled_email_pending },
        { label: 'Emails failed', value: a.automations_alerts.scheduled_email_failed, tone: a.automations_alerts.scheduled_email_failed > 0 ? 'bad' : undefined },
        { label: 'Escalations', value: a.automations_alerts.escalation_open, tone: a.automations_alerts.escalation_open > 0 ? 'warn' : undefined },
        { label: 'Job issues', value: a.automations_alerts.job_issue_open, tone: a.automations_alerts.job_issue_open > 0 ? 'warn' : undefined },
        { label: 'Support tickets', value: a.automations_alerts.support_ticket_open },
      ]},
    };
  }, [data]);

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading system overview…
        </CardContent>
      </Card>
    );
  }

  if (isError || !data || data.error) {
    return (
      <Card className="border-red-200">
        <CardContent className="flex items-center justify-between gap-2 py-4">
          <div className="flex items-center gap-2 text-sm text-red-600">
            <AlertTriangle className="w-4 h-4" />
            System overview unavailable.
          </div>
          <button onClick={() => refetch()} className="text-xs font-medium text-primary hover:underline">
            Try again
          </button>
        </CardContent>
      </Card>
    );
  }

  const cards = areas && [
    { key: 'sales', icon: PhoneCall, title: 'Sales & Leads', ...areas.sales },
    { key: 'quotes', icon: FileText, title: 'Quotes & Contracts', ...areas.quotes },
    { key: 'scheduling', icon: Clock, title: 'Scheduling', ...areas.scheduling },
    { key: 'purchasing', icon: Package, title: 'Purchasing & Materials', ...areas.purchasing },
    { key: 'finance', icon: Activity, title: 'Finance', ...areas.finance },
    { key: 'qa', icon: ShieldCheck, title: 'QA', ...areas.qa },
    { key: 'backups', icon: Database, title: 'Backups & Recovery', ...areas.backups },
    { key: 'automations', icon: AlertTriangle, title: 'Automations & Alerts', ...areas.automations },
  ];

  return (
    <Card className="border-border shadow-sm">
      <CardContent className="p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-primary" />
            <div>
              <h2 className="text-base font-semibold leading-tight">System Operations Briefing</h2>
              <p className="text-xs text-muted-foreground">
                Current status across Tri Coast OS —{' '}
                {data.generated_at ? new Date(data.generated_at).toLocaleString() : ''}
              </p>
            </div>
          </div>
          <button onClick={() => refetch()} className="text-xs font-medium text-primary hover:underline shrink-0">
            Refresh
          </button>
        </div>

        {cards ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {cards.map((c) => (
              <AreaCard key={c.key} icon={c.icon} title={c.title} tone={c.tone} items={c.items} footnote={c.footnote} />
            ))}
          </div>
        ) : null}

        {data.warnings && data.warnings.length > 0 ? (
          <p className="text-[11px] text-amber-600 flex items-center gap-1.5">
            <CircleDashed className="w-3 h-3" />
            Some monitoring counters could not be read — {data.warnings.length} area(s) may show incomplete data.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}