import React, { useState, useMemo } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { 
  DollarSign, BarChart2, FileText, ShieldAlert, HardHat, Search,
  CheckCircle2, AlertTriangle, FileSignature, BookOpen, TrendingUp,
  CreditCard, Calendar, Clock, ExternalLink, Send, Zap, Users, MinusCircle,
  Package, ShoppingCart, Percent, Bell
} from 'lucide-react';
import Payroll from '@/pages/Payroll';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/lib/AuthContext';
import FinanceSmartSummary from '@/components/finance/FinanceSmartSummary';
import FinancePulseMetrics from '@/components/finance/FinancePulseMetrics';
import FinanceActionsActivity from '@/components/finance/FinanceActionsActivity';
import POAuditReport from '@/components/finance/POAuditReport';
import CreditsAppliedReport, { useCreditsApplied } from '@/components/finance/CreditsAppliedReport';
import CreditsAppliedSection from '@/components/finance/CreditsAppliedSection';
import ErpPosTab from '@/components/finance/ErpPosTab';
import SubcontractorInvoicesPanel from '@/components/finance/SubcontractorInvoicesPanel';
import CommissionDeductionsPanel from '@/components/finance/CommissionDeductionsPanel';
import HighMaterialCostPanel from '@/components/finance/HighMaterialCostPanel';
import { computeArchivedSet } from '@/lib/jobArchived';
import { formatCurrency } from '@/lib/quoteUtils';

const FINANCE_HUB_TABS = [
  { id: 'overview', label: 'Overview', icon: BarChart2 },
  { id: 'payments', label: 'Payments', icon: DollarSign },
  { id: 'deductions', label: 'Deductions', icon: MinusCircle },
  { id: 'commissions_payable', label: 'Commissions Payable', icon: DollarSign },
  { id: 'credits', label: 'Credits', icon: MinusCircle },
  { id: 'contracts', label: 'Contracts', icon: FileSignature },
  { id: 'reports', label: 'Reports', icon: TrendingUp },
  { id: 'subcontractors', label: 'Subcontractors', icon: HardHat },
  { id: 'compliance', label: 'Compliance', icon: ShieldAlert },
  { id: 'material_flags', label: 'Material Flags', icon: AlertTriangle },
  { id: 'payroll', label: 'Payroll', icon: Users },
  { id: 'quotes', label: 'Quotes', icon: FileText },
  { id: 'archived', label: 'Archived', icon: CheckCircle2 },
];

const QUICK_ACTIONS = [
  {
    label: 'Payment Summary',
    description: 'Track all payment milestones',
    icon: DollarSign,
    path: '/payment-summary',
    color: 'text-emerald-600',
    bg: 'bg-emerald-50',
  },
  {
    label: 'Subcontractor Payments',
    description: 'Manage contractor payouts',
    icon: HardHat,
    path: '/subcontractor-payments',
    color: 'text-amber-600',
    bg: 'bg-amber-50',
  },
  {
    label: 'Invoice Reconciliation',
    description: 'Match POs to invoices',
    icon: FileText,
    path: '/invoice-reconciliation',
    color: 'text-blue-600',
    bg: 'bg-blue-50',
  },
  {
    label: 'Payment Holds',
    description: 'Non-compliant contractors',
    icon: ShieldAlert,
    path: '/payment-holds',
    color: 'text-rose-600',
    bg: 'bg-rose-50',
  },
  {
    label: 'Signed Contracts',
    description: 'View all signed contracts',
    icon: FileSignature,
    path: '/signed-contracts',
    color: 'text-teal-600',
    bg: 'bg-teal-50',
  },
  {
    label: 'Reporting',
    description: 'Financial reports & analytics',
    icon: BarChart2,
    path: '/reporting',
    color: 'text-purple-600',
    bg: 'bg-purple-50',
  },
  {
    label: 'All Quotes',
    description: 'Browse and manage all quotes',
    icon: FileText,
    path: '/quotes',
    color: 'text-indigo-600',
    bg: 'bg-indigo-50',
  },
];

