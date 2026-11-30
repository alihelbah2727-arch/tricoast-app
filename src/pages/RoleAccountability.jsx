import React, { useMemo, useState, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { AlertTriangle, Users, PhoneCall, Package, HardHat, DollarSign, ShieldCheck, Download } from 'lucide-react';
import RoleSection from '@/components/role-accountability/RoleSection';
import SchedulerBreakdown from '@/components/role-accountability/SchedulerBreakdown';
import MetricDrilldown from '@/components/role-accountability/MetricDrilldown';
import PersonBreakdown from '@/components/role-accountability/PersonBreakdown';
import { Button } from '@/components/ui/button';
import DateRangeFilter, { getDateBounds } from '@/components/shared/DateRangeFilter';
import { exportToExcel } from '@/lib/exportExcel';
import { useAllUsers } from '@/lib/useAllUsers';
import { getActiveSoldQuotes, buildDistrictByStore, groupJobsBySchedulerDistrict } from '@/lib/schedulerDistrictOwnership';
import KpiScopeBar from '@/components/kpi/KpiScopeBar';
import { useKpiSoldQuotes } from '@/lib/useKpiQuotes';
import { scopeQuotes } from '@/lib/kpiDefinitions';
import { formatPersonName } from '@/lib/displayName';

const AUTHORIZED_ROLES = ['admin', 'sales_manager', 'data_admin', 'finance', 'contract_admin'];

const ACTIVE_QUOTE_STATUSES = ['New', 'Pending', 'Sent'];

function daysAgo(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return null;
  return Math.floor((Date.now() - d.getTime()) / 86400000);
}

function deriveHealth(metrics) {
  const bad = metrics.filter(m => m.tone === 'bad' && Number(m.value) > 0);
  const warn = metrics.filter(m => m.tone === 'warn' && Number(m.value) > 0);
  if (bad.length > 0) return { health: 'behind', label: 'Behind', flags: [...bad, ...warn] };
  if (warn.length > 0) return { health: 'attention', label: 'Needs attention', flags: warn };
  return { health: 'on-track', label: 'On track', flags: [] };
}

export default function RoleAccountability() {
  const { user } = useAuth();
  const isAuthorized = AUTHORIZED_ROLES.includes(user?.role);
  const [drilldown, setDrilldown] = useState(null);
  const [dateRange, setDateRange] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const openDrilldown = (title, type, records) => setDrilldown({ title, type, records });
  const closeDrilldown = () => setDrilldown(null);

  const { data: allUsers = [], isLoading } = useQuery({
    queryKey: ['role-accountability-users'],
    queryFn: () => base44.entities.User.list(),
    enabled: isAuthorized,
    staleTime: 120000,
  });

  // Sold jobs — the shared canonical dataset. This view used to read
  // status-only (archived and soft-deleted quotes included) and date the period
  // from sold_date || updated_date, so its "Jobs Sold" disagreed with every
  // other dashboard.
  const { soldQuotes: soldQuotesRaw = [] } = useKpiSoldQuotes({ enabled: isAuthorized });

  const { data: activeQuotesRaw = [] } = useQuery({
    queryKey: ['role-accountability-active'],
    queryFn: () => base44.entities.Quote.filter({ status: { $in: ACTIVE_QUOTE_STATUSES } }, '-quote_date', 1000),
    enabled: isAuthorized,
    staleTime: 120000,
  });

  const { data: materialOrdersRaw = [] } = useQuery({
    queryKey: ['role-accountability-pos'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 2000),
    enabled: isAuthorized,
    staleTime: 120000,
  });

  const { data: pendingMaterialRequestsRaw = [] } = useQuery({
    queryKey: ['role-accountability-material-requests'],
    queryFn: () => base44.entities.MaterialRequest.filter({ status: 'pending' }, '-created_date', 500),
    enabled: isAuthorized,
    staleTime: 120000,
  });

  const { data: pendingCustomLinesRaw = [] } = useQuery({
    queryKey: ['role-accountability-custom-lines'],
    queryFn: () => base44.entities.ServiceLineItem.filter({ approval_status: 'Pending' }, '-created_date', 500),
    enabled: isAuthorized,
    staleTime: 120000,
  });

  const { data: openEscalationsRaw = [] } = useQuery({
    queryKey: ['role-accountability-escalations'],
    queryFn: () => base44.entities.Escalation.filter({ status: { $in: ['Open', 'In Progress'] } }, '-date_raised', 500),
    enabled: isAuthorized,
    staleTime: 120000,
  });

  const { data: quoteReports = [] } = useQuery({
    queryKey: ['role-accountability-reports'],
    queryFn: () => base44.entities.QuoteReport.list('-updated_date', 2000),
    enabled: isAuthorized,
    staleTime: 120000,
  });

  // Scheduler ownership is district-based: needs every user's assigned_districts
  // (service-role helper, so it works for every authorized role) and the store → district map.
  const { data: directoryUsers = [] } = useAllUsers(null, { enabled: isAuthorized });
  const { data: storeCatalog = [] } = useQuery({
    queryKey: ['role-accountability-store-districts'],
    queryFn: () => base44.entities.StoreCatalog.list(null, 1000),
    enabled: isAuthorized,
    staleTime: 300000,
  });

  const { data: roughListsRaw = [] } = useQuery({
    queryKey: ['role-accountability-rough-lists'],
    queryFn: () => base44.entities.RoughMaterialList.list('-created_date', 1000),
    enabled: isAuthorized,
    staleTime: 120000,
  });

  // --- name resolution + role counts ---
  const nameByEmail = useMemo(() => {
    const map = {};
    allUsers.forEach(u => { if (u.email) map[u.email.toLowerCase()] = formatPersonName(u.full_name) || u.email; });
    return map;
  }, [allUsers]);

  const countRole = (role) => allUsers.filter(u => u.role === role).length;

  // --- dedupe quote reports by quote_id (latest updated_date wins) ---
  const reportMap = useMemo(() => {
    const map = {};
    quoteReports.forEach(r => {
      const ex = map[r.quote_id];
      if (!ex || new Date(r.updated_date || 0) > new Date(ex.updated_date || 0)) map[r.quote_id] = r;
    });
    return map;
  }, [quoteReports]);

  const idToEmail = useMemo(() => {
    const map = {};
    allUsers.forEach(u => { if (u.id) map[u.id] = u.email; });
    return map;
  }, [allUsers]);

  const bounds = useMemo(
    () => getDateBounds(dateRange, startDate, endDate),
    [dateRange, startDate, endDate]
  );
  const inRange = useCallback((dateStr) => {
    if (!dateStr) return false;
    const d = new Date(typeof dateStr === 'string' && dateStr.includes('T') ? dateStr : dateStr + 'T00:00:00');
    if (isNaN(d.getTime())) return false;
    return d >= bounds.start && d <= bounds.end;
  }, [bounds]);

  // Period-scoped record sets. Default range ("all") keeps every record, so the
  // initial view matches the prior all-time behavior; picking a preset narrows it.
  const soldQuotes = useMemo(
    () => scopeQuotes(soldQuotesRaw, { start: bounds.start, end: bounds.end }),
    [soldQuotesRaw, bounds]
  );
  const activeQuotes = useMemo(() => activeQuotesRaw.filter(q => inRange(q.quote_date || q.created_date)), [activeQuotesRaw, inRange]);
  const materialOrders = useMemo(() => materialOrdersRaw.filter(po => inRange(po.order_date || po.created_date)), [materialOrdersRaw, inRange]);
  const pendingMaterialRequests = useMemo(() => pendingMaterialRequestsRaw.filter(mr => inRange(mr.created_date)), [pendingMaterialRequestsRaw, inRange]);
  const pendingCustomLines = useMemo(() => pendingCustomLinesRaw.filter(c => inRange(c.created_date)), [pendingCustomLinesRaw, inRange]);
  const openEscalations = useMemo(() => openEscalationsRaw.filter(e => inRange(e.date_raised || e.created_date)), [openEscalationsRaw, inRange]);
  const roughLists = useMemo(() => roughListsRaw.filter(l => inRange(l.created_date)), [roughListsRaw, inRange]);

  const quoteById = useMemo(() => {
    const map = {};
    [...soldQuotesRaw, ...activeQuotes].forEach(q => { if (q.id) map[q.id] = q; });
    return map;
  }, [soldQuotesRaw, activeQuotes]);

  const today = new Date().toISOString().slice(0, 10);

  // --- Sales Rep metrics ---
  const salesMetrics = useMemo(() => {
    const assignedActiveArr = activeQuotes.filter(q => q.sales_rep_email);
    const pendingApprovalsArr = activeQuotes.filter(q => q.approval_status === 'pending_approval');
    const staleSentArr = activeQuotes.filter(q => {
      if (q.status !== 'Sent') return false;
      const d = daysAgo(q.quote_date);
      return d !== null && d > 30;
    });
    const metrics = [
      { key: 'sold', label: 'Jobs Sold', value: soldQuotes.length, tone: 'good', type: 'quote', drilldown: soldQuotes },
      { key: 'active', label: 'Active Quotes', value: assignedActiveArr.length, tone: 'neutral', sub: 'New / Pending / Sent', type: 'quote', drilldown: assignedActiveArr },
      { key: 'approvals', label: 'Awaiting Approval', value: pendingApprovalsArr.length, tone: pendingApprovalsArr.length > 0 ? 'warn' : 'neutral', type: 'quote', drilldown: pendingApprovalsArr },
      { key: 'stale', label: 'Stale Sent (>30d)', value: staleSentArr.length, tone: staleSentArr.length > 0 ? 'bad' : 'neutral', type: 'quote', drilldown: staleSentArr },
    ];
    return { metrics, ...deriveHealth(metrics) };
  }, [activeQuotes, soldQuotes]);

  // --- Scheduling: active sold jobs (not archived / deactivated) owned by district ---
  const activeSoldQuotes = useMemo(() => getActiveSoldQuotes(soldQuotesRaw, quoteReports), [soldQuotesRaw, quoteReports]);
  const schedulerOwnership = useMemo(
    () => groupJobsBySchedulerDistrict(activeSoldQuotes, directoryUsers, buildDistrictByStore(storeCatalog)),
    [activeSoldQuotes, directoryUsers, storeCatalog]
  );

  // --- Scheduling metrics ---
  const schedulingMetrics = useMemo(() => {
    const notCalledArr = activeSoldQuotes.filter(q => !q.called_customer);
    const noTentativeArr = activeSoldQuotes.filter(q => !q.called_tentative_start);
    const noConfirmedArr = activeSoldQuotes.filter(q => !q.called_confirmed_start);
    const needAcceptanceArr = activeSoldQuotes.filter(q => {
      if (!q.job_start_date) return false;
      const days = daysAgo(q.job_start_date);
      return !q.contractor_acceptance_verified && days !== null && days <= 14 && days > -60;
    });
    const scopeChangesArr = activeSoldQuotes.filter(q => q.scope_change_for_scheduling);
    const unsentScopesArr = activeSoldQuotes.filter(q => {
      const assigned = Object.keys(q.trade_contractors || {}).length;
      const sent = (q.scope_sent_trades || []).length;
      return assigned > 0 && sent < assigned;
    });
    const metrics = [
      { key: 'notCalled', label: 'Customers Not Called', value: notCalledArr.length, tone: notCalledArr.length > 0 ? 'bad' : 'good', type: 'quote', drilldown: notCalledArr },
      { key: 'noTentative', label: 'No Tentative Start', value: noTentativeArr.length, tone: noTentativeArr.length > 0 ? 'warn' : 'good', type: 'quote', drilldown: noTentativeArr },
      { key: 'noConfirmed', label: 'No Confirmed Start', value: noConfirmedArr.length, tone: noConfirmedArr.length > 0 ? 'warn' : 'good', type: 'quote', drilldown: noConfirmedArr },
      { key: 'acceptance', label: 'Acceptance Unverified', value: needAcceptanceArr.length, tone: needAcceptanceArr.length > 0 ? 'bad' : 'good', sub: 'Within 2 weeks of start', type: 'quote', drilldown: needAcceptanceArr },
      { key: 'scopeChanges', label: 'Scope Change Flags', value: scopeChangesArr.length, tone: scopeChangesArr.length > 0 ? 'warn' : 'good', type: 'quote', drilldown: scopeChangesArr },
      { key: 'unsentScopes', label: 'Unsent Trade Scopes', value: unsentScopesArr.length, tone: unsentScopesArr.length > 0 ? 'bad' : 'good', type: 'quote', drilldown: unsentScopesArr },
    ];
    return { metrics, ...deriveHealth(metrics) };
  }, [activeSoldQuotes]);

  // --- Purchasing metrics ---
  const purchasingMetrics = useMemo(() => {
    const pendingArr = materialOrders.filter(po => po.po_status === 'Pending');
    const approvalArr = materialOrders.filter(po => po.approval_status === 'pending_approval');
    const overdueArr = materialOrders.filter(po => po.delivery_date && po.po_status !== 'Received' && po.delivery_date < today);
    const creditArr = materialOrders.filter(po => po.credit_claim_status && ['Pending', 'In Review'].includes(po.credit_claim_status));
    const metrics = [
      { key: 'pending', label: 'POs Pending', value: pendingArr.length, tone: pendingArr.length > 0 ? 'warn' : 'good', type: 'po', drilldown: pendingArr },
      { key: 'approval', label: 'Awaiting Approval', value: approvalArr.length, tone: approvalArr.length > 0 ? 'bad' : 'good', type: 'po', drilldown: approvalArr },
      { key: 'overdue', label: 'Overdue Deliveries', value: overdueArr.length, tone: overdueArr.length > 0 ? 'bad' : 'good', type: 'po', drilldown: overdueArr },
      { key: 'mr', label: 'Material Requests Open', value: pendingMaterialRequests.length, tone: pendingMaterialRequests.length > 0 ? 'warn' : 'good', type: 'materialRequest', drilldown: pendingMaterialRequests },
      { key: 'credit', label: 'Credit Claims Open', value: creditArr.length, tone: creditArr.length > 0 ? 'warn' : 'good', type: 'po', drilldown: creditArr },
    ];
    return { metrics, ...deriveHealth(metrics) };
  }, [materialOrders, pendingMaterialRequests, today]);

  // --- Project Manager metrics ---
  const pmMetrics = useMemo(() => {
    const assignedArr = soldQuotes.filter(q => q.project_manager_email);
    const noStartArr = soldQuotes.filter(q => !q.job_start_date);
    const roughPendingArr = roughLists.filter(l => l.status && l.status !== 'approved');
    const metrics = [
      { key: 'assigned', label: 'Jobs Assigned', value: assignedArr.length, tone: 'good', type: 'quote', drilldown: assignedArr },
      { key: 'noStart', label: 'No Start Date', value: noStartArr.length, tone: noStartArr.length > 0 ? 'warn' : 'good', type: 'quote', drilldown: noStartArr },
      { key: 'mrSubmitted', label: 'Material Requests Open', value: pendingMaterialRequests.length, tone: pendingMaterialRequests.length > 0 ? 'warn' : 'good', type: 'materialRequest', drilldown: pendingMaterialRequests },
      { key: 'rough', label: 'Rough Lists Unapproved', value: roughPendingArr.length, tone: roughPendingArr.length > 0 ? 'warn' : 'good', type: 'roughList', drilldown: roughPendingArr },
    ];
    return { metrics, ...deriveHealth(metrics) };
  }, [soldQuotes, roughLists, pendingMaterialRequests]);

  // --- Finance metrics ---
  const financeMetrics = useMemo(() => {
    const pendingPaymentsReports = Object.values(reportMap).filter(r => {
      if ((r.payment_1_amount || 0) > 0 && !r.payment_1_verified) return true;
      if ((r.payment_2_amount || 0) > 0 && !r.payment_2_verified) return true;
      if ((r.payment_3_amount || 0) > 0 && !r.payment_3_verified) return true;
      return false;
    });
    const commissionsArr = soldQuotes.filter(q => !q.consultant_paid);
    const poApprovalsArr = materialOrders.filter(po => po.approval_status === 'pending_approval');
    const creditArr = materialOrders.filter(po => po.credit_claim_status && ['Pending', 'In Review'].includes(po.credit_claim_status));
    const metrics = [
      { key: 'payments', label: 'Payments Unverified', value: pendingPaymentsReports.length, tone: pendingPaymentsReports.length > 0 ? 'bad' : 'good', type: 'paymentReport', drilldown: pendingPaymentsReports },
      { key: 'commissions', label: 'Commissions Unpaid', value: commissionsArr.length, tone: commissionsArr.length > 0 ? 'warn' : 'good', type: 'quote', drilldown: commissionsArr },
      { key: 'poApproval', label: 'PO Approvals Pending', value: poApprovalsArr.length, tone: poApprovalsArr.length > 0 ? 'warn' : 'good', type: 'po', drilldown: poApprovalsArr },
      { key: 'credit', label: 'Credit Claims to Resolve', value: creditArr.length, tone: creditArr.length > 0 ? 'warn' : 'good', type: 'po', drilldown: creditArr },
    ];
    return { metrics, ...deriveHealth(metrics) };
  }, [reportMap, soldQuotes, materialOrders]);

  // --- Admin / Sales Manager metrics ---
  const adminMetrics = useMemo(() => {
    const quoteApprovalsArr = activeQuotes.filter(q => q.approval_status === 'pending_approval');
    const metrics = [
      { key: 'custom', label: 'Custom Line Approvals', value: pendingCustomLines.length, tone: pendingCustomLines.length > 0 ? 'bad' : 'good', type: 'customLine', drilldown: pendingCustomLines },
      { key: 'quoteApproval', label: 'Quote Approvals Pending', value: quoteApprovalsArr.length, tone: quoteApprovalsArr.length > 0 ? 'warn' : 'good', type: 'quote', drilldown: quoteApprovalsArr },
      { key: 'escalations', label: 'Open Escalations', value: openEscalations.length, tone: openEscalations.length > 0 ? 'warn' : 'good', type: 'escalation', drilldown: openEscalations },
    ];
    return { metrics, ...deriveHealth(metrics) };
  }, [pendingCustomLines, activeQuotes, openEscalations]);

  // --- Per-person breakdowns (Sales, Purchasing, PM) + scheduling export rows ---
  const salesPersonRows = useMemo(() => {
    const groups = {};
    const backlogSold = [], backlogActive = [];
    const ensure = (email) => {
      const key = (email || '').toLowerCase();
      if (!key) return null;
      if (!groups[key]) groups[key] = { name: nameByEmail[key] || email, sold: [], active: [] };
      return groups[key];
    };
    soldQuotes.forEach(q => { const g = ensure(q.sales_rep_email); if (g) g.sold.push(q); else backlogSold.push(q); });
    activeQuotes.forEach(q => { const g = ensure(q.sales_rep_email); if (g) g.active.push(q); else backlogActive.push(q); });
    const owners = Object.values(groups).map(g => {
      const approvals = g.active.filter(q => q.approval_status === 'pending_approval');
      const stale = g.active.filter(q => q.status === 'Sent' && daysAgo(q.quote_date) > 30);
      return { name: g.name, isBacklog: false, metrics: [
        { key: 'sold', label: 'Jobs Sold', value: g.sold.length, tone: 'good', type: 'quote', recs: g.sold },
        { key: 'active', label: 'Active Quotes', value: g.active.length, tone: 'neutral', type: 'quote', recs: g.active },
        { key: 'approvals', label: 'Awaiting Approval', value: approvals.length, tone: approvals.length > 0 ? 'warn' : 'good', type: 'quote', recs: approvals },
        { key: 'stale', label: 'Stale Sent', value: stale.length, tone: stale.length > 0 ? 'bad' : 'good', type: 'quote', recs: stale },
      ] };
    }).sort((a, b) => b.metrics[0].value - a.metrics[0].value);
    if (backlogSold.length || backlogActive.length) {
      owners.push({ name: 'Unassigned (no rep)', isBacklog: true, metrics: [
        { key: 'sold', label: 'Unassigned Sold', value: backlogSold.length, tone: backlogSold.length > 0 ? 'bad' : 'neutral', type: 'quote', recs: backlogSold },
        { key: 'active', label: 'Unassigned Active', value: backlogActive.length, tone: backlogActive.length > 0 ? 'warn' : 'neutral', type: 'quote', recs: backlogActive },
      ] });
    }
    return owners;
  }, [soldQuotes, activeQuotes, nameByEmail]);

  const purchasingPersonRows = useMemo(() => {
    const groups = {};
    const backlog = [];
    materialOrders.forEach(po => {
      const email = idToEmail[po.created_by_id];
      if (!email) { backlog.push(po); return; }
      const key = email.toLowerCase();
      if (!groups[key]) groups[key] = { name: nameByEmail[key] || email, pos: [] };
      groups[key].pos.push(po);
    });
    const owners = Object.values(groups).map(g => {
      const pos = g.pos;
      const pending = pos.filter(po => po.po_status === 'Pending');
      const approval = pos.filter(po => po.approval_status === 'pending_approval');
      const overdue = pos.filter(po => po.delivery_date && po.po_status !== 'Received' && po.delivery_date < today);
      const credit = pos.filter(po => po.credit_claim_status && ['Pending', 'In Review'].includes(po.credit_claim_status));
      return { name: g.name, isBacklog: false, metrics: [
        { key: 'created', label: 'POs Created', value: pos.length, tone: 'neutral', type: 'po', recs: pos },
        { key: 'pending', label: 'POs Pending', value: pending.length, tone: pending.length > 0 ? 'warn' : 'good', type: 'po', recs: pending },
        { key: 'approval', label: 'Awaiting Approval', value: approval.length, tone: approval.length > 0 ? 'bad' : 'good', type: 'po', recs: approval },
        { key: 'overdue', label: 'Overdue', value: overdue.length, tone: overdue.length > 0 ? 'bad' : 'good', type: 'po', recs: overdue },
        { key: 'credit', label: 'Credit Claims', value: credit.length, tone: credit.length > 0 ? 'warn' : 'good', type: 'po', recs: credit },
      ] };
    }).sort((a, b) => b.metrics[0].value - a.metrics[0].value);
    if (backlog.length) {
      owners.push({ name: 'Unassigned (no creator)', isBacklog: true, metrics: [
        { key: 'created', label: 'Unassigned POs', value: backlog.length, tone: backlog.length > 0 ? 'warn' : 'neutral', type: 'po', recs: backlog },
      ] });
    }
    return owners;
  }, [materialOrders, idToEmail, nameByEmail, today]);

  const pmPersonRows = useMemo(() => {
    const groups = {};
    const backlog = [];
    const ensure = (email) => {
      const key = (email || '').toLowerCase();
      if (!key) return null;
      if (!groups[key]) groups[key] = { key, name: nameByEmail[key] || email, jobs: [] };
      return groups[key];
    };
    soldQuotes.forEach(q => { const g = ensure(q.project_manager_email); if (g) g.jobs.push(q); else backlog.push(q); });
    const owners = Object.values(groups).map(g => {
      const noStart = g.jobs.filter(q => !q.job_start_date);
      const mrs = pendingMaterialRequests.filter(mr => (mr.requested_by_email || '').toLowerCase() === g.key);
      return { name: g.name, isBacklog: false, metrics: [
        { key: 'jobs', label: 'Jobs Owned', value: g.jobs.length, tone: 'neutral', type: 'quote', recs: g.jobs },
        { key: 'noStart', label: 'No Start Date', value: noStart.length, tone: noStart.length > 0 ? 'warn' : 'good', type: 'quote', recs: noStart },
        { key: 'mr', label: 'Material Requests', value: mrs.length, tone: mrs.length > 0 ? 'warn' : 'good', type: 'materialRequest', recs: mrs },
      ] };
    }).sort((a, b) => b.metrics[0].value - a.metrics[0].value);
    if (backlog.length) {
      owners.push({ name: 'Unassigned (no PM)', isBacklog: true, metrics: [
        { key: 'jobs', label: 'Unassigned Jobs', value: backlog.length, tone: backlog.length > 0 ? 'warn' : 'neutral', type: 'quote', recs: backlog },
      ] });
    }
    return owners;
  }, [soldQuotes, pendingMaterialRequests, nameByEmail]);

  // Scheduling per-person rows (owner = scheduler assigned to the job's district) —
  // used for the Excel export's Per Person sheet; the on-screen scheduling
  // breakdown is rendered by SchedulerBreakdown from the same ownership groups.
  const schedulingExportRows = useMemo(() => {
    const { groups, backlog } = schedulerOwnership;
    const owners = groups.map(g => {
      const jobs = g.jobs;
      return { name: g.name, metrics: [
        { label: 'Jobs Owned', value: jobs.length },
        { label: 'Tentative Pending', value: jobs.filter(q => !q.called_tentative_start).length },
        { label: 'Confirmed Pending', value: jobs.filter(q => !q.called_confirmed_start).length },
        { label: 'Acceptance Pending', value: jobs.filter(q => !q.contractor_acceptance_verified).length },
        { label: 'Unsent Scopes', value: jobs.filter(q => { const a = Object.keys(q.trade_contractors || {}).length; const s = (q.scope_sent_trades || []).length; return a > 0 && s < a; }).length },
      ] };
    });
    if (backlog.length) owners.push({ name: 'Unassigned', metrics: [{ label: 'Jobs With No Scheduler', value: backlog.length }] });
    return owners;
  }, [schedulerOwnership]);

  if (!isAuthorized) {
    return (
      <div className="flex flex-col items-center justify-center py-32 gap-4">
        <AlertTriangle className="w-12 h-12 text-muted-foreground" />
        <h2 className="text-lg font-semibold">Admin Access Required</h2>
        <p className="text-muted-foreground text-sm">This report is only available to admin, sales manager, finance and data admin roles.</p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  const sections = [
    { title: 'Sales Reps (Consultants)', icon: Users, accent: 'bg-blue-50', userCount: countRole('user') + countRole('sales_manager'), data: salesMetrics, breakdown: salesPersonRows, breakdownKind: 'person' },
    { title: 'Scheduling', icon: PhoneCall, accent: 'bg-amber-50', userCount: countRole('scheduling'), data: schedulingMetrics, breakdownKind: 'scheduler' },
    { title: 'Purchasing', icon: Package, accent: 'bg-emerald-50', userCount: countRole('po_orderer') + countRole('purchasing'), data: purchasingMetrics, breakdown: purchasingPersonRows, breakdownKind: 'person' },
    { title: 'Project Managers', icon: HardHat, accent: 'bg-violet-50', userCount: countRole('project_manager'), data: pmMetrics, breakdown: pmPersonRows, breakdownKind: 'person' },
    { title: 'Finance', icon: DollarSign, accent: 'bg-teal-50', userCount: countRole('finance') + countRole('contract_admin'), data: financeMetrics, breakdownKind: 'none' },
    { title: 'Admin / Sales Manager', icon: ShieldCheck, accent: 'bg-rose-50', userCount: countRole('admin') + countRole('sales_manager'), data: adminMetrics, breakdownKind: 'none' },
  ];

  const handleExport = () => {
    const summaryRows = [];
    sections.forEach(s => {
      s.data.metrics.forEach(m => summaryRows.push([s.title, m.label, m.value, m.tone]));
    });
    const personRows = [];
    const appendRole = (roleTitle, rows) => {
      rows.forEach(r => {
        r.metrics.forEach(m => personRows.push([roleTitle, r.name, m.label, m.value]));
      });
    };
    appendRole('Sales Reps', salesPersonRows);
    appendRole('Purchasing', purchasingPersonRows);
    appendRole('Project Managers', pmPersonRows);
    appendRole('Scheduling', schedulingExportRows);
    exportToExcel('role-accountability', [
      { name: 'Summary', headers: ['Role', 'Metric', 'Value', 'Tone'], rows: summaryRows },
      { name: 'Per Person', headers: ['Role', 'Person', 'Metric', 'Value'], rows: personRows },
    ]);
  };

  const behindCount = sections.filter(s => s.data.health === 'behind').length;
  const attentionCount = sections.filter(s => s.data.health === 'attention').length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Role Accountability</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Cross-role completion report — shows whether each team is keeping up with its system responsibilities.
        </p>
        <div className="space-y-2 mt-3 text-sm">
          {behindCount > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1.5 font-medium text-red-600"><span className="w-2 h-2 rounded-full bg-red-500" />Behind ({behindCount}):</span>
              {sections.filter(s => s.data.health === 'behind').map(s => (
                <span key={s.title} className="px-2 py-0.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs font-medium">{s.title}</span>
              ))}
            </div>
          )}
          {attentionCount > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1.5 font-medium text-amber-600"><span className="w-2 h-2 rounded-full bg-amber-500" />Needs attention ({attentionCount}):</span>
              {sections.filter(s => s.data.health === 'attention').map(s => (
                <span key={s.title} className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-700 text-xs font-medium">{s.title}</span>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1.5 font-medium text-emerald-600"><span className="w-2 h-2 rounded-full bg-emerald-500" />On track ({sections.length - behindCount - attentionCount}):</span>
            {sections.filter(s => s.data.health === 'on-track').map(s => (
              <span key={s.title} className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">{s.title}</span>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-4">
          <button onClick={() => setDateRange('all')} className={`px-3 py-1 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${dateRange === 'all' ? 'bg-primary text-primary-foreground' : 'bg-background border hover:bg-muted'}`}>All time</button>
          <DateRangeFilter dateRange={dateRange} setDateRange={setDateRange} startDate={startDate} setStartDate={setStartDate} endDate={endDate} setEndDate={setEndDate} />
          <div className="flex-1" />
          <Button variant="outline" size="sm" onClick={handleExport} className="gap-1.5 h-8"><Download className="w-3.5 h-3.5" /> Export Excel</Button>
        </div>
        <div className="mt-3">
          <KpiScopeBar dateRange={dateRange} startDate={startDate} endDate={endDate} note="Jobs Sold counts sold jobs in this period, by the shared sold-job definition" />
        </div>
      </div>

      <div className="space-y-5">
        {sections.map(s => (
          <RoleSection
            key={s.title}
            title={s.title}
            icon={s.icon}
            accent={s.accent}
            userCount={s.userCount}
            health={s.data.health}
            healthLabel={s.data.label}
            flags={s.data.flags}
            metrics={s.data.metrics}
            onDrilldown={openDrilldown}
          >
            {s.title === 'Scheduling' && (
              <SchedulerBreakdown ownership={schedulerOwnership} onDrilldown={openDrilldown} />
            )}
            {s.breakdownKind === 'person' && s.breakdown && (
              <PersonBreakdown rows={s.breakdown} onDrilldown={openDrilldown} />
            )}
          </RoleSection>
        ))}
        </div>
        <MetricDrilldown
        drilldown={drilldown}
        nameByEmail={nameByEmail}
        quoteById={quoteById}
        onClose={closeDrilldown}
        />
        </div>
        );
}