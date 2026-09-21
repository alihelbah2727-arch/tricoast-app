import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { AlertTriangle, Users, PhoneCall, Package, HardHat, DollarSign, ShieldCheck } from 'lucide-react';
import RoleSection from '@/components/role-accountability/RoleSection';
import SchedulerBreakdown from '@/components/role-accountability/SchedulerBreakdown';

const AUTHORIZED_ROLES = ['admin', 'sales_manager', 'data_admin', 'finance', 'contract_admin'];

const SOLD_STATUSES = ['Sold', 'Sold Paid in Full'];
const ACTIVE_QUOTE_STATUSES = ['New', 'Pending', 'Sent'];

function daysAgo(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return null;
  return Math.floor((Date.now() - d.getTime()) / 86400000);
}

function deriveHealth(metrics) {
  if (metrics.some(m => m.tone === 'bad' && Number(m.value) > 0)) return { health: 'behind', label: 'Behind' };
  if (metrics.some(m => m.tone === 'warn' && Number(m.value) > 0)) return { health: 'attention', label: 'Needs attention' };
  return { health: 'on-track', label: 'On track' };
}

export default function RoleAccountability() {
  const { user } = useAuth();
  const isAuthorized = AUTHORIZED_ROLES.includes(user?.role);

  const { data: allUsers = [], isLoading } = useQuery({
    queryKey: ['role-accountability-users'],
    queryFn: () => base44.entities.User.list(),
    enabled: isAuthorized,
    staleTime: 120000,
  });

  const { data: soldQuotes = [] } = useQuery({
    queryKey: ['role-accountability-sold'],
    queryFn: () => base44.entities.Quote.filter({ status: { $in: SOLD_STATUSES } }, '-quote_date', 2000),
    enabled: isAuthorized,
    staleTime: 120000,
  });

  const { data: activeQuotes = [] } = useQuery({
    queryKey: ['role-accountability-active'],
    queryFn: () => base44.entities.Quote.filter({ status: { $in: ACTIVE_QUOTE_STATUSES } }, '-quote_date', 1000),
    enabled: isAuthorized,
    staleTime: 120000,
  });

  const { data: materialOrders = [] } = useQuery({
    queryKey: ['role-accountability-pos'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 2000),
    enabled: isAuthorized,
    staleTime: 120000,
  });

  const { data: pendingMaterialRequests = [] } = useQuery({
    queryKey: ['role-accountability-material-requests'],
    queryFn: () => base44.entities.MaterialRequest.filter({ status: 'pending' }, '-created_date', 500),
    enabled: isAuthorized,
    staleTime: 120000,
  });

  const { data: pendingCustomLines = [] } = useQuery({
    queryKey: ['role-accountability-custom-lines'],
    queryFn: () => base44.entities.ServiceLineItem.filter({ approval_status: 'Pending' }, '-created_date', 500),
    enabled: isAuthorized,
    staleTime: 120000,
  });

  const { data: openEscalations = [] } = useQuery({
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

  const { data: roughLists = [] } = useQuery({
    queryKey: ['role-accountability-rough-lists'],
    queryFn: () => base44.entities.RoughMaterialList.list('-created_date', 1000),
    enabled: isAuthorized,
    staleTime: 120000,
  });

  // --- name resolution + role counts ---
  const nameByEmail = useMemo(() => {
    const map = {};
    allUsers.forEach(u => { if (u.email) map[u.email.toLowerCase()] = u.full_name || u.email; });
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

  const today = new Date().toISOString().slice(0, 10);

  // --- Sales Rep metrics ---
  const salesMetrics = useMemo(() => {
    const assignedActive = activeQuotes.filter(q => q.sales_rep_email).length;
    const sold = soldQuotes.length;
    const pendingApprovals = activeQuotes.filter(q => q.approval_status === 'pending_approval').length;
    const staleSent = activeQuotes.filter(q => {
      if (q.status !== 'Sent') return false;
      const d = daysAgo(q.quote_date);
      return d !== null && d > 30;
    }).length;
    const metrics = [
      { key: 'sold', label: 'Jobs Sold', value: sold, tone: 'good' },
      { key: 'active', label: 'Active Quotes', value: assignedActive, tone: 'neutral', sub: 'New / Pending / Sent' },
      { key: 'approvals', label: 'Awaiting Approval', value: pendingApprovals, tone: pendingApprovals > 0 ? 'warn' : 'neutral' },
      { key: 'stale', label: 'Stale Sent (>30d)', value: staleSent, tone: staleSent > 0 ? 'bad' : 'neutral' },
    ];
    return { metrics, ...deriveHealth(metrics) };
  }, [activeQuotes, soldQuotes]);

  // --- Scheduling metrics ---
  const schedulingMetrics = useMemo(() => {
    const notCalled = soldQuotes.filter(q => !q.called_customer).length;
    const noTentative = soldQuotes.filter(q => !q.called_tentative_start).length;
    const noConfirmed = soldQuotes.filter(q => !q.called_confirmed_start).length;
    const needAcceptance = soldQuotes.filter(q => {
      if (!q.job_start_date) return false;
      const days = daysAgo(q.job_start_date);
      return !q.contractor_acceptance_verified && days !== null && days <= 14 && days > -60;
    }).length;
    const scopeChanges = soldQuotes.filter(q => q.scope_change_for_scheduling).length;
    const unsentScopes = soldQuotes.filter(q => {
      const assigned = Object.keys(q.trade_contractors || {}).length;
      const sent = (q.scope_sent_trades || []).length;
      return assigned > 0 && sent < assigned;
    }).length;
    const metrics = [
      { key: 'notCalled', label: 'Customers Not Called', value: notCalled, tone: notCalled > 0 ? 'bad' : 'good' },
      { key: 'noTentative', label: 'No Tentative Start', value: noTentative, tone: noTentative > 0 ? 'warn' : 'good' },
      { key: 'noConfirmed', label: 'No Confirmed Start', value: noConfirmed, tone: noConfirmed > 0 ? 'warn' : 'good' },
      { key: 'acceptance', label: 'Acceptance Unverified', value: needAcceptance, tone: needAcceptance > 0 ? 'bad' : 'good', sub: 'Within 2 weeks of start' },
      { key: 'scopeChanges', label: 'Scope Change Flags', value: scopeChanges, tone: scopeChanges > 0 ? 'warn' : 'good' },
      { key: 'unsentScopes', label: 'Unsent Trade Scopes', value: unsentScopes, tone: unsentScopes > 0 ? 'bad' : 'good' },
    ];
    return { metrics, ...deriveHealth(metrics) };
  }, [soldQuotes]);

  // --- Purchasing metrics ---
  const purchasingMetrics = useMemo(() => {
    const pending = materialOrders.filter(po => po.po_status === 'Pending').length;
    const awaitingApproval = materialOrders.filter(po => po.approval_status === 'pending_approval').length;
    const overdue = materialOrders.filter(po => po.delivery_date && po.po_status !== 'Received' && po.delivery_date < today).length;
    const mrPending = pendingMaterialRequests.length;
    const creditClaims = materialOrders.filter(po => po.credit_claim_status && ['Pending', 'In Review'].includes(po.credit_claim_status)).length;
    const metrics = [
      { key: 'pending', label: 'POs Pending', value: pending, tone: pending > 0 ? 'warn' : 'good' },
      { key: 'approval', label: 'Awaiting Approval', value: awaitingApproval, tone: awaitingApproval > 0 ? 'bad' : 'good' },
      { key: 'overdue', label: 'Overdue Deliveries', value: overdue, tone: overdue > 0 ? 'bad' : 'good' },
      { key: 'mr', label: 'Material Requests Open', value: mrPending, tone: mrPending > 0 ? 'warn' : 'good' },
      { key: 'credit', label: 'Credit Claims Open', value: creditClaims, tone: creditClaims > 0 ? 'warn' : 'good' },
    ];
    return { metrics, ...deriveHealth(metrics) };
  }, [materialOrders, pendingMaterialRequests, today]);

  // --- Project Manager metrics ---
  const pmMetrics = useMemo(() => {
    const jobsAssigned = soldQuotes.filter(q => q.project_manager_email).length;
    const noStart = soldQuotes.filter(q => !q.job_start_date).length;
    const roughPending = roughLists.filter(l => l.status && l.status !== 'approved').length;
    const metrics = [
      { key: 'assigned', label: 'Jobs Assigned', value: jobsAssigned, tone: 'good' },
      { key: 'noStart', label: 'No Start Date', value: noStart, tone: noStart > 0 ? 'warn' : 'good' },
      { key: 'mrSubmitted', label: 'Material Requests Open', value: pendingMaterialRequests.length, tone: pendingMaterialRequests.length > 0 ? 'warn' : 'good' },
      { key: 'rough', label: 'Rough Lists Unapproved', value: roughPending, tone: roughPending > 0 ? 'warn' : 'good' },
    ];
    return { metrics, ...deriveHealth(metrics) };
  }, [soldQuotes, roughLists, pendingMaterialRequests]);

  // --- Finance metrics ---
  const financeMetrics = useMemo(() => {
    let paymentsPending = 0;
    Object.values(reportMap).forEach(r => {
      if ((r.payment_1_amount || 0) > 0 && !r.payment_1_verified) paymentsPending += 1;
      else if ((r.payment_2_amount || 0) > 0 && !r.payment_2_verified) paymentsPending += 1;
      else if ((r.payment_3_amount || 0) > 0 && !r.payment_3_verified) paymentsPending += 1;
    });
    const commissionsUnpaid = soldQuotes.filter(q => !q.consultant_paid).length;
    const poApprovals = materialOrders.filter(po => po.approval_status === 'pending_approval').length;
    const creditToResolve = materialOrders.filter(po => po.credit_claim_status && ['Pending', 'In Review'].includes(po.credit_claim_status)).length;
    const metrics = [
      { key: 'payments', label: 'Payments Unverified', value: paymentsPending, tone: paymentsPending > 0 ? 'bad' : 'good' },
      { key: 'commissions', label: 'Commissions Unpaid', value: commissionsUnpaid, tone: commissionsUnpaid > 0 ? 'warn' : 'good' },
      { key: 'poApproval', label: 'PO Approvals Pending', value: poApprovals, tone: poApprovals > 0 ? 'warn' : 'good' },
      { key: 'credit', label: 'Credit Claims to Resolve', value: creditToResolve, tone: creditToResolve > 0 ? 'warn' : 'good' },
    ];
    return { metrics, ...deriveHealth(metrics) };
  }, [reportMap, soldQuotes, materialOrders]);

  // --- Admin / Sales Manager metrics ---
  const adminMetrics = useMemo(() => {
    const customPending = pendingCustomLines.length;
    const quoteApprovals = activeQuotes.filter(q => q.approval_status === 'pending_approval').length;
    const escalations = openEscalations.length;
    const metrics = [
      { key: 'custom', label: 'Custom Line Approvals', value: customPending, tone: customPending > 0 ? 'bad' : 'good' },
      { key: 'quoteApproval', label: 'Quote Approvals Pending', value: quoteApprovals, tone: quoteApprovals > 0 ? 'warn' : 'good' },
      { key: 'escalations', label: 'Open Escalations', value: escalations, tone: escalations > 0 ? 'warn' : 'good' },
    ];
    return { metrics, ...deriveHealth(metrics) };
  }, [pendingCustomLines, activeQuotes, openEscalations]);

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
    { title: 'Sales Reps (Consultants)', icon: Users, accent: 'bg-blue-50', userCount: countRole('user') + countRole('sales_manager'), data: salesMetrics },
    { title: 'Scheduling', icon: PhoneCall, accent: 'bg-amber-50', userCount: countRole('scheduling'), data: schedulingMetrics },
    { title: 'Purchasing', icon: Package, accent: 'bg-emerald-50', userCount: countRole('po_orderer') + countRole('purchasing'), data: purchasingMetrics },
    { title: 'Project Managers', icon: HardHat, accent: 'bg-violet-50', userCount: countRole('project_manager'), data: pmMetrics },
    { title: 'Finance', icon: DollarSign, accent: 'bg-teal-50', userCount: countRole('finance') + countRole('contract_admin'), data: financeMetrics },
    { title: 'Admin / Sales Manager', icon: ShieldCheck, accent: 'bg-rose-50', userCount: countRole('admin') + countRole('sales_manager'), data: adminMetrics },
  ];

  const behindCount = sections.filter(s => s.data.health === 'behind').length;
  const attentionCount = sections.filter(s => s.data.health === 'attention').length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Role Accountability</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Cross-role completion report — shows whether each team is keeping up with its system responsibilities.
        </p>
        <div className="flex items-center gap-4 mt-3 text-sm">
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-500" />{sections.length - behindCount - attentionCount} on track</span>
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-amber-500" />{attentionCount} need attention</span>
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-red-500" />{behindCount} behind</span>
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
            metrics={s.data.metrics}
          >
            {s.title === 'Scheduling' && (
              <SchedulerBreakdown soldQuotes={soldQuotes} nameByEmail={nameByEmail} />
            )}
          </RoleSection>
        ))}
      </div>
    </div>
  );
}