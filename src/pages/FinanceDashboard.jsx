import React from 'react';
import { useNavigate } from 'react-router-dom';
import { BarChart2, AlertTriangle, DollarSign, BellRing, FileText, PenLine } from 'lucide-react';
import { Card } from '@/components/ui/card';
import SecondPaymentReminders from '@/components/finance/SecondPaymentReminders';

const FINANCE_CARDS = [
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
    label: 'Payment Alerts',
    description: 'Alerts for upcoming and missed payment deadlines.',
    icon: BellRing,
    path: '/payment-alerts',
    color: 'text-amber-600',
    bg: 'bg-amber-50',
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
];

export default function FinanceDashboard() {
  const navigate = useNavigate();

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-foreground">Finance Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-1">Access all financial tools and reports in one place.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {FINANCE_CARDS.map((card) => (
          <Card
            key={card.path}
            onClick={() => navigate(card.path)}
            className="p-6 cursor-pointer hover:shadow-md transition-shadow group"
          >
            <div className={`w-12 h-12 rounded-xl ${card.bg} flex items-center justify-center mb-4`}>
              <card.icon className={`w-6 h-6 ${card.color}`} />
            </div>
            <h2 className="text-base font-semibold text-foreground group-hover:text-primary transition-colors">
              {card.label}
            </h2>
            <p className="text-sm text-muted-foreground mt-1">{card.description}</p>
          </Card>
        ))}
      </div>

      <SecondPaymentReminders />
    </div>
  );
}