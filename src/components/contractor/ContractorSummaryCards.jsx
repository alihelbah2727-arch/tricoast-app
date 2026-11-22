import React from 'react';
import { Card } from '@/components/ui/card';
import { Users, DollarSign, TrendingUp, Briefcase } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';

export default function ContractorSummaryCards({ contractors, canViewFinancials = true }) {
  const totalContractors = contractors.length;
  const totalJobs = contractors.reduce((s, c) => s + c.activeQuoteCount, 0);
  const totalTradeCost = contractors.reduce((s, c) => s + c.totalMgmtFee, 0);
  const totalNetProfit = contractors.reduce((s, c) => s + c.totalNetProfit, 0);

  const cards = [
    { label: 'Total Contractors', value: totalContractors, icon: Users, color: 'text-secondary' },
    { label: 'Active Jobs', value: totalJobs, icon: Briefcase, color: 'text-blue-600' },
    ...(canViewFinancials ? [
      { label: 'Total Trade Cost', value: formatCurrency(totalTradeCost), icon: DollarSign, color: 'text-primary' },
      { label: 'Total Net Profit', value: formatCurrency(totalNetProfit), icon: TrendingUp, color: 'text-emerald-600' },
    ] : []),
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {cards.map(c => (
        <Card key={c.label} className="p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs text-muted-foreground font-medium">{c.label}</span>
            <c.icon className={`w-4 h-4 ${c.color}`} />
          </div>
          <div className={`text-2xl font-bold ${c.color}`}>{c.value}</div>
        </Card>
      ))}
    </div>
  );
}