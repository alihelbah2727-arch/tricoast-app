import React, { useMemo, useState, useEffect, useCallback } from 'react';
import { format, subDays } from 'date-fns';
import DateRangeFilter, { getDateBounds } from '@/components/shared/DateRangeFilter';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useKpiSoldQuotes } from '@/lib/useKpiQuotes';
import { scopeQuotes, kpiSoldDate } from '@/lib/kpiDefinitions';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { formatCurrency } from '@/lib/reportingCurrency';
import { formatDateISO } from '@/lib/dateUtils';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { TrendingUp, DollarSign, FileText, Users, AlertTriangle, Download, FolderDown, CheckCircle2 } from 'lucide-react';
import ReportingKPICard from '@/components/reporting/ReportingKPICard';
import { Combobox } from '@/components/ui/combobox';
import StoreCombobox from '@/components/reporting/StoreCombobox';
import ReportingTable from '@/components/reporting/ReportingTable';
import TradeScopeDocsDialog from '@/components/reporting/TradeScopeDocsDialog';
import { getScopeDesc } from '@/lib/getScopeDesc';
import FinancePanel from '@/components/reporting/FinancePanel';
import CommissionsPanel from '@/components/reporting/CommissionsPanel';
import CostBreakdownCard from '@/components/reporting/CostBreakdownCard';
import LeadsReportingPanel from '@/components/reporting/LeadsReportingPanel';
import HistoricalVsCurrentPanel from '@/components/reporting/historical/HistoricalVsCurrentPanel';
import ProfitMarginTrendChart from '@/components/reporting/ProfitMarginTrendChart';
import MaterialCostBalanceWidget from '@/components/materialorders/MaterialCostBalanceWidget';
import DisposalFeeReport from '@/components/reporting/DisposalFeeReport';
import SchedulingPerformancePanel from '@/components/reporting/SchedulingPerformancePanel';
import PurchasingPerformancePanel from '@/components/reporting/PurchasingPerformancePanel';
import RegionalRevenueChart from '@/components/finance/RegionalRevenueChart';
import { exportToExcel } from '@/lib/exportExcel';
import ExcelExportButton from '@/components/reporting/ExcelExportButton';
import ReportsOverview from '@/components/reporting/ReportsOverview';
import ErpPosAnalyticsPanel from '@/components/reporting/ErpPosAnalyticsPanel';
import { resolveReportingAccess, regionQuery, regionScopeList } from '@/lib/reportingScope';
import { formatPersonName } from '@/lib/displayName';

const STATUS_COLORS = {
  'New': '#64748b',
  'Draft': '#94a3b8',
  'Pending': '#f59e0b',
  'Sent': '#3b82f6',
  'Sold': '#10b981',
  'Sold Paid in Full': '#8b5cf6',
  'Merged': '#06b6d4',
  'Cancelled': '#ef4444',
};

const LEAD_TYPE_OPTIONS = [
  { value: 'all', label: 'All Lead Types' },
  ...['Bathroom', 'Cancelled Purchase Order', 'Revised Purchase Order', 'Purchase Order', 'Basement', 'Measure', 'Accessible Homes', 'INSTALL', 'Kitchen', 'Tiles']
    .map(t => ({ value: t, label: t })),
];

