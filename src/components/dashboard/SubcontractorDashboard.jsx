import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Link } from 'react-router-dom';
import {
  HardHat, CheckCircle2, Clock, CalendarClock, Package, AlertCircle,
  ArrowRight, Wrench, MapPin, Hammer, BookOpen,
} from 'lucide-react';
import { format, isAfter, isBefore, addDays, parseISO } from 'date-fns';
import SubcontractorBriefing from '@/components/dashboard/SubcontractorBriefing';
import SubcontractorHubManual from '@/components/dashboard/SubcontractorHubManual';

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC', 'Tile', 'Carpentry', 'General'];

function StatCard({ label, value, sub, icon: Icon, color, to }) {
  return (
    <Link to={to} className="block group">
      <div className="group relative overflow-hidden rounded-2xl border border-slate-200/70 bg-white p-5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-slate-200/60 hover:border-slate-300">
        <span className="block h-1 w-10 rounded-full mb-4 bg-gradient-to-r from-orange-400 to-emerald-400" />
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider truncate">{label}</p>
            <p className="text-2xl font-bold mt-2 leading-tight tracking-tight text-slate-800">{value}</p>
            {sub && <p className="text-xs text-slate-400 mt-2 truncate">{sub}</p>}
          </div>
          <div className={`p-2.5 rounded-xl ${color} shrink-0 ring-1 ring-inset ring-white/50`}>
            <Icon className="w-5 h-5" />
          </div>
        </div>
        <ArrowRight className="w-4 h-4 text-slate-300 absolute bottom-4 right-4 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
      </div>
    </Link>
  );
}

function QuickLinkCard({ label, description, icon: Icon, to, color }) {
  return (
    <Link to={to} className="block group">
      <div className="relative overflow-hidden rounded-2xl border border-slate-200/70 bg-white p-4 h-full transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-slate-200/60 hover:border-slate-300">
        <div className="flex items-center gap-3">
          <div className={`p-2.5 rounded-xl ${color} shrink-0 ring-1 ring-inset ring-white/50`}>
            <Icon className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-800">{label}</p>
            {description && <p className="text-xs text-slate-400 mt-0.5 truncate">{description}</p>}
          </div>
          <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-slate-500 group-hover:translate-x-0.5 transition-all shrink-0" />
        </div>
      </div>
    </Link>
  );
}

