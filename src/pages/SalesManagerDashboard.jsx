import { fetchCompleteRecords } from '@/lib/kpiFetch';
import { useScopedQuoteReports } from '@/lib/useScopedQuoteReports';
import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell, PieChart, Pie
} from 'recharts';
import DateRangeFilter, { getDateBounds } from '@/components/shared/DateRangeFilter';
import { formatCurrency } from '@/lib/quoteUtils';
import { formatPersonName, firstNameOf } from '@/lib/displayName';
import {
  TrendingUp, Users, DollarSign, Target, Calendar, Filter,
  ArrowRight, Clock, FileSignature, FileClock, Package, Truck,
  CheckCircle2, ChevronDown, X, BarChart2, Percent, Send, GitCompare, Swords, MapPin
} from 'lucide-react';
import RepTargetTracker from '@/components/sales/RepTargetTracker';
import CommissionBreakdown from '@/components/sales/CommissionBreakdown';
import MonthlySalesTrendChart from '@/components/sales/MonthlySalesTrendChart';
import QuotesDashboard from '@/pages/QuotesDashboard';
import MaterialsStatus from '@/pages/MaterialsStatus';
import SignedContracts from '@/pages/SignedContracts';
import ComparisonView from '@/components/sales/ComparisonView';
import QuoteComparisonAnalytics from '@/components/reporting/CompetingQuoteAnalyticsPanel.jsx';
import LeadsAnalytics from '@/components/leads/LeadsAnalytics';
import RegionDashboard from '@/components/leads/RegionDashboard';
import DashboardAIBriefing from '@/components/dashboard/DashboardAIBriefing';
import { computeArchivedSet } from '@/lib/jobArchived';
import { useAllUsers } from '@/lib/useAllUsers';
import KpiScopeBar from '@/components/kpi/KpiScopeBar';
import { useKpiSoldQuotes } from '@/lib/useKpiQuotes';
import { scopeQuotes } from '@/lib/kpiDefinitions';

const BAR_COLORS = ['#ea580c', '#1e3a5f', '#0d9488', '#7c3aed', '#db2777', '#ca8a04', '#16a34a'];

// Cycle time = lead created → job completion (Sold Paid in Full).
// Completion date = latest payment date on the quote report, falling back to the
// quote's updated_date as a proxy for when it was marked Sold Paid in Full.
// These take pre-built lookup Maps (not arrays) — the cycle-time analytics run
// them for every sold quote, thousands of times per recompute, so each lookup
// must be O(1) instead of a fresh Array.find() scan.
const getQuoteCompletionDate = (q, reportByQuoteId) => {
  const report = reportByQuoteId.get(q.id);
  if (report) {
    const ts = [report.payment_3_date, report.payment_2_date, report.payment_1_date, report.addon_payment_date]
      .filter(Boolean).map(d => new Date(d).getTime());
    if (ts.length) return new Date(Math.max(...ts));
  }
  return q.updated_date ? new Date(q.updated_date) : null;
};

const getLeadCreatedDate = (q, leadById) => {
  const lead = leadById.get(q.lead_id);
  const val = lead?.created_date || q.created_date;
  return val ? new Date(val) : null;
};

const cycleDaysForQuote = (q, leadById, reportByQuoteId) => {
  const start = getLeadCreatedDate(q, leadById);
  const end = getQuoteCompletionDate(q, reportByQuoteId);
  if (!start || !end) return null;
  return Math.max(0, (end - start) / (1000 * 60 * 60 * 24));
};

function KPICard({ icon: Icon, label, value, sub, color, bgColor, trend, onClick }) {
  return (
    <Card
      onClick={onClick}
      className={`p-5 flex flex-col gap-2 hover:shadow-md transition-shadow border-l-4 border-l-transparent hover:border-l-primary/30 ${onClick ? 'cursor-pointer hover:border-l-primary/50 hover:bg-primary/5' : ''}`}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{label}</span>
        <div className={`p-1.5 rounded-lg ${bgColor}`}>
          <Icon className={`w-3.5 h-3.5 ${color}`} />
        </div>
      </div>
      <p className={`text-base font-bold leading-tight break-words ${color}`} title={value}>{value}</p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </Card>
  );
}

