import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import {
  Search, UserCog, Package, CheckCircle2, Clock, AlertTriangle,
  ExternalLink, HardHat, CalendarDays, FileText, ChevronDown, ChevronRight, User
} from 'lucide-react';
import StatusPill from '@/components/StatusPill';
import { format } from 'date-fns';

function StatCard({ icon: Icon, label, value, color }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-3">
        <div className={`p-2 rounded-lg ${color}`}><Icon className="w-5 h-5" /></div>
        <div>
          <p className="text-xs text-muted-foreground font-medium">{label}</p>
          <p className="text-2xl font-bold">{value}</p>
        </div>
      </div>
    </Card>
  );
}

function JobCard({ quote, materialLineItems, quoteReports }) {
  const [expanded, setExpanded] = useState(false);

  const report = quoteReports.find(r => r.quote_id === quote.id);
  const jobMaterials = materialLineItems.filter(m => m.quote_id === quote.id);
  const onlineMats = jobMaterials.filter(m => m.source === 'Online');
  const deliveredCount = onlineMats.filter(m => m.online_order_status === 'Delivered').length;
  const missingEta = onlineMats.filter(m => !m.eta).length;

  const extractDate = (v) => (v && typeof v === 'object' ? v.date : v);

  const latestStartDate = quote.trade_start_dates
    ? Object.values(quote.trade_start_dates).map(extractDate).filter(Boolean).sort().pop()
    : null;

  const safeFormat = (raw) => {
    const dateStr = extractDate(raw);
    if (!dateStr || typeof dateStr !== 'string') return '';
    try {
      const d = new Date(dateStr.includes('T') ? dateStr : dateStr + 'T12:00:00');
      return isNaN(d.getTime()) ? dateStr : format(d, 'MMM d, yyyy');
    } catch { return dateStr; }
  };

  const hasIssue = missingEta > 0;
  const isActive = latestStartDate && new Date(latestStartDate) <= new Date();
  const p2Pending = report?.payment_1_verified && !report?.payment_2_verified;

  return (
    <Card className={`border ${hasIssue ? 'border-amber-200' : 'border-border'}`}>
      <div className="p-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span className="font-semibold text-sm">{quote.customer_name}</span>
              <StatusPill status={quote.status} />
              {isActive && <span className="text-xs bg-teal-100 text-teal-700 px-2 py-0.5 rounded-full font-medium">🔨 In Progress</span>}
              {hasIssue && <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full font-medium">⚠️ Material ETA Missing</span>}
              {p2Pending && <span className="text-xs bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full font-medium">💰 P2 Pending</span>}
            </div>
            <p className="text-xs text-muted-foreground">{quote.quote_number} · {quote.renovation_type} · {quote.customer_address}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link to={`/quote/${quote.id}`}>
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1"><ExternalLink className="w-3 h-3" />Open</Button>
            </Link>
            <button onClick={() => setExpanded(e => !e)} className="text-muted-foreground hover:text-foreground transition-colors">
              {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Quick Stats Row */}
        <div className="flex flex-wrap gap-3 mt-3 text-xs">
          {latestStartDate && (
            <span className="flex items-center gap-1 text-muted-foreground">
              <CalendarDays className="w-3.5 h-3.5" />
              Start: {safeFormat(latestStartDate)}
            </span>
          )}
          {onlineMats.length > 0 && (
            <span className={`flex items-center gap-1 ${deliveredCount === onlineMats.length ? 'text-emerald-700' : 'text-amber-700'}`}>
              <Package className="w-3.5 h-3.5" />
              Materials: {deliveredCount}/{onlineMats.length} delivered
            </span>
          )}
          {quote.store_name && (
            <span className="flex items-center gap-1 text-muted-foreground">
              <HardHat className="w-3.5 h-3.5" />
              {quote.store_name}
            </span>
          )}
          {quote.sales_rep_name && (
            <span className="flex items-center gap-1 text-muted-foreground">
              <User className="w-3.5 h-3.5" />
              Rep: {quote.sales_rep_name}
            </span>
          )}
        </div>
      </div>

      {/* Expanded Detail */}
      {expanded && (
        <div className="border-t px-4 py-3 bg-muted/20 space-y-3">
          {/* Trade Start Dates */}
          {quote.trade_start_dates && Object.keys(quote.trade_start_dates).length > 0 && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">Trade Schedule</p>
              <div className="flex flex-wrap gap-2">
                {Object.entries(quote.trade_start_dates).filter(([, v]) => extractDate(v)).map(([trade, date]) => (
                  <span key={trade} className="text-xs bg-card border rounded-md px-2 py-1">
                    <span className="font-medium">{trade}:</span> {safeFormat(date)}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Material Issues */}
          {missingEta > 0 && (
            <div>
              <p className="text-xs font-semibold text-amber-700 mb-1.5 flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" />Materials Missing ETA ({missingEta})</p>
              <div className="space-y-1">
                {onlineMats.filter(m => !m.eta).map(m => (
                  <p key={m.id} className="text-xs text-muted-foreground pl-2 border-l-2 border-amber-300">{m.material} {m.sku ? `(${m.sku})` : ''}</p>
                ))}
              </div>
            </div>
          )}

          {/* Scheduling Notes */}
          {quote.scheduling_notes?.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 flex items-center gap-1"><FileText className="w-3.5 h-3.5" />Latest Note</p>
              <p className="text-xs text-foreground bg-card border rounded-md px-3 py-2">
                {quote.scheduling_notes[quote.scheduling_notes.length - 1]?.text}
                <span className="text-muted-foreground ml-2">— {quote.scheduling_notes[quote.scheduling_notes.length - 1]?.author}</span>
              </p>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

export default function ProjectManagerView({ quotes, quoteReports, materialLineItems }) {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('my_jobs');

  const isAdmin = user?.role === 'admin';

  // PM's own jobs (assigned to them) or all jobs for admin
  const myJobs = useMemo(() => {
    if (!user) return [];
    return quotes.filter(q =>
      (q.status === 'Sold' || q.status === 'Sold Paid in Full') &&
      q.is_active !== false &&
      (isAdmin || q.project_manager_email?.toLowerCase() === user.email?.toLowerCase())
    );
  }, [quotes, user, isAdmin]);

  const allSoldJobs = useMemo(() =>
    quotes.filter(q => (q.status === 'Sold' || q.status === 'Sold Paid in Full') && q.is_active !== false),
    [quotes]
  );

  const sourceJobs = filter === 'my_jobs' ? myJobs : allSoldJobs;

  const filtered = useMemo(() => {
    if (!search) return sourceJobs;
    const s = search.toLowerCase();
    return sourceJobs.filter(q =>
      q.customer_name?.toLowerCase().includes(s) ||
      q.quote_number?.toLowerCase().includes(s) ||
      q.renovation_type?.toLowerCase().includes(s) ||
      q.customer_address?.toLowerCase().includes(s)
    );
  }, [sourceJobs, search]);

  // Stats
  const inProgress = myJobs.filter(q => {
    const dates = Object.values(q.trade_start_dates || {}).map(v => v && typeof v === 'object' ? v.date : v).filter(Boolean);
    return dates.length > 0 && dates.some(d => new Date(d) <= new Date());
  });

  const materialIssues = myJobs.filter(q => {
    const mats = materialLineItems.filter(m => m.quote_id === q.id && m.source === 'Online' && !m.eta);
    return mats.length > 0;
  });

  const p2Pending = myJobs.filter(q => {
    const r = quoteReports.find(r => r.quote_id === q.id);
    return r?.payment_1_verified && !r?.payment_2_verified;
  });

  return (
    <div className="space-y-6">
      {/* PM Context Banner */}
      <div className="flex items-center gap-3 p-4 bg-teal-50 border border-teal-200 rounded-xl">
        <UserCog className="w-5 h-5 text-teal-600 shrink-0" />
        <div>
          <p className="text-sm font-semibold text-teal-900">Project Manager View</p>
          <p className="text-xs text-teal-700">
            {isAdmin
              ? `Viewing all ${allSoldJobs.length} active sold jobs across all PMs.`
              : myJobs.length > 0
                ? `You are assigned as PM on ${myJobs.length} active project${myJobs.length !== 1 ? 's' : ''}.`
                : 'No projects are currently assigned to you as Project Manager.'}
          </p>
        </div>
      </div>

      {/* Stats */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard icon={HardHat} label="My Active Jobs" value={myJobs.length} color="bg-teal-50 text-teal-600" />
        <StatCard icon={AlertTriangle} label="Material ETA Issues" value={materialIssues.length} color="bg-amber-50 text-amber-600" />
        <StatCard icon={Clock} label="P2 Payment Pending" value={p2Pending.length} color="bg-purple-50 text-purple-600" />
      </div>

      {/* Filter + Search */}
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
        <div className="flex gap-2">
          <button
            onClick={() => setFilter('my_jobs')}
            className={`px-4 py-2 rounded-lg text-sm font-medium border transition-all ${filter === 'my_jobs' ? 'bg-teal-500 text-white border-teal-500' : 'bg-card border-border text-muted-foreground hover:border-teal-400'}`}
          >
            My Jobs ({myJobs.length})
          </button>
          <button
            onClick={() => setFilter('all_sold')}
            className={`px-4 py-2 rounded-lg text-sm font-medium border transition-all ${filter === 'all_sold' ? 'bg-primary text-primary-foreground border-primary' : 'bg-card border-border text-muted-foreground hover:border-primary/40'}`}
          >
            All Sold Jobs ({allSoldJobs.length})
          </button>
        </div>
        <div className="relative w-64">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Search jobs..." value={search} onChange={e => setSearch(e.target.value)} className="pl-8 h-9 text-sm" />
        </div>
      </div>

      {/* Job List */}
      {filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <UserCog className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-muted-foreground font-medium">No projects found</p>
          <p className="text-sm text-muted-foreground mt-1">
            {filter === 'my_jobs' ? 'Ask an admin or scheduling team to assign you as PM on a quote.' : 'No sold jobs match your search.'}
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map(q => (
            <JobCard
              key={q.id}
              quote={q}
              materialLineItems={materialLineItems}
              quoteReports={quoteReports}
            />
          ))}
        </div>
      )}
    </div>
  );
}