// Quick-access tiles for finance pages that do NOT have a dedicated Finance Hub tab.
const QUICK_ACCESS_LINKS = [
  {
    label: 'Invoice Reconciliation',
    description: 'Match POs to invoices',
    icon: FileText,
    path: '/invoice-reconciliation',
    color: 'text-blue-600',
    bg: 'bg-blue-50',
  },
  {
    label: 'Overdue Payments',
    description: 'Jobs past 30 days',
    icon: Clock,
    path: '/overdue-payments',
    color: 'text-amber-600',
    bg: 'bg-amber-50',
  },
  {
    label: 'Payment Alerts',
    description: 'Outstanding payment alerts',
    icon: Bell,
    path: '/payment-alerts',
    color: 'text-rose-600',
    bg: 'bg-rose-50',
  },
  {
    label: 'Financial Operations',
    description: 'Core finance operations',
    icon: DollarSign,
    path: '/financial-operations',
    color: 'text-emerald-600',
    bg: 'bg-emerald-50',
  },
  {
    label: 'PO Tracking',
    description: 'Track purchase orders',
    icon: Package,
    path: '/po-tracking',
    color: 'text-indigo-600',
    bg: 'bg-indigo-50',
  },
  {
    label: 'Purchasing',
    description: 'Purchasing dashboard',
    icon: ShoppingCart,
    path: '/purchasing',
    color: 'text-purple-600',
    bg: 'bg-purple-50',
  },
  {
    label: 'Tax Rate Settings',
    description: 'Configure tax rates',
    icon: Percent,
    path: '/tax-rates',
    color: 'text-teal-600',
    bg: 'bg-teal-50',
  },
];

function QuickActionCard({ card, badge, compact = false }) {
  const navigate = useNavigate();
  if (compact) {
    return (
      <Card
        onClick={() => navigate(card.path)}
        className="p-3 cursor-pointer hover:shadow-md transition-all group border hover:border-primary/20 flex flex-col items-center text-center gap-2"
      >
        <div className={`w-9 h-9 rounded-lg ${card.bg} flex items-center justify-center group-hover:scale-110 transition-transform`}>
          <card.icon className={`w-4 h-4 ${card.color}`} />
        </div>
        <div>
          <h3 className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors leading-tight">{card.label}</h3>
          {badge && <Badge className="bg-primary text-primary-foreground text-xs mt-1 px-1.5 py-0">{badge}</Badge>}
        </div>
      </Card>
    );
  }
  return (
    <Card
      onClick={() => navigate(card.path)}
      className="p-5 cursor-pointer hover:shadow-lg transition-all group border hover:border-primary/20"
    >
      <div className="flex items-start justify-between mb-3">
        <div className={`w-11 h-11 rounded-xl ${card.bg} flex items-center justify-center group-hover:scale-110 transition-transform`}>
          <card.icon className={`w-5 h-5 ${card.color}`} />
        </div>
        {badge && (
          <Badge className="bg-primary text-primary-foreground">
            {badge}
          </Badge>
        )}
      </div>
      <h3 className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
        {card.label}
      </h3>
      <p className="text-xs text-muted-foreground mt-1">{card.description}</p>
    </Card>
  );
}

