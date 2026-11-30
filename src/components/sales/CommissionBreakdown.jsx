import React, { useMemo } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/lib/quoteUtils';
import { DollarSign, TrendingUp } from 'lucide-react';
import { formatPersonName, firstNameOf } from '@/lib/displayName';

export default function CommissionBreakdown({ quotes, reports, salesReps, selectedRep, selectedRegion, selectedDistrict }) {
  // Filter quotes by current filters
  const filteredQuotes = quotes.filter(q => {
    const inRep = !selectedRep || q.sales_rep_email === selectedRep;
    const inRegion = !selectedRegion || q.region === selectedRegion;
    const inDistrict = !selectedDistrict || q.district === selectedDistrict;
    return inRep && inRegion && inDistrict;
  });

  // Calculate commission data per rep
  const commissionData = React.useMemo(() => {
    return salesReps.map(rep => {
      const repQuotes = filteredQuotes.filter(q => q.sales_rep_email === rep.email);
      const repReports = repQuotes.map(q => reports.find(r => r.quote_id === q.id)).filter(Boolean);

      const commissionPaid1 = repReports.reduce((sum, r) => sum + (r.commission_paid_1 || 0), 0);
      const commissionPaid2 = repReports.reduce((sum, r) => sum + (r.commission_paid_2 || 0), 0);
      const commissionPaid3 = repReports.reduce((sum, r) => sum + (r.commission_paid_3 || 0), 0);
      const totalCommission = commissionPaid1 + commissionPaid2 + commissionPaid3;

      const soldQuotes = repQuotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full');
      const totalRevenue = soldQuotes.reduce((sum, q) => sum + (q.subtotal || q.total || 0), 0);
      const commissionRate = totalRevenue > 0 ? ((totalCommission / totalRevenue) * 100).toFixed(1) : 0;

      return {
        name: firstNameOf(rep.full_name) || rep.email?.split('@')[0] || '?',
        fullName: formatPersonName(rep.full_name) || rep.email,
        email: rep.email,
        commissionPaid1,
        commissionPaid2,
        commissionPaid3,
        totalCommission,
        totalRevenue,
        commissionRate,
        quoteCount: repQuotes.length,
        soldCount: soldQuotes.length,
      };
    }).filter(r => r.totalCommission > 0 || r.quoteCount > 0).sort((a, b) => b.totalCommission - a.totalCommission);
  }, [salesReps, filteredQuotes, reports]);

  const totalAllCommissions = commissionData.reduce((sum, r) => sum + r.totalCommission, 0);

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Total Commissions Paid</p>
          <p className="text-2xl font-bold text-emerald-600">{formatCurrency(totalAllCommissions)}</p>
          <p className="text-xs text-muted-foreground mt-1">across all reps</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Active Reps</p>
          <p className="text-3xl font-bold">{commissionData.length}</p>
          <p className="text-xs text-muted-foreground mt-1">with quotes</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Avg Commission Rate</p>
          <p className="text-2xl font-bold text-blue-600">
            {commissionData.length > 0 
              ? (commissionData.reduce((sum, r) => sum + parseFloat(r.commissionRate), 0) / commissionData.length).toFixed(1)
              : 0}%
          </p>
          <p className="text-xs text-muted-foreground mt-1">of revenue</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Total Revenue</p>
          <p className="text-2xl font-bold text-purple-600">{formatCurrency(commissionData.reduce((sum, r) => sum + r.totalRevenue, 0))}</p>
          <p className="text-xs text-muted-foreground mt-1">from sold quotes</p>
        </Card>
      </div>

      {/* Commission Chart */}
      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b flex items-center gap-2">
          <DollarSign className="w-4 h-4 text-emerald-600" />
          <h2 className="font-semibold text-sm">Commission by Representative</h2>
        </div>
        <div className="p-5">
          {commissionData.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-10">No commission data available</p>
          ) : (
            <div className="space-y-3">
              {commissionData.map((rep, i) => (
                <div key={rep.email} className="space-y-1">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">{rep.fullName}</span>
                    <span className="font-bold text-emerald-600">{formatCurrency(rep.totalCommission)}</span>
                  </div>
                  <div className="h-3 bg-muted rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-emerald-500 to-emerald-600"
                      style={{ width: `${totalAllCommissions > 0 ? (rep.totalCommission / totalAllCommissions) * 100 : 0}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>{rep.soldCount} sold quotes</span>
                    <span>{rep.commissionRate}% of revenue</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>

      {/* Detailed Table */}
      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-primary" />
          <h2 className="font-semibold text-sm">Detailed Commission Breakdown</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/30">
              <tr>
                <th className="text-left px-5 py-3 font-medium text-xs">Representative</th>
                <th className="text-right px-5 py-3 font-medium text-xs">Payment 1</th>
                <th className="text-right px-5 py-3 font-medium text-xs">Payment 2</th>
                <th className="text-right px-5 py-3 font-medium text-xs">Payment 3</th>
                <th className="text-right px-5 py-3 font-medium text-xs">Total Commission</th>
                <th className="text-right px-5 py-3 font-medium text-xs">Total Revenue</th>
                <th className="text-right px-5 py-3 font-medium text-xs">Commission Rate</th>
                <th className="text-right px-5 py-3 font-medium text-xs">Quotes</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {commissionData.map(rep => (
                <tr key={rep.email} className="hover:bg-muted/20">
                  <td className="px-5 py-3 font-medium">{rep.fullName}</td>
                  <td className="text-right px-5 py-3 text-sm">{rep.commissionPaid1 > 0 ? formatCurrency(rep.commissionPaid1) : '—'}</td>
                  <td className="text-right px-5 py-3 text-sm">{rep.commissionPaid2 > 0 ? formatCurrency(rep.commissionPaid2) : '—'}</td>
                  <td className="text-right px-5 py-3 text-sm">{rep.commissionPaid3 > 0 ? formatCurrency(rep.commissionPaid3) : '—'}</td>
                  <td className="text-right px-5 py-3 text-sm font-bold text-emerald-600">{formatCurrency(rep.totalCommission)}</td>
                  <td className="text-right px-5 py-3 text-sm font-medium">{formatCurrency(rep.totalRevenue)}</td>
                  <td className="text-right px-5 py-3 text-sm">
                    <span className={`font-semibold ${
                      parseFloat(rep.commissionRate) >= 10 ? 'text-emerald-600' : 
                      parseFloat(rep.commissionRate) >= 5 ? 'text-amber-600' : 'text-red-600'
                    }`}>
                      {rep.commissionRate}%
                    </span>
                  </td>
                  <td className="text-right px-5 py-3 text-sm text-muted-foreground">{rep.quoteCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {commissionData.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-10">No commission data available for the selected filters</p>
          )}
        </div>
      </Card>
    </div>
  );
}