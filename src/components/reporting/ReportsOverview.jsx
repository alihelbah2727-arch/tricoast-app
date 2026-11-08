import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { formatCurrency } from '@/lib/quoteUtils';
import {
  DollarSign, Target, Users, Wallet, CalendarClock, PackageSearch, TrendingUp,
} from 'lucide-react';
import OverviewSection from '@/components/reporting/OverviewSection';
import ReportDetailsPanel from '@/components/reporting/ReportDetailsPanel';
import KpiRecordDrilldown from '@/components/reporting/KpiRecordDrilldown';
import HRPortalCard from '@/components/reporting/HRPortalCard';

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
  onOpenTab,
  renderDetails,
}) {
  const [expanded, setExpanded] = useState(null);
  const toggle = (key) => setExpanded((v) => (v === key ? null : key));

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['reportingOverview', filterDateFrom, filterDateTo, filterRegion, filterRep, filterReno, filterLeadType],
    queryFn: async () => {
      const res = await base44.functions.invoke('getReportingOverview', {
        date_from: filterDateFrom,
        date_to: filterDateTo,
        region: filterRegion,
        sales_rep_email: filterRep,
        renovation_type: filterReno,
        lead_type: filterLeadType,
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
      <div style={{ border: '1px solid #14181d', background: '#fbf8f0', padding: '16px 18px', marginTop: 26, font: 'italic 15px Georgia, serif', color: '#a4452a' }}>
        Could not load the overview: {error?.message || 'unknown error'}
      </div>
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

  // Every summary block opens the records its figure is made of, under the same filters.
  const tiles = [
    { key: 'kpi-revenue', records: 'sold_jobs', total: sales.sold_count, detailTab: 'sales', drillTitle: 'Sold jobs — revenue', label: 'Revenue (Sold)', value: money(sales.sold_revenue), sub: `${sales.sold_count} sold jobs · pre-tax` },
    { key: 'kpi-avg', records: 'sold_jobs', total: sales.sold_count, detailTab: 'sales', drillTitle: 'Sold jobs behind the average ticket', label: 'Avg Ticket', value: money(sales.avg_ticket), sub: 'per sold job' },
    { key: 'kpi-pipeline', records: 'pipeline_quotes', total: sales.pipeline_count, detailTab: 'sales', drillTitle: 'Open pipeline quotes', label: 'Open Pipeline', value: money(sales.pipeline_value), sub: `${sales.pipeline_count} quotes` },
    { key: 'kpi-conversion', records: 'leads', kind: 'lead', total: leads.total, detailTab: 'leads', drillTitle: 'Leads in period', label: 'Lead Conversion', value: `${leads.conversion_pct}%`, sub: `${leads.sold} of ${leads.total} leads` },
  ];

  const sections = [
    {
      key: 'sales',
      detailTab: 'sales',
      title: 'Sales',
      icon: DollarSign,
      action: 'Sales report',
      rows: [
        { label: 'Revenue (sold)', value: money(sales.sold_revenue) },
        { label: 'Jobs sold', value: sales.sold_count },
        { label: 'Quotes sent', value: sales.sent_count },
        { label: 'Pipeline value', value: money(sales.pipeline_value) },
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
        { label: 'Paid in full', value: finance.paid_in_full },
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
        { label: 'Not scheduling-ready', value: operations.not_ready },
        { label: 'Scope changes flagged', value: operations.scope_change_flagged },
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
        { label: 'Incomplete', value: purchasing.po_incomplete },
        { label: 'Complete', value: purchasing.po_complete },
        { label: 'Open material requests', value: purchasing.material_requests_open },
      ],
    },
  ];

  const openTile = tiles.find((t) => t.key === expanded);
  const drill = data.drill || {};

  const detailsFor = (tab) => (renderDetails ? renderDetails(tab) : null);

  const attentionHalf = Math.ceil(attention.length / 2);

  return (
    <div>
      <div className="lgx-sec" style={{ marginTop: 26 }}>
        <div className="lgx-sh">
          <h2>Needs attention</h2>
          <span>Overview</span>
        </div>
        {attention.length === 0 ? (
          <p style={{ font: 'italic 15px Georgia, serif', color: '#5a5348', padding: '10px 0', margin: 0 }}>
            Nothing needs attention in this period.
          </p>
        ) : (
          <div className="lgx-cols lgx-c2">
            <div className="lgx-col">
              {attention.slice(0, attentionHalf).map((item) => (
                <button key={item.label} type="button" className="lgx-att" onClick={() => onOpenTab(item.tab)}>
                  <span>{item.label}</span>
                  <b>{item.count}</b>
                </button>
              ))}
            </div>
            <div className="lgx-col">
              {attention.slice(attentionHalf).map((item) => (
                <button key={item.label} type="button" className="lgx-att" onClick={() => onOpenTab(item.tab)}>
                  <span>{item.label}</span>
                  <b>{item.count}</b>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="lgx-sec">
        <div className="lgx-sh">
          <h2>Report summaries</h2>
          <span>Open any block</span>
        </div>
        <div className="lgx-rcs">
          {tiles.map((tile) => (
            <button
              key={tile.key}
              type="button"
              aria-expanded={expanded === tile.key}
              onClick={() => toggle(tile.key)}
              className={`lgx-rc ${expanded === tile.key ? 'on' : ''}`}
            >
              <h4>{tile.label}</h4>
              <p className="v">{tile.value}</p>
              <p className="rc-sub">{tile.sub}</p>
            </button>
          ))}
        </div>
        {openTile && (
          <div style={{ marginTop: 16 }}>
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

      <div className="lgx-cols lgx-c3" style={{ marginTop: 24, borderTop: '1px solid #14181d' }}>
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
              <div style={{ gridColumn: '1 / -1' }}>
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
        <HRPortalCard expanded={expanded === 'hr'} onToggle={() => toggle('hr')} />
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 24 }}>
        <button type="button" className="lgx-b" onClick={() => onOpenTab('commissions')}>Commissions</button>
        <button type="button" className="lgx-b" onClick={() => onOpenTab('disposal')}>Waste Management</button>
      </div>
    </div>
  );
}