function OverviewTab({ unsignedCount, nonCompliantCount, overdueCount }) {
  const totalAlerts = (unsignedCount > 0 ? 1 : 0) + (nonCompliantCount > 0 ? 1 : 0) + (overdueCount > 0 ? 1 : 0);
  const navigate = useNavigate();

  return (
    <div className="space-y-6">
      {/* AI Finance Briefing — auto-generates on load */}
      <FinanceSmartSummary />

      {/* Priority Attention Banner */}
      {totalAlerts > 0 && (
        <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-4">
          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle className="w-4 h-4 text-rose-600" />
            <p className="text-sm font-semibold text-rose-800">Priority Attention Required</p>
          </div>
          <div className="flex flex-wrap gap-3">
            {unsignedCount > 0 && (
              <button
                onClick={() => navigate('/signed-contracts')}
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white border border-rose-200 hover:border-rose-400 hover:shadow-sm transition-all text-left"
              >
                <FileSignature className="w-4 h-4 text-rose-600 shrink-0" />
                <div>
                  <p className="text-sm font-bold text-rose-700">{unsignedCount} unsigned contracts</p>
                  <p className="text-xs text-rose-500">Sold jobs missing signature</p>
                </div>
              </button>
            )}
            {overdueCount > 0 && (
              <button
                onClick={() => navigate('/payment-summary')}
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white border border-amber-200 hover:border-amber-400 hover:shadow-sm transition-all text-left"
              >
                <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                <div>
                  <p className="text-sm font-bold text-amber-700">{overdueCount} overdue payments</p>
                  <p className="text-xs text-amber-500">Outstanding &gt;30 days</p>
                </div>
              </button>
            )}
            {nonCompliantCount > 0 && (
              <button
                onClick={() => navigate('/payment-holds')}
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white border border-orange-200 hover:border-orange-400 hover:shadow-sm transition-all text-left"
              >
                <ShieldAlert className="w-4 h-4 text-orange-600 shrink-0" />
                <div>
                  <p className="text-sm font-bold text-orange-700">{nonCompliantCount} compliance issues</p>
                  <p className="text-xs text-orange-500">Restricted or expired credentials</p>
                </div>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Key Metrics */}
      <FinancePulseMetrics />

      {/* Quick Access */}
      <div>
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">Quick Access</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
          {QUICK_ACCESS_LINKS.map((card, idx) => (
            <QuickActionCard key={idx} card={card} compact />
          ))}
        </div>
      </div>

      {/* Activity & Actions side by side */}
      <FinanceActionsActivity />
    </div>
  );
}

function PaymentsTab({ overdueCount }) {
  const navigate = useNavigate();
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Payment Operations</h2>
          <p className="text-sm text-muted-foreground">Manage all payment-related activities</p>
        </div>
        <Button onClick={() => navigate('/payment-summary')} variant="outline" size="sm">
          View All <DollarSign className="w-3.5 h-3.5 ml-1" />
        </Button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <QuickActionCard card={QUICK_ACTIONS[0]} badge={overdueCount > 0 ? `${overdueCount} overdue` : null} />
        <QuickActionCard card={QUICK_ACTIONS[4]} />
      </div>
    </div>
  );
}

function ContractAdminActionItems() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(true);

  const { data: actionData = { unsigned: [], overduePayments: [] } } = useQuery({
    queryKey: ['contract-admin-action-items'],
    queryFn: async () => {
      const [sold, soldPif] = await Promise.all([
        base44.entities.Quote.filter({ status: 'Sold' }, '-updated_date', 1000),
        base44.entities.Quote.filter({ status: 'Sold Paid in Full' }, '-updated_date', 500),
      ]);
      const active = [...sold, ...soldPif].filter(q => q.is_active !== false);
      const unsigned = active.filter(q => !q.customer_signature && !q.rep_signature && !q.signed_contract_url).slice(0, 10);
      const overduePayments = active.filter(q => {
        if (!q.quote_date) return false;
        const days = Math.floor((new Date() - new Date(q.quote_date)) / (1000 * 60 * 60 * 24));
        return days > 30;
      }).slice(0, 10);
      return { unsigned, overduePayments };
    },
    staleTime: 60000,
  });

  const totalItems = actionData.unsigned.length + actionData.overduePayments.length;

  return (
    <div className="border rounded-xl bg-card shadow-sm">
      <button
        className="w-full flex items-center justify-between px-4 py-3 text-left"
        onClick={() => setOpen(o => !o)}
      >
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-primary/10">
            <Zap className="w-4 h-4 text-primary" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">Contract Admin Actions</p>
            <p className="text-xs text-muted-foreground">Unsigned contracts & payment collection</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {totalItems > 0 ? (
            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-xs font-semibold">{totalItems} need attention</span>
          ) : (
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold">All clear</span>
          )}
          {open ? <Clock className="w-4 h-4 text-muted-foreground rotate-180" /> : <Clock className="w-4 h-4 text-muted-foreground" />}
        </div>
      </button>

      {open && (
        <div className="border-t">
          {/* Unsigned Contracts */}
          {actionData.unsigned.length > 0 && (
            <div className="px-4 py-3 border-b">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <FileSignature className="w-3.5 h-3.5 text-rose-600" />
                  <p className="text-xs font-semibold text-foreground">Unsigned Contracts</p>
                  <Badge className="bg-rose-600 text-white text-xs px-1.5 py-0">{actionData.unsigned.length}</Badge>
                </div>
                <Link to="/signed-contracts">
                  <Button size="sm" variant="outline" className="h-6 text-xs">View All</Button>
                </Link>
              </div>
              <div className="space-y-1">
                {actionData.unsigned.map(q => (
                  <div key={q.id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-muted/40 transition-colors">
                    <div className="p-1.5 rounded-md bg-rose-50 shrink-0">
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-foreground truncate">{q.customer_name}</p>
                      <p className="text-xs text-muted-foreground">{q.quote_number} · {q.renovation_type}</p>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <Link to={`/quote/${q.id}`}>
                        <button className="flex items-center gap-1 px-2 py-1 rounded text-xs font-medium bg-rose-50 text-rose-700 hover:bg-rose-100 transition-colors">
                          <Send className="w-3 h-3" />Send Contract
                        </button>
                      </Link>
                      <Link to={`/quote/${q.id}`}>
                        <button className="flex items-center gap-1 px-2 py-1 rounded text-xs font-medium bg-muted hover:bg-muted/80 text-foreground transition-colors">
                          <ExternalLink className="w-3 h-3" />Open
                        </button>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Overdue Payments */}
          {actionData.overduePayments.length > 0 && (
            <div className="px-4 py-3">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <DollarSign className="w-3.5 h-3.5 text-amber-600" />
                  <p className="text-xs font-semibold text-foreground">Overdue Payments (&gt;30 days)</p>
                  <Badge className="bg-amber-600 text-white text-xs px-1.5 py-0">{actionData.overduePayments.length}</Badge>
                </div>
                <Link to="/payment-summary">
                  <Button size="sm" variant="outline" className="h-6 text-xs">Collect All</Button>
                </Link>
              </div>
              <div className="space-y-1">
                {actionData.overduePayments.map(q => {
                  const days = Math.floor((new Date() - new Date(q.quote_date)) / (1000 * 60 * 60 * 24));
                  return (
                    <div key={q.id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-muted/40 transition-colors">
                      <div className="p-1.5 rounded-md bg-amber-50 shrink-0">
                        <DollarSign className="w-3.5 h-3.5 text-amber-600" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-foreground truncate">{q.customer_name}</p>
                        <p className="text-xs text-muted-foreground">{q.quote_number} · {days}d overdue</p>
                      </div>
                      <div className="flex gap-1 shrink-0">
                        <Link to={`/quote/${q.id}`}>
                          <button className="flex items-center gap-1 px-2 py-1 rounded text-xs font-medium bg-amber-50 text-amber-700 hover:bg-amber-100 transition-colors">
                            <CreditCard className="w-3 h-3" />Collect
                          </button>
                        </Link>
                        <Link to={`/quote/${q.id}`}>
                          <button className="flex items-center gap-1 px-2 py-1 rounded text-xs font-medium bg-muted hover:bg-muted/80 text-foreground transition-colors">
                            <ExternalLink className="w-3 h-3" />Open
                          </button>
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {totalItems === 0 && (
            <div className="px-4 py-8 text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">All contracts signed and payments on track!</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ContractsTab({ unsignedCount }) {
  const navigate = useNavigate();
  const [contractTypeFilter, setContractTypeFilter] = useState('All');

  const { data: soldQuotes = [] } = useQuery({
    queryKey: ['finance-contracts-list'],
    queryFn: async () => {
      const [sold, soldPif] = await Promise.all([
        base44.entities.Quote.filter({ status: 'Sold', is_active: true }, '-created_date', 500),
        base44.entities.Quote.filter({ status: 'Sold Paid in Full', is_active: true }, '-created_date', 200),
      ]);
      return [...sold, ...soldPif];
    },
    staleTime: 60000,
  });
  const { data: contractReports = [] } = useQuery({
    queryKey: ['finance-contracts-reports'],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 2000),
    staleTime: 60000,
  });
  const contractArchivedSet = useMemo(() => computeArchivedSet(soldQuotes, contractReports), [soldQuotes, contractReports]);
  // Archived (P3-verified / Sold Paid in Full) jobs are excluded from the active
  // contracts list — they live in the dedicated Archived tab.
  const activeSoldQuotes = useMemo(() => soldQuotes.filter(q => !contractArchivedSet.has(q.id)), [soldQuotes, contractArchivedSet]);

  const filteredContracts = activeSoldQuotes.filter(q => {
    if (contractTypeFilter === 'Add-On') return !!q.parent_quote_id;
    if (contractTypeFilter === 'Regular') return !q.parent_quote_id;
    return true;
  });

  const addOnCount = activeSoldQuotes.filter(q => !!q.parent_quote_id).length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Contract Management</h2>
          <p className="text-sm text-muted-foreground">Track signed and unsigned contracts</p>
        </div>
        <Button onClick={() => navigate('/signed-contracts')} variant="outline" size="sm">
          Manage Contracts <FileSignature className="w-3.5 h-3.5 ml-1" />
        </Button>
      </div>

      <ContractAdminActionItems />

      <CreditsAppliedReport />

      {/* Contract Type Filter */}
      <Card className="p-4">
        <div className="flex items-center justify-between mb-3">
          <p className="text-sm font-semibold">Sold Contracts</p>
          <div className="flex gap-1.5">
            {['All', 'Regular', 'Add-On'].map(t => (
              <button
                key={t}
                onClick={() => setContractTypeFilter(t)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${contractTypeFilter === t ? 'bg-primary text-primary-foreground shadow-sm' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
              >
                {t === 'All' ? `All (${activeSoldQuotes.length})` : t === 'Add-On' ? `Add-On (${addOnCount})` : `Regular (${activeSoldQuotes.length - addOnCount})`}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1 max-h-64 overflow-y-auto">
          {filteredContracts.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">No contracts match this filter.</p>
          ) : filteredContracts.slice(0, 20).map(q => (
            <div key={q.id} className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-muted/40 transition-colors">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-xs font-medium truncate">{q.customer_name}</p>
                  {q.parent_quote_id && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-semibold shrink-0">Add-On</span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">{q.quote_number} · {q.renovation_type}</p>
              </div>
              <span className={`text-xs font-medium shrink-0 ${(q.customer_signature || q.signed_contract_url) ? 'text-emerald-600' : 'text-amber-600'}`}>
                {(q.customer_signature || q.signed_contract_url) ? '✓ Signed' : '○ Unsigned'}
              </span>
              <button onClick={() => navigate(`/quote/${q.id}`)} className="text-muted-foreground hover:text-foreground transition-colors shrink-0">
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          {filteredContracts.length > 20 && (
            <p className="text-xs text-muted-foreground text-center py-2">+ {filteredContracts.length - 20} more — <button onClick={() => navigate('/signed-contracts')} className="text-primary hover:underline">View all</button></p>
          )}
        </div>
      </Card>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card
          className="p-5 border-amber-200 bg-amber-50/50 cursor-pointer hover:shadow-md transition-shadow"
          onClick={() => navigate('/signed-contracts')}
        >
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-lg bg-amber-100 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-amber-700">{unsignedCount}</p>
              <p className="text-xs text-amber-600">Unsigned sold jobs</p>
            </div>
          </div>
        </Card>
        <QuickActionCard card={QUICK_ACTIONS[4]} />
      </div>
    </div>
  );
}

function SubcontractorsTab() {
  const navigate = useNavigate();
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Subcontractor Management</h2>
          <p className="text-sm text-muted-foreground">Track payments and compliance</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => navigate('/subcontractor-payments')} variant="outline" size="sm">
            Payments <HardHat className="w-3.5 h-3.5 ml-1" />
          </Button>
          <Button onClick={() => navigate('/payment-holds')} variant="outline" size="sm">
            Holds <ShieldAlert className="w-3.5 h-3.5 ml-1" />
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <QuickActionCard card={QUICK_ACTIONS[1]} />
        <QuickActionCard card={QUICK_ACTIONS[3]} />
        <QuickActionCard card={{ label: 'Subcontractor Report', description: 'View subcontractor performance and scopes', icon: Search, path: '/contractor-report', color: 'text-indigo-600', bg: 'bg-indigo-50' }} />
      </div>

      <SubcontractorInvoicesPanel />
    </div>
  );
}

function ComplianceTab({ nonCompliantCount }) {
  const navigate = useNavigate();
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Compliance & Holds</h2>
          <p className="text-sm text-muted-foreground">Monitor contractor compliance</p>
        </div>
        <Button onClick={() => navigate('/payment-holds')} variant="outline" size="sm">
          View Details <ShieldAlert className="w-3.5 h-3.5 ml-1" />
        </Button>
      </div>
      {nonCompliantCount > 0 ? (
        <Card className="p-5 border-rose-200 bg-rose-50">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-8 h-8 text-rose-600" />
            <div>
              <p className="font-semibold text-rose-900">{nonCompliantCount} compliance issues detected</p>
              <p className="text-sm text-rose-700">Restricted installers or expired credentials</p>
            </div>
            <Button className="ml-auto" variant="destructive" size="sm" onClick={() => navigate('/payment-holds')}>
              Review Now
            </Button>
          </div>
        </Card>
      ) : (
        <Card className="p-8 text-center border-emerald-200 bg-emerald-50/50">
          <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto mb-3" />
          <p className="font-semibold text-emerald-900">All contractors compliant</p>
          <p className="text-sm text-emerald-700 mt-1">No payment holds active</p>
        </Card>
      )}
    </div>
  );
}

function ArchivedTab() {
  const navigate = useNavigate();
  const { data: quotes = [] } = useQuery({
    queryKey: ['finance-archived-quotes'],
    queryFn: async () => {
      const [sold, soldPif] = await Promise.all([
        base44.entities.Quote.filter({ status: 'Sold' }, '-updated_date', 1000),
        base44.entities.Quote.filter({ status: 'Sold Paid in Full' }, '-updated_date', 500),
      ]);
      return [...sold, ...soldPif];
    },
    staleTime: 60000,
  });
  const { data: reports = [] } = useQuery({
    queryKey: ['finance-archived-reports'],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 2000),
    staleTime: 60000,
  });
  const archivedSet = useMemo(() => computeArchivedSet(quotes, reports), [quotes, reports]);
  const reportMap = useMemo(() => { const m = {}; reports.forEach(r => { if (r.quote_id) m[r.quote_id] = r; }); return m; }, [reports]);
  const archived = useMemo(() => quotes.filter(q => archivedSet.has(q.id)), [quotes, archivedSet]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Archived Jobs</h2>
          <p className="text-sm text-muted-foreground">P3 verified / Sold Paid in Full — read only</p>
        </div>
      </div>
      {archived.length === 0 ? (
        <Card className="p-10 text-center">
          <CheckCircle2 className="w-8 h-8 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-sm font-medium">No archived jobs</p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40">
                <tr>
                  <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">Customer</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">Quote #</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">Type</th>
                  <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Total</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">Payments</th>
                  <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Commission</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {archived.map(q => {
                  const r = reportMap[q.id];
                  const paid = (r?.commission_paid_1 || 0) + (r?.commission_paid_2 || 0) + (r?.commission_paid_3 || 0);
                  const pFlags = [r?.payment_1_verified, r?.payment_2_verified, r?.payment_3_verified];
                  return (
                    <tr key={q.id} className="hover:bg-muted/20 transition-colors">
                      <td className="px-4 py-2.5 font-medium truncate max-w-[180px]">{q.customer_name}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">{q.quote_number || '—'}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">{q.renovation_type || '—'}</td>
                      <td className="px-4 py-2.5 text-right font-semibold">{formatCurrency(q.total || 0)}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex gap-1">
                          {pFlags.map((v, i) => (
                            <span key={i} className={`w-2 h-2 rounded-full ${v ? 'bg-emerald-500' : 'bg-muted'}`} title={`P${i + 1} ${v ? 'verified' : '—'}`} />
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right text-emerald-600">{paid > 0 ? `$${paid.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—'}</td>
                      <td className="px-4 py-2.5 text-right">
                        <Button variant="ghost" size="sm" onClick={() => navigate(`/quote/${q.id}`)} className="h-7 text-xs gap-1">Open</Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

function ReportsTab() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isContractAdmin = user?.role === 'contract_admin';
  const [showErpPos, setShowErpPos] = useState(false);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Financial Reports</h2>
          <p className="text-sm text-muted-foreground">Analytics and breakdowns</p>
        </div>
        {!isContractAdmin && (
          <Button onClick={() => navigate('/reporting')} variant="outline" size="sm">
            Open Reports <BarChart2 className="w-3.5 h-3.5 ml-1" />
          </Button>
        )}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <QuickActionCard card={QUICK_ACTIONS[5]} />
        <Card
          onClick={() => navigate('/receipts')}
          className="p-5 cursor-pointer hover:shadow-lg transition-all group border hover:border-primary/20"
        >
          <div className="flex items-start justify-between mb-3">
            <div className="w-11 h-11 rounded-xl bg-purple-50 flex items-center justify-center group-hover:scale-110 transition-transform">
              <BookOpen className="w-5 h-5 text-purple-600" />
            </div>
          </div>
          <h3 className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
            Receipt Breakdown
          </h3>
          <p className="text-xs text-muted-foreground mt-1">Browse and manage receipts</p>
        </Card>
        <Card
          onClick={() => setShowErpPos(s => !s)}
          className="p-5 cursor-pointer hover:shadow-lg transition-all group border hover:border-primary/20"
        >
          <div className="flex items-start justify-between mb-3">
            <div className="w-11 h-11 rounded-xl bg-cyan-50 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Zap className="w-5 h-5 text-cyan-600" />
            </div>
          </div>
          <h3 className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
            ERP & POS Analytics
          </h3>
          <p className="text-xs text-muted-foreground mt-1">{showErpPos ? 'Hide analytics panel' : 'View ERP & POS analytics'}</p>
        </Card>
      </div>
      <POAuditReport />

      {showErpPos && (
        <div className="pt-2">
          <ErpPosTab />
        </div>
      )}
    </div>
  );
}

const CONTRACT_ADMIN_ALLOWED_TABS = ['overview', 'payments', 'contracts', 'compliance', 'credits', 'quotes'];

export default function FinanceHub() {
  const [activeTab, setActiveTab] = useState('overview');
  const navigate = useNavigate();
  const { user } = useAuth();
  const isContractAdmin = user?.role === 'contract_admin';
  const visibleTabs = isContractAdmin
    ? FINANCE_HUB_TABS.filter(t => CONTRACT_ADMIN_ALLOWED_TABS.includes(t.id))
    : FINANCE_HUB_TABS;

  const { data: unsignedSoldCount = 0 } = useQuery({
    queryKey: ['unsigned-sold-contracts'],
    queryFn: async () => {
      const [sold, soldPif] = await Promise.all([
        base44.entities.Quote.filter({ status: 'Sold' }, '-created_date', 1000),
        base44.entities.Quote.filter({ status: 'Sold Paid in Full' }, '-created_date', 500),
      ]);
      return [...sold, ...soldPif].filter(q => q.is_active !== false && !q.customer_signature && !q.rep_signature && !q.signed_contract_url).length;
    },
  });

  const { data: nonCompliantCount = 0 } = useQuery({
    queryKey: ['finance-non-compliant'],
    queryFn: async () => {
      const [restricted, expired] = await Promise.all([
        base44.entities.Installer.filter({ is_restricted: true }),
        base44.entities.VendorCredential.filter({ status: 'Expired' }),
      ]);
      return restricted.length + expired.length;
    },
  });

  const { data: creditsData } = useCreditsApplied();
  const creditsAppliedCount = creditsData?.count || 0;

  const { data: overdueCount = 0 } = useQuery({
    queryKey: ['finance-overdue-payments'],
    queryFn: async () => {
      const [sold, soldPif] = await Promise.all([
        base44.entities.Quote.filter({ status: 'Sold' }, '-created_date', 1000),
        base44.entities.Quote.filter({ status: 'Sold Paid in Full' }, '-created_date', 500),
      ]);
      return [...sold, ...soldPif].filter(q => {
        if (!q.quote_date) return false;
        const daysSince = Math.floor((new Date() - new Date(q.quote_date)) / (1000 * 60 * 60 * 24));
        return daysSince > 30;
      }).length;
    },
  });

  const ActiveComponent = {
    overview: OverviewTab,
    payments: PaymentsTab,
    contracts: ContractsTab,
    subcontractors: SubcontractorsTab,
    compliance: ComplianceTab,
    reports: ReportsTab,
    payroll: Payroll,
    credits: CreditsAppliedSection,
    deductions: CommissionDeductionsPanel,
    material_flags: HighMaterialCostPanel,
    archived: ArchivedTab,
  }[isContractAdmin && !CONTRACT_ADMIN_ALLOWED_TABS.includes(activeTab) ? 'overview' : activeTab];

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border bg-card p-6 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="flex items-center justify-center w-12 h-12 rounded-xl bg-primary/10 ring-1 ring-primary/20 shrink-0">
            <DollarSign className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Finance Hub</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Centralized financial operations, payments, and compliance</p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl border bg-card/80 backdrop-blur shadow-sm">
        {visibleTabs.map(({ id, label, icon: Icon }) => {
          let badge;
          let creditBadge = 0;
          if (id === 'contracts' && unsignedSoldCount > 0) badge = unsignedSoldCount;
          if (id === 'contracts' && creditsAppliedCount > 0) creditBadge = creditsAppliedCount;
          else if (id === 'compliance' && nonCompliantCount > 0) badge = nonCompliantCount;
          else if (id === 'payments' && overdueCount > 0) badge = overdueCount;
          else if (id === 'credits' && creditsAppliedCount > 0) badge = creditsAppliedCount;
          const isActive = activeTab === id;

          return (
            <button
              key={id}
              onClick={() => id === 'contracts' ? navigate('/signed-contracts') : id === 'quotes' ? navigate('/quotes') : id === 'commissions_payable' ? navigate('/reporting?tab=commissions') : setActiveTab(id)}
              className={`group flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-xl transition-all whitespace-nowrap ${
                isActive
                  ? 'bg-primary/10 text-primary ring-1 ring-primary/20'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
              }`}
            >
              <Icon className={`w-4 h-4 transition-colors ${isActive ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground'}`} />
              {label}
              {badge && (
                <span className="ml-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] rounded-full bg-primary text-primary-foreground text-xs font-bold px-1">
                  {badge}
                </span>
              )}
              {creditBadge > 0 && (
                <span className="ml-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] rounded-full bg-indigo-600 text-white text-xs font-bold px-1" title="Add-on contracts with credits applied">
                  {creditBadge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <ActiveComponent 
        unsignedCount={unsignedSoldCount}
        nonCompliantCount={nonCompliantCount}
        overdueCount={overdueCount}
      />
    </div>
  );
}