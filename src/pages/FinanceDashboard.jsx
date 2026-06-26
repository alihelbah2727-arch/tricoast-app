import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BarChart2, AlertTriangle, DollarSign, FileText, PenLine, ShieldAlert, BookOpen, HardHat, BellRing, FileSignature, CreditCard, Mail, TrendingUp } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import SecondPaymentReminders from '@/components/finance/SecondPaymentReminders';
import FinancePulseMetrics from '@/components/finance/FinancePulseMetrics';
import FinanceSmartSummary from '@/components/finance/FinanceSmartSummary';
import RegionalRevenueChart from '@/components/finance/RegionalRevenueChart';

const FINANCE_HUB_TABS = [
  { id: 'overview', label: 'Overview', icon: BarChart2 },
  { id: 'payments', label: 'Payments', icon: DollarSign },
  { id: 'contracts', label: 'Contracts', icon: FileSignature },
  { id: 'subcontractors', label: 'Subcontractors', icon: HardHat },
  { id: 'reconciliation', label: 'Reconciliation', icon: FileText },
  { id: 'compliance', label: 'Compliance', icon: ShieldAlert },
  { id: 'reports', label: 'Reports', icon: TrendingUp },
];

const PAYMENT_OPS_CARDS = [
  {
    label: 'Payment Holds',
    description: 'Non-compliant contractors/vendors on payment hold.',
    icon: ShieldAlert,
    path: '/payment-holds',
    color: 'text-rose-600',
    bg: 'bg-rose-50',
  },
  {
    label: 'Payment Summary',
    description: 'Overview of all payment milestones across sold quotes.',
    icon: DollarSign,
    path: '/payment-summary',
    color: 'text-emerald-600',
    bg: 'bg-emerald-50',
  },
  {
    label: 'Subcontractor Payments',
    description: 'Manage and track payments owed to subcontractors.',
    icon: HardHat,
    path: '/subcontractor-payments',
    color: 'text-amber-600',
    bg: 'bg-amber-50',
  },
  {
    label: 'Signed Contracts',
    description: 'View and manage all signed customer contracts.',
    icon: PenLine,
    path: '/signed-contracts',
    color: 'text-teal-600',
    bg: 'bg-teal-50',
  },
];

const REPORTING_CARDS = [
  {
    label: 'Reporting',
    description: 'View financial reports and commission breakdowns.',
    icon: BarChart2,
    path: '/reporting',
    color: 'text-blue-600',
    bg: 'bg-blue-50',
  },
  {
    label: 'Receipt Breakdown',
    description: 'Browse and manage uploaded receipts by category.',
    icon: FileText,
    path: '/receipts',
    color: 'text-purple-600',
    bg: 'bg-purple-50',
  },
  {
    label: 'SOPs & Training',
    description: 'View your role-specific standard operating procedures and guides.',
    icon: BookOpen,
    path: '/system-docs',
    color: 'text-orange-600',
    bg: 'bg-orange-50',
  },
];

function TileGrid({ cards, unsignedSoldCount, nonCompliantCount }) {
  const navigate = useNavigate();
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
      {cards.map((card) => (
        <Card
          key={card.path}
          onClick={() => navigate(card.path)}
          className="p-6 cursor-pointer hover:shadow-md transition-shadow group"
        >
          <div className="flex items-start justify-between mb-4">
            <div className={`w-12 h-12 rounded-xl ${card.bg} flex items-center justify-center`}>
              <card.icon className={`w-6 h-6 ${card.color}`} />
            </div>
            {card.label === 'Signed Contracts' && unsignedSoldCount > 0 && (
              <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                {unsignedSoldCount} unsigned
              </span>
            )}
            {card.label === 'Payment Holds' && nonCompliantCount > 0 && (
              <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 border border-rose-200">
                {nonCompliantCount} flagged
              </span>
            )}
          </div>
          <h2 className="text-base font-semibold text-foreground group-hover:text-primary transition-colors">
            {card.label}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">{card.description}</p>
          {card.label === 'Signed Contracts' && unsignedSoldCount > 0 && (
            <p className="text-xs text-amber-700 mt-2 font-medium">⚠ {unsignedSoldCount} sold job{unsignedSoldCount !== 1 ? 's' : ''} missing a signed contract</p>
          )}
        </Card>
      ))}
    </div>
  );
}

