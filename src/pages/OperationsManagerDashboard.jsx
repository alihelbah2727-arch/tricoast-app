import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import KpiScopeBar from '@/components/kpi/KpiScopeBar';
import { useKpiSoldQuotes } from '@/lib/useKpiQuotes';
import { isActiveSoldJob } from '@/lib/kpiDefinitions';
import {
  AlertTriangle, ShieldCheck, CalendarClock, PackageSearch, UserCog,
  ClipboardList, HardHat, Clock, ArrowRight, TrendingUp, Activity,
} from 'lucide-react';

const isWithinDays = (dateStr, days) => {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  const limit = new Date();
  limit.setDate(limit.getDate() + days);
  return d <= limit;
};

export default function OperationsManagerDashboard() {
  const navigate = useNavigate();

  // Sold jobs — operational pipeline, from the shared KPI dataset. The previous
  // read stopped at 200 records (and only counted status 'Sold'), so this KPI
  // silently understated as soon as a 201st job existed.
  const { soldQuotes: allSold, isLoading } = useKpiSoldQuotes();
  const quotes = useMemo(() => allSold.filter(isActiveSoldJob), [allSold]);

  // Open escalations
  const { data: escalations = [] } = useQuery({
    queryKey: ['ops-manager-escalations'],
    queryFn: () => base44.entities.Escalation.filter({ status: 'Open' }, '-created_date', 100),
    staleTime: 60000,
  });

  // Active subcontractors
  const { data: subcontractors = [] } = useQuery({
    queryKey: ['ops-manager-subcontractors'],
    queryFn: () => base44.entities.Subcontractor.filter({ is_active: true }, '-created_date', 200),
    staleTime: 120000,
  });

  // Jobs with a start date within 2 weeks but contractor not yet accepted
  const jobsNeedAcceptance = quotes.filter(
    q => q.job_start_date && isWithinDays(q.job_start_date, 14) && !q.job_accepted_by_contractor
  );

  // Jobs awaiting scheduling (sold but no start date)
  const jobsAwaitingStart = quotes.filter(q => !q.job_start_date);

  // Jobs with a start date in the next 7 days
  const jobsStartingSoon = quotes.filter(
    q => q.job_start_date && isWithinDays(q.job_start_date, 7) && new Date(q.job_start_date) >= new Date(new Date().toDateString())
  );

  const KPI_CARDS = [
    {
      label: 'Active Sold Jobs',
      value: quotes.length,
      icon: ClipboardList,
      color: 'bg-blue-100 text-blue-700',
      path: '/operations',
    },
    {
      label: 'Awaiting Start Date',
      value: jobsAwaitingStart.length,
      icon: Clock,
      color: 'bg-amber-100 text-amber-700',
      path: '/scheduling',
    },
    {
      label: 'Starting ≤ 7 Days',
      value: jobsStartingSoon.length,
      icon: CalendarClock,
      color: 'bg-emerald-100 text-emerald-700',
      path: '/scheduling',
    },
    {
      label: 'Contractor Acceptance Due',
      value: jobsNeedAcceptance.length,
      icon: HardHat,
      color: 'bg-orange-100 text-orange-700',
      path: '/scheduling',
    },
    {
      label: 'Open Escalations',
      value: escalations.length,
      icon: AlertTriangle,
      color: 'bg-red-100 text-red-700',
      path: '/escalations',
    },
    {
      label: 'Active Subcontractors',
      value: subcontractors.length,
      icon: UserCog,
      color: 'bg-purple-100 text-purple-700',
      path: '/subcontractors',
    },
  ];

  const QUICK_LINKS = [
    { title: 'Scheduling Hub', description: 'Trade scheduling, job start dates, contractor acceptance', icon: CalendarClock, path: '/scheduling', color: 'bg-blue-100 text-blue-700' },
    { title: 'Purchasing Hub', description: 'Material orders, POs, vendor management', icon: PackageSearch, path: '/purchasing', color: 'bg-teal-100 text-teal-700' },
    { title: 'Project Manager', description: 'PM dashboard, job checklists, material requests', icon: UserCog, path: '/project-manager', color: 'bg-indigo-100 text-indigo-700' },
    { title: 'Operations Board', description: 'Escalations, warranties, SOPs', icon: Activity, path: '/operations', color: 'bg-orange-100 text-orange-700' },
    { title: 'Subcontractors', description: 'Contractor management, compliance, onboarding', icon: HardHat, path: '/subcontractors', color: 'bg-purple-100 text-purple-700' },
    { title: 'Master Calendar', description: 'Cross-team job and site-visit calendar', icon: CalendarClock, path: '/master-calendar', color: 'bg-emerald-100 text-emerald-700' },
  ];

  return (
    <div className="space-y-8 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-bold">Operations Manager</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Cross-functional oversight of scheduling, purchasing, project delivery, and contractor operations
        </p>
      </div>

      {/* KPIs */}
      <section className="space-y-3">
        <KpiScopeBar dateRange="all" note="active sold jobs (not yet Paid in Full), all time" />
        {isLoading ? (
          <div className="flex justify-center py-10">
            <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {KPI_CARDS.map(kpi => (
              <Card
                key={kpi.label}
                className="p-4 flex flex-col gap-3 cursor-pointer hover:shadow-md transition-shadow"
                onClick={() => navigate(kpi.path)}
              >
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${kpi.color}`}>
                  <kpi.icon className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-2xl font-bold leading-none">{kpi.value}</div>
                  <div className="text-xs text-muted-foreground mt-1">{kpi.label}</div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Attention required */}
      {jobsNeedAcceptance.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-orange-500" />
            <h2 className="text-lg font-semibold">Contractor Acceptance Required</h2>
            <span className="text-xs px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 font-medium">
              {jobsNeedAcceptance.length} jobs
            </span>
          </div>
          <Card className="divide-y">
            {jobsNeedAcceptance.slice(0, 6).map(q => (
              <div
                key={q.id}
                className="flex items-center justify-between p-3 hover:bg-muted/40 cursor-pointer"
                onClick={() => navigate(`/quote/${q.id}`)}
              >
                <div className="min-w-0">
                  <div className="font-medium text-sm truncate">{q.customer_name}</div>
                  <div className="text-xs text-muted-foreground">
                    {q.quote_number} · Start {q.job_start_date} · {q.renovation_type || '—'}
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-muted-foreground shrink-0" />
              </div>
            ))}
          </Card>
        </section>
      )}

      {/* Quick links */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-5 h-5 text-primary" />
          <h2 className="text-lg font-semibold">Quick Links</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {QUICK_LINKS.map(link => (
            <Card
              key={link.path}
              className="p-5 flex flex-col gap-3 cursor-pointer hover:shadow-md transition-shadow group"
              onClick={() => navigate(link.path)}
            >
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${link.color}`}>
                <link.icon className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <h3 className="font-semibold text-sm">{link.title}</h3>
                <p className="text-xs text-muted-foreground mt-1">{link.description}</p>
              </div>
              <div className="flex items-center text-xs font-medium text-primary gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                Open <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* Escalations & Warranties */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-emerald-500" />
          <h2 className="text-lg font-semibold">Risk & Compliance</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[
            { title: 'Escalations', description: 'Track and manage escalated project issues', icon: AlertTriangle, path: '/escalations', color: 'bg-orange-100 text-orange-700' },
            { title: 'Warranties', description: 'Manage customer warranties and claims', icon: ShieldCheck, path: '/warranties', color: 'bg-emerald-100 text-emerald-700' },
          ].map(card => (
            <Card
              key={card.path}
              className="p-5 flex flex-col gap-3 cursor-pointer hover:shadow-md transition-shadow group"
              onClick={() => navigate(card.path)}
            >
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${card.color}`}>
                <card.icon className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <h3 className="font-semibold text-sm">{card.title}</h3>
                <p className="text-xs text-muted-foreground mt-1">{card.description}</p>
              </div>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}