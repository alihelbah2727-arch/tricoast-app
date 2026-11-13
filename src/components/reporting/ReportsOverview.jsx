import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/lib/reportingCurrency';
import {
  DollarSign, TrendingUp, Target, Users, Wallet, CalendarClock, PackageSearch, AlertTriangle,
} from 'lucide-react';
import OverviewStatTile from '@/components/reporting/OverviewStatTile';
import OverviewSection from '@/components/reporting/OverviewSection';
import ReportDetailsPanel from '@/components/reporting/ReportDetailsPanel';
import KpiRecordDrilldown from '@/components/reporting/KpiRecordDrilldown';
import HRPortalCard from '@/components/reporting/HRPortalCard';
import ErpPosOverviewCard from '@/components/reporting/ErpPosOverviewCard';

/**
 * Reporting → Overview. A single read-only snapshot across every hub (sales,
 * leads, finance, operations, purchasing) so the headline numbers and the open
 * exceptions live on one screen instead of being hunted down hub by hub.
 * Every number comes from one server-side call; each block links to the
 * detailed report it summarises — and clicking a block expands that same
 * detailed report inline, right under the block.
 */
export default function ReportsOverview({
  filterDateFrom,
  filterDateTo,
  filterRegion = 'all',
  filterRep = 'all',
  filterReno = 'all',
  filterLeadType = 'all',
  filterStore = 'all',
  onOpenTab,
  renderDetails,
  restricted = false,
  soldQuotes = [],
  reportMap = {},
}) {
  const [expanded, setExpanded] = useState(null);
  const toggle = (key) => setExpanded((v) => (v === key ? null : key));

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['reportingOverview', filterDateFrom, filterDateTo, filterRegion, filterRep, filterReno, filterLeadType, filterStore],
    queryFn: async () => {
      const res = await base44.functions.invoke('getReportingOverview', {
        date_from: filterDateFrom,
        date_to: filterDateTo,
        region: filterRegion,
        sales_rep_email: filterRep,
        renovation_type: filterReno,
        lead_type: filterLeadType,
        store: filterStore,
      });
      if (res.data?.error) throw new Error(res.data.error);
      return res.data;
    },
    staleTime: 60 * 1000,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="w-7 h-7 border-[3px] border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <Card className="p-6 text-sm text-destructive">
        Could not load the overview: {error?.message || 'unknown error'}
      </Card>
    );
  }

  const { sales, leads, finance, operations, purchasing } = data;
  const money = (v) => formatCurrency(v || 0);

  const attention = [
    { label: 'Sold jobs not scheduling-ready', count: operations.not_ready, tab: 'scheduling' },
    { label: 'Jobs with a flagged scope change', count: operations.scope_change_flagged, tab: 'scheduling' },
    { label: 'Sold jobs with no start date', count: operations.missing_start_date, tab: 'scheduling' },
    { label: 'Purchase orders still incomplete', count: purchasing.po_incomplete, tab: 'purchasing' },
    { label: 'Commissions not yet marked paid', count: finance.commission_unpaid, tab: 'commissions' },
    { label: 'New leads awaiting first action', count: leads.new, tab: 'leads' },
  ].filter((item) => item.count > 0);

  // Every tile opens the records its figure is made of, under the same filters.
  const tiles = [
    { key: 'kpi-revenue', records: 'sold_jobs', total: sales.sold_count, detailTab: 'sales', drillTitle: 'Sold jobs — revenue', label: 'Revenue (Sold)', value: money(sales.sold_revenue), sub: `${sales.sold_count} sold jobs · pre-tax`, icon: DollarSign, tone: 'text-emerald-600' },
    { key: 'kpi-avg', records: 'sold_jobs', total: sales.sold_count, detailTab: 'sales', drillTitle: 'Sold jobs behind the average ticket', label: 'Avg Ticket', value: money(sales.avg_ticket), sub: 'per sold job', icon: TrendingUp, tone: 'text-blue-600' },
    { key: 'kpi-pipeline', records: 'pipeline_quotes', total: sales.pipeline_count, detailTab: 'sales', drillTitle: 'Sold jobs in progress — P1 & P2 verified, not yet P3', label: 'Pipeline (Sold)', value: money(sales.pipeline_value), sub: `${sales.pipeline_count} jobs in progress`, icon: Wallet, tone: 'text-purple-600' },
    { key: 'kpi-conversion', records: 'leads', kind: 'lead', total: leads.total, detailTab: 'leads', drillTitle: 'Leads in period', label: 'Lead Conversion', value: `${leads.conversion_pct}%`, sub: `${leads.sold} of ${leads.total} leads`, icon: Target, tone: 'text-primary' },
  ];

  const sections = [
    {
      key: 'sales',
      detailTab: 'sales',
      title: 'Sales',
      icon: DollarSign,
      action: 'Sales report',
      rows: [
        { label: 'Revenue (sold)', value: money(sales.sold_revenue), tone: 'text-emerald-600' },
        { label: 'Jobs sold', value: sales.sold_count },
        { label: 'Quotes sent', value: sales.sent_count },
        { label: 'Pipeline value (P1 & P2 verified)', value: money(sales.pipeline_value) },
      ],
    },
    {
      key: 'leads',
      detailTab: 'leads',
      title: 'Leads',
      icon: Users,
      action: 'Leads report',
      rows: [
        { label: 'Leads in period', value: leads.total },
        { label: 'New', value: leads.new },
        { label: 'In progress', value: leads.in_progress },
        { label: 'Sold / Lost', value: `${leads.sold} / ${leads.lost}` },
        { label: 'No opportunity', value: leads.no_opportunity || 0 },
      ],
    },
    {
      key: 'finance',
      detailTab: 'finance',
      title: 'Finance',
      icon: Wallet,
      action: 'Finance report',
      rows: [
        { label: 'Awaiting final payment', value: finance.outstanding },
        { label: 'Paid in full', value: finance.paid_in_full, tone: 'text-emerald-600' },
        { label: 'Commissions unpaid', value: finance.commission_unpaid },
        { label: 'Quotes pending approval', value: finance.pending_approval },
      ],
    },
    {
      key: 'operations',
      detailTab: 'scheduling',
      title: 'Operations & Scheduling',
      icon: CalendarClock,
      action: 'Scheduling report',
      rows: [
        { label: 'Active sold jobs', value: operations.active_jobs },
        { label: 'Starting in next 7 days', value: operations.starting_next_7_days },
        { label: 'Not scheduling-ready', value: operations.not_ready, tone: operations.not_ready > 0 ? 'text-amber-600' : '' },
        { label: 'Scope changes flagged', value: operations.scope_change_flagged, tone: operations.scope_change_flagged > 0 ? 'text-amber-600' : '' },
      ],
    },
    {
      key: 'purchasing',
      detailTab: 'purchasing',
      title: 'Purchasing & Materials',
      icon: PackageSearch,
      action: 'Purchasing report',
      rows: [
        { label: 'Purchase orders', value: purchasing.po_total },
        { label: 'Incomplete', value: purchasing.po_incomplete, tone: purchasing.po_incomplete > 0 ? 'text-amber-600' : '' },
        { label: 'Complete', value: purchasing.po_complete },
        { label: 'Open material requests', value: purchasing.material_requests_open },
      ],
    },
  ];

  const openTile = tiles.find((t) => t.key === expanded);
  const drill = data.drill || {};

  const detailsFor = (tab) => (renderDetails ? renderDetails(tab) : null);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {tiles.map((tile) => (
          <OverviewStatTile
            key={tile.key}
            label={tile.label}
            value={tile.value}
            sub={tile.sub}
            icon={tile.icon}
            tone={tile.tone}
            expanded={expanded === tile.key}
            onClick={() => toggle(tile.key)}
          />
        ))}
        {openTile && (
          <div className="col-span-2 lg:col-span-4">
            <KpiRecordDrilldown
              title={openTile.drillTitle}
              total={openTile.total || 0}
              rows={drill[openTile.records] || []}
              kind={openTile.kind || 'quote'}
              onClose={() => setExpanded(null)}
              onOpenFull={() => onOpenTab(openTile.detailTab)}
            />
          </div>
        )}
      </div>

      {attention.length > 0 && (
        <Card className="p-5 border-amber-300 bg-amber-50/60">
          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-semibold text-amber-900">Needs attention</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8">
            {attention.map((item) => (
              <button
                key={item.label}
                onClick={() => onOpenTab(item.tab)}
                className="flex items-baseline justify-between gap-3 py-1.5 text-sm text-left border-b border-amber-200/70 last:border-0 hover:text-primary"
              >
                <span className="text-amber-900">{item.label}</span>
                <span className="font-semibold tabular-nums text-amber-900">{item.count}</span>
              </button>
            ))}
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {sections.map((section) => (
          <React.Fragment key={section.key}>
            <OverviewSection
              title={section.title}
              icon={section.icon}
              rows={section.rows}
              action={section.action}
              onAction={() => onOpenTab(section.detailTab)}
              expanded={expanded === section.key}
              onToggle={() => toggle(section.key)}
            />
            {expanded === section.key && detailsFor(section.detailTab) && (
              <div className="col-span-1 md:col-span-2 xl:col-span-3">
                <ReportDetailsPanel
                  title={section.title}
                  onClose={() => setExpanded(null)}
                  onOpenFull={() => onOpenTab(section.detailTab)}
                >
                  {detailsFor(section.detailTab)}
                </ReportDetailsPanel>
              </div>
            )}
          </React.Fragment>
        ))}
        <ErpPosOverviewCard
          soldQuotes={soldQuotes}
          reportMap={reportMap}
          expanded={expanded === 'erp-pos'}
          onToggle={() => toggle('erp-pos')}
          onOpenTab={onOpenTab}
        />
        {/* HR metrics are not regional, so a region-scoped viewer never sees them. */}
        {!restricted && <HRPortalCard expanded={expanded === 'hr'} onToggle={() => toggle('hr')} />}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => onOpenTab('commissions')}>Commissions</Button>
        <Button variant="outline" size="sm" onClick={() => onOpenTab('disposal')}>Waste Management</Button>
      </div>
    </div>
  );
}