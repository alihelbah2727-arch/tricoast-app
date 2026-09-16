import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import {
  Search, CalendarClock, Wrench, HardHat, CheckCircle2, ArrowRight,
  LayoutDashboard, MessageSquare, Headphones, UserCircle, CalendarDays,
  AlertTriangle, Hammer, ArrowUpDown,
} from 'lucide-react';
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuRadioGroup, DropdownMenuRadioItem,
} from '@/components/ui/dropdown-menu';
import { formatCurrency } from '@/lib/quoteUtils';
import { format } from 'date-fns';

// Mirrors the sort options in the Scheduling filter bar so PMs get the
// same row ordering on their Dashboard job search.
const SORT_OPTIONS = [
  { value: 'updated_desc', label: 'Newest updated' },
  { value: 'updated_asc',  label: 'Oldest updated' },
  { value: 'created_desc', label: 'Newest created' },
  { value: 'created_asc',  label: 'Oldest created' },
  { value: 'sold_desc',    label: 'Newest sold' },
  { value: 'sold_asc',     label: 'Oldest sold' },
  { value: 'start_asc',    label: 'Soonest start' },
  { value: 'quote_asc',    label: 'Quote # A→Z' },
  { value: 'quote_desc',   label: 'Quote # Z→A' },
];

const sortJobs = (jobs, mode) => {
  const arr = [...jobs];
  const ts = (q, key) => (q[key] ? new Date(q[key]).getTime() : 0);
  switch (mode) {
    case 'updated_asc':  return arr.sort((a, b) => ts(a, 'updated_date') - ts(b, 'updated_date'));
    case 'created_desc': return arr.sort((a, b) => ts(b, 'created_date') - ts(a, 'created_date'));
    case 'created_asc':  return arr.sort((a, b) => ts(a, 'created_date') - ts(b, 'created_date'));
    case 'sold_desc':    return arr.sort((a, b) => ts(b, 'sold_date') - ts(a, 'sold_date'));
    case 'sold_asc':     return arr.sort((a, b) => ts(a, 'sold_date') - ts(b, 'sold_date'));
    case 'start_asc':    return arr.sort((a, b) => {
      const av = a.job_start_date ? new Date(a.job_start_date).getTime() : Infinity;
      const bv = b.job_start_date ? new Date(b.job_start_date).getTime() : Infinity;
      return av - bv;
    });
    case 'quote_asc':    return arr.sort((a, b) => (a.quote_number || '').localeCompare(b.quote_number || ''));
    case 'quote_desc':   return arr.sort((a, b) => (b.quote_number || '').localeCompare(a.quote_number || ''));
    case 'updated_desc':
    default:             return arr.sort((a, b) => ts(b, 'updated_date') - ts(a, 'updated_date'));
  }
};

function KpiCard({ label, value, sub, icon: Icon, color, to }) {
  const accent = color || 'bg-slate-100 text-slate-600';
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
          <div className={`p-2.5 rounded-xl ${accent} shrink-0 ring-1 ring-inset ring-white/50`}>
            <Icon className="w-5 h-5" />
          </div>
        </div>
        <ArrowRight className="w-4 h-4 text-slate-300 absolute bottom-4 right-4 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
      </div>
    </Link>
  );
}

