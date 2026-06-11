import React, { useMemo } from 'react';
import { Card } from '@/components/ui/card';
import { ShieldCheck, Clock, DollarSign, TrendingUp, AlertCircle, CheckCircle2 } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { format, differenceInDays } from 'date-fns';

export default function ApprovalsMetrics({ lines, quotes }) {
  const metrics = useMemo(() => {
    const pending = lines.filter(l => l.approval_status === 'Pending');
    const approved = lines.filter(l => l.approval_status === 'Approved');
    const rejected = lines.filter(l => l.approval_status === 'Rejected');

    // Calculate pending value
    const pendingValue = pending.reduce((sum, l) => sum + (l.unit_price || 0) * (l.quantity || 1), 0);
    const approvedValue = approved.reduce((sum, l) => sum + (l.approved_unit_price || l.unit_price || 0) * (l.quantity || 1), 0);

    // Calculate average approval age (days pending)
    const now = new Date();
    const pendingAges = pending.map(l => {
      const created = l.created_date ? new Date(l.created_date) : now;
      return differenceInDays(now, created);
    });
    const avgAge = pendingAges.length > 0 
      ? Math.round(pendingAges.reduce((a, b) => a + b, 0) / pendingAges.length) 
      : 0;
    const maxAge = pendingAges.length > 0 ? Math.max(...pendingAges) : 0;

    // Age distribution
    const ageDistribution = {
      '0-2 days': pendingAges.filter(a => a <= 2).length,
      '3-5 days': pendingAges.filter(a => a > 2 && a <= 5).length,
      '5+ days': pendingAges.filter(a => a > 5).length,
    };

    // By renovation type
    const byRenoType = {};
    pending.forEach(l => {
      const quote = quotes.find(q => q.id === l.quote_id);
      if (quote) {
        const type = quote.renovation_type || 'Unknown';
        byRenoType[type] = (byRenoType[type] || 0) + 1;
      }
    });

    // By sales rep
    const byRep = {};
    pending.forEach(l => {
      const quote = quotes.find(q => q.id === l.quote_id);
      if (quote) {
        const rep = quote.sales_rep_name || 'Unknown';
        byRep[rep] = (byRep[rep] || 0) + 1;
      }
    });

    // Rejection rate (last 30 days)
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const recentLines = lines.filter(l => {
      const created = l.created_date ? new Date(l.created_date) : thirtyDaysAgo;
      return created >= thirtyDaysAgo;
    });
    const recentRejected = recentLines.filter(l => l.approval_status === 'Rejected').length;
    const rejectionRate = recentLines.length > 0 
      ? Math.round((recentRejected / recentLines.length) * 100) 
      : 0;

    return {
      pendingCount: pending.length,
      pendingValue,
      approvedCount: approved.length,
      approvedValue,
      rejectedCount: rejected.length,
      avgAge,
      maxAge,
      ageDistribution,
      byRenoType,
      byRep,
      rejectionRate,
    };
  }, [lines, quotes]);

  return (
    <div className="space-y-6 mb-6">
      {/* Top KPI Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Pending Approvals</p>
              <p className="text-2xl font-bold mt-1">{metrics.pendingCount}</p>
              <p className="text-xs text-muted-foreground mt-1">
                {formatCurrency(metrics.pendingValue)} total value
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-amber-50">
              <Clock className="w-5 h-5 text-amber-600" />
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Approved (30d)</p>
              <p className="text-2xl font-bold mt-1">{metrics.approvedCount}</p>
              <p className="text-xs text-muted-foreground mt-1">
                {formatCurrency(metrics.approvedValue)} approved
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-50">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Avg. Approval Age</p>
              <p className="text-2xl font-bold mt-1">{metrics.avgAge}d</p>
              <p className="text-xs text-muted-foreground mt-1">
                Max: {metrics.maxAge} days
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-blue-50">
              <TrendingUp className="w-5 h-5 text-blue-600" />
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Rejection Rate</p>
              <p className="text-2xl font-bold mt-1">{metrics.rejectionRate}%</p>
              <p className="text-xs text-muted-foreground mt-1">
                Last 30 days
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-red-50">
              <AlertCircle className="w-5 h-5 text-red-600" />
            </div>
          </div>
        </Card>
      </div>

      {/* Age Distribution & Breakdown */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-4">
          <div className="flex items-center gap-2 mb-3">
            <Clock className="w-4 h-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold">Pending by Age</h3>
          </div>
          <div className="space-y-2">
            {Object.entries(metrics.ageDistribution).map(([ageRange, count]) => {
              const percentage = metrics.pendingCount > 0 
                ? Math.round((count / metrics.pendingCount) * 100) 
                : 0;
              return (
                <div key={ageRange} className="flex items-center gap-3">
                  <span className="text-xs text-muted-foreground w-20">{ageRange}</span>
                  <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                    <div 
                      className={`h-full rounded-full ${
                        ageRange === '5+ days' ? 'bg-red-500' : 
                        ageRange === '3-5 days' ? 'bg-amber-500' : 
                        'bg-emerald-500'
                      }`}
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                  <span className="text-xs font-medium w-8 text-right">{count}</span>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-2 mb-3">
            <ShieldCheck className="w-4 h-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold">Pending by Renovation Type</h3>
          </div>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {Object.entries(metrics.byRenoType)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 5)
              .map(([type, count]) => {
                const percentage = metrics.pendingCount > 0 
                  ? Math.round((count / metrics.pendingCount) * 100) 
                  : 0;
                return (
                  <div key={type} className="flex items-center gap-3">
                    <span className="text-xs text-muted-foreground flex-1 truncate">{type}</span>
                    <div className="w-24 h-2 bg-muted rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-primary rounded-full"
                        style={{ width: `${percentage}%` }}
                      />
                    </div>
                    <span className="text-xs font-medium w-8 text-right">{count}</span>
                  </div>
                );
              })}
            {Object.keys(metrics.byRenoType).length === 0 && (
              <p className="text-xs text-muted-foreground text-center py-4">No pending approvals</p>
            )}
          </div>
        </Card>
      </div>

      {/* Sales Rep Leaderboard */}
      <Card className="p-4">
        <div className="flex items-center gap-2 mb-3">
          <DollarSign className="w-4 h-4 text-muted-foreground" />
          <h3 className="text-sm font-semibold">Pending by Sales Rep</h3>
        </div>
        <div className="space-y-2 max-h-48 overflow-y-auto">
          {Object.entries(metrics.byRep)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([rep, count]) => (
              <div key={rep} className="flex items-center justify-between py-1.5 border-b last:border-0">
                <span className="text-sm font-medium">{rep}</span>
                <span className="text-xs text-muted-foreground">{count} pending</span>
              </div>
            ))}
          {Object.keys(metrics.byRep).length === 0 && (
            <p className="text-xs text-muted-foreground text-center py-4">No pending approvals</p>
          )}
        </div>
      </Card>
    </div>
  );
}