import { fetchCompleteRecords } from '@/lib/kpiFetch';
import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useLanguage } from '@/lib/LanguageContext';
import useFrenchDomTranslation from '@/lib/i18n/useFrenchDomTranslation';
import { Link, useNavigate } from 'react-router-dom';
import {
  UserCheck, CalendarClock, PackageSearch, DollarSign, Users,
  FileText, TrendingUp, AlertTriangle, CheckCircle2, Clock,
  BarChart2, Wrench, ShieldCheck, Activity, ArrowRight, X, Eye,
  Sparkles, Search, Target, Percent, Timer, BadgeCheck, Hammer, HardHat, ShieldAlert, FileSignature, UserX, PhoneCall
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import MetricSection from '@/components/metrics/MetricSection';
import { ComingUpCard, ComingUpWeek } from '@/components/dashboard/ComingUp';
import { buildEvents } from '@/lib/comingUp';
import { METRIC_SECTIONS } from '@/components/metrics/MetricCards';
import SoldJobsProgress from '@/components/dashboard/SoldJobsProgress';
import DashboardHero from '@/components/dashboard/DashboardHero';
import DashboardQuickLinks from '@/components/dashboard/DashboardQuickLinks';
import MetricCards from '@/components/metrics/MetricCards';
import DashSection, { useSectionOpen } from '@/components/dashboard/DashSection';
import { useOpsMetrics, opsBriefingLines } from '@/lib/useOpsMetrics';
import DashboardPipelineView from '@/components/dashboard/DashboardPipelineView';
import DashboardCalendarView from '@/components/dashboard/DashboardCalendarView';
import FinanceAtAGlance from '@/components/dashboard/FinanceAtAGlance';
import DashboardAIBriefing from '@/components/dashboard/DashboardAIBriefing';
import SubcontractorHome from '@/components/dashboard/SubcontractorHome';
import PMDashboard from '@/components/dashboard/PMDashboard';

import { formatCurrency } from '@/lib/quoteUtils';
import { computeComplianceMetrics } from '@/lib/complianceMetrics';
import { format, subDays } from 'date-fns';
import DateRangeFilter, { getDateBounds } from '@/components/shared/DateRangeFilter';
import { useKpiSoldQuotes } from '@/lib/useKpiQuotes';
import { scopeQuotes } from '@/lib/kpiDefinitions';
import { formatPersonName } from '@/lib/displayName';

// New UI: a small heading for a group of numbers that cover the same time
function PeriodGroup({ title, note }) {
  return (
    <div className="mb-2 flex flex-wrap items-baseline gap-x-3">
      <h3 className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-wide text-[#17243a]"><span className="block h-3 w-1 rounded bg-[#d95c2b]" />{title}</h3>
      <p className="text-[12px] text-[#5b6577]">{note}</p>
    </div>
  );
}

function StatCard({ label, value, sub, icon: Icon, to, onClick }) {
  const strVal = String(value);
  // New UI: a compact card (label, number, one line under it) so a row of numbers stays a row, not a screen
  const valueSizeClass = strVal.length > 16 ? 'text-[17px]' : strVal.length > 12 ? 'text-[19px]' : 'text-[22px]';
  const content = (
    <div className={`group relative flex h-full flex-col justify-between gap-1.5 exec-panel rounded-md px-4 py-3 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_18px_36px_-26px_rgba(23,36,58,0.65)] hover:border-[#17243a]/45 ${to || onClick ? 'cursor-pointer' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-[#5b6577]">{label}</p>
        <Icon className="h-3.5 w-3.5 shrink-0 text-[#8a8f99] transition-colors group-hover:text-[#d95c2b]" />
      </div>
      <div className="min-w-0">
        <p className={`${valueSizeClass} font-bold leading-tight tabular-nums text-[#17243a] break-words`}>{value}</p>
        {sub && <p className="mt-0.5 truncate text-[12px] text-[#5b6577]">{sub}</p>}
      </div>
      {(to || onClick) && <ArrowRight className="absolute bottom-3 right-3 h-3.5 w-3.5 text-[#17243a]/25 opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100" />}
    </div>
  );
  if (to) return <Link to={to} className="block">{content}</Link>;
  if (onClick) return <div onClick={onClick} className="block">{content}</div>;
  return content;
}

// Avg Cycle Time helpers — Lead Created → P3 payment verified
// A job only counts once its final (P3) payment has been verified by admin, so
// the average covers the whole journey from lead intake through to the job
// being fully paid.
const getP3VerifiedDate = (q, reports) => {
  const report = reports.find(r => r.quote_id === q.id);
  if (!report || report.payment_3_verified !== true || !report.payment_3_date) return null;
  const d = parseLocalDate(report.payment_3_date);
  return isNaN(d.getTime()) ? null : d;
};
const getLeadCreatedDate = (q, leads) => {
  const lead = leads.find(l => l.id === q.lead_id);
  const val = lead?.created_date || q.created_date;
  return val ? new Date(val) : null;
};
const cycleDaysForQuote = (q, leads, reports) => {
  const start = getLeadCreatedDate(q, leads);
  const end = getP3VerifiedDate(q, reports);
  if (!start || !end) return null;
  return Math.max(0, (end - start) / (1000 * 60 * 60 * 24));
};

// Parse a date value as local time. Date-only strings ("2026-10-01") would
// otherwise parse as UTC midnight and shift back a day in negative-offset
// timezones — excluding same-day sales from MTD/QTD windows.
const parseLocalDate = (v) => {
  if (!v) return new Date(0);
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(`${s}T00:00:00`);
  return new Date(s);
};

export default function Dashboard() {
  const { user } = useAuth();
  const { t } = useLanguage();
  // The dashboard's cards write their labels in the markup, so the reviewed
  // French wording is applied to the rendered text (display only).
  useFrenchDomTranslation();
  const navigate = useNavigate();
  const [soldDrilldownOpen, setSoldDrilldownOpen] = useState(false);
  const [approvalsDrilldownOpen, setApprovalsDrilldownOpen] = useState(false);
  const [metricOpen, setMetricOpen] = useState(null); // New UI: which metric section's pop-up is open
  const [comingUpOpen, setComingUpOpen] = useState(false); // New UI: pop-up with the coming week
  const [jobSearchOpen, setJobSearchOpen] = useState(false); // New UI: pop-up with Job Search
  const [perfOpen, setPerfOpen] = useState(false);   // New UI: pop-up with the period figures
  const [briefOpen, setBriefOpen] = useState(false); // New UI: pop-up with the AI briefing
  // New UI: one view. The old Calendar view is now the "Coming up" card.
  const view = 'today';
  const setView = () => {};
  // New UI: the At a Glance heading folds the numbers, the insights and the AI briefing together,
  // so Job Search can be brought to the top of the page.
  const [glanceOpen, toggleGlance] = useSectionOpen('atAGlance');
  // New UI: what is waiting on someone (late leads, jobs past start, payments to verify, ...)
  const opsMetrics = useOpsMetrics(user);
  const [dateRange, setDateRange] = useState('mtd');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const isAdmin = user?.role === 'admin';
  const isFinance = user?.role === 'finance';
  const isContractAdmin = user?.role === 'contract_admin';
  const isFinanceLike = isFinance || isContractAdmin;
  const isSalesManager = user?.role === 'sales_manager';
  const isEstimator = user?.role === 'scheduling';
  const isDataAdmin = user?.role === 'data_admin';
  const isSalesRep = user?.role === 'user';
  const isPoOrderer = user?.role === 'po_orderer';
  const isSubcontractor = user?.role === 'subcontractor';
  const isProjectManager = user?.role === 'project_manager';
  const thirtyDaysAgo = format(subDays(new Date(), 30), 'yyyy-MM-dd');

  const { start: filterStart, end: filterEnd } = getDateBounds(dateRange, startDate, endDate);
  // New UI: the chosen period in words, for the period card and its pop-up
  const periodName = { '7d': 'Last 7 days', mtd: 'Month to date', qtd: 'Quarter to date', ytd: 'Year to date', ly_mtd: 'Last year, month to date', ly_qtd: 'Last year, quarter to date', ly_ytd: 'Last year, year to date', all: 'All time', custom: 'Custom dates' }[dateRange] || 'Month to date';
  const periodDates = `${format(filterStart, 'MMM d, yyyy')} – ${format(filterEnd, 'MMM d, yyyy')}`;

  // Sold jobs come from the ONE shared, completely-loaded KPI dataset (see
  // lib/kpiDefinitions + lib/useKpiQuotes). This dashboard, the Finance Hub, the
  // Manager Overview and Operations all count the same records with the same
  // rule, so their sold-job figures agree. Row-Level Security still decides
  // which records each role is allowed to read, which is the only legitimate
  // reason for two people to see different totals.
  const { soldQuotes } = useKpiSoldQuotes({
    enabled: !!user && (isAdmin || isSalesManager || isFinanceLike || isDataAdmin || isEstimator || isSalesRep),
  });

  // Sales rep / consultant: their own sold jobs (RLS already limits their read)
  const repSoldQuotes = useMemo(
    () => (isSalesRep ? soldQuotes.filter(q => q.sales_rep_email === user?.email) : []),
    [soldQuotes, isSalesRep, user?.email]
  );

  // Sales rep / consultant: their own leads
  const { data: repLeads = [] } = useQuery({
    queryKey: ['kpi-rep-leads', user?.email],
    queryFn: () => fetchCompleteRecords('Lead', { assigned_to_email: user.email }),
    enabled: !!user && isSalesRep,
    staleTime: 120000,
  });

  // Sales rep / consultant: all their quotes (for approvals & engagement join)
  const { data: repQuotes = [] } = useQuery({
    queryKey: ['kpi-rep-quotes', user?.email],
    queryFn: () => fetchCompleteRecords('Quote', { sales_rep_email: user.email }),
    enabled: !!user && isSalesRep,
    staleTime: 120000,
  });

  // Sales rep / consultant: quote engagement views for their quotes
  const { data: repQuoteViews = [] } = useQuery({
    queryKey: ['kpi-rep-quote-views', user?.email],
    queryFn: () => base44.entities.QuoteView.list('-view_start', 500),
    enabled: !!user && isSalesRep,
    staleTime: 120000,
  });

  // Derive recent (last-30-days) sold quotes from soldQuotes — avoids a duplicate query
  const recentSold = useMemo(
    () => soldQuotes.filter(q => q.quote_date && q.quote_date >= thirtyDaysAgo),
    [soldQuotes, thirtyDaysAgo]
  );

  const { data: pendingQuotes = [] } = useQuery({
    queryKey: ['kpi-pending-quotes'],
    queryFn: () => base44.entities.Quote.filter({ status: { $in: ['New', 'Pending', 'Sent'] }, is_active: true }, '-created_date', 200),
    enabled: !!user && (isAdmin || isSalesManager || isFinanceLike || isDataAdmin),
    staleTime: 120000,
  });

  const { data: activeLeads = [] } = useQuery({
    queryKey: ['kpi-active-leads'],
    queryFn: () => base44.entities.Lead.filter({ status: { $nin: ['Lost', 'No Opportunity', 'Sold'] } }, '-created_date', 200),
    enabled: !!user && (isAdmin || isSalesManager || isDataAdmin),
    staleTime: 120000,
  });

  // Derive new lead count from activeLeads (already fetched) to avoid the capped-at-100 display bug
  const newLeads = useMemo(() => activeLeads.filter(l => l.status === 'New'), [activeLeads]);

  const { data: materialOrders = [] } = useQuery({
    queryKey: ['material-orders-home-kpi'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 500),
    enabled: !!user && (isAdmin || isFinanceLike || isDataAdmin || isSalesManager || isEstimator || isPoOrderer),
    staleTime: 120000,
  });

  const { data: approvals = [] } = useQuery({
    queryKey: ['approvals-home-kpi'],
    queryFn: () => fetchCompleteRecords('Quote', { approval_status: 'pending_approval' }),
    enabled: !!user && (isAdmin || isSalesManager) && approvalsDrilldownOpen,
    staleTime: 60000,
  });

  const { data: approvalCount } = useQuery({
    queryKey: ['approvals-home-count'],
    queryFn: () => base44.entities.Quote.count({ approval_status: 'pending_approval' }),
    enabled: !!user && (isAdmin || isSalesManager),
    staleTime: 60000,
  });

  // Unread in-app notifications (mentions / approvals) for the notification chip
  const { data: unreadNotifications = [] } = useQuery({
    queryKey: ['dashboard-unread-notifications', user?.email],
    queryFn: () => base44.entities.Notification.filter({ user_email: user.email, read: false }, '-created_date', 100),
    enabled: !!user?.email,
    staleTime: 60000,
  });

  // Sales manager managed regions — comma-separated list on the user's own `region`
  // field on the Users table. Reps whose User.region matches any of these belong to
  // this manager, so dashboard metrics are scoped to these regions only.
  const managerRegions = useMemo(() => {
    if (!isSalesManager || !user?.region) return [];
    return String(user.region).split(',').map(r => r.trim()).filter(Boolean);
  }, [isSalesManager, user?.region]);
  const managerRegionsString = managerRegions.join(', ');

  // Server-side aggregate for pending pipeline count and value — replaces the
  // 200-record pendingQuotes list for KPI calculations. With 2,088+ pending
  // quotes, the old list only covered ~10% of the pipeline, making projected
  // revenue and open pipeline value severely understated and the close rate
  // overstated. GroupBy status gives per-status counts and sums in one call.
  const pendingPipelineQuery = useMemo(() => {
    const q = { status: { $in: ['New', 'Pending', 'Sent'] }, is_active: true };
    if (isSalesManager && managerRegions.length > 0) {
      q.region = { $in: managerRegions };
    }
    return q;
  }, [isSalesManager, managerRegions]);

  const { data: pendingPipelineAgg = null } = useQuery({
    queryKey: ['kpi-pending-pipeline-agg', isSalesManager, managerRegionsString],
    queryFn: () => base44.entities.Quote.aggregate({ query: pendingPipelineQuery, groupBy: 'status', sum: 'total' }),
    enabled: !!user && (isAdmin || isSalesManager || isFinanceLike || isDataAdmin),
    staleTime: 120000,
  });

  const pendingPipelineCount = useMemo(() => {
    const rows = Array.isArray(pendingPipelineAgg) ? pendingPipelineAgg : (pendingPipelineAgg?.rows || []);
    return rows.reduce((s, r) => s + (r.count || 0), 0);
  }, [pendingPipelineAgg]);

  const pendingPipelineValue = useMemo(() => {
    const rows = Array.isArray(pendingPipelineAgg) ? pendingPipelineAgg : (pendingPipelineAgg?.rows || []);
    return rows.reduce((s, r) => s + (r.sum_total || 0), 0);
  }, [pendingPipelineAgg]);

  // Accurate active/new lead COUNTS (server-side). The activeLeads list query is
  // capped at 200 records for the pipeline view, so its .length can never reflect
  // the true total — the KPI would freeze at 200 once active leads exceed the cap.
  // These counts mirror the same status + date-range + sales-manager region scope
  // and drive the KPI numbers so they are always exact.
  const activeLeadsCountQuery = useMemo(() => {
    const q = { status: { $nin: ['Lost', 'No Opportunity', 'Sold'] } };
    if (filterStart && filterEnd) {
      q.created_date = { $gte: filterStart.toISOString(), $lte: filterEnd.toISOString() };
    }
    if (isSalesManager && managerRegions.length > 0) {
      q.region = { $in: managerRegions };
    }
    return q;
  }, [filterStart, filterEnd, isSalesManager, managerRegions]);

  // Single aggregate replaces two separate count queries — groupBy status gives
  // every active-status count in one call; activeLeadsCount sums all rows, newLeadsCount
  // reads the 'New' row.
  const { data: leadStatusCounts = null } = useQuery({
    queryKey: ['kpi-lead-status-counts', dateRange, startDate, endDate, isSalesManager, managerRegionsString],
    queryFn: () => base44.entities.Lead.aggregate({ query: activeLeadsCountQuery, groupBy: 'status' }),
    enabled: !!user && (isAdmin || isSalesManager),
    staleTime: 120000,
  });
  const activeLeadsCount = useMemo(() => {
    const rows = Array.isArray(leadStatusCounts) ? leadStatusCounts : (leadStatusCounts?.rows || []);
    return rows.reduce((s, r) => s + (r.count || 0), 0);
  }, [leadStatusCounts]);
  const newLeadsCount = useMemo(() => {
    const rows = Array.isArray(leadStatusCounts) ? leadStatusCounts : (leadStatusCounts?.rows || []);
    const row = rows.find(r => r.status === 'New');
    return row?.count || 0;
  }, [leadStatusCounts]);

  // Quote reports — filtered to only sold quotes' reports. The old approach
  // (500 most recent of 3,365+) included only 49 of 370 sold quotes' reports,
  // making cycle-time and payment-status lookups wrong for 87% of sold jobs.
  const validSoldQuoteIds = useMemo(() => {
    const ids = new Set();
    for (const q of [...(soldQuotes || []), ...(repSoldQuotes || [])]) {
      if (q.id) ids.add(q.id);
    }
    return [...ids];
  }, [soldQuotes, repSoldQuotes]);

  const { data: quoteReports = [] } = useQuery({
    queryKey: ['kpi-quote-reports', validSoldQuoteIds],
    queryFn: () => fetchCompleteRecords('QuoteReport', { quote_id: { $in: validSoldQuoteIds } }),
    enabled: !!user && validSoldQuoteIds.length > 0 && (isAdmin || isSalesManager || isEstimator || isFinanceLike || isDataAdmin || isSalesRep),
    staleTime: 120000,
  });

  // Server-side finance payment totals — 3 aggregates (one per payment milestone)
  // grouping by verified status, plus 2 counts for declined and unverified jobs.
  // Replaces client-side computation from the 500-record list that covered only
  // 15% of 3,365+ reports, making outstanding/collected totals inaccurate.
  const { data: financePaymentAgg } = useQuery({
    queryKey: ['kpi-finance-payments'],
    queryFn: async () => {
      const [p1, p2, p3] = await Promise.all([
        base44.entities.QuoteReport.aggregate({ query: { payment_1_amount: { $gt: 0 } }, groupBy: 'payment_1_verified', sum: 'payment_1_amount' }),
        base44.entities.QuoteReport.aggregate({ query: { payment_2_amount: { $gt: 0 } }, groupBy: 'payment_2_verified', sum: 'payment_2_amount' }),
        base44.entities.QuoteReport.aggregate({ query: { payment_3_amount: { $gt: 0 } }, groupBy: 'payment_3_verified', sum: 'payment_3_amount' }),
      ]);
      return { p1, p2, p3 };
    },
    enabled: !!user && isFinanceLike,
    staleTime: 120000,
  });
  const { data: financeDeclinedCount = 0 } = useQuery({
    queryKey: ['kpi-finance-declined-count'],
    queryFn: () => base44.entities.QuoteReport.count({
      $or: [{ payment_1_status: 'Declined' }, { payment_2_status: 'Declined' }, { payment_3_status: 'Declined' }],
    }),
    enabled: !!user && isFinanceLike,
    staleTime: 120000,
  });
  const { data: financeUnverifiedJobCount = 0 } = useQuery({
    queryKey: ['kpi-finance-unverified-jobs'],
    queryFn: () => base44.entities.QuoteReport.count({
      $or: [
        { payment_1_amount: { $gt: 0 }, payment_1_verified: false },
        { payment_2_amount: { $gt: 0 }, payment_2_verified: false },
        { payment_3_amount: { $gt: 0 }, payment_3_verified: false },
      ],
    }),
    enabled: !!user && isFinanceLike,
    staleTime: 120000,
  });
  const financePaymentTotals = useMemo(() => {
    if (!financePaymentAgg) return null;
    const rows = (agg) => Array.isArray(agg) ? agg : (agg?.rows || []);
    const p1V = rows(financePaymentAgg.p1).find(r => r.payment_1_verified === true)?.sum_payment_1_amount || 0;
    const p1U = rows(financePaymentAgg.p1).find(r => r.payment_1_verified === false)?.sum_payment_1_amount || 0;
    const p2V = rows(financePaymentAgg.p2).find(r => r.payment_2_verified === true)?.sum_payment_2_amount || 0;
    const p2U = rows(financePaymentAgg.p2).find(r => r.payment_2_verified === false)?.sum_payment_2_amount || 0;
    const p3V = rows(financePaymentAgg.p3).find(r => r.payment_3_verified === true)?.sum_payment_3_amount || 0;
    const p3U = rows(financePaymentAgg.p3).find(r => r.payment_3_verified === false)?.sum_payment_3_amount || 0;
    return {
      collectedPayments: p1V + p2V + p3V,
      outstandingPayments: p1U + p2U + p3U,
      unverifiedPaymentCount: financeUnverifiedJobCount,
      declinedPayments: financeDeclinedCount,
    };
  }, [financePaymentAgg, financeUnverifiedJobCount, financeDeclinedCount]);

  const { data: onlineMaterialItems = [] } = useQuery({
    queryKey: ['kpi-online-material-items'],
    queryFn: () => base44.entities.MaterialLineItem.filter({ source: 'Online', eta: { $exists: true } }, '-created_date', 500),
    enabled: !!user && (isAdmin || isSalesManager || isEstimator || isFinanceLike || isDataAdmin),
    staleTime: 120000,
  });

  // Map quote_id → materials_arrived_date (triggers "Materials On-Site")
  const materialsArrivedByQuote = useMemo(() => {
    const map = {};
    materialOrders.forEach(mo => {
      if (mo.quote_id && mo.materials_arrived_date) {
        map[mo.quote_id] = mo.materials_arrived_date;
      }
    });
    return map;
  }, [materialOrders]);

  // Map quote_id → earliest eta for online items (triggers "Online Materials Ordered")
  const onlineOrderDateByQuote = useMemo(() => {
    const map = {};
    onlineMaterialItems.forEach(item => {
      if (!item.quote_id || !item.eta) return;
      if (!map[item.quote_id] || item.eta < map[item.quote_id]) {
        map[item.quote_id] = item.eta;
      }
    });
    return map;
  }, [onlineMaterialItems]);

  // Apply region filter for sales manager
  const regionFilter = (items, regionField = 'region') =>
    isSalesManager && managerRegions.length > 0
      ? items.filter(i => managerRegions.includes(i[regionField]))
      : items;

  // Sold jobs in the selected period — the canonical sold definition: sold
  // status, not archived / soft-deleted, dated by the canonical sold date chain
  // and scoped to the manager's regions. Identical to what every other
  // dashboard computes for the same range and territory.
  const filteredSold = useMemo(() => scopeQuotes(soldQuotes, {
    start: filterStart,
    end: filterEnd,
    regions: isSalesManager && managerRegions.length > 0 ? managerRegions : undefined,
  }), [soldQuotes, filterStart, filterEnd, managerRegions, isSalesManager]);

  const filteredLeadsDate = useMemo(() =>
    regionFilter(activeLeads).filter(l => {
      const d = parseLocalDate(l.date_lead_captured || l.created_date);
      return d >= filterStart && d <= filterEnd;
    }),
  [activeLeads, filterStart, filterEnd, managerRegions, isSalesManager]);

  const revenue30d = useMemo(() => recentSold.reduce((s, q) => s + (q.subtotal || q.total || 0), 0), [recentSold]);
  const totalRevenue = useMemo(() => filteredSold.reduce((s, q) => s + (q.subtotal || q.total || 0), 0), [filteredSold]);

  // Projected revenue — expected value of the open pipeline weighted by historical close rate
  const openPipeline = useMemo(() => regionFilter(pendingQuotes), [pendingQuotes, managerRegions, isSalesManager]);
  const projectedRevenue = useMemo(() => {
    const soldCount = regionFilter(soldQuotes).length;
    const denom = soldCount + pendingPipelineCount;
    const closeRate = denom > 0 ? soldCount / denom : 0;
    return Math.round(pendingPipelineValue * closeRate);
  }, [soldQuotes, pendingPipelineCount, pendingPipelineValue, managerRegions, isSalesManager]);

  // Sales rep / consultant KPIs
  const repQuoteIds = useMemo(() => new Set(repQuotes.map(q => q.id)), [repQuotes]);
  const repViewsCount = useMemo(
    () => repQuoteViews.filter(v => v.quote_id && repQuoteIds.has(v.quote_id)).length,
    [repQuoteViews, repQuoteIds]
  );
  const repPendingApprovals = useMemo(
    () => repQuotes.filter(q => q.approval_status === 'pending_approval'),
    [repQuotes]
  );
  const repActiveLeads = useMemo(
    () => repLeads.filter(l => !['Lost', 'No Opportunity', 'Sold'].includes(l.status)),
    [repLeads]
  );
  // Consultant sold quotes filtered by the dashboard date range (same rule)
  const repFilteredSold = useMemo(
    () => scopeQuotes(repSoldQuotes, { start: filterStart, end: filterEnd }),
    [repSoldQuotes, filterStart, filterEnd]
  );

  const repSoldRevenue = useMemo(() => repFilteredSold.reduce((s, q) => s + (q.subtotal || q.total || 0), 0), [repFilteredSold]);
  const repCommission = useMemo(() => repFilteredSold.reduce((s, q) => s + (q.commission_amount || 0), 0), [repFilteredSold]);

  // Drilldown list for the Sold Jobs sheet — reps use their own date-filtered sold quotes
  const soldDrilldownList = isSalesRep ? repFilteredSold : filteredSold;

  // Server-side aggregate for ALL lead status counts — replaces the 500-record
  // allLeadsForConversion list. With 2,154+ leads, the old list only covered 23%
  // of records, making conversion rate and data-admin stats inaccurate.
  const { data: allLeadStatusAgg = null } = useQuery({
    queryKey: ['kpi-all-lead-status-counts'],
    queryFn: () => base44.entities.Lead.aggregate({ query: {}, groupBy: 'status' }),
    enabled: !!user && (isAdmin || isDataAdmin),
    staleTime: 300000,
  });
  const allLeadStatusRows = useMemo(() => {
    return Array.isArray(allLeadStatusAgg) ? allLeadStatusAgg : (allLeadStatusAgg?.rows || []);
  }, [allLeadStatusAgg]);
  const allLeadTotal = useMemo(() => allLeadStatusRows.reduce((s, r) => s + (r.count || 0), 0), [allLeadStatusRows]);
  const allLeadCountBy = (status) => allLeadStatusRows.find(r => r.status === status)?.count || 0;

  const { data: subcontractors = [] } = useQuery({
    queryKey: ['kpi-subcontractors-compliance'],
    queryFn: () => base44.entities.Subcontractor.list('-created_date', 500),
    enabled: !!user && isAdmin,
    staleTime: 300000,
  });

  // Compliance documents live on vendors, credentials and installers — the same
  // three sources the Subcontractors page reads (shared query keys share its cache).
  const { data: complianceCredentials = [] } = useQuery({
    queryKey: ['subcontractor-credentials'],
    queryFn: () => base44.entities.VendorCredential.filter({ owner_type: 'subcontractor' }),
    enabled: !!user && isAdmin,
    staleTime: 300000,
  });
  const { data: complianceInstallers = [] } = useQuery({
    queryKey: ['all-installers-compliance'],
    queryFn: () => base44.entities.Installer.list(null, 2000),
    enabled: !!user && isAdmin,
    staleTime: 300000,
  });

  // Active subcontractors — same population rule as the Subcontractor compliance
  // page (not archived, is_active !== false) so the two figures stay in sync.
  const activeSubs = useMemo(() => subcontractors.filter(s => !s.archived && s.is_active !== false), [subcontractors]);

  const conversionRate = useMemo(() => {
    const noOpportunity = allLeadCountBy('No Opportunity');
    const validLeads = allLeadTotal - noOpportunity;
    if (!validLeads) return 0;
    const converted = allLeadCountBy('Sold');
    return Math.round((converted / validLeads) * 100);
  }, [allLeadStatusRows, allLeadTotal]);

  // Lead-centric stats for the data_admin role (RLS-scoped to the leads they can see).
  const dataAdminLeadStats = useMemo(() => {
    const total = allLeadTotal;
    const noOpportunity = allLeadCountBy('No Opportunity');
    const validLeads = total - noOpportunity;
    const sold = allLeadCountBy('Sold');
    return {
      total,
      newCount: allLeadCountBy('New'),
      inProgress: allLeadCountBy('In Progress'),
      sold,
      lost: allLeadCountBy('Lost'),
      noOpportunity,
      validLeads,
      conversion: validLeads > 0 ? Math.round((sold / validLeads) * 100) : 0,
    };
  }, [allLeadStatusRows, allLeadTotal]);

  const avgMarginPct = useMemo(() => {
    const withMargin = filteredSold.filter(q => q.total > 0 && q.service_total > 0);
    if (!withMargin.length) return 0;
    const avg = withMargin.reduce((s, q) => {
      const cost = (q.service_total || 0) + (q.material_total || 0);
      const margin = q.total > 0 ? ((q.total - cost) / q.total) * 100 : 0;
      return s + margin;
    }, 0) / withMargin.length;
    return Math.round(avg);
  }, [filteredSold]);

  const leadsForCycle = useMemo(() => {
    if (isSalesRep) return repLeads;
    return activeLeads;
  }, [isSalesRep, repLeads, activeLeads]);

  // Sold jobs' leads — targeted fetch so the "Lead Created" timeline milestone
  // can show the lead's created date even when the lead isn't in the broader
  // per-role lead lists (e.g. beyond the 500-row limit, or roles that only load
  // active leads).
  const soldLeadIds = useMemo(() => {
    const ids = new Set();
    for (const q of [...(soldQuotes || []), ...(repSoldQuotes || [])]) {
      // Filter out invalid lead_ids — some quotes store Home Depot booking IDs
      // (e.g. "701766917", "NA") which are not valid Base44 record IDs and cause
      // "Invalid query: id is not a valid record ID" 400 errors.
      if (q.lead_id && /^[0-9a-fA-F]{24}$/.test(q.lead_id)) ids.add(q.lead_id);
    }
    return [...ids];
  }, [soldQuotes, repSoldQuotes]);

  const { data: soldLeads = [] } = useQuery({
    queryKey: ['kpi-sold-leads', soldLeadIds],
    queryFn: () => base44.entities.Lead.filter({ id: { $in: soldLeadIds } }),
    enabled: soldLeadIds.length > 0,
    staleTime: 300000,
  });

  // Map lead_id → lead created date for the Job Search timeline.
  const leadCreatedDateByQuote = useMemo(() => {
    const map = {};
    for (const l of [...leadsForCycle, ...(soldLeads || [])]) {
      if (l.id) map[l.id] = l.date_lead_captured || l.created_date || null;
    }
    return map;
  }, [leadsForCycle, soldLeads]);

  // Every lead behind the jobs being measured — the active-lead list only holds
  // leads still in play, so sold jobs' leads are merged in to date the start of
  // the lead → P3 cycle correctly.
  const cycleLeads = useMemo(() => {
    const byId = new Map();
    for (const l of [...leadsForCycle, ...(soldLeads || [])]) {
      if (l?.id) byId.set(l.id, l);
    }
    return [...byId.values()];
  }, [leadsForCycle, soldLeads]);

  // Consultant avg cycle time (lead created → P3 payment verified) on their own jobs
  const repAvgCycleTimeDays = useMemo(() => {
    const cycles = repFilteredSold
      .map(q => cycleDaysForQuote(q, cycleLeads, quoteReports))
      .filter(v => v !== null && isFinite(v));
    if (!cycles.length) return null;
    return Math.round(cycles.reduce((a, b) => a + b, 0) / cycles.length);
  }, [repFilteredSold, cycleLeads, quoteReports]);

  // Avg cycle time (lead created → P3 payment verified) across the scoped jobs
  const avgCycleTimeDays = useMemo(() => {
    const cycles = filteredSold
      .map(q => cycleDaysForQuote(q, cycleLeads, quoteReports))
      .filter(v => v !== null && isFinite(v));
    if (!cycles.length) return null;
    return Math.round(cycles.reduce((a, b) => a + b, 0) / cycles.length);
  }, [filteredSold, cycleLeads, quoteReports]);

  // Compliance — computed exactly as the Subcontractors page does (valid or
  // expiring documents out of every dated document across subcontractors,
  // credentials and installers), so the KPI matches that page's percentage.
  const complianceRate = useMemo(() => {
    const { complianceRate: rate, withExpiry } = computeComplianceMetrics({
      subcontractors,
      credentials: complianceCredentials,
      installers: complianceInstallers,
    });
    return withExpiry > 0 ? rate : null;
  }, [subcontractors, complianceCredentials, complianceInstallers]);

  const kpis = useMemo(() => ({
    soldQuotes: filteredSold,
    recentSold: regionFilter(recentSold),
    activeLeads: filteredLeadsDate,
    newLeads: filteredLeadsDate.filter(l => l.status === 'New'),
    pendingQuotes: regionFilter(pendingQuotes),
    revenue30d: totalRevenue,
    incompleteOrders: materialOrders,
  }), [filteredSold, recentSold, filteredLeadsDate, newLeads, pendingQuotes, totalRevenue, materialOrders, managerRegions, isSalesManager]);

  // Purchasing KPIs (po_orderer) — scoped to the dashboard date range
  const purchaseOrdersInDate = useMemo(() => {
    if (!isPoOrderer) return [];
    const { start, end } = getDateBounds(dateRange, startDate, endDate);
    return materialOrders.filter(mo => {
      const d = parseLocalDate(mo.order_date || mo.created_date);
      return d >= start && d <= end;
    });
  }, [materialOrders, dateRange, startDate, endDate, isPoOrderer]);

  const incompletePOs = useMemo(() => purchaseOrdersInDate.filter(mo => mo.status === 'Incomplete'), [purchaseOrdersInDate]);
  const pendingPOApprovals = useMemo(() => purchaseOrdersInDate.filter(mo => mo.approval_status === 'pending_approval'), [purchaseOrdersInDate]);
  const orderedPOs = useMemo(() => purchaseOrdersInDate.filter(mo => mo.po_status === 'Ordered'), [purchaseOrdersInDate]);
  const poTotalValue = useMemo(() => purchaseOrdersInDate.reduce((s, mo) => s + (mo.total_amount || 0), 0), [purchaseOrdersInDate]);

  // Pipeline value (shared) — must be defined before briefingContext which uses it
  const pipelineQuotes = isSalesRep
    ? repQuotes.filter(q => ['New', 'Pending', 'Sent'].includes(q.status))
    : regionFilter(pendingQuotes);
  const pipelineValue = useMemo(() => {
    if (isSalesRep) return pipelineQuotes.reduce((s, q) => s + (q.subtotal || q.total || 0), 0);
    return pendingPipelineValue;
  }, [pipelineQuotes, pendingPipelineValue, isSalesRep]);

  // Build a compact, role-specific context string for the AI briefing
  const briefingContext = useMemo(() => {
    const roleLabel = user?.role || 'user';
    const today = new Date().toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' });
    const lines = [`Date: ${today}`, `Role: ${roleLabel}`, ''];

    if (isFinanceLike) {
      const outstanding = financePaymentTotals?.outstandingPayments ?? 0;
      const collected = financePaymentTotals?.collectedPayments ?? 0;
      const unpaidCommissions = soldQuotes.filter(q => q.consultant_paid === false);
      const orders = Array.isArray(materialOrders) ? materialOrders : [];
      const pendingPOAp = orders.filter(m => m.approval_status === 'pending_approval').length;
      const declined = financePaymentTotals?.declinedPayments ?? 0;
      lines.push('FINANCE DASHBOARD');
      lines.push(`- Sold revenue (active sold jobs): ${formatCurrency(soldQuotes.reduce((s,q)=>s+(q.subtotal||q.total||0),0))} across ${soldQuotes.length} jobs`);
      lines.push(`- Outstanding (unverified) payments: ${formatCurrency(outstanding)}`);
      lines.push(`- Collected (verified) payments: ${formatCurrency(collected)}`);
      lines.push(`- Commissions payable to consultants: ${formatCurrency(unpaidCommissions.reduce((s,q)=>s+(q.commission_amount||0),0))} across ${unpaidCommissions.length} unpaid consultants`);
      lines.push(`- Pending PO approvals: ${pendingPOAp}`);
      lines.push(`- Declined payments needing reprocess: ${declined}`);
      lines.push(`- Total PO value in flight: ${formatCurrency(orders.reduce((s,m)=>s+(m.total_amount||0),0))}`);
    } else if (isPoOrderer) {
      lines.push('PURCHASING DASHBOARD');
      lines.push(`- Incomplete POs: ${incompletePOs.length}`);
      lines.push(`- Pending PO approvals: ${pendingPOApprovals.length}`);
      lines.push(`- Ordered POs (in flight): ${orderedPOs.length}`);
      lines.push(`- Total PO value: ${formatCurrency(poTotalValue)}`);
      lines.push(`- POs in date range: ${purchaseOrdersInDate.length}`);
    } else if (isSalesRep) {
      lines.push('CONSULTANT DASHBOARD');
      lines.push(`- Sold jobs (in range): ${repFilteredSold.length} worth ${formatCurrency(repSoldRevenue)}`);
      lines.push(`- Active leads: ${repActiveLeads.length} (${repLeads.length} total assigned)`);
      lines.push(`- Pending approvals (your quotes): ${repPendingApprovals.length}`);
      lines.push(`- Customer quote engagement views: ${repViewsCount}`);
      lines.push(`- Avg cycle time (lead → P3 verified): ${repAvgCycleTimeDays !== null ? repAvgCycleTimeDays+'d' : 'N/A'}`);
      lines.push(`- Open pipeline value: ${formatCurrency(pipelineValue)}`);
    } else if (isDataAdmin) {
      // Lead-centric, based only on leads visible to this user via Row-Level Security.
      lines.push('DATA ADMIN — LEAD PIPELINE');
      lines.push(`- Total visible leads: ${dataAdminLeadStats.total}`);
      lines.push(`- New: ${dataAdminLeadStats.newCount} · In Progress: ${dataAdminLeadStats.inProgress} · Sold: ${dataAdminLeadStats.sold} · Lost: ${dataAdminLeadStats.lost} · No Opportunity: ${dataAdminLeadStats.noOpportunity}`);
      lines.push(`- Active pipeline (open) leads: ${dataAdminLeadStats.newCount + dataAdminLeadStats.inProgress}`);
      lines.push(`- Lead conversion: ${dataAdminLeadStats.conversion}% (${dataAdminLeadStats.sold} sold / ${dataAdminLeadStats.validLeads} valid leads)`);
    } else if (isAdmin || isSalesManager) {
      lines.push('EXECUTIVE DASHBOARD');
      if (isSalesManager && managerRegions.length) lines.push(`- Region(s): ${managerRegionsString}`);
      lines.push(`- Sold jobs (in range): ${filteredSold.length} worth ${formatCurrency(totalRevenue)}`);
      lines.push(`- Open pipeline: ${pendingPipelineCount} quotes worth ${formatCurrency(pendingPipelineValue)}, projected ${formatCurrency(projectedRevenue)}`);
      lines.push(`- Active leads: ${activeLeadsCount} (${newLeadsCount} new)`);
      lines.push(`- Pending quotes (open): ${kpis.pendingQuotes.length}`);
      if (isAdmin) lines.push(`- Lead conversion: ${conversionRate}%`);
      if (isAdmin) lines.push(`- Avg margin on sold: ${avgMarginPct}%`);
      lines.push(`- Avg cycle time (lead → P3 verified): ${avgCycleTimeDays !== null ? avgCycleTimeDays+'d' : 'N/A'}`);
      lines.push(`- Pending approvals: ${(approvalCount ?? '—')}`);
      lines.push(`- Incomplete material orders: ${materialOrders.filter(m=>m.status==='Incomplete').length}`);
      if (isAdmin) lines.push(`- Contractor compliance: ${complianceRate !== null ? complianceRate+'%' : 'N/A'}`);
    }
    return lines.join('\n');
  }, [user, isFinanceLike, isPoOrderer, isSalesRep, isAdmin, isSalesManager, isDataAdmin, soldQuotes, quoteReports, materialOrders,
    incompletePOs, pendingPOApprovals, orderedPOs, poTotalValue, purchaseOrdersInDate, repFilteredSold, repSoldRevenue,
    repCommission, repActiveLeads, repLeads, repPendingApprovals, repViewsCount, repAvgCycleTimeDays, pipelineValue,
    managerRegions, managerRegionsString, filteredSold, totalRevenue, pendingPipelineCount, pendingPipelineValue, projectedRevenue, kpis, conversionRate,
    avgMarginPct, avgCycleTimeDays, approvals, approvalCount, complianceRate, allLeadStatusRows, dataAdminLeadStats, financePaymentTotals]);

  // Job Search (SoldJobsProgress) only renders for these roles once they have sold jobs
  const showJobSearch = isSalesRep
    ? repSoldQuotes.length > 0
    : (isAdmin || isSalesManager || isEstimator || isFinanceLike || isDataAdmin) && soldQuotes.length > 0;

  // Header View toggle + notification chip data
  const pendingApprovalsCount = (isAdmin || isSalesManager) ? (approvalCount ?? '—') : isSalesRep ? repPendingApprovals.length : 0;
  const totalAlerts = pendingApprovalsCount + unreadNotifications.length;
  const handleNotificationClick = () => {
    if (isAdmin || isSalesManager) setApprovalsDrilldownOpen(true);
    else navigate('/quotes');
  };
  // Pipeline KPI shown in the Pipeline view — read from the SAME server call the
  // Reporting overview uses, so the number is identical to Reporting for the same
  // period. Reporting's pipeline is a sold job still in flight (Payment 1 and
  // Payment 2 verified, Payment 3 not yet verified) with sold AFS change orders
  // folded into the parent — not the untold open-quote book.
  const reportingPipeline = useQuery({
    queryKey: ['dashboard-pipeline-kpi', dateRange, startDate, endDate, isSalesRep ? user?.email : 'all'],
    queryFn: async () => {
      const res = await base44.functions.invoke('getReportingOverview', {
        date_from: format(filterStart, 'yyyy-MM-dd'),
        date_to: format(filterEnd, 'yyyy-MM-dd'),
        ...(isSalesRep && user?.email ? { sales_rep_email: user.email } : {}),
      });
      if (res.data?.error) throw new Error(res.data.error);
      return res.data;
    },
    enabled: !!user && view === 'pipeline',
    staleTime: 60000,
  });
  const reportingPipelineValue = reportingPipeline.data?.sales?.pipeline_value ?? null;
  const reportingPipelineCount = reportingPipeline.data?.sales?.pipeline_count ?? null;

  const pipelineProjected = useMemo(() => {
    if (isSalesRep) {
      const denom = repSoldQuotes.length + pipelineQuotes.length;
      const closeRate = denom > 0 ? repSoldQuotes.length / denom : 0;
      return Math.round(pipelineValue * closeRate);
    }
    return projectedRevenue;
  }, [isSalesRep, repSoldQuotes, pipelineQuotes, pipelineValue, projectedRevenue]);

  // New UI: site visits, job starts, trade starts and deliveries for the "Coming up" card
  const canSeeSchedule = isAdmin || isSalesManager || isEstimator || isFinanceLike || isDataAdmin || isSalesRep;
  const comingUpEvents = useMemo(
    () => (canSeeSchedule ? buildEvents(isSalesRep ? repFilteredSold : regionFilter(soldQuotes), isSalesRep ? repLeads : regionFilter(activeLeads)) : null),
    // eslint-disable-next-line
    [canSeeSchedule, isSalesRep, soldQuotes, repFilteredSold, repLeads, activeLeads, managerRegionsString]
  );

  // Subcontractors get their original welcome header; the job hub (banner,
  // scope reviews, job tree) lives on the My Jobs page.
  // Placed after all hooks so the rules-of-hooks are not violated.
  if (isSubcontractor) return <SubcontractorHome />;
  if (isProjectManager) return <PMDashboard user={user} />;

  return (
    <div className="exec-shell -mx-4 -mt-4 pb-12 sm:-mx-6 sm:-mt-6 lg:-mx-8 lg:-mt-8">
      <DashboardHero
        user={user}
        showFilter={isAdmin || isSalesManager || isFinanceLike || isDataAdmin || isSalesRep || isPoOrderer}
        dateRange={dateRange}
        setDateRange={setDateRange}
        startDate={startDate}
        setStartDate={setStartDate}
        endDate={endDate}
        setEndDate={setEndDate}
        managerRegion={isSalesManager && managerRegions.length ? managerRegionsString : null}
        view={view}
        setView={(v) => {
          setView(v);
          try { localStorage.setItem('dashboard-view', v); } catch {}
        }}
        pendingCount={pendingApprovalsCount}
        notificationsCount={unreadNotifications.length}
        onNotificationClick={totalAlerts > 0 ? handleNotificationClick : undefined}
      />

      {/* KPI scope bar hidden per request */}

      <div className="space-y-12 px-4 pb-10 pt-9 sm:px-8 lg:px-12">
      {view === 'today' && (<>
      {/* New UI: shortcuts to pages the top menu does not show for this role */}
      <DashboardQuickLinks user={user} />

      {/* Data Admin KPIs — lead-centric, scoped to leads visible via RLS */}
      {isDataAdmin && (
        <DashSection id="leadPipeline" title={t('dash.section.leadPipeline')} open={glanceOpen} onToggle={toggleGlance}>
          <div className="exec-kpi-grid grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              label={t('dash.kpi.totalLeads')}
              value={dataAdminLeadStats.total}
              sub={t('dash.sub.noOpportunity', { n: dataAdminLeadStats.noOpportunity })}
              icon={TrendingUp}
              color="bg-blue-100 text-blue-700"
              to="/leads"
            />
            <StatCard
              label={t('dash.kpi.newLeads')}
              value={dataAdminLeadStats.newCount}
              sub={t('dash.sub.inProgress', { n: dataAdminLeadStats.inProgress })}
              icon={UserCheck}
              color="bg-amber-100 text-amber-700"
              to="/leads"
            />
            <StatCard
              label={t('dash.kpi.soldLeads')}
              value={dataAdminLeadStats.sold}
              sub={t('dash.sub.lost', { n: dataAdminLeadStats.lost })}
              icon={CheckCircle2}
              color="bg-emerald-100 text-emerald-700"
              to="/leads"
            />
            <StatCard
              label={t('dash.kpi.leadConversion')}
              value={`${dataAdminLeadStats.conversion}%`}
              sub={t('dash.sub.ofValidLeads', { sold: dataAdminLeadStats.sold, total: dataAdminLeadStats.validLeads })}
              icon={Target}
              color="bg-violet-100 text-violet-700"
              to="/leads"
            />
          </div>
        </DashSection>
      )}

      {/* Finance KPIs */}
      {isFinanceLike && !isAdmin && (
        <FinanceAtAGlance
          soldQuotes={filteredSold}
          quoteReports={quoteReports}
          materialOrders={materialOrders}
          recentSold={recentSold}
          financePaymentTotals={financePaymentTotals}
        />
      )}

      {/* Purchasing KPIs — po_orderer role */}
      {isPoOrderer && (
        <DashSection id="atAGlance" title={t('dash.section.atAGlance')} open={glanceOpen} onToggle={toggleGlance}>
          <div className="exec-kpi-grid grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              label={t('dash.kpi.incompletePOs')}
              value={incompletePOs.length}
              sub={t('dash.sub.totalInRange', { n: purchaseOrdersInDate.length })}
              icon={PackageSearch}
              color={incompletePOs.length > 0 ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'}
              to="/purchasing"
            />
            <StatCard
              label={t('dash.kpi.pendingPOApprovals')}
              value={pendingPOApprovals.length}
              sub={pendingPOApprovals.length > 0 ? t('dash.sub.needsApproval') : t('dash.sub.allClear')}
              icon={ShieldCheck}
              color={pendingPOApprovals.length > 0 ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'}
              to="/purchasing"
            />
            <StatCard
              label={t('dash.kpi.orderedPOs')}
              value={orderedPOs.length}
              sub={t('dash.sub.procurementInFlight')}
              icon={BarChart2}
              color="bg-blue-100 text-blue-700"
              to="/po-tracking"
            />
            <StatCard
              label={t('dash.kpi.totalPOValue')}
              value={formatCurrency(poTotalValue)}
              sub={t('dash.sub.purchaseOrders', { n: purchaseOrdersInDate.length })}
              icon={DollarSign}
              color="bg-emerald-100 text-emerald-700"
              to="/finance"
            />
          </div>
        </DashSection>
      )}

      {/* Scheduling KPIs — scheduling role */}
      {isEstimator && !isAdmin && (
        <DashSection id="atAGlance" title={t('dash.section.atAGlance')} open={glanceOpen} onToggle={toggleGlance}>
          <div className="exec-kpi-grid grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              label={t('dash.kpi.jobsToSchedule')}
              value={soldQuotes.filter(q => !q.job_start_date).length}
              sub={t('dash.sub.soldTotal', { n: soldQuotes.length })}
              icon={CalendarClock}
              color={soldQuotes.filter(q => !q.job_start_date).length > 0 ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'}
              to="/scheduling"
            />
            <StatCard
              label={t('dash.kpi.scopeChangesPending')}
              value={soldQuotes.filter(q => q.scope_change_for_scheduling).length}
              sub={t('dash.sub.afterSoldNotes')}
              icon={Wrench}
              color={soldQuotes.filter(q => q.scope_change_for_scheduling).length > 0 ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'}
              to="/scheduling"
            />
            <StatCard
              label={t('dash.kpi.contractorAcceptance')}
              value={soldQuotes.filter(q => !q.contractor_acceptance_verified && !q.job_accepted_by_contractor).length}
              sub={t('dash.sub.awaitingAcknowledgment')}
              icon={HardHat}
              color={soldQuotes.filter(q => !q.contractor_acceptance_verified && !q.job_accepted_by_contractor).length > 0 ? 'bg-amber-100 text-amber-700' : 'bg-teal-100 text-teal-600'}
              to="/scheduling"
            />
            <StatCard
              label={t('dash.kpi.incompleteMaterialPOs')}
              value={materialOrders.filter(m => m.status === 'Incomplete').length}
              sub={t('dash.sub.blockedScheduling')}
              icon={PackageSearch}
              color={materialOrders.filter(m => m.status === 'Incomplete').length > 0 ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'}
              to="/purchasing"
            />
          </div>
        </DashSection>
      )}

      {/* Consultant KPIs — sales rep role */}
      {isSalesRep && (
        <DashSection id="atAGlance" title={t('dash.section.atAGlance')} open={glanceOpen} onToggle={toggleGlance}>
          <div className="exec-kpi-grid grid grid-cols-2 gap-3 lg:grid-cols-3">
            <StatCard
              label={t('dash.kpi.soldJobs')}
              value={repFilteredSold.length}
              sub={formatCurrency(repSoldRevenue)}
              icon={CheckCircle2}
              color="bg-emerald-100 text-emerald-700"
              onClick={() => setSoldDrilldownOpen(true)}
            />
            <StatCard
              label={t('dash.kpi.revenueSold')}
              value={formatCurrency(repSoldRevenue)}
              sub={t('dash.sub.soldJobs', { n: repFilteredSold.length })}
              icon={DollarSign}
              color="bg-emerald-100 text-emerald-700"
              to="/sales"
            />
            <StatCard
              label={t('dash.kpi.activeLeads')}
              value={repActiveLeads.length}
              sub={t('dash.sub.totalAssigned', { n: repLeads.length })}
              icon={TrendingUp}
              color="bg-blue-100 text-blue-700"
              to="/leads"
            />
            <StatCard
              label={t('dash.kpi.quoteEngagement')}
              value={repViewsCount}
              sub={t('dash.sub.customerViews')}
              icon={Eye}
              color="bg-sky-100 text-sky-700"
              to="/quote-engagement"
            />
            <StatCard
              label={t('dash.kpi.pendingApprovals')}
              value={repPendingApprovals.length}
              sub={repPendingApprovals.length > 0 ? t('dash.sub.awaitingApproval') : t('dash.sub.allClear')}
              icon={ShieldCheck}
              color={repPendingApprovals.length > 0 ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'}
              to="/quotes"
            />
            <StatCard
              label={t('dash.kpi.avgCycleTime')}
              value={repAvgCycleTimeDays !== null ? `${repAvgCycleTimeDays}d` : 'N/A'}
              sub={t('dash.sub.leadToPaid')}
              icon={Timer}
              color={repAvgCycleTimeDays !== null && repAvgCycleTimeDays > 90 ? 'bg-amber-100 text-amber-700' : 'bg-indigo-100 text-indigo-700'}
              to="/sales"
            />
          </div>
        </DashSection>
      )}

      {/* New UI: the dashboard is one grid of equal cards. Each card opens its section: a metric
          on the Metrics page, or a pop-up for it, the period figures, approvals or the AI briefing. */}
      <MetricCards
        ops={opsMetrics}
        onOpen={setMetricOpen}
        soldQuotes={isEstimator && !isAdmin ? null : (isSalesRep ? repFilteredSold : regionFilter(soldQuotes))}
        leads={(isAdmin || isSalesManager || isDataAdmin || isSalesRep) ? (isSalesRep ? repLeads : regionFilter(activeLeads)) : null}
        first={[
          (isAdmin || isSalesManager) && {
            key: 'period', icon: Activity, title: periodName, value: formatCurrency(totalRevenue),
            sub: `${kpis.soldQuotes.length} sold · ${periodDates}`,
            alert: isAdmin ? `average margin ${avgMarginPct}%` : null, tone: 'info',
            onClick: () => setPerfOpen(true),
          },
        ].filter(Boolean)}
        last={[
          (isAdmin || isSalesManager) && {
            key: 'approvals', icon: ShieldCheck, title: 'Approvals', value: approvalCount ?? '—', sub: 'quotes waiting for a decision',
            alert: approvalCount > 0 ? 'needs a decision' : null, tone: 'bad', onClick: () => setApprovalsDrilldownOpen(true),
          },
          comingUpEvents && { key: 'comingup', node: <ComingUpCard events={comingUpEvents} onClick={() => setComingUpOpen(true)} /> },
          showJobSearch && {
            key: 'jobsearch', icon: Search, title: 'Job search', value: (isSalesRep ? repSoldQuotes : regionFilter(soldQuotes)).length,
            sub: 'sold jobs · find one by customer, quote number, rep or type', onClick: () => setJobSearchOpen(true),
          },
          briefingContext && {
            key: 'briefing', icon: Sparkles, title: 'AI briefing', value: 'Summary', sub: 'today’s focus, key numbers, next action',
            onClick: () => setBriefOpen(true),
          },
        ].filter(Boolean)}
      />

      </>)}

      {view === 'pipeline' && (
        <DashboardPipelineView
          quotes={reportingPipeline.data?.drill?.pipeline_quotes || []}
          projectedRevenue={pipelineProjected}
          pipelineValue={reportingPipelineValue}
          pipelineCount={reportingPipelineCount}
          pendingApprovals={pendingApprovalsCount}
        />
      )}
      {view === 'calendar' && (
        <DashboardCalendarView
          soldQuotes={isSalesRep ? repFilteredSold : regionFilter(soldQuotes)}
          leads={isSalesRep ? repLeads : regionFilter(activeLeads)}
        />
      )}
      {/* New UI: the coming week, opened from the "Coming up" card (replaces the old Calendar view) */}
      <Dialog open={comingUpOpen} onOpenChange={setComingUpOpen}>
        <DialogContent className="exec-shell max-h-[90vh] w-[97vw] max-w-7xl overflow-y-auto">
          <DialogHeader className="mb-2"><DialogTitle>Coming up</DialogTitle></DialogHeader>
          {comingUpOpen && comingUpEvents && <ComingUpWeek events={comingUpEvents} />}
        </DialogContent>
      </Dialog>

      {/* New UI: Job Search, opened from its card */}
      <Dialog open={jobSearchOpen} onOpenChange={setJobSearchOpen}>
        <DialogContent className="exec-shell max-h-[90vh] w-[97vw] max-w-7xl overflow-y-auto">
          <DialogHeader className="sr-only"><DialogTitle>Job Search</DialogTitle></DialogHeader>
          {jobSearchOpen && (<>
            {/* Sold Jobs Progress — admin/manager roles see all; sales rep sees only their own */}
            {!isSalesRep && (
              <SoldJobsProgress soldQuotes={regionFilter(soldQuotes)} quoteReports={quoteReports} onlineOrderDateByQuote={onlineOrderDateByQuote} materialsArrivedByQuote={materialsArrivedByQuote} leadCreatedDateByQuote={leadCreatedDateByQuote} />
            )}
            {/* Job Progress — consultants see only their own sold jobs */}
            {isSalesRep && (
              <SoldJobsProgress soldQuotes={repSoldQuotes} quoteReports={quoteReports} onlineOrderDateByQuote={onlineOrderDateByQuote} materialsArrivedByQuote={materialsArrivedByQuote} leadCreatedDateByQuote={leadCreatedDateByQuote} />
            )}
          </>)}
        </DialogContent>
      </Dialog>

      {/* New UI: a metric card opens its section in a pop-up; the full page is one click further */}
      <Dialog open={!!metricOpen} onOpenChange={(o) => { if (!o) setMetricOpen(null); }}>
        <DialogContent className="exec-shell max-h-[88vh] w-[96vw] max-w-6xl overflow-y-auto">
          <DialogHeader className="mb-2">
            <DialogTitle>{METRIC_SECTIONS.find(([id]) => id === metricOpen)?.[1] || 'Metrics'}</DialogTitle>
            <Link to={`/metrics/${metricOpen || ''}`} className="text-[12.5px] font-semibold text-[#b8481d] hover:underline">Open as a full page →</Link>
          </DialogHeader>
          {metricOpen && <MetricSection section={metricOpen} />}
        </DialogContent>
      </Dialog>

      {/* New UI: the period figures, opened from the period card (named after the chosen period) */}
      <Dialog open={perfOpen} onOpenChange={setPerfOpen}>
        <DialogContent className="exec-shell max-h-[88vh] w-[96vw] max-w-6xl overflow-y-auto">
          <DialogHeader className="mb-2"><DialogTitle>{periodName} · {periodDates}</DialogTitle></DialogHeader>
          <div className="space-y-10 pb-2">
          {/* New UI: each number sits under the time it covers, so it is clear what the period buttons change */}
          <div>
            <PeriodGroup title={periodDates} note="Changes with the period buttons." />
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <StatCard label={t('dash.kpi.revenue')} value={formatCurrency(totalRevenue)} sub={'jobs sold in these dates'} icon={DollarSign} color="" to="/sales" />
              <StatCard label={t('dash.kpi.soldQuotes')} value={kpis.soldQuotes.length} sub={'jobs sold in these dates'} icon={CheckCircle2} color="" onClick={() => { setPerfOpen(false); setSoldDrilldownOpen(true); }} />
              <StatCard label={'New leads still open'} value={activeLeadsCount} sub={t('dash.sub.inNewStatus', { n: newLeadsCount })} icon={TrendingUp} color="" to="/leads" />
              {isAdmin && !isEstimator && (<>
              <StatCard label={t('dash.kpi.avgMargin')} value={`${avgMarginPct}%`} sub={'on jobs sold in these dates'} icon={Percent} color="" to="/reporting" />
              <StatCard label={t('dash.kpi.avgCycleTime')} value={avgCycleTimeDays !== null ? `${avgCycleTimeDays}d` : 'N/A'} sub={'lead to final payment, jobs sold in these dates'} icon={Timer} color="" to="/sales" />
              </>)}
            </div>
          </div>
          <div>
            <PeriodGroup title="Right now" note="Today's position. The period buttons do not change these." />
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <StatCard label={t('dash.kpi.pendingApprovals')} value={(approvalCount ?? '—')} sub={(approvalCount ?? 0) > 0 ? t('dash.sub.needsAttention') : t('dash.sub.allClear')} icon={ShieldCheck} color="" onClick={() => { setPerfOpen(false); setApprovalsDrilldownOpen(true); }} />
              <StatCard label={t('dash.kpi.projectedRevenue')} value={formatCurrency(projectedRevenue)} sub={t('dash.sub.openInPipeline', { n: pendingPipelineCount })} icon={Activity} color="" to="/sales-manager" />
              {isAdmin && !isEstimator && (
              <StatCard label={t('dash.kpi.contractorCompliance')} value={complianceRate !== null ? `${complianceRate}%` : 'N/A'} sub={t('dash.sub.activeSubs', { n: activeSubs.length })} icon={BadgeCheck} color="" to="/subcontractors" />
              )}
            </div>
          </div>
          {isAdmin && !isEstimator && (
            <div>
              <PeriodGroup title="All time" note="Every lead ever recorded." />
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <StatCard label={t('dash.kpi.leadConversion')} value={`${conversionRate}%`} sub={t('dash.sub.soldOfValid', { sold: allLeadCountBy('Sold'), total: allLeadTotal - allLeadCountBy('No Opportunity') })} icon={Target} color="" to="/leads" />
              </div>
            </div>
          )}
          </div>
        </DialogContent>
      </Dialog>

      {/* New UI: the AI briefing, opened from its card (it is only asked for when opened) */}
      <Dialog open={briefOpen} onOpenChange={setBriefOpen}>
        <DialogContent className="exec-shell max-h-[88vh] w-[96vw] max-w-2xl overflow-y-auto">
          <DialogHeader className="mb-4"><DialogTitle>AI briefing</DialogTitle></DialogHeader>
          {briefOpen && briefingContext && (
            <DashboardAIBriefing role={user?.role} contextString={opsMetrics.loading ? '' : briefingContext + opsBriefingLines(opsMetrics, formatCurrency)} />
          )}
        </DialogContent>
      </Dialog>

      {/* Pending Approvals Drilldown */}
      <Dialog open={approvalsDrilldownOpen} onOpenChange={setApprovalsDrilldownOpen}>
        <DialogContent className="exec-shell max-h-[88vh] w-[96vw] max-w-3xl overflow-y-auto">
          <DialogHeader className="mb-4">
            <DialogTitle>{t('dash.drilldown.pendingTitle', { n: (approvalCount ?? '—') })}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            {approvalCount === 0 && (
              <p className="text-sm text-muted-foreground text-center py-8">{t('dash.drilldown.noPending')}</p>
            )}
            {approvals.map(q => (
              <div
                key={q.id}
                className="flex items-center justify-between p-3 rounded-lg border hover:bg-muted/40 cursor-pointer transition-colors"
                onClick={() => { navigate(`/quote/${q.id}`); setApprovalsDrilldownOpen(false); }}
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{q.customer_name}</p>
                  <p className="text-xs text-muted-foreground">{q.quote_number} · {q.renovation_type}</p>
                  {q.sales_rep_name && <p className="text-xs text-muted-foreground">{t('dash.drilldown.rep')} {formatPersonName(q.sales_rep_name)}</p>}
                </div>
                <div className="flex items-center gap-3 shrink-0 ml-3">
                  <div className="text-right">
                    <p className="text-sm font-bold">{formatCurrency(q.total || 0)}</p>
                    <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-red-100 text-red-700">{t('dash.drilldown.needsApproval')}</span>
                  </div>
                  <ArrowRight className="w-4 h-4 text-muted-foreground" />
                </div>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Sold Quotes Drilldown */}
      <Dialog open={soldDrilldownOpen} onOpenChange={setSoldDrilldownOpen}>
        <DialogContent className="exec-shell max-h-[88vh] w-[96vw] max-w-3xl overflow-y-auto">
          <DialogHeader className="mb-4">
            <DialogTitle>{t('dash.drilldown.soldTitle', { n: soldDrilldownList.length })}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            {soldDrilldownList.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-8">{t('dash.drilldown.noSold')}</p>
            )}
            {soldDrilldownList.map(q => (
              <div
                key={q.id}
                className="flex items-center justify-between p-3 rounded-lg border hover:bg-muted/40 cursor-pointer transition-colors"
                onClick={() => { navigate(`/quote/${q.id}`); setSoldDrilldownOpen(false); }}
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{q.customer_name}</p>
                  <p className="text-xs text-muted-foreground">{q.quote_number} · {q.renovation_type}</p>
                  {q.quote_date && <p className="text-xs text-muted-foreground">{format(new Date(q.quote_date), 'MMM d, yyyy')}</p>}
                </div>
                <div className="flex items-center gap-3 shrink-0 ml-3">
                  <div className="text-right">
                    <p className="text-sm font-bold">{formatCurrency(q.total || 0)}</p>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${q.status === 'Sold Paid in Full' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{q.status}</span>
                  </div>
                  <ArrowRight className="w-4 h-4 text-muted-foreground" />
                </div>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
      </div>
    </div>
  );
}