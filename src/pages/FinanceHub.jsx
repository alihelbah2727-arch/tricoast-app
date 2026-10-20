import React, { useState, useMemo, useEffect, useRef, Suspense } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  DollarSign, BarChart2, FileText, ShieldAlert, HardHat,
  CheckCircle2, AlertTriangle, FileSignature,
  CreditCard, Clock, ExternalLink, Send, Zap, Users, Search,
  Package, ShoppingCart, Percent, Bell, BookOpen, TrendingUp, ChevronRight, Receipt
} from 'lucide-react';
import { lazyRetry as lazy } from '@/lib/lazyRetry';
// Lazy-load the full-page tab components so the Finance Hub only downloads them
// when their tab is opened.
const Payroll = lazy(() => import('@/pages/Payroll'));
const FinanceJobSearch = lazy(() => import('@/components/finance/FinanceJobSearch'));
// The payment worklist is embedded in the Payments tab so verifying payments,
// editing dates, applying credits and paying commissions stay in the Hub.
const PaymentSummary = lazy(() => import('@/pages/PaymentSummary'));
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Input } from '@/components/ui/input';
import FinanceSmartSummary from '@/components/finance/FinanceSmartSummary';
import FinancePulseMetrics from '@/components/finance/FinancePulseMetrics';
import POPendingApprovals from '@/components/finance/POPendingApprovals';
import ContractRow from '@/components/finance/ContractRow';
import POAuditReport from '@/components/finance/POAuditReport';
import CreditsAppliedReport, { useCreditsApplied } from '@/components/finance/CreditsAppliedReport';
import ErpPosTab from '@/components/finance/ErpPosTab';
import SubcontractorInvoicesPanel from '@/components/finance/SubcontractorInvoicesPanel';
import SubcontractorPayablesPanel from '@/components/finance/SubcontractorPayablesPanel';
import CommissionDeductionsPanel from '@/components/finance/CommissionDeductionsPanel';
import HighMaterialCostPanel from '@/components/finance/HighMaterialCostPanel';
import { computeArchivedSet } from '@/lib/jobArchived';
import { useAuth } from '@/lib/AuthContext';
import moment from 'moment';

// Session state for the Hub: the open tab, each tab's list filters and the
// scroll position survive tab switches and returning to the page.
const TAB_KEY = 'finance-hub-tab';
const SCROLL_KEY = 'finance-hub-scroll';
const CONTRACTS_FILTER_KEY = 'finance-hub-contracts-filter';
const CONTRACTS_SEARCH_KEY = 'finance-hub-contracts-search';

const readSession = (key, fallback) => {
  try {
    const raw = sessionStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
};
const writeSession = (key, value) => {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable — state simply isn't carried over */
  }
};

// Single deduplicated quick-access grid (was two overlapping lists).
const QUICK_ACCESS = [
  { label: 'Payment Summary', description: 'All payment milestones', icon: DollarSign, path: '/payment-summary', color: 'text-emerald-600', bg: 'bg-emerald-50' },
  { label: 'Invoice Reconciliation', description: 'Match POs to invoices', icon: FileText, path: '/invoice-reconciliation', color: 'text-blue-600', bg: 'bg-blue-50' },
  { label: 'Overdue Payments', description: 'Jobs past 30 days', icon: Clock, path: '/overdue-payments', color: 'text-amber-600', bg: 'bg-amber-50' },
  { label: 'Payment Alerts', description: 'Outstanding alerts', icon: Bell, path: '/payment-alerts', color: 'text-rose-600', bg: 'bg-rose-50' },
  { label: 'Payment Holds', description: 'Non-compliant contractors', icon: ShieldAlert, path: '/payment-holds', color: 'text-orange-600', bg: 'bg-orange-50' },
  { label: 'PO Tracking', description: 'Track purchase orders', icon: Package, path: '/po-tracking', color: 'text-indigo-600', bg: 'bg-indigo-50' },
  { label: 'Purchasing', description: 'Purchasing dashboard', icon: ShoppingCart, path: '/purchasing', color: 'text-purple-600', bg: 'bg-purple-50' },
  { label: 'Tax Rate Settings', description: 'Configure tax rates', icon: Percent, path: '/tax-rates', color: 'text-teal-600', bg: 'bg-teal-50' },
  { label: 'Receipts', description: 'Browse receipts', icon: BookOpen, path: '/receipts', color: 'text-cyan-600', bg: 'bg-cyan-50' },
  { label: 'Commission Payable', description: 'Consultant commission payouts', icon: TrendingUp, path: '/reporting?tab=commissions&view=detail', color: 'text-emerald-600', bg: 'bg-emerald-50' },
  { label: 'Consultant Invoices', description: 'Consultant invoice tracking', icon: Receipt, path: '/reporting?tab=commissions&view=invoices', color: 'text-violet-600', bg: 'bg-violet-50' },
  { label: 'All Quotes', description: 'Browse all quotes', icon: FileText, path: '/quotes', color: 'text-slate-600', bg: 'bg-slate-50' },
  ];

