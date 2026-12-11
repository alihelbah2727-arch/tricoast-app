import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { CheckCircle2, XCircle, AlertCircle, ArrowRight } from 'lucide-react';

export default function SchedulingReadinessDrilldown() {
  const navigate = useNavigate();

  const { data: readiness, isLoading } = useQuery({
    queryKey: ['scheduling-readiness-drilldown'],
    queryFn: async () => {
      // Sold jobs are counted by the reads; only the blocked ones are fetched,
      // because their missing-item notes feed the breakdown below.
      const sold = { status: { $in: ['Sold', 'Sold Paid in Full'] }, is_active: { $ne: false } };
      const [totalSold, readyCount, notReadyPage] = await Promise.all([
        base44.entities.Quote.count(sold),
        base44.entities.Quote.count({ ...sold, scheduling_ready: true }),
        base44.entities.Quote.filter({ ...sold, scheduling_ready: { $ne: true } }, { limit: 5000 }),
      ]);

      const notReadyQuotes = (Array.isArray(notReadyPage) ? notReadyPage : notReadyPage?.items) || [];
      const notReadyCount = totalSold - readyCount;

      const readinessRate = totalSold > 0
        ? Math.round((readyCount / totalSold) * 100)
        : 0;

      // Group missing items
      const missingItemsCount = {};
      notReadyQuotes.forEach(q => {
        if (q.scheduling_ready_missing) {
          const items = q.scheduling_ready_missing.split(',').map(s => s.trim());
          items.forEach(item => {
            missingItemsCount[item] = (missingItemsCount[item] || 0) + 1;
          });
        }
      });

      const topMissingItems = Object.entries(missingItemsCount)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([item, count]) => ({ item, count }));

      return {
        totalSold,
        readyCount,
        notReadyCount,
        readinessRate,
        topMissingItems,
      };
    },
    refetchInterval: 300000,
  });

  if (isLoading) {
    return (
      <Card className="p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-6 bg-muted rounded w-1/3" />
          <div className="h-20 bg-muted rounded" />
        </div>
      </Card>
    );
  }

  if (!readiness || readiness.totalSold === 0) {
    return null;
  }

  return (
    <Card className="p-6 cursor-pointer hover:shadow-md transition-shadow" onClick={() => navigate('/scheduling')}>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <div className={`p-2 rounded-lg ${readiness.readinessRate >= 80 ? 'bg-emerald-100' : readiness.readinessRate >= 50 ? 'bg-amber-100' : 'bg-red-100'}`}>
            {readiness.readinessRate >= 80 ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            ) : readiness.readinessRate >= 50 ? (
              <AlertCircle className="w-5 h-5 text-amber-600" />
            ) : (
              <XCircle className="w-5 h-5 text-red-600" />
            )}
          </div>
          <div>
            <h3 className="font-semibold text-base">Scheduling Readiness Overview</h3>
            <p className="text-xs text-muted-foreground">Projects ready to schedule vs. blocked</p>
          </div>
        </div>
        <div className="flex items-center gap-1 text-xs font-medium text-primary">
          View Details <ArrowRight className="w-3.5 h-3.5" />
        </div>
      </div>

      {/* Progress Bar */}
      <div className="mb-6">
        <div className="flex items-center justify-between text-sm mb-2">
          <span className="text-muted-foreground">Readiness Rate</span>
          <span className={`font-semibold ${readiness.readinessRate >= 80 ? 'text-emerald-600' : readiness.readinessRate >= 50 ? 'text-amber-600' : 'text-red-600'}`}>
            {readiness.readinessRate}%
          </span>
        </div>
        <div className="h-3 bg-muted rounded-full overflow-hidden">
          <div
            className={`h-full transition-all ${readiness.readinessRate >= 80 ? 'bg-emerald-500' : readiness.readinessRate >= 50 ? 'bg-amber-500' : 'bg-red-500'}`}
            style={{ width: `${readiness.readinessRate}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-xs text-muted-foreground mt-2">
          <span>{readiness.readyCount} ready</span>
          <span>{readiness.notReadyCount} blocked</span>
        </div>
      </div>

      {/* Top Missing Items */}
      {readiness.topMissingItems.length > 0 && (
        <div>
          <h4 className="text-sm font-semibold mb-3">Top Blocking Issues</h4>
          <div className="space-y-2">
            {readiness.topMissingItems.map((missing, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between text-sm p-2 bg-muted/50 rounded hover:bg-muted transition-colors cursor-pointer"
                onClick={(e) => { e.stopPropagation(); navigate('/scheduling'); }}
              >
                <span className="text-muted-foreground capitalize">{missing.item}</span>
                <span className="font-medium text-red-600">{missing.count} {missing.count === 1 ? 'project' : 'projects'}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}