import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BarChart2, AlertTriangle, DollarSign, BellRing, FileText, PenLine, ShieldAlert, BookOpen, ClipboardList, Settings, BadgePercent } from 'lucide-react';
import CommissionAccuracyDashboard from '@/components/finance/CommissionAccuracyDashboard';
import { Card } from '@/components/ui/card';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import SecondPaymentReminders from '@/components/finance/SecondPaymentReminders';
import FinancePulseMetrics from '@/components/finance/FinancePulseMetrics';
import FinanceSmartSummary from '@/components/finance/FinanceSmartSummary';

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
    label: 'Overdue Payments',
    description: 'Track quotes with outstanding or overdue payments.',
    icon: AlertTriangle,
    path: '/overdue-payments',
    color: 'text-red-600',
    bg: 'bg-red-50',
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
  const [activeTab, setActiveTab] = useState('operations');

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

  const tabs = [
    { id: 'operations', label: 'Payment Operations', icon: DollarSign },
    { id: 'reporting', label: 'Reporting & Audits', icon: BarChart2 },
    { id: 'commission', label: 'Commission Accuracy', icon: BadgePercent },
  ];

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-foreground">Finance Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-1">Financial tools, reports, and weekly pulse metrics.</p>
      </div>

      {/* Smart Summary */}
      <FinanceSmartSummary />

      {/* Pulse Metrics */}
      <FinancePulseMetrics />

      {/* Tab Bar */}
      <div className="flex gap-1 border-b mb-6 overflow-x-auto">
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              activeTab === tab.id
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <tab.icon className="w-3.5 h-3.5" />
            {tab.label}
            {tab.id === 'operations' && nonCompliantCount > 0 && (
              <span className="ml-1 w-2 h-2 rounded-full bg-rose-500 inline-block" />
            )}
            {tab.id === 'operations' && unsignedSoldCount > 0 && (
              <span className="ml-1 px-1.5 py-0.5 rounded-full text-xs bg-amber-100 text-amber-700 font-semibold">{unsignedSoldCount}</span>
            )}
          </button>
        ))}
      </div>

      {activeTab === 'operations' && (
        <div className="space-y-8">
          <TileGrid cards={PAYMENT_OPS_CARDS} unsignedSoldCount={unsignedSoldCount} nonCompliantCount={nonCompliantCount} />
          <SecondPaymentReminders />
        </div>
      )}

      {activeTab === 'reporting' && (
        <TileGrid cards={REPORTING_CARDS} unsignedSoldCount={0} nonCompliantCount={0} />
      )}

      {activeTab === 'commission' && (
        <div>
          <div className="mb-6">
            <h2 className="text-lg font-semibold">Commission Accuracy Audit</h2>
            <p className="text-sm text-muted-foreground mt-1">Cross-references stored commission amounts against slab calculations for all sold quotes.</p>
          </div>
          <CommissionAccuracyDashboard />
        </div>
      )}
    </div>
  );
}