function QuickAccessCard({ card }) {
  const navigate = useNavigate();
  return (
    <Card
      onClick={() => navigate(card.path)}
      className="p-3 cursor-pointer hover:shadow-md transition-all group border hover:border-primary/20 flex items-center gap-3"
    >
      <div className={`w-9 h-9 rounded-lg ${card.bg} flex items-center justify-center group-hover:scale-110 transition-transform shrink-0`}>
        <card.icon className={`w-4 h-4 ${card.color}`} />
      </div>
      <div className="min-w-0">
        <h3 className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors leading-tight truncate">{card.label}</h3>
        <p className="text-[11px] text-muted-foreground truncate">{card.description}</p>
      </div>
    </Card>
  );
}

// Shared query — sold quotes (active), used by multiple sections via React Query dedup.
function useActiveSoldQuotes() {
  return useQuery({
    queryKey: ['finance-active-sold-quotes'],
    queryFn: async () => {
      const [sold, soldPif] = await Promise.all([
        base44.entities.Quote.filter({ status: 'Sold' }, '-created_date', 1000),
        base44.entities.Quote.filter({ status: 'Sold Paid in Full' }, '-created_date', 500),
      ]);
      return [...sold, ...soldPif].filter(q => q.is_active !== false);
    },
    staleTime: 60000,
  });
}