function QuickLink({ label, description, icon: Icon, to, color }) {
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

export default function PMDashboard({ user }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [sortMode, setSortMode] = useState('updated_desc');

  const { data: myJobs = [], isLoading } = useQuery({
    queryKey: ['pm-dashboard-my-jobs', user?.email],
    queryFn: () =>
      base44.entities.Quote.filter(
        { project_manager_email: user.email, status: { $in: ['Sold', 'Sold Paid in Full'] }, is_active: true },
        '-updated_date',
        500
      ),
    enabled: !!user?.email,
    staleTime: 120000,
  });

  const withoutStart = useMemo(() => myJobs.filter(q => !q.job_start_date), [myJobs]);
  const scopeChanges = useMemo(() => myJobs.filter(q => q.scope_change_for_scheduling), [myJobs]);
  const acceptancePending = useMemo(
    () => myJobs.filter(q => !q.contractor_acceptance_verified && !q.job_accepted_by_contractor),
    [myJobs]
  );
  const activeJobs = useMemo(() => myJobs.filter(q => q.job_start_date), [myJobs]);

  const filteredJobs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const matches = myJobs.filter(j =>
      (j.customer_name || '').toLowerCase().includes(q) ||
      (j.quote_number || '').toLowerCase().includes(q) ||
      (j.renovation_type || '').toLowerCase().includes(q) ||
      (j.customer_address || '').toLowerCase().includes(q)
    );
    return sortJobs(matches, sortMode).slice(0, 8);
  }, [query, myJobs, sortMode]);

  const sortLabel = SORT_OPTIONS.find(o => o.value === sortMode)?.label || 'Sort';

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Project Manager Dashboard</h1>
          <p className="text-sm text-slate-500 mt-1">
            Your assigned jobs, outstanding actions, and quick access to operations.
          </p>
        </div>
      </div>

      {/* Job Search */}
      <section>
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center max-w-xl">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search your jobs by customer, quote #, reno type, or address…"
              className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-200 bg-white text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
            />
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex items-center gap-1.5 h-11 px-3 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 text-sm font-medium transition-colors shrink-0">
                <ArrowUpDown className="w-4 h-4" />
                <span>{sortLabel}</span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuLabel className="text-xs text-slate-500">Sort results by</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuRadioGroup value={sortMode} onValueChange={setSortMode}>
                {SORT_OPTIONS.map(o => (
                  <DropdownMenuRadioItem key={o.value} value={o.value} className="text-xs">{o.label}</DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {filteredJobs.length > 0 && (
          <div className="mt-3 max-w-xl rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            {filteredJobs.map(j => (
              <button
                key={j.id}
                onClick={() => navigate(`/quote/${j.id}`)}
                className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left border-b border-slate-100 last:border-0 hover:bg-slate-50 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-800 truncate">{j.customer_name}</p>
                  <p className="text-xs text-slate-500 truncate">
                    {j.quote_number} · {j.renovation_type}
                    {j.job_start_date && ` · Starts ${format(new Date(j.job_start_date), 'MMM d, yyyy')}`}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-bold text-slate-800">{formatCurrency(j.total || 0)}</p>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${j.status === 'Sold Paid in Full' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                    {j.status}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
        {query.trim() && filteredJobs.length === 0 && !isLoading && (
          <p className="mt-3 text-sm text-slate-400">No matching jobs found.</p>
        )}
      </section>

      {/* KPIs */}
      <section>
        <div className="flex items-center gap-2 mb-4">
          <span className="h-4 w-1 rounded-full bg-gradient-to-b from-orange-400 to-emerald-400" />
          <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider">At a Glance</h2>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            label="My Active Jobs"
            value={myJobs.length}
            sub={`${activeJobs.length} with a start date`}
            icon={CheckCircle2}
            color="bg-emerald-100 text-emerald-700"
            to="/project-manager"
          />
          <KpiCard
            label="Jobs Without Start Date"
            value={withoutStart.length}
            sub={withoutStart.length > 0 ? 'Needs scheduling' : 'All scheduled'}
            icon={CalendarClock}
            color={withoutStart.length > 0 ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'}
            to="/project-manager"
          />
          <KpiCard
            label="Scope Changes Pending"
            value={scopeChanges.length}
            sub={scopeChanges.length > 0 ? 'After-sold notes updated' : 'No changes flagged'}
            icon={Wrench}
            color={scopeChanges.length > 0 ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'}
            to="/project-manager"
          />
          <KpiCard
            label="Contractor Acceptance"
            value={acceptancePending.length}
            sub={acceptancePending.length > 0 ? 'Awaiting acknowledgment' : 'All verified'}
            icon={HardHat}
            color={acceptancePending.length > 0 ? 'bg-amber-100 text-amber-700' : 'bg-teal-100 text-teal-600'}
            to="/project-manager"
          />
        </div>
      </section>

      {/* Quick Links */}
      <section>
        <div className="flex items-center gap-2 mb-4">
          <span className="h-4 w-1 rounded-full bg-gradient-to-b from-orange-400 to-emerald-400" />
          <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider">Quick Access</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <QuickLink label="Project Manager & Ops Dashboard" description="Your jobs & project progress" icon={LayoutDashboard} to="/project-manager" color="bg-orange-100 text-orange-700" />
          <QuickLink label="Rough Materials Advisor" description="AI rough materials generation" icon={Hammer} to="/rough-materials-advisor" color="bg-amber-100 text-amber-700" />
          <QuickLink label="Master Calendar" description="Project timeline & installs" icon={CalendarDays} to="/master-calendar" color="bg-blue-100 text-blue-700" />
          <QuickLink label="Messages" description="Mentions & job discussions" icon={MessageSquare} to="/messages" color="bg-sky-100 text-sky-700" />
          <QuickLink label="Support" description="Get help & report issues" icon={Headphones} to="/support" color="bg-rose-100 text-rose-700" />
          <QuickLink label="My Profile" description="Account & preferences" icon={UserCircle} to="/profile" color="bg-slate-100 text-slate-600" />
        </div>
      </section>
    </div>
  );
}