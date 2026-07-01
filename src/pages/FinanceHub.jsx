import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  DollarSign, BarChart2, FileText, ShieldAlert, HardHat, Search,
  CheckCircle2, AlertTriangle, FileSignature, BookOpen, TrendingUp,
  CreditCard, Calendar, Clock
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import FinanceSmartSummary from '@/components/finance/FinanceSmartSummary';
import FinancePulseMetrics from '@/components/finance/FinancePulseMetrics';
import RegionalRevenueChart from '@/components/finance/RegionalRevenueChart';
import FinanceActionsActivity from '@/components/finance/FinanceActionsActivity';

const FINANCE_HUB_TABS = [
  { id: 'overview', label: 'Overview', icon: BarChart2 },
  { id: 'payments', label: 'Payments', icon: DollarSign },
  { id: 'contracts', label: 'Contracts', icon: FileSignature },
  { id: 'subcontractors', label: 'Subcontractors', icon: HardHat },
  { id: 'compliance', label: 'Compliance', icon: ShieldAlert },
  { id: 'reports', label: 'Reports', icon: TrendingUp },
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
];

function QuickActionCard({ card, badge }) {
  const navigate = useNavigate();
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
  return (
    <div className="space-y-6">
      <FinanceSmartSummary />
      <FinancePulseMetrics />
      
      <div>
        <h2 className="text-lg font-semibold mb-4">Quick Access</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {QUICK_ACTIONS.map((card, idx) => {
            let badge;
            if (card.label === 'Signed Contracts' && unsignedCount > 0) badge = `${unsignedCount} unsigned`;
            else if (card.label === 'Payment Holds' && nonCompliantCount > 0) badge = `${nonCompliantCount} flagged`;
            else if (card.label === 'Payment Summary' && overdueCount > 0) badge = `${overdueCount} overdue`;
            return <QuickActionCard key={idx} card={card} badge={badge} />;
          })}
        </div>
      </div>

      <FinanceActionsActivity />
      
      <RegionalRevenueChart />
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
        <QuickActionCard card={QUICK_ACTIONS[1]} />
        <QuickActionCard card={QUICK_ACTIONS[3]} />
        <QuickActionCard card={QUICK_ACTIONS[4]} />
      </div>
    </div>
  );
}

function ContractsTab({ unsignedCount }) {
  const navigate = useNavigate();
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
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <Card className="p-5 border-emerald-200 bg-emerald-50/50">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-100 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-emerald-700">Signed</p>
              <p className="text-xs text-emerald-600">Ready for scheduling</p>
            </div>
          </div>
        </Card>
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

function ReportsTab() {
  const navigate = useNavigate();
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Financial Reports</h2>
          <p className="text-sm text-muted-foreground">Analytics and breakdowns</p>
        </div>
        <Button onClick={() => navigate('/reporting')} variant="outline" size="sm">
          Open Reports <BarChart2 className="w-3.5 h-3.5 ml-1" />
        </Button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
      </div>
    </div>
  );
}

export default function FinanceHub() {
  const [activeTab, setActiveTab] = useState('overview');
  const navigate = useNavigate();

  const { data: unsignedSoldCount = 0 } = useQuery({
    queryKey: ['unsigned-sold-contracts'],
    queryFn: async () => {
      const soldQuotes = await base44.entities.Quote.filter({ status: 'Sold' }, '-created_date', 500);
      return soldQuotes.filter(q => q.is_active !== false && !q.signed_contract_url && !q.customer_signature).length;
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

  const { data: overdueCount = 0 } = useQuery({
    queryKey: ['finance-overdue-payments'],
    queryFn: async () => {
      const quotes = await base44.entities.Quote.filter({ status: 'Sold' }, '-created_date', 500);
      return quotes.filter(q => {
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
  }[activeTab];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Finance Hub</h1>
        <p className="text-sm text-muted-foreground mt-1">Centralized financial operations, payments, and compliance</p>
      </div>

      <div className="flex gap-1 bg-muted p-1 rounded-xl overflow-x-auto">
        {FINANCE_HUB_TABS.map(({ id, label, icon: Icon }) => {
          let badge;
          if (id === 'contracts' && unsignedSoldCount > 0) badge = unsignedSoldCount;
          else if (id === 'compliance' && nonCompliantCount > 0) badge = nonCompliantCount;
          else if (id === 'payments' && overdueCount > 0) badge = overdueCount;
          
          return (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                activeTab === id 
                  ? 'bg-background shadow text-foreground' 
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
              {badge && (
                <span className="ml-1 inline-flex items-center justify-center min-w-[18px] h-[18px] rounded-full bg-primary text-primary-foreground text-xs font-bold px-1">
                  {badge}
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