export default function FinanceDashboard() {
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-foreground">Finance Hub</h1>
        <p className="text-sm text-muted-foreground mt-1">Centralized financial operations, payments, contracts, and reporting</p>
      </div>

      {/* Smart Summary */}
      <FinanceSmartSummary />

      {/* Pulse Metrics */}
      <FinancePulseMetrics />

      {/* Tab Bar */}
      <div className="flex gap-1 bg-muted p-1 rounded-xl overflow-x-auto">
        {FINANCE_HUB_TABS.map(({ id, label, icon: Icon }) => {
          const badge = id === 'contracts' && unsignedSoldCount > 0 ? unsignedSoldCount
            : id === 'compliance' && nonCompliantCount > 0 ? nonCompliantCount
            : null;
          return (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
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

      {/* Tab Content */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <RegionalRevenueChart />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {PAYMENT_OPS_CARDS.map((card) => (
              <Card
                key={card.path}
                onClick={() => navigate(card.path)}
                className="p-6 cursor-pointer hover:shadow-md transition-shadow group"
              >
                <div className="flex items-start justify-between mb-4">
                  <div className={`w-12 h-12 rounded-xl ${card.bg} flex items-center justify-center`}>
                    <card.icon className={`w-6 h-6 ${card.color}`} />
                  </div>
                  {card.label === 'Signed Contracts' && unsignedSoldCount > 0 && (
                    <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                      {unsignedSoldCount} unsigned
                    </span>
                  )}
                  {card.label === 'Payment Holds' && nonCompliantCount > 0 && (
                    <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 border border-rose-200">
                      {nonCompliantCount} flagged
                    </span>
                  )}
                </div>
                <h2 className="text-base font-semibold text-foreground group-hover:text-primary transition-colors">
                  {card.label}
                </h2>
                <p className="text-sm text-muted-foreground mt-1">{card.description}</p>
              </Card>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'payments' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              { label: 'Payment Summary', path: '/payment-summary', icon: DollarSign, desc: 'All payment milestones' },
              { label: 'Payment Alerts', path: '/payment-alerts', icon: BellRing, desc: '2nd payment reminders' },
              { label: 'Payment Holds', path: '/payment-holds', icon: ShieldAlert, desc: 'Non-compliant contractors' },
            ].map((item) => (
              <Card key={item.path} onClick={() => navigate(item.path)} className="p-6 cursor-pointer hover:shadow-md transition-shadow">
                <div className={`w-12 h-12 rounded-xl bg-emerald-50 flex items-center justify-center mb-4`}>
                  <item.icon className="w-6 h-6 text-emerald-600" />
                </div>
                <h3 className="text-base font-semibold">{item.label}</h3>
                <p className="text-sm text-muted-foreground mt-1">{item.desc}</p>
              </Card>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'contracts' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              { label: 'Signed Contracts', path: '/signed-contracts', icon: FileSignature, desc: 'Manage signed contracts', badge: unsignedSoldCount },
              { label: 'Overdue Payments', path: '/overdue-payments', icon: AlertTriangle, desc: 'Track overdue invoices' },
            ].map((item) => (
              <Card key={item.path} onClick={() => navigate(item.path)} className="p-6 cursor-pointer hover:shadow-md transition-shadow relative">
                {item.badge > 0 && (
                  <span className="absolute top-4 right-4 inline-flex items-center px-2 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                    {item.badge}
                  </span>
                )}
                <div className={`w-12 h-12 rounded-xl bg-teal-50 flex items-center justify-center mb-4`}>
                  <item.icon className="w-6 h-6 text-teal-600" />
                </div>
                <h3 className="text-base font-semibold">{item.label}</h3>
                <p className="text-sm text-muted-foreground mt-1">{item.desc}</p>
              </Card>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'subcontractors' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              { label: 'Subcontractor Payments', path: '/subcontractor-payments', icon: HardHat, desc: 'Manage contractor payouts' },
              { label: 'Vendors', path: '/vendors', icon: CreditCard, desc: 'Vendor directory & POs' },
            ].map((item) => (
              <Card key={item.path} onClick={() => navigate(item.path)} className="p-6 cursor-pointer hover:shadow-md transition-shadow">
                <div className={`w-12 h-12 rounded-xl bg-amber-50 flex items-center justify-center mb-4`}>
                  <item.icon className="w-6 h-6 text-amber-600" />
                </div>
                <h3 className="text-base font-semibold">{item.label}</h3>
                <p className="text-sm text-muted-foreground mt-1">{item.desc}</p>
              </Card>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'reconciliation' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              { label: 'Invoice Reconciliation', path: '/invoice-reconciliation', icon: FileText, desc: 'PO vs invoice matching' },
              { label: 'Receipt Breakdown', path: '/receipts', icon: FileText, desc: 'Browse receipts by category' },
              { label: 'PO Tracking', path: '/po-tracking', icon: CreditCard, desc: 'Track purchase orders' },
            ].map((item) => (
              <Card key={item.path} onClick={() => navigate(item.path)} className="p-6 cursor-pointer hover:shadow-md transition-shadow">
                <div className={`w-12 h-12 rounded-xl bg-purple-50 flex items-center justify-center mb-4`}>
                  <item.icon className="w-6 h-6 text-purple-600" />
                </div>
                <h3 className="text-base font-semibold">{item.label}</h3>
                <p className="text-sm text-muted-foreground mt-1">{item.desc}</p>
              </Card>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'compliance' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              { label: 'Payment Holds', path: '/payment-holds', icon: ShieldAlert, desc: 'Restricted contractors', badge: nonCompliantCount },
              { label: 'Email Logs', path: '/email-logs', icon: Mail, desc: 'Track sent emails' },
              { label: 'System Docs', path: '/system-docs', icon: BookOpen, desc: 'SOPs & training guides' },
            ].map((item) => (
              <Card key={item.path} onClick={() => navigate(item.path)} className="p-6 cursor-pointer hover:shadow-md transition-shadow relative">
                {item.badge > 0 && (
                  <span className="absolute top-4 right-4 inline-flex items-center px-2 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 border border-rose-200">
                    {item.badge}
                  </span>
                )}
                <div className={`w-12 h-12 rounded-xl bg-rose-50 flex items-center justify-center mb-4`}>
                  <item.icon className="w-6 h-6 text-rose-600" />
                </div>
                <h3 className="text-base font-semibold">{item.label}</h3>
                <p className="text-sm text-muted-foreground mt-1">{item.desc}</p>
              </Card>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'reports' && (
        <div className="space-y-6">
          <RegionalRevenueChart />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              { label: 'Reporting', path: '/reporting', icon: BarChart2, desc: 'Financial reports & commissions' },
              { label: 'Lead Performance', path: '/lead-performance', icon: TrendingUp, desc: 'Sales metrics & analytics' },
              { label: 'SOPs & Training', path: '/system-docs', icon: BookOpen, desc: 'Guides & documentation' },
            ].map((item) => (
              <Card key={item.path} onClick={() => navigate(item.path)} className="p-6 cursor-pointer hover:shadow-md transition-shadow">
                <div className={`w-12 h-12 rounded-xl bg-blue-50 flex items-center justify-center mb-4`}>
                  <item.icon className="w-6 h-6 text-blue-600" />
                </div>
                <h3 className="text-base font-semibold">{item.label}</h3>
                <p className="text-sm text-muted-foreground mt-1">{item.desc}</p>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}