export default function Reporting() {
  const { user } = useAuth();

  const canMarkPaidInFull = user?.role === 'admin' || user?.role === 'finance';

  const handleMarkPaidInFull = async (quoteId) => {
    await base44.entities.Quote.update(quoteId, { status: 'Sold Paid in Full' });
  };

  const [activeTab, setActiveTab] = useState('overview');

  // Deep-link support: ?tab=commissions (etc.) opens directly on that tab.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    if (tab && ['overview', 'sales', 'finance', 'commissions', 'leads', 'history', 'disposal', 'scheduling', 'purchasing', 'erp-pos'].includes(tab)) {
      setActiveTab(tab);
    }
  }, []);

  const [filterRegion, setFilterRegion] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterRep, setFilterRep] = useState('all');
  const [filterReno, setFilterReno] = useState('all');
  const [filterLeadType, setFilterLeadType] = useState('all');
  const [filterStore, setFilterStore] = useState('all');
  const [dateRange, setDateRange] = useState('ytd');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const { start: rangeStart, end: rangeEnd } = getDateBounds(dateRange, startDate, endDate);
  const filterDateFrom = format(rangeStart, 'yyyy-MM-dd');
  const filterDateTo = format(rangeEnd, 'yyyy-MM-dd');
  const [searchName, setSearchName] = useState('');
  const [clickedFilter, setClickedFilter] = useState(null); // { type: 'rep' | 'reno' | 'status', value: string }
  const [showAllRows, setShowAllRows] = useState(false);
  const [scopeRow, setScopeRow] = useState(null);
  const [showProjectExport, setShowProjectExport] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [exportingProject, setExportingProject] = useState(false);

  // Admins and finance see every region. A sales manager is limited to the
  // managed regions saved on their profile, and with none assigned they get no
  // reporting data at all — never unrestricted totals.
  const access = useMemo(() => resolveReportingAccess(user), [user]);
  const isAuthorized = access.hasAccess;
  const regionClause = useMemo(() => regionQuery(access, filterRegion), [access, filterRegion]);

  // Build quote query — always filter by date range to avoid loading all history
  const quoteQuery = useMemo(() => {
    const q = {};
    if (filterDateFrom) q.quote_date = { $gte: filterDateFrom };
    if (filterDateTo) q.quote_date = { ...(q.quote_date || {}), $lte: filterDateTo };
    if (regionClause) q.region = regionClause;
    if (filterStore !== 'all') q.store_number = filterStore;
    return q;
  }, [filterDateFrom, filterDateTo, regionClause, filterStore]);

  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['allQuotes', filterDateFrom, filterDateTo, filterRegion, filterStore],
    queryFn: async () => {
      // Fetch sold quotes and non-sold quotes separately to avoid the 1000-record cap
      // cutting off sold quotes when there are many non-sold quotes in the date range.
      // Sold quotes are fetched with a high limit so region totals and the All-Regions
      // total match (a 500 cap silently dropped older sold jobs when the full sold
      // volume exceeded 500, making per-region sums differ from the All-Regions figure).
      const soldQuery = { ...quoteQuery, status: { $in: ['Sold', 'Sold Paid in Full'] } };
      const [soldQuotesData, otherQuotesData] = await Promise.all([
        base44.entities.Quote.filter(soldQuery, '-quote_date', 5000),
        base44.entities.Quote.filter(quoteQuery, '-quote_date', 500),
      ]);
      // Merge, deduplicating by id (sold quotes take priority)
      const soldIds = new Set(soldQuotesData.map(q => q.id));
      const merged = [...soldQuotesData, ...otherQuotesData.filter(q => !soldIds.has(q.id))];
      return merged;
    },
    enabled: isAuthorized,
    staleTime: 60000,
  });

  const { data: reports = [], isLoading: loadingReports } = useQuery({
    queryKey: ['allReports'],
    // Every report must be loaded: the Commissions panel reads the job's report
    // from this list, and a job whose report fell outside the cap was shown with
    // no payment data — a payout entered there was written to a throwaway row.
    queryFn: () => base44.entities.QuoteReport.list('-updated_date', 5000),
    enabled: isAuthorized,
    staleTime: 120000,
  });

  // Service/scope/material lines are fetched on-demand per quote — not a full scan
  // For the reporting scope cost map we load a capped set matching the quote date range
  const { data: allServiceLines = [], isLoading: loadingServices } = useQuery({
    queryKey: ['allServiceLines', filterDateFrom, filterDateTo],
    queryFn: () => base44.entities.ServiceLineItem.list('-created_date', 2000),
    enabled: isAuthorized,
    staleTime: 120000,
  });

  const { data: allScopeLineItems = [], isLoading: loadingScopeLines } = useQuery({
    queryKey: ['allScopeLineItems', filterDateFrom, filterDateTo],
    queryFn: () => base44.entities.ScopeLineItem.list('-created_date', 2000),
    enabled: isAuthorized,
    staleTime: 120000,
  });

  const { data: allMaterialLines = [] } = useQuery({
    queryKey: ['allMaterialLinesReporting', filterDateFrom, filterDateTo],
    queryFn: () => base44.entities.MaterialLineItem.list('-created_date', 10000),
    enabled: isAuthorized,
    staleTime: 120000,
  });

  const { data: allMaterialOrders = [] } = useQuery({
    queryKey: ['allMaterialOrdersReporting'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 1000),
    enabled: isAuthorized,
    staleTime: 120000,
  });

  // PM-approved rough-materials lists. Only lists with status === 'approved'
  // contribute their cost to reporting (draft advisor output is excluded until
  // the PM signs off), per the business rule for rough-materials cost reporting.
  const { data: approvedRoughLists = [] } = useQuery({
    queryKey: ['approvedRoughListsReporting'],
    queryFn: () => base44.entities.RoughMaterialList.filter({ status: 'approved' }, '-created_date', 2000),
    enabled: isAuthorized,
    staleTime: 120000,
  });

  const { data: commissionDeductions = [] } = useQuery({
    queryKey: ['commissionDeductions'],
    queryFn: () => base44.entities.CommissionDeduction.list('-deduction_date', 1000),
    enabled: isAuthorized,
    staleTime: 120000,
  });

  // All sold quotes across all time — used for the Material Cost Balance widget (not date-filtered)
  const { data: allSoldQuotesUnfiltered = [] } = useQuery({
    queryKey: ['allSoldQuotesUnfiltered'],
    queryFn: () => base44.entities.Quote.filter(
      { status: { $in: ['Sold', 'Sold Paid in Full'] }, ...(regionClause ? { region: regionClause } : {}) },
      '-quote_date',
      2000
    ),
    enabled: isAuthorized && (activeTab === 'finance' || activeTab === 'commissions'),
    staleTime: 300000,
  });

  // Map quote_id → PO store info (use first PO that has a store set)
  const poStoreMap = useMemo(() => {
    const map = {};
    allMaterialOrders.forEach(po => {
      if (!po.quote_id) return;
      if (!map[po.quote_id] && (po.target_store_number || po.target_store_name)) {
        map[po.quote_id] = {
          po_store_number: po.target_store_number || '',
          po_store_name: po.target_store_name || '',
        };
      }
    });
    return map;
  }, [allMaterialOrders]);

  const groupedMaterials = useMemo(() => {
    const groups = {};
    allMaterialLines.forEach(m => {
      if (!groups[m.quote_id]) groups[m.quote_id] = [];
      groups[m.quote_id].push(m);
    });
    return groups;
  }, [allMaterialLines]);

  const approvedRoughListIds = useMemo(() => approvedRoughLists.map(l => l.id), [approvedRoughLists]);

  const { data: roughItems = [] } = useQuery({
    queryKey: ['roughItemsReporting', approvedRoughListIds],
    queryFn: () => base44.entities.RoughMaterialItem.filter({ list_id: { $in: approvedRoughListIds } }, '-created_date', 5000),
    enabled: isAuthorized && approvedRoughListIds.length > 0,
    staleTime: 120000,
  });

  // quote_id → total approved rough-materials cost (unit_price × store_qty).
  // Only PM-approved lists contribute, so unapproved advisor output never
  // inflates reported material cost before sign-off.
  const approvedRoughCostMap = useMemo(() => {
    const listById = {};
    approvedRoughLists.forEach(l => { listById[l.id] = l; });
    const map = {};
    roughItems.forEach(it => {
      const list = listById[it.list_id];
      if (!list || !list.quote_id) return;
      const price = Number(it.unit_price) || 0;
      const qty = Number(it.store_qty) || 0;
      map[list.quote_id] = (map[list.quote_id] || 0) + price * qty;
    });
    return map;
  }, [approvedRoughLists, roughItems]);

  // quote_id → actual finished-material cost (unit_price × quantity) from the
  // quote's MaterialLineItems. Rough materials are excluded here (they carry
  // material_type 'Rough' and have no quote_id — they're linked via
  // material_order_id) so there's no double-count with approvedRoughCostMap.
  const finishedMaterialCostMap = useMemo(() => {
    const map = {};
    Object.entries(groupedMaterials).forEach(([qid, items]) => {
      if (!qid || qid === 'undefined') return;
      map[qid] = items.reduce((sum, m) => {
        if (m.material_type === 'Rough') return sum;
        const price = Number(m.unit_price) || 0;
        const qty = Number(m.quantity) || 1;
        return sum + price * qty;
      }, 0);
    });
    return map;
  }, [groupedMaterials]);

  // Some quotes have duplicate QuoteReport records. Pick the one with the
  // latest updated_date so verified/dated payments win over stale duplicates.
  const reportMap = useMemo(() => {
    const map = {};
    reports.forEach(r => {
      const existing = map[r.quote_id];
      if (!existing || new Date(r.updated_date || 0) > new Date(existing.updated_date || 0)) {
        map[r.quote_id] = r;
      }
    });
    return map;
  }, [reports]);

  const scopeCostMap = useMemo(() => {
    const map = {};
    const TRADE_SCOPES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];
    const TRADE_MINIMUM = 750;
    
    // Group items by quote_id and trade
    const quoteTradeItems = {};
    
    // Process ServiceLineItem entities
    allServiceLines.forEach(s => {
      if (!s.quote_id) return;
      if (!quoteTradeItems[s.quote_id]) quoteTradeItems[s.quote_id] = {};
      
      // Determine which trade(s) this item belongs to
      const assignedTrades = s.assigned_scopes?.length > 0 
        ? s.assigned_scopes 
        : Object.keys(s.scope_labour_prices || {}).filter(t => TRADE_SCOPES.includes(t));
      
      if (assignedTrades.length === 0 && (s.category || s.service_type) && TRADE_SCOPES.includes(s.category || s.service_type)) {
        assignedTrades.push(s.category || s.service_type);
      }
      
      assignedTrades.forEach(trade => {
        if (!quoteTradeItems[s.quote_id][trade]) quoteTradeItems[s.quote_id][trade] = [];
        quoteTradeItems[s.quote_id][trade].push(s);
      });
    });

    // Process ScopeLineItem entities (scope-only items for reporting)
    allScopeLineItems.forEach(s => {
      if (!s.quote_id || !s.trade) return;
      if (!quoteTradeItems[s.quote_id]) quoteTradeItems[s.quote_id] = {};
      if (!quoteTradeItems[s.quote_id][s.trade]) quoteTradeItems[s.quote_id][s.trade] = [];
      quoteTradeItems[s.quote_id][s.trade].push(s);
    });

    // Calculate trade totals matching ScopePanel logic
    Object.entries(quoteTradeItems).forEach(([quoteId, trades]) => {
      map[quoteId] = { Labour: 0, Plumbing: 0, Electrical: 0, HVAC: 0, total: 0 };
      
      TRADE_SCOPES.forEach(trade => {
        const items = trades[trade] || [];
        if (items.length === 0) return;
        
        // Calculate subtotal matching ScopePanel's getTradeTotal
        let subtotal = items.reduce((sum, s) => {
          const prices = s.scope_labour_prices || {};
          const base = (prices[trade] || 0) * (s.quantity || 1);
          return sum + base + (s.include_management_fee ? base * 0.25 : 0);
        }, 0);
        
        // Apply $750 minimum to Plumbing, Electrical, HVAC
        if (['Plumbing', 'Electrical', 'HVAC'].includes(trade) && subtotal > 0 && subtotal < TRADE_MINIMUM) {
          subtotal = TRADE_MINIMUM;
        }
        
        // Apply 10% condo charge if enabled (we'll need quote data for this)
        // For now, store base subtotal - condo charge will be applied in buildRow
        map[quoteId][trade] = subtotal;
        map[quoteId].total += subtotal;
      });
    });

    return map;
  }, [allServiceLines, allScopeLineItems]);

  // Per-quote, per-trade scope wording — the same saved source the Scheduling
  // scope editor writes, so the profitability drill-down matches Quote Preview.
  const scopeDocsByQuote = useMemo(() => {
    const map = {};
    const TRADE_SCOPES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];
    const push = (qid, trade, name, desc) => {
      if (!qid || !trade) return;
      if (!map[qid]) map[qid] = {};
      if (!map[qid][trade]) map[qid][trade] = [];
      map[qid][trade].push({ name, desc });
    };
    allServiceLines.forEach(s => {
      if (!s.quote_id) return;
      let trades = s.assigned_scopes?.length > 0
        ? s.assigned_scopes
        : Object.keys(s.scope_labour_prices || {}).filter(t => TRADE_SCOPES.includes(t));
      if (trades.length === 0 && TRADE_SCOPES.includes(s.category || s.service_type)) {
        trades = [s.category || s.service_type];
      }
      trades.forEach(t => push(s.quote_id, t, s.line_item_name, getScopeDesc(s, t)));
    });
    allScopeLineItems.forEach(s => {
      if (!s.quote_id || !s.trade) return;
      push(s.quote_id, s.trade, s.line_item_name, s.description || '');
    });
    return map;
  }, [allServiceLines, allScopeLineItems]);

  // A sales manager's picker only offers their managed regions.
  const allRegions = access.regionOptions;

  // Region is already filtered server-side via quoteQuery; regionFilteredQuotes === quotes
  const regionFilteredQuotes = quotes;

  // Sold jobs come from the one shared dataset and the one shared scope filter, so this
  // page's sold-job figures match every dashboard. This page's own quote query stays
  // quote_date-based and only feeds the pipeline panels (status / sent / add-on counts).
  const { soldQuotes: kpiSoldQuotes } = useKpiSoldQuotes({
    enabled: isAuthorized,
    regions: access.restricted ? access.managedRegions : null,
  });
  const soldScope = useMemo(() => ({
    start: filterDateFrom ? new Date(`${filterDateFrom}T00:00:00`) : null,
    end: filterDateTo ? new Date(`${filterDateTo}T23:59:59`) : null,
    regions: regionScopeList(access, filterRegion),
  }), [filterDateFrom, filterDateTo, filterRegion, access]);
  // The consultant / renovation type comboboxes narrow the sold-job dataset every
  // report on this page is built from, so every panel below reflects the choice.
  const soldQuotes = useMemo(() => scopeQuotes(kpiSoldQuotes, soldScope).filter(q =>
    (filterRep === 'all' || q.sales_rep_email === filterRep) &&
    (filterReno === 'all' || q.renovation_type === filterReno) &&
    (filterStore === 'all' || String(q.store_number || '') === filterStore)
  ), [kpiSoldQuotes, soldScope, filterRep, filterReno, filterStore]);

  // Material orders carry no region of their own — they follow their job. A
  // region-scoped viewer therefore only sees the orders of quotes in their
  // regions (standalone POs, which belong to no job, stay out of their view).
  const regionQuoteIds = useMemo(() => {
    if (!access.restricted) return null;
    const ids = new Set();
    [...quotes, ...kpiSoldQuotes, ...allSoldQuotesUnfiltered].forEach(q => { if (q?.id) ids.add(q.id); });
    return ids;
  }, [access.restricted, quotes, kpiSoldQuotes, allSoldQuotesUnfiltered]);

  // A store filter narrows purchase orders to the jobs booked at that store, so
  // the Purchasing report reads the same slice as every other report.
  const visibleMaterialOrders = useMemo(() => {
    let orders = allMaterialOrders;
    if (regionQuoteIds) orders = orders.filter(po => po.quote_id && regionQuoteIds.has(po.quote_id));
    if (filterStore !== 'all') {
      const storeQuoteIds = new Set([...quotes, ...kpiSoldQuotes].map(q => q.id));
      orders = orders.filter(po => po.quote_id && storeQuoteIds.has(po.quote_id));
    }
    return orders;
  }, [allMaterialOrders, regionQuoteIds, filterStore, quotes, kpiSoldQuotes]);

  const kpis = useMemo(() => {
    const totalRevenue = soldQuotes.reduce((sum, q) => sum + (q.subtotal || q.total || 0), 0);
    const totalCommission = soldQuotes.reduce((sum, q) => sum + (q.commission_amount || 0), 0);
    const commissionAfter3rdPayment = soldQuotes.reduce((sum, q) => {
      const report = reportMap[q.id];
      if (report?.payment_3_verified) return sum + (q.commission_amount || 0);
      return sum;
    }, 0);

    const profitData = soldQuotes.map(q => {
      const sc = scopeCostMap[q.id] || {};
      const labour = sc.Labour || 0;
      const plumbing = sc.Plumbing || 0;
      const electrical = sc.Electrical || 0;
      const hvac = sc.HVAC || 0;
      const material = (finishedMaterialCostMap[q.id] || 0) + (approvedRoughCostMap[q.id] || 0);
      const totalCosts = labour + plumbing + electrical + hvac + material;
      const hdFee = (q.subtotal || 0) * 0.12;
      const additionalHdFee = (q.subtotal || 0) * 0.0125;
      return (q.subtotal || 0) - totalCosts - hdFee - additionalHdFee;
    });

    const totalProfit = profitData.reduce((sum, p) => sum + p, 0);
    const avgProfitPct = soldQuotes.length > 0 && totalRevenue > 0
      ? ((totalProfit / totalRevenue) * 100).toFixed(1)
      : '0.0';

    const sentCount = regionFilteredQuotes.filter(q => q.status === 'Sent' || q.status === 'Sold' || q.status === 'Sold Paid in Full').length;
    return { totalRevenue, totalCommission, commissionAfter3rdPayment, totalProfit, avgProfitPct, soldCount: soldQuotes.length, sentCount };
  }, [soldQuotes, scopeCostMap, regionFilteredQuotes, approvedRoughCostMap, finishedMaterialCostMap]);

  const statusBreakdown = useMemo(() => {
    const counts = {};
    regionFilteredQuotes.forEach(q => { counts[q.status] = (counts[q.status] || 0) + 1; });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [regionFilteredQuotes]);

  const repPerformance = useMemo(() => {
    const map = {};
    soldQuotes.forEach(q => {
      const key = q.sales_rep_email || q.sales_rep_name || 'Unknown';
      const label = q.sales_rep_name || q.sales_rep_email || 'Unknown';
      if (!map[key]) map[key] = { rep: label, email: key, revenue: 0, commission: 0, count: 0 };
      map[key].revenue += q.subtotal || q.total || 0;
      map[key].commission += q.commission_amount || 0;
      map[key].count += 1;
    });
    return Object.values(map).sort((a, b) => b.revenue - a.revenue).slice(0, 10);
  }, [soldQuotes]);

  const renoBreakdown = useMemo(() => {
    const map = {};
    soldQuotes.forEach(q => {
      const type = q.renovation_type || 'Other';
      if (!map[type]) map[type] = { type, revenue: 0, count: 0 };
      map[type].revenue += q.subtotal || q.total || 0;
      map[type].count += 1;
    });
    return Object.values(map).sort((a, b) => b.revenue - a.revenue);
  }, [soldQuotes]);

  const addOnTotalMap = useMemo(() => {
    const map = {};
    quotes.forEach(q => {
      if (q.parent_quote_id) {
        map[q.parent_quote_id] = (map[q.parent_quote_id] || 0) + (q.total || 0);
      }
    });
    return map;
  }, [quotes]);

  const buildRow = useMemo(() => (q) => {
    const poStore = poStoreMap[q.id] || {};
    const sc = scopeCostMap[q.id] || {};
    let labour = sc.Labour || 0;
    let plumbing = sc.Plumbing || 0;
    let electrical = sc.Electrical || 0;
    let hvac = sc.HVAC || 0;
    
    // Apply 10% condo charge to each trade if enabled (matching ScopePanel logic)
    if (q.condo_charge_enabled) {
      labour *= 1.10;
      plumbing *= 1.10;
      electrical *= 1.10;
      hvac *= 1.10;
    }
    
    const scopeTotal = sc.total || (labour + plumbing + electrical + hvac);
    const finishedMaterialCost = finishedMaterialCostMap[q.id] || 0;
    const roughMaterial = approvedRoughCostMap[q.id] || 0;
    const material = finishedMaterialCost + roughMaterial;
    const materialsMarkup = q.materials_markup_pct || 55;
    const materialCostPreMarkup = finishedMaterialCost;
    const totalCosts = scopeTotal + material;
    const hdFee = (q.subtotal || 0) * 0.12;
    const additionalHdFee = (q.subtotal || 0) * 0.0125;
    const profit = (q.subtotal || 0) - totalCosts - hdFee - additionalHdFee;
    const profitPct = (q.subtotal || 0) > 0 ? ((profit / (q.subtotal || 0)) * 100).toFixed(1) : '0.0';
    const addOnTotal = addOnTotalMap[q.id] || 0;
    return { ...q, labour, plumbing, electrical, hvac, scopeTotal, material, rough_material_cost: roughMaterial, materialCostPreMarkup, materialsMarkup, totalCosts, hdFee, additionalHdFee, profit, profitPct, addOnTotal, po_store_number: poStore.po_store_number || '', po_store_name: poStore.po_store_name || '' };
  }, [scopeCostMap, poStoreMap, approvedRoughCostMap, finishedMaterialCostMap]);

  const combinedRows = useMemo(() => soldQuotes.map(buildRow), [soldQuotes, buildRow]);
  // The detail table lists sold jobs, so it is built from the same canonical list as the
  // KPI cards: a KPI of N and a table of N rows can never disagree.
  const allCombinedRows = combinedRows;

  const { data: allUsers = [] } = useQuery({
    queryKey: ['reporting-users'],
    queryFn: () => base44.entities.User.list(),
    enabled: user?.role === 'admin' || user?.role === 'finance',
  });

  const allReps = useMemo(() => {
    return allUsers
      .filter(u => u.role === 'user' || u.role === 'sales_manager')
      .filter(u => u.full_name)
      .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));
  }, [allUsers]);
  const allRenoTypes = useMemo(() => [...new Set([...regionFilteredQuotes, ...soldQuotes].map(q => q.renovation_type).filter(Boolean))].sort(), [regionFilteredQuotes, soldQuotes]);
  const allStatuses = ['Sold', 'Sold Paid in Full'];

  const consultantOptions = useMemo(() => [
    { value: 'all', label: 'All Consultants' },
    ...allReps.map(r => ({ value: r.email, label: formatPersonName(r.full_name) })),
  ], [allReps]);

  const renoOptions = useMemo(() => [
    { value: 'all', label: 'All Renovation Types' },
    ...allRenoTypes.map(t => ({ value: t, label: t })),
  ], [allRenoTypes]);

  useEffect(() => {
    setShowAllRows(false);
    setClickedFilter(null);
    setSearchName('');
  }, [filterStatus, filterRep, filterReno, filterLeadType, filterStore, dateRange, startDate, endDate, activeTab]);

  const filteredRows = useMemo(() => {
    return allCombinedRows.filter(row => {
      if (row.status !== 'Sold' && row.status !== 'Sold Paid in Full') return false;
      if (filterStatus !== 'all' && row.status !== filterStatus) return false;
      if (filterRep !== 'all' && row.sales_rep_email !== filterRep) return false;
      if (filterReno !== 'all' && row.renovation_type !== filterReno) return false;
      if (searchName && row.customer_name && !row.customer_name.toLowerCase().includes(searchName.toLowerCase())) return false;
      if (clickedFilter) {
        if (clickedFilter.type === 'rep' && row.sales_rep_email !== clickedFilter.value) return false;
        if (clickedFilter.type === 'reno' && row.renovation_type !== clickedFilter.value) return false;
        if (clickedFilter.type === 'status' && row.status !== clickedFilter.value) return false;
      }
      return true;
    });
  }, [allCombinedRows, filterStatus, filterRep, filterReno, filterDateFrom, filterDateTo, searchName, clickedFilter]);

  const regionFilteredSoldQuotes = soldQuotes;

  const exportProjectSummaryCSV = async () => {
    if (!selectedProjectId) return;
    setExportingProject(true);

    const [services, materials] = await Promise.all([
      base44.entities.ServiceLineItem.filter({ quote_id: selectedProjectId }),
      base44.entities.MaterialLineItem.filter({ quote_id: selectedProjectId }),
    ]);

    const quote = quotes.find(q => q.id === selectedProjectId);

    const summaryRows = [
      ['Quote #', quote?.quote_number || ''],
      ['Customer', quote?.customer_name || ''],
      ['Sales Rep', quote?.sales_rep_name || ''],
      ['Renovation Type', quote?.renovation_type || ''],
      ['Status', quote?.status || ''],
      ['Quote Date', quote?.quote_date || ''],
      ['Total', quote?.total || 0],
    ];
    const serviceHeaders = ['Category', 'Service', 'Description', 'Qty', 'Unit Price', 'Total', 'Approval Status'];
    const serviceRows = services.map(s => [
      s.category || '', s.line_item_name || '', s.description || '',
      s.quantity || 1, s.unit_price || 0, s.total_price || 0,
      s.approval_status || 'N/A',
    ]);
    const materialHeaders = ['Material', 'SKU', 'Store', 'Source', 'ETA', 'Qty', 'Unit Price', 'Allowance', 'Total Allowance'];
    const materialRows = materials.map(m => [
      m.material || '', m.sku || '', m.store || '', m.source || 'N/A', m.eta || '',
      m.quantity || 1, m.unit_price || 0,
      m.material_allowance || 0, m.total_allowance || 0,
    ]);

    exportToExcel(`project-summary-${quote?.quote_number || selectedProjectId}-${formatDateISO(new Date())}`, [
      { name: 'Summary', rows: summaryRows },
      { name: 'Services', headers: serviceHeaders, rows: serviceRows },
      { name: 'Materials', headers: materialHeaders, rows: materialRows },
    ]);

    setExportingProject(false);
    setShowProjectExport(false);
    setSelectedProjectId('');
  };

  const exportFilteredExcel = () => {
    const headers = [
      'Quote #', 'Customer', 'Sales Rep', 'Sold Date', 'Total Cost (Pre-Tax)',
      'Lead Store Number', 'District', 'Add On-Contract', 'Credit', 'Total Project',
      'HD Fee (12%)', 'Additional HD Fee (1.25%)', 'HD %', 'Sales Rep Commission %',
      'Labour Cost', 'Plumbing Cost', 'Electrical Cost', 'HVAC Cost',
      'Disposal Fee', 'Final Profit', 'Profit Percentage', 'Material Cost',
      '1st Payment', 'Date Paid', '2nd Payment', 'Date Paid', '3rd Payment', 'Date Paid'
    ];
    const rows = filteredRows.map(r => {
      const report = reportMap[r.id] || {};
      const commissionPct = (r.subtotal || 0) > 0 ? ((r.commission_amount || 0) / r.subtotal * 100).toFixed(2) : '0.00';
      const isAddOn = !!r.parent_quote_id;
      const soldDate = kpiSoldDate(r);
      return [
        r.quote_number, r.customer_name, r.sales_rep_name || '', soldDate ? formatDateISO(soldDate) : '',
        (r.subtotal || 0),
        r.store_number || '', r.district || '',
        isAddOn ? 'Yes' : 'No',
        '',
        (r.total || 0),
        r.hdFee, r.additionalHdFee, '12%', `${commissionPct}%`,
        r.labour, r.plumbing, r.electrical, r.hvac,
        reportMap[r.id]?.disposal_fee != null ? reportMap[r.id].disposal_fee : 350,
        r.profit, `${r.profitPct}%`, r.material,
        (report.payment_1_amount || 0), report.payment_1_date || '',
        (report.payment_2_amount || 0), report.payment_2_date || '',
        (report.payment_3_amount || 0), report.payment_3_date || '',
      ];
    });
    exportToExcel(`quotes-export-${formatDateISO(new Date())}`, [{ name: 'Quotes', headers, rows }]);
  };

  if (!isAuthorized) {
    if (access.noManagedRegions) {
      return (
        <div className="flex flex-col items-center justify-center py-32 gap-4">
          <AlertTriangle className="w-12 h-12 text-muted-foreground" />
          <h2 className="text-lg font-semibold">No managed regions assigned</h2>
          <p className="text-muted-foreground text-sm text-center max-w-md">
            Reporting only shows the regions assigned to you. Ask an admin to add your managed regions in Users.
          </p>
        </div>
      );
    }
    return (
      <div className="flex flex-col items-center justify-center py-32 gap-4">
        <AlertTriangle className="w-12 h-12 text-muted-foreground" />
        <h2 className="text-lg font-semibold">Admin Access Required</h2>
        <p className="text-muted-foreground text-sm">This page is only accessible to admin users.</p>
      </div>
    );
  }

  if (loadingQuotes || loadingReports || loadingServices || loadingScopeLines) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  // Existing detail reports, keyed by tab. The overview cards expand these
  // inline, and each tab renders the very same block — one source, no drift.
  const reportDetails = {
    sales: <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <ReportingKPICard title="Total Revenue (Sold)" value={formatCurrency(kpis.totalRevenue)} icon={DollarSign} color="text-emerald-600" />
        <ReportingKPICard title="Total Profit" value={formatCurrency(kpis.totalProfit)} icon={TrendingUp} color="text-blue-600" sub={`${kpis.avgProfitPct}% avg margin`} />
        <ReportingKPICard title="Commission Paid" value={formatCurrency(kpis.totalCommission)} icon={Users} color="text-purple-600" />
        <ReportingKPICard title="Commission (3rd Pmt Verified)" value={formatCurrency(kpis.commissionAfter3rdPayment)} icon={CheckCircle2} color="text-emerald-600" sub="When payment 3 verified" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold">Profit Margin Trend (6 Months)</h3>
          </div>
          <ProfitMarginTrendChart soldQuotes={soldQuotes} buildRow={buildRow} />
        </Card>

        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold">Quotes by Status</h3>
            {clickedFilter?.type === 'status' && <button onClick={() => setClickedFilter(null)} className="text-xs text-primary hover:underline">Clear filter</button>}
          </div>
          <ResponsiveContainer width="100%" height={240}>
            <PieChart>
              <Pie
                data={statusBreakdown}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                outerRadius={80}
                label={({ name, value }) => `${name}: ${value}`}
                onClick={(data) => setClickedFilter({ type: 'status', value: data.name })}
              >
                {statusBreakdown.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={STATUS_COLORS[entry.name] || '#94a3b8'} style={{ cursor: 'pointer' }} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </Card>

        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold">Revenue by Sales Rep</h3>
            {clickedFilter?.type === 'rep' && <button onClick={() => setClickedFilter(null)} className="text-xs text-primary hover:underline">Clear filter</button>}
          </div>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={repPerformance} layout="vertical" margin={{ left: 8, right: 16 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis type="number" tickFormatter={v => `$${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
              <YAxis type="category" dataKey="rep" tick={{ fontSize: 11 }} width={90} />
              <Tooltip formatter={v => formatCurrency(v)} />
              <Bar dataKey="revenue" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} onClick={(data) => setClickedFilter({ type: 'rep', value: data.email })} style={{ cursor: 'pointer' }} />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold">Revenue by Renovation Type</h3>
            {clickedFilter?.type === 'reno' && <button onClick={() => setClickedFilter(null)} className="text-xs text-primary hover:underline">Clear filter</button>}
          </div>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={renoBreakdown} margin={{ left: 8, right: 16, bottom: 40 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="type" tick={{ fontSize: 10 }} angle={-25} textAnchor="end" />
              <YAxis tickFormatter={v => `$${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
              <Tooltip formatter={v => formatCurrency(v)} />
              <Bar dataKey="revenue" fill="hsl(var(--secondary))" radius={[4, 4, 0, 0]} onClick={(data) => setClickedFilter({ type: 'reno', value: data.type })} style={{ cursor: 'pointer' }} />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <CostBreakdownCard soldQuotes={soldQuotes} allServiceLines={allServiceLines} combinedRows={combinedRows} />
      </div>

      <RegionalRevenueChart regions={access.restricted ? access.managedRegions : null} storeNumber={filterStore} />

      <Card className="p-6">
        <div className="flex flex-col sm:flex-row sm:items-end gap-3 mb-5">
          <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Status</label>
              <Select value={filterStatus} onValueChange={setFilterStatus}>
                <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  {allStatuses.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Input
              type="text"
              placeholder="Search customer name..."
              value={searchName}
              onChange={e => setSearchName(e.target.value)}
              className="h-9 text-sm w-48"
            />
            {searchName && (
              <Button variant="ghost" size="sm" onClick={() => setSearchName('')} className="h-9">
                Clear
              </Button>
            )}
          </div>
          <ExcelExportButton onClick={exportFilteredExcel} count={filteredRows.length} label="Export Excel" className="h-9" />
        </div>
        <h3 className="text-sm font-semibold mb-4">Filtered Quotes — Detailed Profitability</h3>
        <ReportingTable rows={showAllRows ? filteredRows : filteredRows.slice(0, 15)} reportMap={reportMap} onMarkPaidInFull={handleMarkPaidInFull} canMarkPaidInFull={canMarkPaidInFull} onOpenScope={setScopeRow} />
        {filteredRows.length > 15 && (
          <div className="mt-4 flex justify-center">
            <Button variant="outline" size="sm" onClick={() => setShowAllRows(v => !v)}>
              {showAllRows ? 'Show Less' : `Show All ${filteredRows.length} Rows`}
            </Button>
          </div>
        )}
      </Card>
    </>,
    finance: (
      <>
        <MaterialCostBalanceWidget quotes={soldQuotes} groupedMaterials={groupedMaterials} />
        <FinancePanel soldQuotes={soldQuotes} reportMap={reportMap} combinedRows={combinedRows} allServiceLines={allServiceLines} />
      </>
    ),
    commissions: <CommissionsPanel soldQuotes={soldQuotes} reportMap={reportMap} deductions={commissionDeductions} />,
    leads: <LeadsReportingPanel filterRegion={filterRegion} filterDateFrom={filterDateFrom} filterDateTo={filterDateTo} filterLeadType={filterLeadType} filterStore={filterStore} allowedRegions={access.restricted ? access.managedRegions : null} />,
    history: <HistoricalVsCurrentPanel filterDateFrom={filterDateFrom} filterDateTo={filterDateTo} filterRegion={filterRegion} allowedRegions={access.restricted ? access.managedRegions : null} canImport={user?.role === 'admin' || user?.role === 'data_admin'} />,
    disposal: <DisposalFeeReport soldQuotes={soldQuotes} reportMap={reportMap} />,
    scheduling: <SchedulingPerformancePanel soldQuotes={soldQuotes} allUsers={allUsers} filterDateFrom={filterDateFrom} filterDateTo={filterDateTo} />,
    purchasing: <PurchasingPerformancePanel materialOrders={visibleMaterialOrders} allUsers={allUsers} filterDateFrom={filterDateFrom} filterDateTo={filterDateTo} />,
    'erp-pos': <ErpPosAnalyticsPanel soldQuotes={soldQuotes} reportMap={reportMap} />,
  };

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Reporting Dashboard</h1>
            <p className="text-sm text-muted-foreground mt-1">Sales performance and profitability overview</p>
            {access.restricted && access.managedRegions.length > 0 && (
              <p className="text-xs text-muted-foreground mt-1">
                Limited to your managed regions: {access.managedRegions.join(', ')}
              </p>
            )}
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <Button variant="outline" onClick={() => setShowProjectExport(true)} className="gap-2 h-8 text-sm">
              <FolderDown className="w-4 h-4" /> Project Summary Export
            </Button>
            <div className="flex items-center gap-2">
              <label className="text-xs text-muted-foreground whitespace-nowrap">Region</label>
              <Select value={filterRegion} onValueChange={setFilterRegion}>
                <SelectTrigger className="h-8 text-sm w-44"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Regions</SelectItem>
                  {allRegions.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-wrap gap-1 bg-muted rounded-lg p-1 w-fit max-w-full">
              <button onClick={() => setActiveTab('overview')} className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${activeTab === 'overview' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>Overview</button>
              <button onClick={() => setActiveTab('sales')} className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${activeTab === 'sales' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>Sales</button>
              <button onClick={() => setActiveTab('finance')} className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${activeTab === 'finance' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>Finance</button>
              <button onClick={() => setActiveTab('commissions')} className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${activeTab === 'commissions' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>Commissions</button>
              <button onClick={() => setActiveTab('leads')} className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${activeTab === 'leads' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>Leads</button>
              <button onClick={() => setActiveTab('history')} className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${activeTab === 'history' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>Historical vs Current</button>
              <button onClick={() => setActiveTab('disposal')} className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${activeTab === 'disposal' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>Waste Mgmt</button>
              <button onClick={() => setActiveTab('scheduling')} className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${activeTab === 'scheduling' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>Scheduling</button>
              <button onClick={() => setActiveTab('purchasing')} className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${activeTab === 'purchasing' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>Purchasing</button>
              <button onClick={() => setActiveTab('erp-pos')} className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${activeTab === 'erp-pos' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>ERP &amp; POS Analytics</button>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex items-center gap-2">
            <label className="text-xs text-muted-foreground whitespace-nowrap">Store</label>
            <StoreCombobox value={filterStore} onValueChange={setFilterStore} />
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs text-muted-foreground whitespace-nowrap">Consultant</label>
            <Combobox
              options={consultantOptions}
              value={filterRep}
              onValueChange={setFilterRep}
              placeholder="All consultants"
              searchPlaceholder="Search consultants..."
              className="h-8 text-sm w-52"
            />
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs text-muted-foreground whitespace-nowrap">Renovation Type</label>
            <Combobox
              options={renoOptions}
              value={filterReno}
              onValueChange={setFilterReno}
              placeholder="All renovation types"
              searchPlaceholder="Search renovation types..."
              className="h-8 text-sm w-52"
            />
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs text-muted-foreground whitespace-nowrap">Lead Type</label>
            <Combobox
              options={LEAD_TYPE_OPTIONS}
              value={filterLeadType}
              onValueChange={setFilterLeadType}
              placeholder="All lead types"
              searchPlaceholder="Search lead types..."
              className="h-8 text-sm w-48"
            />
          </div>
        </div>
        <div className="bg-muted/40 border rounded-xl px-3 py-2">
          <DateRangeFilter
            dateRange={dateRange}
            setDateRange={setDateRange}
            startDate={startDate}
            setStartDate={setStartDate}
            endDate={endDate}
            setEndDate={setEndDate}
          />
        </div>
      </div>

      {activeTab === 'overview' && (
        <ReportsOverview
          filterDateFrom={filterDateFrom}
          filterDateTo={filterDateTo}
          filterRegion={filterRegion}
          filterRep={filterRep}
          filterReno={filterReno}
          filterLeadType={filterLeadType}
          filterStore={filterStore}
          onOpenTab={setActiveTab}
          renderDetails={(tab) => reportDetails[tab]}
          restricted={access.restricted}
          soldQuotes={soldQuotes}
          reportMap={reportMap}
        />
      )}

      {activeTab === 'finance' && reportDetails.finance}
      {activeTab === 'commissions' && reportDetails.commissions}
      {activeTab === 'leads' && reportDetails.leads}
      {activeTab === 'history' && reportDetails.history}
      {activeTab === 'disposal' && reportDetails.disposal}
      {activeTab === 'scheduling' && reportDetails.scheduling}
      {activeTab === 'purchasing' && reportDetails.purchasing}
      {activeTab === 'erp-pos' && reportDetails['erp-pos']}

      {activeTab === 'sales' && reportDetails.sales}

      <TradeScopeDocsDialog
        open={!!scopeRow}
        onOpenChange={(v) => { if (!v) setScopeRow(null); }}
        row={scopeRow}
        docs={scopeRow ? scopeDocsByQuote[scopeRow.id] : null}
      />

      <Dialog open={showProjectExport} onOpenChange={setShowProjectExport}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FolderDown className="w-5 h-5 text-primary" /> Export Project Summary
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Select a project to export a full CSV summary of its services and materials.</p>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Project / Quote</label>
              <Select value={selectedProjectId} onValueChange={setSelectedProjectId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a quote..." />
                </SelectTrigger>
                <SelectContent>
                  {quotes.map(q => (
                    <SelectItem key={q.id} value={q.id}>
                      {q.quote_number} — {q.customer_name} ({q.renovation_type})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowProjectExport(false)}>Cancel</Button>
            <Button onClick={exportProjectSummaryCSV} disabled={!selectedProjectId || exportingProject} className="gap-2">
              <Download className="w-4 h-4" />
              {exportingProject ? 'Exporting...' : 'Export Excel'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}