// Action Center — the single inline actionable alert surface.
// Replaces the old Priority Attention banner + FinanceActionsActivity Action Items card.
function ActionCenter() {
  const navigate = useNavigate();
  const { data: quotes = [] } = useActiveSoldQuotes();
  const { data: restricted = [] } = useQuery({
    queryKey: ['finance-restricted-installers'],
    queryFn: () => base44.entities.Installer.filter({ is_restricted: true }),
  });
  const { data: expiredCreds = [] } = useQuery({
    queryKey: ['finance-expired-credentials'],
    queryFn: () => base44.entities.VendorCredential.filter({ status: 'Expired' }),
  });

  const unsigned = quotes.filter(q => !q.customer_signature && !q.rep_signature && !q.signed_contract_url).slice(0, 4);
  const overdue = quotes.filter(q => {
    if (!q.quote_date) return false;
    return Math.floor((Date.now() - new Date(q.quote_date).getTime()) / 86400000) > 30;
  }).slice(0, 4);
  const complianceIssues = restricted.length + expiredCreds.length;

  const hasAny = unsigned.length > 0 || overdue.length > 0 || complianceIssues > 0;

  if (!hasAny) {
    return (
      <Card className="p-6 border-emerald-200 bg-emerald-50/40">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 shrink-0" />
          <div>
            <p className="font-semibold text-emerald-900">All clear — no finance actions needed</p>
            <p className="text-sm text-emerald-700">Contracts signed, payments on track, contractors compliant</p>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
        <Zap className="w-4 h-4 text-primary" />
        <p className="text-sm font-semibold">Action Center</p>
        <span className="text-xs text-muted-foreground">— act on items directly, no page hopping</span>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x">
        {/* Unsigned contracts */}
        <div className="p-4">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1.5">
              <FileSignature className="w-3.5 h-3.5 text-rose-600" />
              <p className="text-xs font-semibold">Unsigned Contracts</p>
              <Badge className="bg-rose-600 text-white text-xs px-1.5 py-0">{unsigned.length}</Badge>
            </div>
            <button onClick={() => navigate('/signed-contracts')} className="text-xs text-primary hover:underline">All</button>
          </div>
          {unsigned.length === 0 ? (
            <p className="text-xs text-muted-foreground py-3">None — all signed.</p>
          ) : (
            <div className="space-y-1.5">
              {unsigned.map(q => (
                <div key={q.id} className="flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium truncate">{q.customer_name}</p>
                    <p className="text-[11px] text-muted-foreground truncate">{q.quote_number}</p>
                  </div>
                  <Link to={`/quote/${q.id}`}>
                    <button className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-rose-50 text-rose-700 hover:bg-rose-100 transition-colors shrink-0">
                      <Send className="w-3 h-3" />Send
                    </button>
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Overdue payments */}
        <div className="p-4">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1.5">
              <DollarSign className="w-3.5 h-3.5 text-amber-600" />
              <p className="text-xs font-semibold">Overdue Payments</p>
              <Badge className="bg-amber-600 text-white text-xs px-1.5 py-0">{overdue.length}</Badge>
            </div>
            <button onClick={() => navigate('/payment-summary')} className="text-xs text-primary hover:underline">All</button>
          </div>
          {overdue.length === 0 ? (
            <p className="text-xs text-muted-foreground py-3">None — all current.</p>
          ) : (
            <div className="space-y-1.5">
              {overdue.map(q => {
                const days = Math.floor((Date.now() - new Date(q.quote_date).getTime()) / 86400000);
                return (
                  <div key={q.id} className="flex items-center gap-2">
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium truncate">{q.customer_name}</p>
                      <p className="text-[11px] text-muted-foreground truncate">{days}d overdue</p>
                    </div>
                    <Link to={`/quote/${q.id}`}>
                      <button className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-amber-50 text-amber-700 hover:bg-amber-100 transition-colors shrink-0">
                        <CreditCard className="w-3 h-3" />Collect
                      </button>
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Compliance */}
        <div className="p-4">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-orange-600" />
              <p className="text-xs font-semibold">Compliance Issues</p>
              <Badge className="bg-orange-600 text-white text-xs px-1.5 py-0">{complianceIssues}</Badge>
            </div>
            <button onClick={() => navigate('/payment-holds')} className="text-xs text-primary hover:underline">All</button>
          </div>
          {complianceIssues === 0 ? (
            <p className="text-xs text-muted-foreground py-3">None — all compliant.</p>
          ) : (
            <div className="space-y-1.5 text-xs">
              {restricted.length > 0 && (
                <div className="flex items-center gap-2">
                  <span className="p-1.5 rounded-md bg-orange-50 shrink-0"><HardHat className="w-3 h-3 text-orange-600" /></span>
                  <span className="flex-1">{restricted.length} restricted installer(s)</span>
                </div>
              )}
              {expiredCreds.length > 0 && (
                <div className="flex items-center gap-2">
                  <span className="p-1.5 rounded-md bg-rose-50 shrink-0"><ShieldAlert className="w-3 h-3 text-rose-600" /></span>
                  <span className="flex-1">{expiredCreds.length} expired credential(s)</span>
                </div>
              )}
              <Button size="sm" variant="destructive" className="h-7 w-full text-xs gap-1 mt-1" onClick={() => navigate('/payment-holds')}>
                Review Holds <ChevronRight className="w-3 h-3" />
              </Button>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

function RecentActivity() {
  const navigate = useNavigate();
  const { data: activities = [] } = useQuery({
    queryKey: ['finance-recent-activity'],
    queryFn: async () => {
      const [reports, quotes] = await Promise.all([
        base44.entities.QuoteReport.list('-payment_1_date', 50),
        base44.entities.Quote.filter({ status: 'Sold' }, '-quote_date', 50),
      ]);
      const out = [];
      reports.forEach(r => {
        if (r.payment_1_verified && r.payment_1_date) {
          const q = quotes.find(x => x.id === r.quote_id);
          out.push({ type: 'payment', desc: `P1 verified — ${q?.customer_name || 'Job'}`, ts: r.payment_1_date, id: q?.id, num: q?.quote_number });
        }
        if (r.payment_2_verified && r.payment_2_date) {
          const q = quotes.find(x => x.id === r.quote_id);
          out.push({ type: 'payment', desc: `P2 verified — ${q?.customer_name || 'Job'}`, ts: r.payment_2_date, id: q?.id, num: q?.quote_number });
        }
      });
      quotes.forEach(q => {
        if (q.customer_signature && q.customer_signature_date) {
          out.push({ type: 'contract', desc: `Signed — ${q.customer_name}`, ts: q.customer_signature_date, id: q.id, num: q.quote_number });
        }
        if (q.status === 'Sold' && q.quote_date) {
          const days = Math.floor((Date.now() - new Date(q.quote_date).getTime()) / 86400000);
          if (days <= 7) out.push({ type: 'sold', desc: `Sold — ${q.customer_name}`, ts: q.quote_date, id: q.id, num: q.quote_number });
        }
      });
      out.sort((a, b) => new Date(b.ts) - new Date(a.ts));
      return out.slice(0, 6);
    },
    staleTime: 60000,
  });

  const ICON = {
    payment: { i: CheckCircle2, c: 'text-emerald-600', b: 'bg-emerald-50' },
    contract: { i: FileSignature, c: 'text-blue-600', b: 'bg-blue-50' },
    sold: { i: DollarSign, c: 'text-amber-600', b: 'bg-amber-50' },
  };

  if (activities.length === 0) return null;
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-semibold text-sm">Recent Activity</h3>
        <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => navigate('/quotes')}>View All</Button>
      </div>
      <div className="space-y-1">
        {activities.map((a, idx) => {
          const cfg = ICON[a.type] || ICON.sold;
          return (
            <button
              key={idx}
              onClick={() => a.id && navigate(`/quote/${a.id}`)}
              className="w-full flex items-center gap-2.5 py-2 px-1 rounded-lg hover:bg-muted/40 transition-colors text-left"
            >
              <div className={`w-7 h-7 rounded-lg ${cfg.b} flex items-center justify-center shrink-0`}>
                <cfg.i className={`w-3.5 h-3.5 ${cfg.c}`} />
              </div>
              <p className="text-xs font-medium flex-1 truncate">{a.desc}</p>
              <span className="text-[11px] text-muted-foreground shrink-0">{moment(a.ts).format('MMM D')}</span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

function OverviewTab() {
  return (
    <div className="space-y-6">
      <FinanceSmartSummary />
      <ActionCenter />
      <FinancePulseMetrics />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">Quick Access</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {QUICK_ACCESS.map((card, idx) => (
              <QuickAccessCard key={idx} card={card} />
            ))}
          </div>
        </div>
        <RecentActivity />
      </div>
    </div>
  );
}

// Unified Contracts tab — folds in Archived (via filter) + Credits. No more separate tabs.
function ContractsTab({ unsignedCount }) {
  const navigate = useNavigate();
  // Filter and search survive tab switches (and a return to the Hub) so the
  // same list doesn't have to be rebuilt every time.
  const [filter, setFilter] = useState(() => readSession(CONTRACTS_FILTER_KEY, 'All'));
  const [search, setSearch] = useState(() => readSession(CONTRACTS_SEARCH_KEY, ''));

  useEffect(() => { writeSession(CONTRACTS_FILTER_KEY, filter); }, [filter]);
  useEffect(() => { writeSession(CONTRACTS_SEARCH_KEY, search); }, [search]);

  const { data: quotes = [] } = useActiveSoldQuotes();
  const { data: reports = [] } = useQuery({
    queryKey: ['finance-contract-reports'],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 2000),
    staleTime: 60000,
  });
  const archivedSet = useMemo(() => computeArchivedSet(quotes, reports), [quotes, reports]);
  const reportMap = useMemo(() => { const m = {}; reports.forEach(r => { if (r.quote_id) m[r.quote_id] = r; }); return m; }, [reports]);

  const active = quotes.filter(q => !archivedSet.has(q.id));
  const archived = quotes.filter(q => archivedSet.has(q.id));

  const base = useMemo(() => {
    if (filter === 'Unsigned') return active.filter(q => !q.customer_signature && !q.signed_contract_url);
    if (filter === 'Signed') return active.filter(q => q.customer_signature || q.signed_contract_url);
    if (filter === 'Add-On') return active.filter(q => !!q.parent_quote_id);
    if (filter === 'Archived') return archived;
    return active;
  }, [filter, active, archived]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return base;
    return base.filter(q =>
      q.customer_name?.toLowerCase().includes(term) ||
      q.quote_number?.toLowerCase().includes(term) ||
      q.sales_rep_name?.toLowerCase().includes(term)
    );
  }, [base, search]);

  const counts = {
    All: active.length,
    Unsigned: active.filter(q => !q.customer_signature && !q.signed_contract_url).length,
    Signed: active.filter(q => q.customer_signature || q.signed_contract_url).length,
    'Add-On': active.filter(q => !!q.parent_quote_id).length,
    Archived: archived.length,
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Contract Management</h2>
          <p className="text-sm text-muted-foreground">Signed, unsigned, add-ons & archived — all in one place</p>
        </div>
        <Button onClick={() => navigate('/signed-contracts')} variant="outline" size="sm">
          Full Page <ExternalLink className="w-3.5 h-3.5 ml-1" />
        </Button>
      </div>

      {unsignedCount > 0 && (
        <Card className="p-3 border-amber-200 bg-amber-50/40 flex items-center gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <p className="text-sm text-amber-800 flex-1">{unsignedCount} sold jobs still need a signed contract.</p>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setFilter('Unsigned')}>Show unsigned</Button>
        </Card>
      )}

      <CreditsAppliedReport />

      <Card className="p-4">
        <div className="relative mb-3">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search contracts by customer, quote #, or consultant..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9 h-9"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5 mb-3">
          {Object.entries(counts).map(([key, cnt]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${filter === key ? 'bg-primary text-primary-foreground shadow-sm' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
            >
              {key} ({cnt})
            </button>
          ))}
        </div>
        <div className="space-y-1 max-h-[28rem] overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              {search ? 'No contracts match this search.' : 'No contracts match this filter.'}
            </p>
          ) : filtered.slice(0, 50).map(q => (
            <ContractRow key={q.id} quote={q} report={reportMap[q.id]} archived={filter === 'Archived'} />
          ))}
          {filtered.length > 50 && (
            <p className="text-xs text-muted-foreground text-center py-2">+ {filtered.length - 50} more — <button onClick={() => navigate('/signed-contracts')} className="text-primary hover:underline">view full page</button></p>
          )}
        </div>
      </Card>
    </div>
  );
}

// Payments tab — the work surface itself. Approvals, payment verification,
// credits and commission payouts all happen in place instead of behind a page
// hop that also resets the list the user was working through.
function PaymentsTab() {
  const navigate = useNavigate();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Payments & Approvals</h2>
          <p className="text-sm text-muted-foreground">Approve POs and settle payments, credits and commissions here</p>
        </div>
        <Button onClick={() => navigate('/reporting?tab=commissions&view=detail')} variant="outline" size="sm">
          Commissions Payable <TrendingUp className="w-3.5 h-3.5 ml-1" />
        </Button>
      </div>

      {/* PO sign-off: approve or reject inline, or clear several at once */}
      <POPendingApprovals allowBulk />

      {/* Payment worklist — collected vs outstanding with inline P1/P2/P3 actions */}
      <Suspense fallback={<div className="flex justify-center py-16"><div className="w-7 h-7 border-[3px] border-muted border-t-primary rounded-full animate-spin" /></div>}>
        <PaymentSummary />
      </Suspense>

      <CommissionDeductionsPanel />
    </div>
  );
}

// Unified Subcontractors tab — compliance + invoices + holds/payments links.
function SubcontractorsTab({ nonCompliantCount }) {
  const navigate = useNavigate();
  const { data: restricted = [] } = useQuery({
    queryKey: ['finance-restricted-installers'],
    queryFn: () => base44.entities.Installer.filter({ is_restricted: true }),
  });
  const { data: expiredCreds = [] } = useQuery({
    queryKey: ['finance-expired-credentials'],
    queryFn: () => base44.entities.VendorCredential.filter({ status: 'Expired' }),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Subcontractors & Compliance</h2>
          <p className="text-sm text-muted-foreground">Payments, invoices and compliance holds</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => navigate('/subcontractor-payments')} variant="outline" size="sm">Payments <HardHat className="w-3.5 h-3.5 ml-1" /></Button>
          <Button onClick={() => navigate('/payment-holds')} variant="outline" size="sm">Holds <ShieldAlert className="w-3.5 h-3.5 ml-1" /></Button>
        </div>
      </div>

      {nonCompliantCount > 0 ? (
        <Card className="p-4 border-rose-200 bg-rose-50/50">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
            <div className="flex-1">
              <p className="text-sm font-semibold text-rose-900">{nonCompliantCount} compliance issue(s)</p>
              <p className="text-xs text-rose-700">{restricted.length} restricted installer(s) · {expiredCreds.length} expired credential(s)</p>
            </div>
            <Button variant="destructive" size="sm" onClick={() => navigate('/payment-holds')}>Review Now</Button>
          </div>
        </Card>
      ) : (
        <Card className="p-4 border-emerald-200 bg-emerald-50/40 flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <p className="text-sm text-emerald-800">All contractors compliant — no active payment holds.</p>
        </Card>
      )}

      <SubcontractorPayablesPanel />
      <SubcontractorInvoicesPanel />
    </div>
  );
}

// Unified Reports tab — PO audit + material flags + ERP/POS + links.
function ReportsTab() {
  const navigate = useNavigate();
  const [showErpPos, setShowErpPos] = useState(false);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Reports & Analytics</h2>
          <p className="text-sm text-muted-foreground">PO audit, material flags, ERP/POS and financial reports</p>
        </div>
        <Button onClick={() => navigate('/reporting')} variant="outline" size="sm">Open Reporting <BarChart2 className="w-3.5 h-3.5 ml-1" /></Button>
      </div>

      <HighMaterialCostPanel />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card
          onClick={() => navigate('/receipts')}
          className="p-4 cursor-pointer hover:shadow-md transition-all group border hover:border-primary/20 flex items-center gap-3"
        >
          <div className="w-10 h-10 rounded-lg bg-purple-50 flex items-center justify-center group-hover:scale-110 transition-transform shrink-0">
            <BookOpen className="w-5 h-5 text-purple-600" />
          </div>
          <div>
            <h3 className="text-sm font-semibold group-hover:text-primary transition-colors">Receipt Breakdown</h3>
            <p className="text-xs text-muted-foreground">Browse and manage receipts</p>
          </div>
        </Card>
        <Card
          onClick={() => setShowErpPos(s => !s)}
          className="p-4 cursor-pointer hover:shadow-md transition-all group border hover:border-primary/20 flex items-center gap-3"
        >
          <div className="w-10 h-10 rounded-lg bg-cyan-50 flex items-center justify-center group-hover:scale-110 transition-transform shrink-0">
            <Zap className="w-5 h-5 text-cyan-600" />
          </div>
          <div>
            <h3 className="text-sm font-semibold group-hover:text-primary transition-colors">ERP & POS Analytics</h3>
            <p className="text-xs text-muted-foreground">{showErpPos ? 'Hide panel' : 'View analytics'}</p>
          </div>
        </Card>
      </div>

      <POAuditReport />

      {showErpPos && <ErpPosTab />}
    </div>
  );
}

const FINANCE_HUB_TABS = [
  { id: 'overview', label: 'Overview', icon: BarChart2 },
  { id: 'job-search', label: 'Job Search', icon: Search },
  { id: 'contracts', label: 'Contracts', icon: FileSignature },
  { id: 'payments', label: 'Payments', icon: DollarSign },
  { id: 'subcontractors', label: 'Subcontractors', icon: HardHat },
  { id: 'reports', label: 'Reports', icon: TrendingUp },
  { id: 'payroll', label: 'Payroll', icon: Users },
];

const CONTRACT_ADMIN_ALLOWED_TABS = ['overview', 'contracts', 'payments', 'subcontractors'];

// Summary queries the Hub itself displays. Work done in another tab (payments,
// contracts) moves these numbers, so they are refreshed on leaving those tabs
// instead of showing a stale count.
const HUB_SUMMARY_KEYS = [
  ['unsigned-sold-contracts'],
  ['finance-overdue-payments'],
  ['finance-non-compliant'],
  ['finance-active-sold-quotes'],
  ['finance-restricted-installers'],
  ['finance-expired-credentials'],
];

export default function FinanceHub() {
  const [activeTab, setActiveTab] = useState(() => readSession(TAB_KEY, 'overview'));
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const restoringScrollRef = useRef(false);
  const { user } = useAuth();
  const isContractAdmin = user?.role === 'contract_admin';
  const visibleTabs = isContractAdmin
    ? FINANCE_HUB_TABS.filter(t => CONTRACT_ADMIN_ALLOWED_TABS.includes(t.id))
    : FINANCE_HUB_TABS;

  // A remembered tab this role can't see falls back to the Overview.
  useEffect(() => {
    if (!visibleTabs.some(t => t.id === activeTab)) setActiveTab('overview');
  }, [visibleTabs, activeTab]);

  // Put the page back where the user left this tab. The list tabs are still
  // filling in, so the position is re-applied as the page grows taller rather
  // than fighting a user who scrolls in the meantime.
  useEffect(() => {
    const target = readSession(SCROLL_KEY, {})[activeTab] || 0;
    if (!target) return;
    restoringScrollRef.current = true;
    const startedAt = Date.now();
    // A tab switch leaves the previous tab's scroll behind, so the position is
    // set on the first pass and again whenever new content lands (a heavy tab
    // keeps filling in for a few seconds). Between those it stays put, so a
    // user who scrolls in the meantime is never pulled back.
    let first = true;
    let lastHeight = 0;
    let lastPos = -1;
    let stable = 0;
    let timer;
    const apply = () => {
      const height = document.documentElement.scrollHeight;
      const grew = height !== lastHeight;
      if (first || grew) {
        window.scrollTo({ top: target });
        lastHeight = height;
      }
      const pos = Math.round(window.scrollY);
      stable = (Math.abs(pos - target) <= 20 || (pos === lastPos && !grew)) ? stable + 1 : 0;
      lastPos = pos;
      first = false;
      if (stable < 4 && Date.now() - startedAt < 5000) {
        timer = setTimeout(apply, 150);
      } else {
        restoringScrollRef.current = false;
      }
    };
    apply();
    return () => clearTimeout(timer);
  }, [activeTab]);

  useEffect(() => {
    let timer;
    const onScroll = () => {
      if (restoringScrollRef.current) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        const map = readSession(SCROLL_KEY, {});
        const y = Math.round(window.scrollY || 0);
        if (map[activeTab] !== y) {
          map[activeTab] = y;
          writeSession(SCROLL_KEY, map);
        }
      }, 200);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
    };
  }, [activeTab]);

  const goToTab = (id) => {
    if (id === activeTab) return;
    const map = readSession(SCROLL_KEY, {});
    map[activeTab] = Math.round(window.scrollY || 0);
    writeSession(SCROLL_KEY, map);
    writeSession(TAB_KEY, id);
    if (['payments', 'contracts'].includes(activeTab)) {
      HUB_SUMMARY_KEYS.forEach(key => queryClient.invalidateQueries({ queryKey: key }));
    }
    setActiveTab(id);
  };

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
        return Math.floor((Date.now() - new Date(q.quote_date).getTime()) / 86400000) > 30;
      }).length;
    },
  });

  const ActiveComponent = {
    overview: OverviewTab,
    'job-search': FinanceJobSearch,
    contracts: ContractsTab,
    payments: PaymentsTab,
    subcontractors: SubcontractorsTab,
    reports: ReportsTab,
    payroll: Payroll,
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
          if (id === 'contracts' && unsignedSoldCount > 0) badge = unsignedSoldCount;
          else if (id === 'subcontractors' && nonCompliantCount > 0) badge = nonCompliantCount;
          else if (id === 'payments' && overdueCount > 0) badge = overdueCount;
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              onClick={() => goToTab(id)}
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
            </button>
          );
        })}
      </div>

      <Suspense fallback={<div className="flex justify-center py-20"><div className="w-7 h-7 border-[3px] border-muted border-t-primary rounded-full animate-spin" /></div>}>
        <ActiveComponent
          unsignedCount={unsignedSoldCount}
          nonCompliantCount={nonCompliantCount}
          overdueCount={overdueCount}
        />
      </Suspense>
    </div>
  );
}