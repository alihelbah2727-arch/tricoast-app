import React from 'react';
import { Card } from '@/components/ui/card';
import { FileText, DollarSign, TrendingUp, Tag } from 'lucide-react';

export default function ReceiptSummaryCards({ receipts }) {
  const total = receipts.reduce((sum, r) => sum + (r.total_amount || 0), 0);
  const totalTax = receipts.reduce((sum, r) => sum + (r.tax_amount || 0), 0);
  const avg = receipts.length > 0 ? total / receipts.length : 0;

  const categoryCounts = receipts.reduce((acc, r) => {
    const cat = r.category || 'Other';
    acc[cat] = (acc[cat] || 0) + 1;
    return acc;
  }, {});
  const topCategory = Object.entries(categoryCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || '—';

  const stats = [
    { label: 'Total Receipts', value: receipts.length, sub: 'uploaded', icon: FileText, color: 'text-blue-600', bg: 'bg-blue-50' },
    { label: 'Total Spent', value: `$${total.toFixed(2)}`, sub: `$${totalTax.toFixed(2)} tax`, icon: DollarSign, color: 'text-emerald-600', bg: 'bg-emerald-50' },
    { label: 'Average Receipt', value: `$${avg.toFixed(2)}`, sub: 'per receipt', icon: TrendingUp, color: 'text-orange-600', bg: 'bg-orange-50' },
    { label: 'Top Category', value: topCategory, sub: `${categoryCounts[topCategory] || 0} receipts`, icon: Tag, color: 'text-purple-600', bg: 'bg-purple-50' },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
      {stats.map(({ label, value, sub, icon: Icon, color, bg }) => (
        <Card key={label} className="p-4 flex items-center gap-3">
          <div className={`p-2.5 rounded-xl ${bg} shrink-0`}>
            <Icon className={`w-5 h-5 ${color}`} />
          </div>
          <div>
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className="text-lg font-bold leading-tight">{value}</div>
            <div className="text-xs text-muted-foreground">{sub}</div>
          </div>
        </Card>
      ))}
    </div>
  );
}