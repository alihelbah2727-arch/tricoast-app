import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { BarChart2, AlertTriangle, DollarSign, BellRing, FileText, PenLine, ShieldAlert, BookOpen } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import SecondPaymentReminders from '@/components/finance/SecondPaymentReminders';

const FINANCE_CARDS = [
  {
    label: 'Payment Holds',
    description: 'Non-compliant contractors/vendors on payment hold.',
    icon: ShieldAlert,
    path: '/payment-holds',
    color: 'text-rose-600',
    bg: 'bg-rose-50',
  },
  {
    label: 'Reporting',
    description: 'View financial reports and commission breakdowns.',
    icon: BarChart2,
    path: '/reporting',
    color: 'text-blue-600',
    bg: 'bg-blue-50',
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
    label: 'Receipt Breakdown',
    description: 'Browse and manage uploaded receipts by category.',
    icon: FileText,
    path: '/receipts',
    color: 'text-purple-600',
    bg: 'bg-purple-50',
  },
  {
    label: 'Signed Contracts',
    description: 'View and manage all signed customer contracts.',
    icon: PenLine,
    path: '/signed-contracts',
    color: 'text-teal-600',
    bg: 'bg-teal-50',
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

export default function FinanceDashboard() {
  const navigate = useNavigate();
  const [nonCompliantCount, setNonCompliantCount] = useState(0);

  const { data: unsignedSoldCount = 0 } = useQuery({
    queryKey: ['unsigned-sold-contracts'],
    queryFn: async () => {
      const soldQuotes = await base44.entities.Quote.filter({ status: 'Sold' }, '-created_date', 500);
      return soldQuotes.filter(q => q.is_active !== false && !q.signed_contract_url && !q.customer_signature).length;
    },
  });

  useEffect(() => {
    // Fetch restricted installers and expired credentials
    const fetchNonCompliant = async () => {
      try {
        const [restrictedInstallers, expiredCredentials] = await Promise.all([
          base44.entities.Installer.filter({ is_restricted: true }),
          base44.entities.VendorCredential.filter({ status: 'Expired' }),
        ]);
        setNonCompliantCount(restrictedInstallers.length + expiredCredentials.length);
      } catch (err) {
        console.error('Failed to fetch non-compliant contractors:', err);
      }
    };
    fetchNonCompliant();
  }, []);

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-foreground">Finance Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-1">Access all financial tools and reports in one place.</p>
      </div>

      {nonCompliantCount > 0 && (
        <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3">
          <ShieldAlert className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <h3 className="font-semibold text-red-900">Payment Hold Alert</h3>
            <p className="text-sm text-red-700 mt-1">
              <strong>{nonCompliantCount} contractor{nonCompliantCount > 1 ? 's' : ''}</strong> 
              {nonCompliantCount > 1 ? ' are' : ' is'} non-compliant and should not receive payments. 
              Review in Operations dashboard.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {FINANCE_CARDS.map((card) => (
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

      <SecondPaymentReminders />
    </div>
  );
}