export default function SubcontractorDashboard() {
  const { user } = useAuth();
  const [manualOpen, setManualOpen] = useState(false);

  // Resolve the subcontractor record linked to this user (same logic as ContractorDashboard)
  const { data: resolvedSubcontractor } = useQuery({
    queryKey: ['subcontractor-for-user', user?.email, user?.full_name],
    queryFn: async () => {
      const all = await base44.entities.Subcontractor.list('name', 500);
      let found = all.find(s => s.name === user?.full_name);
      if (!found && user?.email) {
        found = all.find(s =>
          s.installer_email === user.email ||
          (s.installers || []).some(i => i.email === user.email) ||
          (s.contacts || []).some(c => c.email === user.email)
        );
      }
      return found || null;
    },
    enabled: !!(user?.full_name || user?.email),
    staleTime: 5 * 60 * 1000,
  });

  const contractorLookupName = resolvedSubcontractor?.name || user?.full_name;
  const contractorNameNorm = contractorLookupName?.toLowerCase();

  // Assigned scope line items + schedule tasks (source of truth for assignments)
  const { data: contractorLineItems = [] } = useQuery({
    queryKey: ['contractorAssignedLineItems', contractorNameNorm],
    queryFn: () => base44.entities.ServiceLineItem.filter({ assigned_contractor_name: contractorLookupName }, null, 500),
    enabled: !!contractorLookupName,
    staleTime: 60000,
  });

  const { data: contractorScheduleTasks = [] } = useQuery({
    queryKey: ['contractorAssignedScheduleTasks', contractorNameNorm],
    queryFn: () => base44.entities.ScheduleTask.filter({ assigned_contractor_name: contractorLookupName }, null, 500),
    enabled: !!contractorLookupName,
    staleTime: 60000,
  });

  const assignedQuoteIds = useMemo(() => {
    const ids = new Set();
    contractorLineItems.forEach(li => ids.add(li.quote_id));
    contractorScheduleTasks.forEach(tk => ids.add(tk.quote_id));
    return ids;
  }, [contractorLineItems, contractorScheduleTasks]);

  // All sold quotes, filtered to those assigned to this contractor
  const { data: allSoldQuotes = [], isLoading } = useQuery({
    queryKey: ['contractorAllQuotes', contractorLookupName],
    queryFn: () => base44.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full'] } }, '-updated_date', 500),
    enabled: !!contractorLookupName,
    staleTime: 60000,
  });

  const myQuotes = useMemo(() => {
    return allSoldQuotes.filter(q => {
      const tc = q.trade_contractors || {};
      const tcMatch = Object.values(tc).some(name => name && name.toLowerCase() === contractorNameNorm);
      return tcMatch || assignedQuoteIds.has(q.id);
    });
  }, [allSoldQuotes, assignedQuoteIds, contractorNameNorm]);

  // Metrics
  const pendingAcceptance = useMemo(
    () => myQuotes.filter(q => !q.job_accepted_by_contractor),
    [myQuotes]
  );

  const today = new Date();
  const upcomingTasks = useMemo(() => {
    return contractorScheduleTasks
      .filter(tk => tk.start_date && isAfter(parseISO(tk.start_date), addDays(today, -1)) && tk.status !== 'Completed')
      .sort((a, b) => new Date(a.start_date) - new Date(b.start_date))
      .slice(0, 6);
  }, [contractorScheduleTasks, today]);

  const overdueTasks = useMemo(() => {
    return contractorScheduleTasks.filter(tk =>
      tk.start_date && isBefore(parseISO(tk.start_date), today) && tk.status !== 'Completed'
    );
  }, [contractorScheduleTasks, today]);

  const completedTasks = useMemo(
    () => contractorScheduleTasks.filter(tk => tk.status === 'Completed'),
    [contractorScheduleTasks]
  );

  const quoteIds = myQuotes.map(q => q.id);
  const { data: allMaterials = [] } = useQuery({
    queryKey: ['subcontractor-dash-materials', quoteIds.join(',')],
    queryFn: () => Promise.all(quoteIds.map(qid => base44.entities.MaterialLineItem.filter({ quote_id: qid }))).then(r => r.flat()),
    enabled: quoteIds.length > 0,
    staleTime: 60000,
  });

  const materialsPending = useMemo(
    () => allMaterials.filter(m => m.material && !m.received_on_site).length,
    [allMaterials]
  );

  if (isLoading) {
    return (
      <div className="flex justify-center items-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Welcome header */}
      <div className="rounded-2xl bg-gradient-to-r from-orange-500 to-emerald-500 p-6 text-white shadow-lg">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-xl bg-white/20 ring-1 ring-white/30">
            <HardHat className="w-7 h-7" />
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold">Welcome back, {user?.full_name || 'Subcontractor'}</h1>
            <p className="text-sm text-white/80 mt-0.5">
              {myQuotes.length} active job{myQuotes.length !== 1 ? 's' : ''} assigned to you
              {pendingAcceptance.length > 0 && ` · ${pendingAcceptance.length} pending acceptance`}
            </p>
          </div>
          <button
            onClick={() => setManualOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border border-white/30 bg-white/10 text-white hover:bg-white/20 transition-colors shrink-0"
            title="What does everything on this page mean?"
          >
            <BookOpen className="w-4 h-4" /> Hub Manual
          </button>
        </div>
      </div>

      {/* KPI cards */}
      <section>
        <div className="flex items-center gap-2 mb-4">
          <span className="h-4 w-1 rounded-full bg-gradient-to-b from-orange-400 to-emerald-400" />
          <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider">My Jobs at a Glance</h2>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Active Jobs"
            value={myQuotes.length}
            sub={pendingAcceptance.length > 0 ? `${pendingAcceptance.length} need acceptance` : 'All accepted'}
            icon={HardHat}
            color="bg-orange-100 text-orange-700"
            to="/contractor-dashboard"
          />
          <StatCard
            label="Pending Acceptance"
            value={pendingAcceptance.length}
            sub={pendingAcceptance.length > 0 ? 'Tap to review' : 'Up to date'}
            icon={AlertCircle}
            color={pendingAcceptance.length > 0 ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}
            to="/contractor-dashboard"
          />
          <StatCard
            label="Upcoming Tasks"
            value={upcomingTasks.length}
            sub="Next 2 weeks"
            icon={CalendarClock}
            color="bg-blue-100 text-blue-700"
            to="/contractor-dashboard"
          />
          <StatCard
            label="Completed Tasks"
            value={completedTasks.length}
            sub={overdueTasks.length > 0 ? `${overdueTasks.length} overdue` : 'On track'}
            icon={CheckCircle2}
            color="bg-emerald-100 text-emerald-700"
            to="/contractor-dashboard"
          />
        </div>
      </section>

      {/* AI Briefing */}
      <SubcontractorBriefing
        myQuotes={myQuotes}
        pendingAcceptance={pendingAcceptance}
        upcomingTasks={upcomingTasks}
        overdueTasks={overdueTasks}
        completedTasks={completedTasks}
        materialsPending={materialsPending}
      />

      {/* Overdue alert */}
      {overdueTasks.length > 0 && (
        <section>
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-amber-800">
                {overdueTasks.length} task{overdueTasks.length !== 1 ? 's are' : ' is'} overdue
              </p>
              <p className="text-xs text-amber-700 mt-0.5">
                Please review and update the status in My Work.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Upcoming tasks list */}
      {upcomingTasks.length > 0 && (
        <section>
          <div className="flex items-center gap-2 mb-4">
            <span className="h-4 w-1 rounded-full bg-gradient-to-b from-orange-400 to-emerald-400" />
            <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider">Upcoming Schedule</h2>
          </div>
          <div className="rounded-2xl border border-slate-200/70 bg-white overflow-hidden">
            {upcomingTasks.map((tk, i) => {
              const quote = myQuotes.find(q => q.id === tk.quote_id);
              return (
                <Link
                  key={tk.id || i}
                  to="/contractor-dashboard"
                  className={`flex items-center gap-4 px-5 py-3.5 hover:bg-slate-50 transition-colors ${i !== 0 ? 'border-t border-slate-100' : ''}`}
                >
                  <div className="flex flex-col items-center justify-center w-14 shrink-0">
                    <span className="text-xs font-semibold text-slate-400 uppercase">
                      {format(parseISO(tk.start_date), 'MMM')}
                    </span>
                    <span className="text-xl font-bold text-slate-800 leading-none">
                      {format(parseISO(tk.start_date), 'd')}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-slate-800 truncate">{tk.name}</p>
                    <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                      {tk.trade && (
                        <span className="flex items-center gap-1 text-xs text-slate-500">
                          <Wrench className="w-3 h-3" />{tk.trade}
                        </span>
                      )}
                      {quote?.customer_name && (
                        <span className="text-xs text-slate-500 truncate">{quote.customer_name}</span>
                      )}
                      {quote?.customer_address && (
                        <span className="flex items-center gap-1 text-xs text-slate-400 truncate">
                          <MapPin className="w-3 h-3" />{quote.customer_address}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className={`text-xs font-medium px-2.5 py-1 rounded-full shrink-0 ${
                    tk.status === 'In Progress' ? 'bg-amber-100 text-amber-700'
                    : tk.status === 'Delayed' ? 'bg-red-100 text-red-700'
                    : 'bg-slate-100 text-slate-600'
                  }`}>
                    {tk.status === 'NotStarted' ? 'To Do' : tk.status}
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Quick links */}
      <section>
        <div className="flex items-center gap-2 mb-4">
          <span className="h-4 w-1 rounded-full bg-gradient-to-b from-orange-400 to-emerald-400" />
          <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider">Quick Links</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <QuickLinkCard
            label="My Work"
            description="Jobs, tasks, materials & photos"
            icon={HardHat}
            to="/contractor-dashboard"
            color="bg-orange-100 text-orange-700"
          />
          <QuickLinkCard
            label="Messages"
            description="Job discussions & mentions"
            icon={Clock}
            to="/messages"
            color="bg-blue-100 text-blue-700"
          />
          <QuickLinkCard
            label="My Profile"
            description="Contact info & documents"
            icon={Hammer}
            to="/profile"
            color="bg-emerald-100 text-emerald-700"
          />
        </div>
      </section>

      {/* Empty state */}
      {myQuotes.length === 0 && (
        <section>
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
            <Package className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-600">No jobs assigned yet</p>
            <p className="text-xs text-slate-400 mt-1">
              Jobs assigned to you will appear here with schedule and material details.
            </p>
          </div>
        </section>
      )}
      <SubcontractorHubManual open={manualOpen} onOpenChange={setManualOpen} />
    </div>
  );
}