export default function SalesManagerDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin = ['admin', 'sales_manager', 'finance'].includes(user?.role);

  const [selectedRep, setSelectedRep] = useState(null);
  const [selectedRegion, setSelectedRegion] = useState('');
  const [selectedDistrict, setSelectedDistrict] = useState('');
  const [selectedStore, setSelectedStore] = useState('');
  const [selectedRenovationType, setSelectedRenovationType] = useState('');
  const [selectedLeadType, setSelectedLeadType] = useState('');
  const [dateRange, setDateRange] = useState('ytd');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [targetMonth, setTargetMonth] = useState(new Date().toISOString().slice(0, 7));
  const [storeSearch, setStoreSearch] = useState('');
  const [storeDropdownOpen, setStoreDropdownOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('reps');

  // Query keys are namespaced under 'sales-mgr' so the realtime sync manager can
  // invalidate exactly this Hub on Lead/Quote/Material change (see entityKeyMap).
  // Server-side field selection: this Hub reads every Lead and every Quote, so
  // pulling all ~160/~60 fields per record blew the app's shared read budget and
  // starved every other screen (quote opens 429'd "system is busy"). Selecting
  // only the fields this Hub and its children render keeps the same numbers on
  // screen at a fraction of the payload — "fields a call leaves out cost nothing".
  const LEAD_FIELDS = ['id', 'created_date', 'customer_name', 'email', 'lead_type',
    'renovation_type', 'region', 'district', 'store_number', 'store_name',
    'assigned_to_email', 'assigned_to_name', 'status', 'site_visit_date',
    'quote_created_from_site_visit'];
  const QUOTE_FIELDS = ['id', 'created_date', 'updated_date', 'created_by_id',
    'quote_number', 'parent_quote_id', 'lead_id', 'customer_name', 'store_number',
    'store_name', 'district', 'region', 'renovation_type', 'sales_rep_name',
    'sales_rep_email', 'sold_date', 'site_visit_date', 'status',
    'manually_archived', 'material_total', 'subtotal', 'total', 'rep_signature',
    'rep_signature_date', 'customer_signature', 'signed_contract_url'];

  const { data: leads = [] } = useQuery({
    queryKey: ['sales-mgr', 'leads'],
    queryFn: () => fetchCompleteRecords('Lead', {}, { fields: LEAD_FIELDS }),
    enabled: isAdmin,
  });

  const { data: quotes = [] } = useQuery({
    queryKey: ['sales-mgr', 'quotes'],
    queryFn: () => fetchCompleteRecords('Quote', {}, { sort: '-updated_date', fields: QUOTE_FIELDS }),
    enabled: isAdmin,
  });

  // Sold jobs — the shared, completely-loaded KPI dataset (lib/useKpiQuotes),
  // so this Hub's sold count and revenue match the home dashboard and the
  // Finance Hub for the same range and territory.
  const { soldQuotes: allSoldQuotes } = useKpiSoldQuotes({ enabled: isAdmin });

  // Shared user directory — reuses the app-wide cached query instead of a second
  // listAllUsers round-trip on every visit to this Hub.
  const { data: allUsers = [] } = useAllUsers(undefined, { enabled: isAdmin });

  // Reports are only needed for SOLD jobs (archiving, cycle time, commission,
  // margin). Non-sold quotes have no QuoteReport, so requesting reports for all
  // ~3,400 quotes fanned out ~34 concurrent requests that mostly came back empty
  // and exhausted the shared read budget. Scoping to sold quote ids cuts that
  // to a handful of non-empty requests with identical on-screen results.
  const reports = useScopedQuoteReports(allSoldQuotes.map(q => q.id), isAdmin && allSoldQuotes.length > 0);

  // The Materials tab needs a badge count, not the order list.
  const { data: openMaterialOrders = 0 } = useQuery({
    queryKey: ['sales-mgr', 'open-material-orders'],
    queryFn: () => base44.entities.MaterialOrder.count({ status: { $ne: 'Complete' } }),
    enabled: isAdmin,
  });

  // O(1) lookup indexes — the analytics below hit these thousands of times.
  const reportsByQuoteId = useMemo(() => {
    const map = new Map();
    reports.forEach(r => { if (r.quote_id && !map.has(r.quote_id)) map.set(r.quote_id, r); });
    return map;
  }, [reports]);

  const leadsById = useMemo(() => {
    const map = new Map();
    leads.forEach(l => map.set(l.id, l));
    return map;
  }, [leads]);

  // Archived jobs (P3 verified / Sold Paid in Full; add-ons inherit parent).
  const archivedSet = useMemo(() => computeArchivedSet(allSoldQuotes, reports), [allSoldQuotes, reports]);
  const archivedSoldQuotes = useMemo(() => allSoldQuotes.filter(q => archivedSet.has(q.id)), [allSoldQuotes, archivedSet]);

  const isSalesManagerWithRegions = user?.role === 'sales_manager' && user?.managed_regions?.length > 0;

  const salesReps = useMemo(() => {
    return allUsers.filter(u => {
      if (!['user', 'sales_manager'].includes(u.role)) return false;
      if (isSalesManagerWithRegions && !user.managed_regions.includes(u.region)) return false;
      return true;
    });
  }, [allUsers, user, isSalesManagerWithRegions]);

  const regions = useMemo(() => {
    const set = new Set();
    leads.forEach(l => l.region && (!isSalesManagerWithRegions || user.managed_regions.includes(l.region)) && set.add(l.region));
    quotes.forEach(q => q.region && (!isSalesManagerWithRegions || user.managed_regions.includes(q.region)) && set.add(q.region));
    return [...set].sort();
  }, [leads, quotes, isSalesManagerWithRegions, user]);

  const districts = useMemo(() => {
    const set = new Set();
    leads.forEach(l => (!selectedRegion || l.region === selectedRegion) && l.district && set.add(l.district));
    quotes.forEach(q => (!selectedRegion || q.region === selectedRegion) && q.district && set.add(q.district));
    return [...set].sort();
  }, [leads, quotes, selectedRegion]);

  const stores = useMemo(() => {
    const map = new Map();
    leads.forEach(l => l.store_number && map.set(l.store_number, l.store_name || l.store_number));
    quotes.forEach(q => q.store_number && map.set(q.store_number, q.store_name || q.store_number));
    return [...map.entries()].map(([number, name]) => ({ number, name })).sort((a, b) => a.number.localeCompare(b.number));
  }, [leads, quotes]);

  // Store combobox: filter once per render instead of twice, and resolve the
  // selected store's label once instead of three separate find() calls.
  const storeMatches = useMemo(() => {
    if (!storeSearch) return stores;
    const needle = storeSearch.toLowerCase();
    return stores.filter(s => s.number.includes(storeSearch) || s.name.toLowerCase().includes(needle));
  }, [stores, storeSearch]);

  const selectedStoreLabel = useMemo(() => {
    if (!selectedStore) return null;
    const s = stores.find(x => x.number === selectedStore);
    return s ? `${s.number} — ${s.name}` : selectedStore;
  }, [stores, selectedStore]);

  // Distinct renovation types across leads + quotes — the By Renovation Type
  // filter narrows both lead-centric and quote-centric figures, so options come
  // from both sources.
  const renovationTypes = useMemo(() => {
    const set = new Set();
    leads.forEach(l => l.renovation_type && set.add(l.renovation_type));
    quotes.forEach(q => q.renovation_type && set.add(q.renovation_type));
    return [...set].sort();
  }, [leads, quotes]);

  // Distinct lead types — leads only (quotes don't carry lead_type).
  const leadTypes = useMemo(() => {
    const set = new Set();
    leads.forEach(l => l.lead_type && set.add(l.lead_type));
    return [...set].sort();
  }, [leads]);

  // getDateBounds() returns brand-new Date objects on every call, which would
  // give filterStart/filterEnd a new identity each render and invalidate every
  // downstream filter memo on each keystroke. Derive them from the primitives.
  const { start: filterStart, end: filterEnd } = useMemo(
    () => getDateBounds(dateRange, startDate, endDate),
    [dateRange, startDate, endDate]
  );

  const inManagerRegion = (region) => !isSalesManagerWithRegions || user.managed_regions.includes(region);

  const filteredLeads = useMemo(() => leads.filter(l => {
    const d = new Date(l.created_date || 0);
    return d >= filterStart && d <= filterEnd
      && (!selectedRep || l.assigned_to_email === selectedRep)
      && (selectedRegion ? l.region === selectedRegion : inManagerRegion(l.region))
      && (!selectedDistrict || l.district === selectedDistrict)
      && (!selectedStore || l.store_number === selectedStore)
      && (!selectedRenovationType || l.renovation_type === selectedRenovationType)
      && (!selectedLeadType || l.lead_type === selectedLeadType);
  }), [leads, filterStart, filterEnd, selectedRep, selectedRegion, selectedDistrict, selectedStore, selectedRenovationType, selectedLeadType, isSalesManagerWithRegions, user]);

  const filteredQuotes = useMemo(() => quotes.filter(q => {
    const d = new Date(q.created_date || 0);
    return d >= filterStart && d <= filterEnd
      && (!selectedRep || q.sales_rep_email === selectedRep)
      && (selectedRegion ? q.region === selectedRegion : inManagerRegion(q.region))
      && (!selectedDistrict || q.district === selectedDistrict)
      && (!selectedStore || q.store_number === selectedStore)
      && (!selectedRenovationType || q.renovation_type === selectedRenovationType);
  }), [quotes, filterStart, filterEnd, selectedRep, selectedRegion, selectedDistrict, selectedStore, selectedRenovationType, isSalesManagerWithRegions, user]);

  // Sold jobs in scope — the SAME canonical sold date chain, exclusions and
  // scope filter every other dashboard uses (lib/kpiDefinitions). The period
  // used to be read from updated_date here, which moved edited old jobs into
  // the current period and made this Hub disagree with the home dashboard.
  const filteredAllSold = useMemo(() => scopeQuotes(allSoldQuotes, {
    start: filterStart,
    end: filterEnd,
    regions: selectedRegion ? [selectedRegion] : (isSalesManagerWithRegions ? user.managed_regions : undefined),
    repEmail: selectedRep || undefined,
    district: selectedDistrict || undefined,
    store: selectedStore || undefined,
    renovationType: selectedRenovationType || undefined,
  }), [allSoldQuotes, filterStart, filterEnd, selectedRep, selectedRegion, selectedDistrict, selectedStore, selectedRenovationType, isSalesManagerWithRegions, user]);

  // Every headline KPI in one memoized pass-set. Without this, each keystroke in
  // the store search box (or a target-month change) re-reduced thousands of
  // records on the render path.
  const {
    totalLeads, totalQuotes, soldQuotes, totalRevenue, avgDealSize,
    validLeads, convertedLeads, conversionRate, activeQuoteValue, pipelineCoverage,
  } = useMemo(() => {
    const totalLeads = filteredLeads.length;
    const totalQuotes = filteredQuotes.length;
    const soldQuotes = filteredAllSold.length;
    const totalRevenue = filteredAllSold.reduce((s, q) => s + (q.subtotal || q.total || 0), 0);
    const avgDealSize = soldQuotes > 0 ? totalRevenue / soldQuotes : 0;
    let noOpportunityCount = 0;
    let convertedLeads = 0;
    for (const l of filteredLeads) {
      if (l.status === 'No Opportunity') noOpportunityCount++;
      if (l.status === 'Sold') convertedLeads++;
    }
    const validLeads = totalLeads - noOpportunityCount;
    const conversionRate = validLeads > 0 ? Math.round((convertedLeads / validLeads) * 100) : 0;
    let activeQuoteValue = 0;
    for (const q of filteredQuotes) {
      if (q.status === 'Sold' || q.status === 'Sold Paid in Full' || q.status === 'Merged') continue;
      activeQuoteValue += q.subtotal || q.total || 0;
    }
    const pipelineCoverage = totalRevenue > 0 ? (activeQuoteValue / totalRevenue).toFixed(1) : '—';
    return {
      totalLeads, totalQuotes, soldQuotes, totalRevenue, avgDealSize,
      validLeads, convertedLeads, conversionRate, activeQuoteValue, pipelineCoverage,
    };
  }, [filteredLeads, filteredQuotes, filteredAllSold]);

  // Overall avg cycle time (site visit → signed) across all filtered sold quotes
  const avgCycleTimeDays = useMemo(() => {
    const cycles = filteredAllSold
      .filter(q => q.status === 'Sold Paid in Full')
      .map(q => cycleDaysForQuote(q, leadsById, reportsByQuoteId))
      .filter(v => v !== null && isFinite(v));
    if (!cycles.length) return null;
    return Math.round(cycles.reduce((a, b) => a + b, 0) / cycles.length);
  }, [filteredAllSold, leadsById, reportsByQuoteId]);

  const agingQuotes = useMemo(() => {
    const now = new Date();
    return filteredQuotes.filter(q => {
      if (['Sold', 'Sold Paid in Full', 'Merged'].includes(q.status)) return false;
      return (now - new Date(q.updated_date || q.created_date || 0)) > 14 * 24 * 60 * 60 * 1000;
    }).sort((a, b) => new Date(a.updated_date || a.created_date) - new Date(b.updated_date || b.created_date));
  }, [filteredQuotes]);

  // Rep attribution indexes: key → [reps]. A lead/quote can legitimately match more
  // than one rep through the email / created_by_id / name fallbacks, so every match
  // is kept (arrays, not last-write-wins) to preserve the original attribution.
  const repIndexes = useMemo(() => {
    const byEmail = new Map();
    const byId = new Map();
    const byName = new Map();
    const push = (map, key, rep) => {
      if (!key) return;
      const arr = map.get(key);
      if (arr) arr.push(rep); else map.set(key, [rep]);
    };
    salesReps.forEach(rep => {
      push(byEmail, rep.email, rep);
      push(byId, rep.id, rep);
      push(byName, rep.full_name, rep);
    });
    return { byEmail, byId, byName };
  }, [salesReps]);

  // Single pass over leads/quotes/sold quotes instead of one full scan per rep
  // (previously ~4 filter scans per rep plus an Array.find per sold quote).
  const repPerformanceData = useMemo(() => {
    if (salesReps.length === 0) return [];
    const { byEmail, byId, byName } = repIndexes;

    const stats = new Map();
    salesReps.forEach(rep => stats.set(rep, {
      name: firstNameOf(rep.full_name) || rep.email?.split('@')[0] || '?',
      fullName: formatPersonName(rep.full_name) || rep.email,
      email: rep.email,
      leads: 0, quotes: 0, sold: 0, revenue: 0,
      soldLeads: 0, noOpportunityLeads: 0,
      commissionTotal: 0, cycTotal: 0, cycCount: 0,
    }));

    const matched = new Set();
    const addMatches = (index, key) => {
      if (!key) return;
      const arr = index.get(key);
      if (arr) for (const rep of arr) matched.add(rep);
    };

    // Leads assigned to this rep in the date range — match by email, then fall back
    // to created_by_id / assigned_to_name so leads without an assigned email still count.
    filteredLeads.forEach(l => {
      matched.clear();
      addMatches(byEmail, l.assigned_to_email);
      addMatches(byId, l.created_by_id);
      addMatches(byName, l.assigned_to_name);
      if (matched.size === 0) return;
      matched.forEach(rep => {
        const s = stats.get(rep);
        s.leads++;
        if (l.status === 'Sold') s.soldLeads++;
        if (l.status === 'No Opportunity') s.noOpportunityLeads++;
      });
    });

    // All quotes created for this rep in the date range (excluding Merged/Cancelled).
    // Match fallbacks (created_by_id / sales_rep_name) to keep sold ÷ quotes consistent.
    filteredQuotes.forEach(q => {
      if (q.status === 'Merged' || q.status === 'Cancelled') return;
      matched.clear();
      addMatches(byEmail, q.sales_rep_email);
      addMatches(byId, q.created_by_id);
      addMatches(byName, q.sales_rep_name);
      matched.forEach(rep => { stats.get(rep).quotes++; });
    });

    // Sold quotes in the date range for this rep — match by email, then fall back to
    // created_by_id / sales_rep_name so quotes that didn't persist sales_rep_email
    // still get attributed (mirrors the Quotes attribution patterns elsewhere).
    filteredAllSold.forEach(q => {
      matched.clear();
      addMatches(byEmail, q.sales_rep_email);
      addMatches(byId, q.created_by_id);
      addMatches(byName, q.sales_rep_name);
      if (matched.size === 0) return;
      const amount = q.subtotal || q.total || 0;
      const report = reportsByQuoteId.get(q.id);
      const commission = report
        ? (report.commission_paid_1 || 0) + (report.commission_paid_2 || 0) + (report.commission_paid_3 || 0)
        : 0;
      // Avg cycle time (lead created → Sold Paid in Full) — only completed quotes.
      const cycle = q.status === 'Sold Paid in Full' ? cycleDaysForQuote(q, leadsById, reportsByQuoteId) : null;
      const hasCycle = cycle !== null && isFinite(cycle);
      matched.forEach(rep => {
        const s = stats.get(rep);
        s.sold++;
        s.revenue += amount;
        s.commissionTotal += commission;
        if (hasCycle) { s.cycTotal += cycle; s.cycCount++; }
      });
    });

    return [...stats.values()]
      .map(s => {
        const repValidLeads = s.leads - s.noOpportunityLeads;
        return {
          name: s.name,
          fullName: s.fullName,
          email: s.email,
          leads: s.leads,
          quotes: s.quotes,
          sold: s.sold,
          revenue: s.revenue,
          avgDeal: s.sold > 0 ? s.revenue / s.sold : 0,
          conversion: s.quotes > 0 ? Math.round((s.sold / s.quotes) * 100) : 0,   // quote-to-close %
          leadConversion: repValidLeads > 0 ? Math.round((s.soldLeads / repValidLeads) * 100) : 0,
          commissionTotal: s.commissionTotal,
          avgCycleTime: s.cycCount > 0 ? Math.round(s.cycTotal / s.cycCount) : null,
          cycCount: s.cycCount,
        };
      })
      .filter(r => r.quotes > 0 || r.sold > 0)
      .sort((a, b) => b.sold - a.sold || b.revenue - a.revenue);
  }, [salesReps, repIndexes, filteredLeads, filteredQuotes, filteredAllSold, leadsById, reportsByQuoteId]);

  const leadPipelineData = useMemo(() => {
    const statuses = {};
    filteredLeads.forEach(l => { statuses[l.status] = (statuses[l.status] || 0) + 1; });
    return Object.entries(statuses).map(([status, count]) => ({
      name: status, value: count,
      color: status === 'Sold' ? '#10b981' : status === 'In Progress' ? '#f59e0b' : status === 'New' ? '#3b82f6' : '#6b7280',
    }));
  }, [filteredLeads]);

  const pipelineStats = useMemo(() => ({
    new: filteredLeads.filter(l => l.status === 'New').length,
    inProgress: filteredLeads.filter(l => l.status === 'In Progress').length,
    sold: filteredLeads.filter(l => l.status === 'Sold').length,
    lost: filteredLeads.filter(l => l.status === 'Lost').length,
  }), [filteredLeads]);

  // Lead funnel buckets (lead-level) — surfaces unquoted / quoted-not-sold / lost
  const leadFunnel = useMemo(() => {
    const quotesByLead = {};
    filteredQuotes.forEach(q => { if (q.lead_id) (quotesByLead[q.lead_id] ||= []).push(q); });
    let open = 0, quotedNotSold = 0, lost = 0;
    filteredLeads.forEach(l => {
      const ls = l.status;
      if (ls === 'Lost' || ls === 'No Opportunity') { lost++; return; }
      if (ls === 'Sold') return;
      const lqs = quotesByLead[l.id] || [];
      if (lqs.length === 0) { open++; return; }
      if (!lqs.some(q => q.status === 'Sold' || q.status === 'Sold Paid in Full')) quotedNotSold++;
    });
    const total = open + quotedNotSold + lost
      + filteredLeads.filter(l => l.status === 'Sold').length;
    return { open, quotedNotSold, lost, total };
  }, [filteredLeads, filteredQuotes]);

  // Contracts sent = rep has signed but customer hasn't yet (awaiting customer signature)
  const sentContractQuotes = useMemo(() => quotes
    .filter(q => ['Sold', 'Sold Paid in Full'].includes(q.status))
    .filter(q => !archivedSet.has(q.id))
    .filter(q => inManagerRegion(q.region))
    .filter(q => q.rep_signature && !q.customer_signature && !q.signed_contract_url)
    .sort((a, b) => new Date(b.updated_date) - new Date(a.updated_date)), [quotes, isSalesManagerWithRegions, user, archivedSet]);

  // Derived tab data — computed once per filter change instead of on every render.
  const sentRows = useMemo(() => sentContractQuotes
    .filter(q => !selectedRep || q.sales_rep_email === selectedRep)
    .filter(q => selectedRegion ? q.region === selectedRegion : true)
    .filter(q => !selectedDistrict || q.district === selectedDistrict),
    [sentContractQuotes, selectedRep, selectedRegion, selectedDistrict]);

  const signedContractsBadge = useMemo(
    () => quotes.filter(q => q.customer_signature && inManagerRegion(q.region)).length,
    [quotes, isSalesManagerWithRegions, user]
  );

  const archivedRows = useMemo(() => archivedSoldQuotes
    .filter(q => !selectedRep || q.sales_rep_email === selectedRep)
    .filter(q => selectedRegion ? q.region === selectedRegion : inManagerRegion(q.region)),
    [archivedSoldQuotes, selectedRep, selectedRegion, isSalesManagerWithRegions, user]);

  // Sold quotes for the Profitability tab — the same set as the headline KPI
  // (previously the sold status was re-tested against quotes dated by
  // created_date, so the table and the KPI could disagree).
  const soldFilteredQuotes = filteredAllSold;

  // Store performance rollup for the Profitability tab. Quoted comes from the
  // quotes in range; Sold/Revenue come from the SAME sold-job set as the KPI.
  const storePerformance = useMemo(() => {
    const storeStats = {};
    const ensure = (store, name) => {
      if (!storeStats[store]) storeStats[store] = { name: name || store, quotes: 0, sold: 0, revenue: 0 };
      return storeStats[store];
    };
    filteredQuotes.forEach(q => {
      const store = q.store_number || 'Unknown';
      ensure(store, q.store_name).quotes++;
    });
    filteredAllSold.forEach(q => {
      const store = q.store_number || 'Unknown';
      const row = ensure(store, q.store_name);
      row.sold++;
      row.revenue += q.subtotal || q.total || 0;
    });
    return Object.values(storeStats).sort((a, b) => b.revenue - a.revenue);
  }, [filteredQuotes, filteredAllSold]);

  const dateRangeLabel = { '7d': 'Last 7 Days', mtd: 'MTD', qtd: 'QTD', ytd: 'YTD', month: 'This Month', quarter: 'This Quarter', year: 'This Year', all: 'All Time', custom: 'Custom' }[dateRange] || dateRange;

  // AI briefing context — summarizes the manager's filtered KPIs for the LLM.
  const briefingContext = useMemo(() => {
    const topRep = repPerformanceData[0];
    const worstRep = [...repPerformanceData].sort((a, b) => a.conversion - b.conversion)[0];
    const lines = [
      `Role: Sales Manager`,
      `Date range: ${dateRangeLabel}`,
      selectedRep ? `Filtered consultant: ${selectedRep}` : 'Consultant filter: All',
      selectedRegion ? `Filtered region: ${selectedRegion}` : 'Region filter: All',
      `---`,
      `Total leads: ${totalLeads} (valid: ${validLeads}, sold: ${convertedLeads}, lost: ${pipelineStats.lost}, new: ${pipelineStats.new}, in progress: ${pipelineStats.inProgress})`,
      `Conversion rate: ${conversionRate}%`,
      `Total quotes: ${totalQuotes}, sold: ${soldQuotes}, aging (14+ days idle): ${agingQuotes.length}`,
      `Revenue (sold): ${formatCurrency(totalRevenue)}, avg deal size: ${formatCurrency(avgDealSize)}`,
      `Active quote pipeline value: ${formatCurrency(activeQuoteValue)}, pipeline coverage: ${pipelineCoverage}x`,
      `Avg cycle time (lead → paid in full): ${avgCycleTimeDays !== null ? avgCycleTimeDays + ' days' : 'N/A'}`,
      `Contracts awaiting customer signature: ${sentContractQuotes.length}`,
      `Open leads (unquoted): ${leadFunnel.open}, quoted-not-sold: ${leadFunnel.quotedNotSold}, lost: ${leadFunnel.lost}`,
    ];
    if (repPerformanceData.length > 0) {
      lines.push(`Top consultant: ${topRep.fullName} — ${topRep.sold} sold, ${formatCurrency(topRep.revenue)} revenue, ${topRep.conversion}% close rate`);
      lines.push(`Most leads (volume): ${[...repPerformanceData].sort((a,b)=>b.leads-a.leads)[0]?.fullName} with ${[...repPerformanceData].sort((a,b)=>b.leads-a.leads)[0]?.leads} leads`);
      if (worstRep && worstRep.conversion < 20) lines.push(`Lowest close rate: ${worstRep.fullName} at ${worstRep.conversion}% — may need coaching`);
    } else {
      lines.push('No consultant performance data for this period.');
    }
    return lines.join('\n');
  }, [repPerformanceData, totalLeads, validLeads, convertedLeads, pipelineStats, conversionRate, totalQuotes, soldQuotes, agingQuotes.length, totalRevenue, avgDealSize, activeQuoteValue, pipelineCoverage, avgCycleTimeDays, sentContractQuotes.length, leadFunnel, dateRangeLabel, selectedRep, selectedRegion]);

  if (!isAdmin) {
    return <div className="p-6 text-center text-muted-foreground">Access restricted to Sales Managers and Admins only.</div>;
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-2xl border bg-card p-6 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="flex items-center justify-center w-12 h-12 rounded-xl bg-primary/10 ring-1 ring-primary/20 shrink-0">
            <Target className="w-6 h-6 text-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Manager Overview</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Team performance, pipeline, and conversion analytics</p>
          </div>
          <Button variant="outline" onClick={() => navigate('/sales')} className="gap-2 shrink-0">
            <ArrowRight className="w-4 h-4 rotate-180" />
            Sales
          </Button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="rounded-xl border bg-card/80 backdrop-blur p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground mr-1">
            <Filter className="w-3.5 h-3.5" /> Filters
          </div>

          {/* Date Range */}
          <DateRangeFilter
            dateRange={dateRange}
            setDateRange={setDateRange}
            startDate={startDate}
            setStartDate={setStartDate}
            endDate={endDate}
            setEndDate={setEndDate}
          />

          <div className="h-4 w-px bg-border mx-1" />

          {/* Consultant select */}
          <select
            value={selectedRep || ''}
            onChange={e => setSelectedRep(e.target.value || null)}
            className="text-xs border rounded-lg px-2.5 py-1.5 bg-background h-7"
          >
            <option value="">All Consultants</option>
            {salesReps.map(rep => <option key={rep.email} value={rep.email}>{formatPersonName(rep.full_name) || rep.email}</option>)}
          </select>

          {/* Region select */}
          <select
            value={selectedRegion}
            onChange={e => { setSelectedRegion(e.target.value); setSelectedDistrict(''); }}
            className="text-xs border rounded-lg px-2.5 py-1.5 bg-background h-7"
          >
            <option value="">All Regions</option>
            {regions.map(r => <option key={r} value={r}>{r}</option>)}
          </select>

          {/* District select */}
          {districts.length > 0 && (
            <select
              value={selectedDistrict}
              onChange={e => setSelectedDistrict(e.target.value)}
              className="text-xs border rounded-lg px-2.5 py-1.5 bg-background h-7"
            >
              <option value="">All Districts</option>
              {districts.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          )}

          {/* Store combobox */}
          <div className="relative">
            <input
              type="text"
              placeholder={selectedStoreLabel || 'All Stores'}
              value={storeSearch}
              onChange={e => { setStoreSearch(e.target.value); setStoreDropdownOpen(true); }}
              onFocus={() => setStoreDropdownOpen(true)}
              onBlur={() => setTimeout(() => setStoreDropdownOpen(false), 150)}
              className="text-xs border rounded-lg px-2.5 py-1.5 bg-background h-7 w-40 outline-none focus:ring-1 focus:ring-ring"
            />
            {storeDropdownOpen && (
              <div className="absolute z-50 top-full mt-1 left-0 bg-background border rounded-lg shadow-lg max-h-52 overflow-y-auto min-w-[180px]">
                <div
                  className="px-3 py-1.5 text-xs cursor-pointer hover:bg-muted"
                  onMouseDown={() => { setSelectedStore(''); setStoreSearch(''); setStoreDropdownOpen(false); }}
                >
                  All Stores
                </div>
                {storeMatches.map(s => (
                  <div
                    key={s.number}
                    className={`px-3 py-1.5 text-xs cursor-pointer hover:bg-muted ${selectedStore === s.number ? 'bg-primary/10 font-semibold' : ''}`}
                    onMouseDown={() => { setSelectedStore(s.number); setStoreSearch(''); setStoreDropdownOpen(false); }}
                  >
                    {s.number} — {s.name}
                  </div>
                ))}
                {storeMatches.length === 0 && (
                  <div className="px-3 py-2 text-xs text-muted-foreground">No stores found</div>
                )}
              </div>
            )}
          </div>

          {/* Renovation Type select */}
          {renovationTypes.length > 0 && (
            <select
              value={selectedRenovationType}
              onChange={e => setSelectedRenovationType(e.target.value)}
              className="text-xs border rounded-lg px-2.5 py-1.5 bg-background h-7"
            >
              <option value="">All Renovation Types</option>
              {renovationTypes.map(rt => <option key={rt} value={rt}>{rt}</option>)}
            </select>
          )}

          {/* Lead Type select */}
          {leadTypes.length > 0 && (
            <select
              value={selectedLeadType}
              onChange={e => setSelectedLeadType(e.target.value)}
              className="text-xs border rounded-lg px-2.5 py-1.5 bg-background h-7"
            >
              <option value="">All Lead Types</option>
              {leadTypes.map(lt => <option key={lt} value={lt}>{lt}</option>)}
            </select>
          )}

          {/* Clear filters */}
          {(selectedRep || selectedRegion || selectedDistrict || selectedStore || selectedRenovationType || selectedLeadType) && (
            <button
              onClick={() => { setSelectedRep(null); setSelectedRegion(''); setSelectedDistrict(''); setSelectedStore(''); setSelectedRenovationType(''); setSelectedLeadType(''); }}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors ml-1"
            >
              <X className="w-3 h-3" /> Clear
            </button>
          )}


        </div>
      </div>

      <KpiScopeBar
        dateRange={dateRange}
        startDate={startDate}
        endDate={endDate}
        filters={[
          selectedRep ? `Consultant: ${formatPersonName(salesReps.find(r => r.email === selectedRep)?.full_name) || selectedRep}` : 'All consultants',
          selectedRegion ? `Region: ${selectedRegion}` : (isSalesManagerWithRegions ? `Regions: ${user.managed_regions.join(', ')}` : 'All regions'),
          selectedDistrict ? `District: ${selectedDistrict}` : null,
          selectedStore ? `Store: ${selectedStoreLabel || selectedStore}` : null,
          selectedRenovationType ? `Renovation: ${selectedRenovationType}` : null,
          selectedLeadType ? `Lead type: ${selectedLeadType}` : null,
        ]}
        note="applies to the sold-job figures on this page"
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
        <KPICard icon={Users} label="Total Leads" value={totalLeads} sub={`${convertedLeads} sold leads`} color="text-blue-600" bgColor="bg-blue-50" onClick={() => setActiveTab('pipeline')} />
        <KPICard icon={FileSignature} label="Total Quotes" value={totalQuotes} sub={`${soldQuotes} closed`} color="text-indigo-600" bgColor="bg-indigo-50" onClick={() => setActiveTab('quotes')} />
        <KPICard icon={DollarSign} label="Revenue" value={formatCurrency(totalRevenue)} sub="from sold quotes" color="text-emerald-600" bgColor="bg-emerald-50" onClick={() => setActiveTab('commissions')} />
        <KPICard icon={Percent} label="Conversion" value={`${conversionRate}%`} sub={`${convertedLeads} of ${validLeads} valid leads`} color="text-blue-600" bgColor="bg-blue-50" onClick={() => setActiveTab('analytics')} />
        <KPICard icon={TrendingUp} label="Avg Deal" value={formatCurrency(avgDealSize)} sub="per sold quote" color="text-purple-600" bgColor="bg-purple-50" onClick={() => setActiveTab('quotes')} />
        <KPICard
          icon={Clock}
          label="Avg Cycle Time"
          value={avgCycleTimeDays !== null ? `${avgCycleTimeDays}d` : 'N/A'}
          sub="lead → paid in full"
          color={avgCycleTimeDays !== null && avgCycleTimeDays > 90 ? 'text-orange-600' : 'text-indigo-600'}
          bgColor={avgCycleTimeDays !== null && avgCycleTimeDays > 90 ? 'bg-orange-50' : 'bg-indigo-50'}
          onClick={() => setActiveTab('analytics')}
        />
        <KPICard
          icon={Calendar}
          label="Aging Quotes"
          value={agingQuotes.length}
          sub="idle 14+ days"
          color={agingQuotes.length > 0 ? 'text-orange-600' : 'text-emerald-600'}
          bgColor={agingQuotes.length > 0 ? 'bg-orange-50' : 'bg-emerald-50'}
          onClick={() => setActiveTab('quotes')}
        />
      </div>

      {/* AI Briefing */}
      <DashboardAIBriefing role="Sales Manager" contextString={briefingContext} />

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <div className="rounded-2xl border bg-card/80 backdrop-blur shadow-sm p-1.5">
          <TabsList className="h-auto bg-transparent p-0 gap-1.5 flex flex-wrap w-full">
            {[
              { value: 'reps', label: 'Consultants', icon: Users },
              { value: 'quotes', label: 'Quotes', icon: FileSignature },
              { value: 'pipeline', label: 'Pipeline', icon: Target },
              { value: 'analytics', label: 'Analytics', icon: BarChart2 },
              { value: 'contracts', label: 'Contracts', icon: FileSignature, badge: signedContractsBadge, badgeColor: 'bg-emerald-500' },
              { value: 'sent', label: 'Sent', icon: Send, badge: sentContractQuotes.length, badgeColor: 'bg-blue-500' },
              { value: 'materials', label: 'Materials', icon: Package, badge: openMaterialOrders, badgeColor: 'bg-amber-500' },
              { value: 'commissions', label: 'Commissions', icon: DollarSign },
              { value: 'compare', label: 'Compare Periods', icon: GitCompare },
              { value: 'competitor', label: 'Competitor Quotes', icon: Swords },
              { value: 'archived', label: 'Archived', icon: CheckCircle2, badge: archivedSoldQuotes.length, badgeColor: 'bg-emerald-500' },
            ].map(tab => (
              <TabsTrigger
                key={tab.value}
                value={tab.value}
                className="relative flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-xl border-transparent data-[state=active]:bg-primary/10 data-[state=active]:text-primary data-[state=active]:ring-1 data-[state=active]:ring-primary/20 data-[state=active]:shadow-none text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-all"
              >
                <tab.icon className="w-3.5 h-3.5" />
                {tab.label}
                {tab.badge > 0 && (
                  <span className={`ml-1 ${tab.badgeColor} text-white text-xs rounded-full w-4 h-4 flex items-center justify-center leading-none font-bold`}>
                    {tab.badge > 9 ? '9+' : tab.badge}
                  </span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        {/* Quotes Tab */}
        <TabsContent value="quotes" className="mt-0">
          <QuotesDashboard />
        </TabsContent>

        {/* Consultants Tab */}
        <TabsContent value="reps" className="space-y-5 mt-0">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-muted-foreground">Monthly target tracking</p>
            <Input type="month" value={targetMonth} onChange={e => setTargetMonth(e.target.value)} className="w-40 text-sm h-8" />
          </div>
          <RepTargetTracker repPerformanceData={repPerformanceData} selectedMonth={targetMonth} canEdit={['admin', 'sales_manager'].includes(user?.role)} />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Revenue chart */}
            <Card className="overflow-hidden">
              <div className="px-5 py-3.5 border-b flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-emerald-600" />
                <h2 className="font-semibold text-sm">Revenue by Consultant</h2>
              </div>
              <div className="p-4">
                {repPerformanceData.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-10">No data for selected period</p>
                ) : (
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={repPerformanceData} barCategoryGap="25%">
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `$${(v / 1000).toFixed(0)}k`} axisLine={false} tickLine={false} />
                      <Tooltip formatter={v => formatCurrency(v)} contentStyle={{ borderRadius: '8px', fontSize: 12 }} />
                      <Bar dataKey="revenue" radius={[4, 4, 0, 0]}>
                        {repPerformanceData.map((_, i) => <Cell key={i} fill={BAR_COLORS[i % BAR_COLORS.length]} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </Card>

            {/* Conversion chart */}
            <Card className="overflow-hidden">
              <div className="px-5 py-3.5 border-b flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-blue-600" />
                <h2 className="font-semibold text-sm">Conversion Rate by Consultant</h2>
              </div>
              <div className="p-4">
                {repPerformanceData.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-10">No data for selected period</p>
                ) : (
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={repPerformanceData} layout="vertical" barCategoryGap="20%">
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                      <XAxis type="number" domain={[0, 100]} tickFormatter={v => `${v}%`} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={65} axisLine={false} tickLine={false} />
                      <Tooltip formatter={v => `${v}%`} contentStyle={{ borderRadius: '8px', fontSize: 12 }} />
                      <Bar dataKey="conversion" radius={[0, 4, 4, 0]}>
                        {repPerformanceData.map((e, i) => (
                          <Cell key={i} fill={e.conversion >= 40 ? '#10b981' : e.conversion >= 20 ? '#f59e0b' : '#ef4444'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </Card>
          </div>

          {/* Rep details table */}
          <Card className="overflow-hidden">
            <div className="px-5 py-3.5 border-b flex items-center gap-2">
              <Users className="w-4 h-4 text-primary" />
              <h2 className="font-semibold text-sm">Consultant Performance</h2>
              <span className="text-xs text-muted-foreground ml-1">({repPerformanceData.length} reps)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/40">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium text-xs text-muted-foreground">Consultant</th>
                    <th className="text-right px-4 py-3 font-medium text-xs text-muted-foreground">Leads</th>
                    <th className="text-right px-4 py-3 font-medium text-xs text-muted-foreground">Quotes</th>
                    <th className="text-right px-4 py-3 font-medium text-xs text-muted-foreground">Sold</th>
                    <th className="text-right px-4 py-3 font-medium text-xs text-muted-foreground" title="Sold ÷ Quotes (quote-to-close rate)">Close Rate</th>
                    <th className="text-right px-4 py-3 font-medium text-xs text-muted-foreground">Avg Deal</th>
                    <th className="text-right px-4 py-3 font-medium text-xs text-muted-foreground" title="Lead created → Sold Paid in Full (days)">Avg Cycle</th>
                    <th className="text-right px-4 py-3 font-medium text-xs text-muted-foreground">Revenue</th>
                    <th className="text-right px-4 py-3 font-medium text-xs text-muted-foreground">Commission</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {repPerformanceData.length === 0 && (
                    <tr><td colSpan={10} className="px-5 py-10 text-center text-sm text-muted-foreground">No data for selected period</td></tr>
                  )}
                  {repPerformanceData.map(rep => (
                    <tr key={rep.email} className="hover:bg-muted/20 transition-colors">
                      <td className="px-5 py-3">
                        <button onClick={() => setSelectedRep(rep.email)} className="font-medium hover:text-primary transition-colors text-sm">
                          {rep.fullName}
                        </button>
                      </td>
                      <td className="text-right px-4 py-3 text-sm">{rep.leads}</td>
                      <td className="text-right px-4 py-3 text-sm">{rep.quotes}</td>
                      <td className="text-right px-4 py-3 text-sm font-semibold text-emerald-600">{rep.sold}</td>
                      <td className="text-right px-4 py-3" title={`${rep.sold} sold of ${rep.quotes} quotes`}>
                        <span className={`text-sm font-semibold ${rep.conversion >= 40 ? 'text-emerald-600' : rep.conversion >= 20 ? 'text-amber-600' : 'text-red-500'}`}>
                          {rep.conversion}%
                        </span>
                      </td>
                      <td className="text-right px-4 py-3 text-sm text-muted-foreground">{formatCurrency(rep.avgDeal)}</td>
                      <td className="text-right px-4 py-3 text-sm" title={rep.cycCount > 0 ? `${rep.cycCount} completed (PIF)` : ''}>
                        {rep.avgCycleTime !== null ? (
                          <span className={rep.avgCycleTime > 90 ? 'text-amber-600 font-semibold' : 'text-slate-700'}>{rep.avgCycleTime}d</span>
                        ) : '—'}
                      </td>
                      <td className="text-right px-4 py-3 text-sm font-semibold">{formatCurrency(rep.revenue)}</td>
                      <td className="text-right px-4 py-3 text-sm text-emerald-600">{formatCurrency(rep.commissionTotal)}</td>
                      <td className="px-4 py-3 text-right">
                        <Button variant="ghost" size="sm" onClick={() => navigate('/sales-rep/' + rep.email)} className="h-7 text-xs gap-1">
                          Profile <ArrowRight className="w-3 h-3" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        {/* Pipeline Tab */}
        <TabsContent value="pipeline" className="space-y-5 mt-0">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: 'New Leads', value: pipelineStats.new, pct: totalLeads > 0 ? Math.round(pipelineStats.new / totalLeads * 100) : 0, color: 'text-blue-600', border: 'border-l-blue-500', bg: 'bg-blue-50' },
              { label: 'In Progress', value: pipelineStats.inProgress, pct: totalLeads > 0 ? Math.round(pipelineStats.inProgress / totalLeads * 100) : 0, color: 'text-amber-600', border: 'border-l-amber-500', bg: 'bg-amber-50' },
              { label: 'Sold', value: pipelineStats.sold, pct: totalLeads > 0 ? Math.round(pipelineStats.sold / totalLeads * 100) : 0, color: 'text-emerald-600', border: 'border-l-emerald-500', bg: 'bg-emerald-50' },
              { label: 'Lost', value: pipelineStats.lost, pct: totalLeads > 0 ? Math.round(pipelineStats.lost / totalLeads * 100) : 0, color: 'text-red-500', border: 'border-l-red-500', bg: 'bg-red-50' },
            ].map(s => (
              <Card key={s.label} className={`p-4 border-l-4 ${s.border}`}>
                <p className="text-xs text-muted-foreground mb-1">{s.label}</p>
                <p className={`text-3xl font-bold ${s.color}`}>{s.value}</p>
                <div className="mt-2 flex items-center gap-2">
                  <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                    <div className={`h-full rounded-full ${s.bg.replace('bg-', 'bg-').replace('50', '400')}`} style={{ width: `${s.pct}%` }} />
                  </div>
                  <span className="text-xs text-muted-foreground">{s.pct}%</span>
                </div>
              </Card>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card className="overflow-hidden">
              <div className="px-5 py-3.5 border-b flex items-center gap-2">
                <Target className="w-4 h-4 text-purple-600" />
                <h2 className="font-semibold text-sm">Lead Status Distribution</h2>
              </div>
              <div className="p-4 flex items-center justify-center">
                {leadPipelineData.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-10">No data available</p>
                ) : (
                  <ResponsiveContainer width="100%" height={240}>
                    <PieChart>
                      <Pie data={leadPipelineData} cx="50%" cy="50%" outerRadius={90} innerRadius={40} dataKey="value" paddingAngle={2}
                        label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`} labelLine={false}>
                        {leadPipelineData.map((e, i) => <Cell key={i} fill={e.color} />)}
                      </Pie>
                      <Tooltip contentStyle={{ borderRadius: '8px', fontSize: 12 }} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </Card>

            <Card className="overflow-hidden">
              <div className="px-5 py-3.5 border-b flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-blue-600" />
                  <h2 className="font-semibold text-sm">Recent Leads</h2>
                </div>
                <Button variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={() => navigate('/leads')}>
                  View All <ArrowRight className="w-3 h-3" />
                </Button>
              </div>
              <div className="divide-y">
                {filteredLeads.slice(0, 6).map(lead => (
                  <div key={lead.id} className="flex items-center justify-between px-5 py-2.5 hover:bg-muted/20 transition-colors">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{lead.customer_name}</p>
                      <p className="text-xs text-muted-foreground">{lead.assigned_to_name || 'Unassigned'} · {lead.renovation_type || '—'}</p>
                    </div>
                    <span className={`shrink-0 ml-3 px-2 py-0.5 rounded-full text-xs font-medium ${
                      lead.status === 'Sold' ? 'bg-emerald-50 text-emerald-700' :
                      lead.status === 'In Progress' ? 'bg-amber-50 text-amber-700' :
                      lead.status === 'New' ? 'bg-blue-50 text-blue-700' :
                      'bg-muted text-muted-foreground'
                    }`}>{lead.status}</span>
                  </div>
                ))}
                {filteredLeads.length === 0 && <p className="px-5 py-8 text-sm text-muted-foreground text-center">No leads for selected period</p>}
              </div>
            </Card>
          </div>
        </TabsContent>

        {/* Analytics Tab — sub-tabbed to reduce scrolling */}
        <TabsContent value="analytics" className="mt-0">
          <Tabs defaultValue="leads" className="w-full">
            <TabsList className="grid w-full grid-cols-4 mb-4 max-w-lg">
              <TabsTrigger value="leads" className="gap-1.5 text-xs"><Users className="w-3.5 h-3.5" /> Leads</TabsTrigger>
              <TabsTrigger value="revenue" className="gap-1.5 text-xs"><TrendingUp className="w-3.5 h-3.5" /> Revenue</TabsTrigger>
              <TabsTrigger value="profit" className="gap-1.5 text-xs"><DollarSign className="w-3.5 h-3.5" /> Profitability</TabsTrigger>
              <TabsTrigger value="regions" className="gap-1.5 text-xs"><MapPin className="w-3.5 h-3.5" /> Regions</TabsTrigger>
            </TabsList>
            <TabsContent value="leads" className="space-y-5 mt-0">
          {/* Lead-level analytics (same view as the Leads page Analytics) */}
          <LeadsAnalytics leads={filteredLeads} salesReps={salesReps} isAdmin={isAdmin} showRepPerformance={isAdmin} soldQuotes={filteredAllSold} />

            </TabsContent>
            <TabsContent value="revenue" className="space-y-5 mt-0">
          {/* Sales Trend + Lead Source side-by-side */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          <MonthlySalesTrendChart filteredSoldQuotes={filteredAllSold} />

          {/* HD vs Organic Leads */}
          {(() => {
            const hdLeads = filteredLeads.filter(l => l.store_number && l.store_number.trim() !== '');
            const organicLeads = filteredLeads.filter(l => !l.store_number || l.store_number.trim() === '');
            const total = filteredLeads.length;
            const hdSold = hdLeads.filter(l => l.status === 'Sold').length;
            const organicSold = organicLeads.filter(l => l.status === 'Sold').length;
            const hdValid = hdLeads.length - hdLeads.filter(l => l.status === 'No Opportunity').length;
            const organicValid = organicLeads.length - organicLeads.filter(l => l.status === 'No Opportunity').length;
            const hdConv = hdValid > 0 ? Math.round(hdSold / hdValid * 100) : 0;
            const organicConv = organicValid > 0 ? Math.round(organicSold / organicValid * 100) : 0;
            return (
              <Card className="p-5">
                <h3 className="font-semibold text-sm mb-4 flex items-center gap-2">
                  <Users className="w-4 h-4 text-primary" /> Lead Source: Home Depot vs Organic
                  <span className="ml-auto text-xs text-muted-foreground font-normal">{total} total leads</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  {/* Home Depot */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-orange-600">🏠 Home Depot</span>
                      <span className="text-xs text-muted-foreground">{hdLeads.length} leads ({total > 0 ? Math.round(hdLeads.length / total * 100) : 0}%)</span>
                    </div>
                    <div className="h-3 bg-muted rounded-full overflow-hidden">
                      <div className="h-full rounded-full bg-orange-400" style={{ width: `${total > 0 ? (hdLeads.length / total) * 100 : 0}%` }} />
                    </div>
                    <div className="flex gap-4 text-xs text-muted-foreground">
                      <span>Sold: <span className="font-semibold text-foreground">{hdSold}</span></span>
                      <span>Conv: <span className={`font-semibold ${hdConv >= 30 ? 'text-emerald-600' : hdConv >= 15 ? 'text-amber-600' : 'text-red-500'}`}>{hdConv}%</span></span>
                    </div>
                  </div>
                  {/* Organic */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-blue-600">🌱 Organic</span>
                      <span className="text-xs text-muted-foreground">{organicLeads.length} leads ({total > 0 ? Math.round(organicLeads.length / total * 100) : 0}%)</span>
                    </div>
                    <div className="h-3 bg-muted rounded-full overflow-hidden">
                      <div className="h-full rounded-full bg-blue-400" style={{ width: `${total > 0 ? (organicLeads.length / total) * 100 : 0}%` }} />
                    </div>
                    <div className="flex gap-4 text-xs text-muted-foreground">
                      <span>Sold: <span className="font-semibold text-foreground">{organicSold}</span></span>
                      <span>Conv: <span className={`font-semibold ${organicConv >= 30 ? 'text-emerald-600' : organicConv >= 15 ? 'text-amber-600' : 'text-red-500'}`}>{organicConv}%</span></span>
                    </div>
                  </div>
                </div>
                {/* Combined bar */}
                {total > 0 && (
                  <div className="mt-4">
                    <div className="h-4 rounded-full overflow-hidden flex">
                      <div className="h-full bg-orange-400 transition-all" style={{ width: `${(hdLeads.length / total) * 100}%` }} title={`HD: ${hdLeads.length}`} />
                      <div className="h-full bg-blue-400 transition-all flex-1" title={`Organic: ${organicLeads.length}`} />
                    </div>
                    <div className="flex justify-between text-xs text-muted-foreground mt-1">
                      <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-orange-400 inline-block" /> HD ({Math.round(hdLeads.length / total * 100)}%)</span>
                      <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-blue-400 inline-block" /> Organic ({Math.round(organicLeads.length / total * 100)}%)</span>
                    </div>
                  </div>
                )}
              </Card>
            );
          })()}
          </div>

          {/* POS vs ERP vs Lead Funnel */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {(() => {
              // "Sold" is the headline jobs-sold figure, so this card and the KPI
              // card above it can never disagree.
              const sold = soldQuotes;
              const notSold = filteredQuotes.length - sold;
              const paidFull = filteredAllSold.filter(q => q.status === 'Sold Paid in Full').length;
              const pending = sold - paidFull;
              const qPct = (count) => filteredQuotes.length > 0 ? Math.round(count / filteredQuotes.length * 100) : 0;
              const lPct = (count) => leadFunnel.total > 0 ? Math.round(count / leadFunnel.total * 100) : 0;
              return (
                <>
                  <Card className="p-5">
                    <h3 className="font-semibold text-sm mb-1 flex items-center gap-2"><TrendingUp className="w-4 h-4 text-blue-600" /> POS Sales Status</h3>
                    <p className="text-xs text-muted-foreground mb-3">Quote-based: did the sale happen?</p>
                    <div className="space-y-3">
                      {[['Sold', sold, 'bg-emerald-500'], ['Not Sold', notSold, 'bg-slate-300']].map(([label, count, bar]) => (
                        <div key={label}>
                          <div className="flex justify-between text-xs mb-1"><span className="text-muted-foreground">{label}</span><span className="font-semibold">{count} ({qPct(count)}%)</span></div>
                          <div className="h-2 bg-muted rounded-full overflow-hidden"><div className={`h-full rounded-full ${bar}`} style={{ width: `${qPct(count)}%` }} /></div>
                        </div>
                      ))}
                    </div>
                  </Card>
                  <Card className="p-5">
                    <h3 className="font-semibold text-sm mb-1 flex items-center gap-2"><DollarSign className="w-4 h-4 text-emerald-600" /> ERP Payment Status</h3>
                    <p className="text-xs text-muted-foreground mb-3">Quote-based: has it been collected?</p>
                    <div className="space-y-3">
                      {[['Paid in Full', paidFull, 'bg-emerald-500'], ['Payment Pending', pending, 'bg-amber-400'], ['Not Sold', notSold, 'bg-slate-300']].map(([label, count, bar]) => (
                        <div key={label}>
                          <div className="flex justify-between text-xs mb-1"><span className="text-muted-foreground">{label}</span><span className="font-semibold">{count} ({qPct(count)}%)</span></div>
                          <div className="h-2 bg-muted rounded-full overflow-hidden"><div className={`h-full rounded-full ${bar}`} style={{ width: `${qPct(count)}%` }} /></div>
                        </div>
                      ))}
                    </div>
                  </Card>
                  <Card className="p-5">
                    <h3 className="font-semibold text-sm mb-1 flex items-center gap-2"><Filter className="w-4 h-4 text-primary" /> Lead Pipeline Funnel</h3>
                    <p className="text-xs text-muted-foreground mb-3">Lead-based: where are the unconverted leads?</p>
                    <div className="space-y-3">
                      {[
                        ['Open Leads (unquoted)', leadFunnel.open, 'bg-blue-500', 'open'],
                        ['Quoted, Not Sold', leadFunnel.quotedNotSold, 'bg-amber-400', 'quoted_not_sold'],
                        ['Lost', leadFunnel.lost, 'bg-slate-400', 'lost'],
                      ].map(([label, count, bar, param]) => (
                        <button key={label} type="button" onClick={() => navigate(`/leads?funnel=${param}`)} className="w-full text-left group focus:outline-none">
                          <div className="flex justify-between text-xs mb-1">
                            <span className="text-muted-foreground group-hover:text-foreground transition-colors">{label}</span>
                            <span className="font-semibold">{count} ({lPct(count)}%)</span>
                          </div>
                          <div className="h-2 bg-muted rounded-full overflow-hidden">
                            <div className={`h-full rounded-full ${bar} group-hover:opacity-80 transition-opacity`} style={{ width: `${lPct(count)}%` }} />
                          </div>
                        </button>
                      ))}
                    </div>
                  </Card>
                </>
              );
            })()}
          </div>

            </TabsContent>
            <TabsContent value="profit" className="space-y-5 mt-0">
          {/* Margin + Store tables side-by-side (capped scroll heights) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="overflow-hidden">
            <div className="px-4 py-3 border-b flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-purple-600" />
              <h2 className="font-semibold text-sm">Margin by Consultant & Quote</h2>
            </div>
            <div className="overflow-auto max-h-[340px]">
              <table className="w-full text-sm">
                <thead className="bg-muted/40">
                  <tr>
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Consultant</th>
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Quote #</th>
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Customer</th>
                    <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Total</th>
                    <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Est. Cost</th>
                    <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Profit</th>
                    <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Margin %</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {soldFilteredQuotes.map(q => {
                    const report = reportsByQuoteId.get(q.id);
                    const tradeCosts = (report?.labour_cost || 0) + (report?.plumbing_cost || 0) + (report?.electrical_cost || 0) + (report?.hvac_cost || 0);
                    const hdFee = ((report?.hd_fee_pct ?? 12.5) / 100) * (q.total || 0);
                    const disposalFee = report?.disposal_fee ?? 350;
                    const materialCost = q.material_total || 0;
                    const cost = tradeCosts + hdFee + disposalFee + materialCost;
                    const margin = (q.subtotal || q.total || 0) - materialCost - hdFee - disposalFee - tradeCosts;
                    const pct = (q.subtotal || q.total || 0) > 0 ? ((margin / (q.subtotal || q.total)) * 100).toFixed(1) : 0;
                    return (
                      <tr key={q.id} className="hover:bg-muted/20 transition-colors">
                        <td className="px-5 py-2.5 font-medium">{q.sales_rep_name || '—'}</td>
                        <td className="px-5 py-2.5 text-muted-foreground">{q.quote_number || '—'}</td>
                        <td className="px-5 py-2.5">{q.customer_name}</td>
                        <td className="text-right px-4 py-2.5 font-medium">{formatCurrency(q.total || 0)}</td>
                        <td className="text-right px-4 py-2.5 text-muted-foreground" title={`Materials: ${formatCurrency(materialCost)} + HD Fee: ${formatCurrency(hdFee)} + Disposal: ${formatCurrency(disposalFee)} + Trade: ${formatCurrency(tradeCosts)}`}>{formatCurrency(cost)}</td>
                        <td className="text-right px-4 py-2.5 font-medium text-emerald-600">{formatCurrency(margin)}</td>
                        <td className="text-right px-4 py-2.5 font-bold">
                          <span className={pct >= 30 ? 'text-emerald-600' : pct >= 15 ? 'text-amber-600' : 'text-red-500'}>{pct}%</span>
                        </td>
                      </tr>
                    );
                  })}
                  {soldFilteredQuotes.length === 0 && (
                    <tr><td colSpan={7} className="px-5 py-10 text-center text-sm text-muted-foreground">No sold quotes for selected period</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="px-4 py-3 border-b flex items-center gap-2">
              <Users className="w-4 h-4 text-primary" />
              <h2 className="font-semibold text-sm">Store Performance</h2>
            </div>
            <div className="overflow-auto max-h-[340px]">
              {(() => {
                const storeData = storePerformance;
                return storeData.length === 0 ? (
                  <p className="px-5 py-10 text-sm text-muted-foreground text-center">No store data available</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="bg-muted/40">
                      <tr>
                        <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Store</th>
                        <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Quotes</th>
                        <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Sold</th>
                        <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Conv %</th>
                        <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Revenue</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {storeData.map(s => {
                        const pct = s.quotes > 0 ? Math.round(s.sold / s.quotes * 100) : 0;
                        return (
                          <tr key={s.name} className="hover:bg-muted/20 transition-colors">
                            <td className="px-5 py-2.5 font-medium">{s.name}</td>
                            <td className="text-right px-4 py-2.5">{s.quotes}</td>
                            <td className="text-right px-4 py-2.5 font-medium text-emerald-600">{s.sold}</td>
                            <td className="text-right px-4 py-2.5">
                              <span className={pct >= 30 ? 'text-emerald-600 font-semibold' : pct >= 15 ? 'text-amber-600' : 'text-red-500'}>{pct}%</span>
                            </td>
                            <td className="text-right px-4 py-2.5 font-semibold">{formatCurrency(s.revenue)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                );
              })()}
            </div>
          </Card>
          </div>
            </TabsContent>
            <TabsContent value="regions" className="space-y-5 mt-0">
          {/* Region & store analytics (same view as the Leads page Regions tab) */}
          <RegionDashboard leads={filteredLeads} quotes={quotes} salesReps={salesReps} />
            </TabsContent>
          </Tabs>
        </TabsContent>

        {/* Contracts Tab */}
        <TabsContent value="contracts" className="mt-0">
          <SignedContracts />
        </TabsContent>

        {/* Sent Contracts Tab */}
        <TabsContent value="sent" className="mt-0">
          {(() => {
            const filtered = sentRows;
            return (
              <Card className="overflow-hidden">
                <div className="px-5 py-3.5 border-b flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Send className="w-4 h-4 text-blue-600" />
                    <h2 className="font-semibold text-sm">Contracts Sent — Awaiting Customer Signature</h2>
                    {filtered.length > 0 && (
                      <span className="text-xs bg-blue-100 text-blue-700 font-medium px-2 py-0.5 rounded-full">{filtered.length} pending</span>
                    )}
                  </div>
                </div>
                {filtered.length === 0 ? (
                  <div className="p-12 text-center">
                    <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
                    <p className="text-sm font-medium text-emerald-700">No contracts awaiting customer signature.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-muted/40">
                        <tr>
                          <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Customer</th>
                          <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Quote #</th>
                          <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Consultant</th>
                          <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Region</th>
                          <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Rep Signed</th>
                          <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Total</th>
                          <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Days Waiting</th>
                          <th className="px-4 py-3" />
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {filtered.map(q => {
                          const repSignedDate = q.rep_signature_date ? new Date(q.rep_signature_date) : null;
                          const daysWaiting = repSignedDate
                            ? Math.floor((new Date() - repSignedDate) / (1000 * 60 * 60 * 24))
                            : null;
                          return (
                            <tr key={q.id} className="hover:bg-muted/20 transition-colors">
                              <td className="px-5 py-2.5 font-medium">{q.customer_name}</td>
                              <td className="px-5 py-2.5 text-muted-foreground">{q.quote_number || '—'}</td>
                              <td className="px-5 py-2.5 text-muted-foreground">{q.sales_rep_name || '—'}</td>
                              <td className="px-5 py-2.5 text-muted-foreground">{q.region || '—'}</td>
                              <td className="px-5 py-2.5 text-xs text-emerald-600 font-medium">
                                {q.rep_signature_date ? new Date(q.rep_signature_date).toLocaleDateString() : '✓ Signed'}
                              </td>
                              <td className="px-4 py-2.5 text-right font-semibold">{formatCurrency(q.total || 0)}</td>
                              <td className="px-5 py-2.5">
                                {daysWaiting !== null ? (
                                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                                    daysWaiting >= 7 ? 'bg-red-100 text-red-700' :
                                    daysWaiting >= 3 ? 'bg-amber-100 text-amber-700' :
                                    'bg-blue-100 text-blue-700'
                                  }`}>
                                    <Clock className="w-3 h-3" /> {daysWaiting}d
                                  </span>
                                ) : '—'}
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                <Button variant="ghost" size="sm" onClick={() => navigate(`/quote/${q.id}`)} className="h-7 text-xs gap-1">
                                  Open <ArrowRight className="w-3 h-3" />
                                </Button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            );
          })()}
        </TabsContent>


        {/* Materials Tab */}
        <TabsContent value="materials" className="mt-0">
          <MaterialsStatus />
        </TabsContent>

        {/* Commissions Tab */}
        <TabsContent value="commissions" className="mt-0">
          <CommissionBreakdown quotes={filteredQuotes} reports={reports} salesReps={salesReps} selectedRep={selectedRep} selectedRegion={selectedRegion} selectedDistrict={selectedDistrict} />
        </TabsContent>

        {/* Compare Periods Tab */}
        <TabsContent value="compare" className="mt-0">
          <ComparisonView
            selectedRep={selectedRep}
            selectedRegion={selectedRegion}
            selectedDistrict={selectedDistrict}
            selectedStore={selectedStore}
            isSalesManagerWithRegions={isSalesManagerWithRegions}
            managedRegions={user?.managed_regions || []}
          />
        </TabsContent>

        {/* Competitor Quotes Tab */}
        <TabsContent value="competitor" className="mt-0">
          <QuoteComparisonAnalytics />
        </TabsContent>

        {/* Archived Tab — P3-verified / Sold Paid in Full jobs */}
        <TabsContent value="archived" className="mt-0">
          <Card className="overflow-hidden">
            <div className="px-5 py-3.5 border-b flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <h2 className="font-semibold text-sm">Archived Jobs</h2>
                <span className="text-xs text-muted-foreground">P3 verified / Sold Paid in Full</span>
              </div>
              <span className="text-xs bg-emerald-100 text-emerald-700 font-medium px-2 py-0.5 rounded-full">{archivedSoldQuotes.length} archived</span>
            </div>
            {archivedSoldQuotes.length === 0 ? (
              <div className="p-12 text-center">
                <CheckCircle2 className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
                <p className="text-sm text-muted-foreground">No archived jobs for the selected filters.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40">
                    <tr>
                      <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Customer</th>
                      <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Quote #</th>
                      <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Consultant</th>
                      <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Region</th>
                      <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Total</th>
                      <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Status</th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {archivedRows.map(q => (
                        <tr key={q.id} className="hover:bg-muted/20 transition-colors">
                          <td className="px-5 py-2.5 font-medium truncate max-w-[180px]">{q.customer_name}</td>
                          <td className="px-5 py-2.5 text-muted-foreground">{q.quote_number || '—'}</td>
                          <td className="px-5 py-2.5 text-muted-foreground">{q.sales_rep_name || '—'}</td>
                          <td className="px-5 py-2.5 text-muted-foreground">{q.region || '—'}</td>
                          <td className="px-4 py-2.5 text-right font-semibold">{formatCurrency(q.total || 0)}</td>
                          <td className="px-5 py-2.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3" /> {q.status === 'Sold Paid in Full' ? 'Paid in Full' : 'P3 Verified'}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <Button variant="ghost" size="sm" onClick={() => navigate(`/quote/${q.id}`)} className="h-7 text-xs gap-1">Open <ArrowRight className="w-3 h-3" /></Button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}