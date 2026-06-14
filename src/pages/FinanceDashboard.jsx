import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BarChart2, AlertTriangle, DollarSign, BellRing, FileText, PenLine, ShieldAlert, BookOpen, TrendingUp, Layers, ClipboardList } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import SecondPaymentReminders from '@/components/finance/SecondPaymentReminders';
import FinancePulseMetrics from '@/components/finance/FinancePulseMetrics';

const PAYMENT_OPS_CARDS = [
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
    badge: true,
  },
  {
    label: 'Payment Holds',
    description: 'Non-compliant contractors/vendors on payment hold.',
    icon: ShieldAlert,
    path: '/payment-holds',
    color: 'text-rose-600',
    bg: 'bg-rose-50',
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

function NavCard({ card, badge }) {
  const navigate = useNavigate();
  return (
    <Card
      onClick={() => navigate(card.path)}
      className="p-6 cursor-pointer hover:shadow-md transition-shadow group"
    >
      <div className="flex items-start justify-between mb-4">
        <div className={`w-12 h-12 rounded-xl ${card.bg} flex items-center justify-center`}>
          <card.icon className={`w-6 h-6 ${card.color}`} />
        </div>
        {badge > 0 && (
          <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-200">
            {badge} unsigned
          </span>
        )}
      </div>
      <h2 className="text-base font-semibold text-foreground group-hover:text-primary transition-colors">
        {card.label}
      </h2>
      <p className="text-sm text-muted-foreground mt-1">{card.description}</p>
      {badge > 0 && (
        <p className="text-xs text-amber-700 mt-2 font-medium">⚠ {badge} sold job{badge !== 1 ? 's' : ''} missing a signed contract</p>
      )}
    </Card>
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

  const tabs = [
    { id: 'operations', label: 'Payment Operations', icon: Layers },
    { id: 'reporting', label: 'Reporting & Audits', icon: ClipboardList },
  ];

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-foreground">Finance Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-1">Financial pulse, payment operations, and reporting in one place.</p>
      </div>

      {/* Pulse Metrics */}
      <FinancePulseMetrics />

      {/* Tab Bar */}
      <div className="flex gap-1 border-b mb-6 overflow-x-auto">
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              activeTab === tab.id ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <tab.icon className="w-3.5 h-3.5" />
            {tab.label}
            {tab.id === 'operations' && unsignedSoldCount > 0 && (
              <span className="ml-1 px-1.5 py-0.5 rounded-full text-xs font-bold bg-amber-400 text-white">{unsignedSoldCount}</span>
            )}
          </button>
        ))}
      </div>

      {activeTab === 'operations' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-4 gap-6 mb-8">
            {PAYMENT_OPS_CARDS.map(card => (
              <NavCard key={card.path} card={card} badge={card.badge ? unsignedSoldCount : 0} />
            ))}
          </div>
          <SecondPaymentReminders />
        </>
      )}

      {activeTab === 'reporting' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {REPORTING_CARDS.map(card => (
            <NavCard key={card.path} card={card} badge={0} />
          ))}
        </div>
      )}
    </div>
  );
}