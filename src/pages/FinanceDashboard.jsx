import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BarChart2, AlertTriangle, DollarSign, FileText, PenLine, ShieldAlert, BookOpen, HardHat, FileClock, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import SecondPaymentReminders from '@/components/finance/SecondPaymentReminders';
import FinancePulseMetrics from '@/components/finance/FinancePulseMetrics';
import FinanceSmartSummary from '@/components/finance/FinanceSmartSummary';
import RegionalRevenueChart from '@/components/finance/RegionalRevenueChart';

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
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('operations');

  const [showUnsignedDetail, setShowUnsignedDetail] = useState(false);

  const { data: unsignedSoldQuotes = [] } = useQuery({
    queryKey: ['unsigned-sold-contracts'],
    queryFn: async () => {
      const soldStatuses = ['Sold', 'Sold Paid in Full'];
      const allSold = await Promise.all(
        soldStatuses.map(s => base44.entities.Quote.filter({ status: s }, '-created_date', 500))
      );
      return allSold.flat().filter(q =>
        q.is_active !== false && (!q.customer_signature || !q.rep_signature || !q.signed_contract_url)
      ).sort((a, b) => new Date(b.updated_date) - new Date(a.updated_date));
    },
  });
  const unsignedSoldCount = unsignedSoldQuotes.length;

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

      {/* Unsigned Contracts Alert Panel */}
      {unsignedSoldCount > 0 && (
        <Card className="border-l-4 border-l-red-500 overflow-hidden mb-6">
          <button
            className="w-full px-5 py-4 flex items-center justify-between hover:bg-muted/20 transition-colors"
            onClick={() => setShowUnsignedDetail(v => !v)}
          >
            <div className="flex items-center gap-3">
              <div className="p-1.5 rounded-lg bg-red-100">
                <FileClock className="w-4 h-4 text-red-600" />
              </div>
              <div className="text-left">
                <p className="font-semibold text-sm text-red-700">
                  {unsignedSoldCount} Sold Job{unsignedSoldCount !== 1 ? 's' : ''} — Incomplete Contract Signatures
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Missing rep signature, customer signature, or signed contract PDF. Click to review.
                </p>
              </div>
            </div>
            <span className="text-xs text-red-600 font-medium shrink-0 ml-4">
              {showUnsignedDetail ? 'Hide ▲' : 'Show ▼'}
            </span>
          </button>
          {showUnsignedDetail && (
            <div className="border-t overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-red-50">
                  <tr>
                    <th className="text-left px-5 py-2.5 font-medium text-xs text-red-800">Customer</th>
                    <th className="text-left px-5 py-2.5 font-medium text-xs text-red-800">Quote #</th>
                    <th className="text-left px-5 py-2.5 font-medium text-xs text-red-800">Consultant</th>
                    <th className="text-right px-5 py-2.5 font-medium text-xs text-red-800">Total</th>
                    <th className="text-left px-5 py-2.5 font-medium text-xs text-red-800">What's Missing</th>
                    <th className="text-center px-5 py-2.5 font-medium text-xs text-red-800">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {unsignedSoldQuotes.map(q => {
                    const missing = [];
                    if (!q.rep_signature) missing.push('Rep signature');
                    if (!q.customer_signature) missing.push('Customer signature');
                    if (!q.signed_contract_url) missing.push('Signed PDF');
                    return (
                      <tr key={q.id} className="hover:bg-red-50/50">
                        <td className="px-5 py-3 font-medium">{q.customer_name}</td>
                        <td className="px-5 py-3 text-muted-foreground">{q.quote_number || '—'}</td>
                        <td className="px-5 py-3 text-muted-foreground">{q.sales_rep_name || '—'}</td>
                        <td className="px-5 py-3 text-right font-medium">${(q.total || 0).toLocaleString('en-CA', { minimumFractionDigits: 0 })}</td>
                        <td className="px-5 py-3">
                          <div className="flex flex-wrap gap-1">
                            {missing.map((m, i) => (
                              <span key={i} className="px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700">{m}</span>
                            ))}
                          </div>
                        </td>
                        <td className="px-5 py-3 text-center">
                          <Button variant="ghost" size="sm" onClick={() => navigate(`/quote/${q.id}`)} className="gap-1.5 text-xs">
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
      )}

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
        <div className="space-y-6">
          <RegionalRevenueChart />
          <TileGrid cards={REPORTING_CARDS} unsignedSoldCount={0} nonCompliantCount={0} />
        </div>
      )}


    </div>
  );
}