import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Briefcase, AlertCircle, Calendar, TrendingUp } from 'lucide-react';
import { collectAllPages } from '@/lib/kpiPaging';

const KPI_CONFIG = {
  activeJobs: {
    label: 'Active Jobs',
    description: 'Projects currently in progress',
    icon: Briefcase,
    color: 'bg-blue-500',
    bgColor: 'bg-blue-50',
    textColor: 'text-blue-700',
    borderColor: 'border-blue-200',
  },
  overdueMaterials: {
    label: 'Overdue Materials',
    description: 'POs past delivery date',
    icon: AlertCircle,
    color: 'bg-red-500',
    bgColor: 'bg-red-50',
    textColor: 'text-red-700',
    borderColor: 'border-red-200',
  },
  upcomingClosures: {
    label: 'Projects Starting Soon',
    description: 'Starting within 7 days',
    icon: Calendar,
    color: 'bg-emerald-500',
    bgColor: 'bg-emerald-50',
    textColor: 'text-emerald-700',
    borderColor: 'border-emerald-200',
  },
  pipelineValue: {
    label: 'Pipeline Value',
    description: 'Total value of active quotes',
    icon: TrendingUp,
    color: 'bg-purple-500',
    bgColor: 'bg-purple-50',
    textColor: 'text-purple-700',
    borderColor: 'border-purple-200',
  },
};

function KPICard({ kpiKey, count, isLoading, onClick }) {
  const config = KPI_CONFIG[kpiKey];
  const Icon = config.icon;

  if (isLoading) {
    return (
      <Card className={`p-6 ${config.bgColor} ${config.borderColor} border animate-pulse`}>
        <div className="flex items-center gap-3">
          <div className={`w-12 h-12 rounded-xl ${config.color} opacity-50`} />
          <div className="flex-1">
            <div className="h-4 bg-white/50 rounded w-24 mb-2" />
            <div className="h-3 bg-white/30 rounded w-32" />
          </div>
        </div>
        <div className="mt-4 h-8 bg-white/50 rounded w-16" />
      </Card>
    );
  }

  return (
    <Card
      className={`p-6 ${config.bgColor} ${config.borderColor} border cursor-pointer hover:shadow-lg transition-all`}
      onClick={onClick}
    >
      <div className="flex items-center gap-3">
        <div className={`w-12 h-12 rounded-xl ${config.color} flex items-center justify-center`}>
          <Icon className="w-6 h-6 text-white" />
        </div>
        <div className="flex-1">
          <h3 className={`font-semibold text-sm ${config.textColor}`}>{config.label}</h3>
          <p className="text-xs text-muted-foreground mt-0.5">{config.description}</p>
        </div>
      </div>
      <div className="mt-4">
        <span className={`text-4xl font-bold ${config.textColor}`}>
          {typeof count === 'number' ? count.toLocaleString() : count}
        </span>
      </div>
    </Card>
  );
}

export default function PipelineKPICards() {
  const navigate = useNavigate();
  const today = new Date();
  const sevenDaysFromNow = new Date(today);
  sevenDaysFromNow.setDate(today.getDate() + 7);
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  const { data: kpis, isLoading } = useQuery({
    queryKey: ['operations-pipeline-kpis'],
    queryFn: async () => {
      // Overdue materials is a count. The job figures below need every quote (a
      // trade start date sits inside a map, which no query can filter on), so the
      // quote collection is walked page by page instead of stopping at one page.
      const [quotes, overdueMaterials] = await Promise.all([
        collectAllPages((cursor, pageSize) => base44.entities.Quote.list({
          limit: pageSize,
          ...(cursor ? { cursor } : {}),
        })).then((result) => result.items),
        // Overdue Materials: delivery_date reached, not yet Delivered
        base44.entities.MaterialOrder.count({
          delivery_date: { $exists: true, $ne: '', $lte: todayStr },
          status: { $ne: 'Delivered' },
        }),
      ]);

      // Active Jobs: Sold quotes that are not yet complete
      const activeJobs = quotes.filter(
        q => ['Sold', 'Sold Paid in Full'].includes(q.status) && q.is_active !== false
      ).length;

      // Upcoming Closures: Projects with trade start dates in next 7 days
      const upcomingClosures = quotes.filter(q => {
        if (!q.trade_start_dates || Object.keys(q.trade_start_dates).length === 0) return false;
        const dates = Object.values(q.trade_start_dates).map(d => new Date(d));
        return dates.some(d => d >= today && d <= sevenDaysFromNow);
      }).length;

      // Pipeline Value: Sum of pre-tax subtotal from all active quotes (Sold status)
      const pipelineValue = quotes
        .filter(q => ['Sold', 'Sold Paid in Full'].includes(q.status) && q.is_active !== false)
        .reduce((sum, q) => sum + (q.subtotal || q.total || 0), 0);

      return {
        activeJobs,
        overdueMaterials,
        upcomingClosures,
        pipelineValue,
      };
    },
    refetchInterval: 300000, // Refetch every 5 minutes
  });

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <KPICard
        kpiKey="activeJobs"
        count={kpis?.activeJobs ?? 0}
        isLoading={isLoading}
        onClick={() => navigate('/scheduling')}
      />
      <KPICard
        kpiKey="overdueMaterials"
        count={kpis?.overdueMaterials ?? 0}
        isLoading={isLoading}
        onClick={() => navigate('/material-orders')}
      />
      <KPICard
        kpiKey="upcomingClosures"
        count={kpis?.upcomingClosures ?? 0}
        isLoading={isLoading}
        onClick={() => navigate('/scheduling')}
      />
      <KPICard
        kpiKey="pipelineValue"
        count={kpis?.pipelineValue ? `$${(kpis.pipelineValue / 1000).toFixed(1)}K` : '$0'}
        isLoading={isLoading}
        onClick={() => navigate('/reporting')}
      />
    </div>
  );
}