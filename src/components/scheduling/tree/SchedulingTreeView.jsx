import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Search, Filter, AlertTriangle, HardHat, Clock, ShieldCheck, CalendarClock, X, Layers, ChevronDown,
} from 'lucide-react';
import SchedulingTree from '@/components/scheduling/tree/SchedulingTree';
import JobWorkspace from '@/components/scheduling/tree/JobWorkspace';
import {
  STAGE_VALUES, getProjectStage, getStartWeekCategory, getTerritory, getAssignedContractors,
  getConflictReasons, hasUnassignedTrades, getJobStartDate,
} from '@/lib/schedulingCascade';
import {
  computeJobChecklist, computeReadiness, isReadyToStart, readinessBand,
} from '@/lib/schedulingReadiness';
import { differenceInCalendarDays } from 'date-fns';

const TREE_STAGES = [
  { key: 'Tentative', label: 'Tentative' },
  { key: 'Confirmed', label: 'Confirmed' },
  { key: 'Scheduled', label: 'Scheduled' },
  { key: 'In Progress', label: 'In Progress' },
  { key: 'Completed', label: 'Schedule Complete' },
  { key: 'On Hold', label: 'On Hold' },
  { key: 'Cancelled', label: 'Cancelled' },
];

const WEEK_ORDER = ['overdue', 'this_week', 'week_1', 'week_2', 'week_3', 'week_4', 'week_5', 'week_6', 'more_6', 'none'];
const WEEK_LABELS = {
  overdue: 'Overdue / Already Started', this_week: 'Starting This Week',
  week_1: 'Starting in 1 Week', week_2: 'Starting in 2 Weeks', week_3: 'Starting in 3 Weeks',
  week_4: 'Starting in 4 Weeks', week_5: 'Starting in 5 Weeks', week_6: 'Starting in 6 Weeks',
  more_6: 'More Than 6 Weeks Out', none: 'No Start Date',
};
const NEXT_6 = ['overdue', 'this_week', 'week_1', 'week_2', 'week_3', 'week_4', 'week_5', 'week_6'];

const QUICK_VIEWS = [
  { id: 'all', label: 'All', filter: () => true },
  { id: 'mine', label: 'My Jobs', filter: (q, u) => (q.project_manager_email || q.project_manager_name) && (q.project_manager_email === u?.email || q.project_manager_name === u?.full_name) },
  { id: 'urgent', label: 'Urgent This Week', filter: q => ['overdue', 'this_week'].includes(getStartWeekCategory(q)) },
  { id: 'two_weeks', label: 'Within 2 Weeks', filter: q => ['overdue', 'this_week', 'week_1', 'week_2'].includes(getStartWeekCategory(q)) },
  { id: 'tentative', label: 'Tentative Dates', filter: q => getProjectStage(q) === 'Tentative' },
  { id: 'wait_contractor', label: 'Waiting for Contractor', filter: q => Object.values(q.trade_start_dates || {}).some(Boolean) && !q.job_accepted_by_contractor },
  { id: 'wait_customer', label: 'Waiting for Customer', filter: q => !q.called_confirmed_start && !!getJobStartDate(q) },
  { id: 'unassigned_c', label: 'Unassigned Contractors', filter: q => hasUnassignedTrades(q) },
  { id: 'missing_trades', label: 'Missing Trades', filter: q => hasUnassignedTrades(q) },
  { id: 'conflicts', label: 'Schedule Conflicts', filter: q => getConflictReasons(q).length > 0 },
  { id: 'purchasing', label: 'Purchasing Not Ready', filter: (q, u, ctx) => ctx.onlineByQuote[q.id]?.total > 0 && !ctx.orderedByQuote[q.id] },
  { id: 'ready', label: 'Ready to Start', filter: (q, u, ctx) => ctx.readyByQuote[q.id] },
  { id: 'overdue_tasks', label: 'Overdue Tasks', filter: (q, u, ctx) => (ctx.readinessByQuote[q.id]?.applicable - ctx.readinessByQuote[q.id]?.complete) > 0 },
];

const EXPAND_KEY = 'sched-tree-expanded-v1';

export default function SchedulingTreeView({ quotes, quoteReports, materialLineItems, materialOrders, user, onOpenFullJob }) {
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState('next_6'); // next_6 | all
  const [quickView, setQuickView] = useState('all');
  const [consultant, setConsultant] = useState('all');
  const [pm, setPm] = useState('all');
  const [contractor, setContractor] = useState('all');
  const [trade, setTrade] = useState('all');
  const [conflictsOnly, setConflictsOnly] = useState(false);
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [expanded, setExpanded] = useState(() => {
    try { const s = sessionStorage.getItem(EXPAND_KEY); return s ? new Set(JSON.parse(s)) : null; } catch { return null; }
  });

  // Maps from passed-in data
  const reportMap = useMemo(() => { const m = {}; quoteReports.forEach(r => { if (r.quote_id) m[r.quote_id] = r; }); return m; }, [quoteReports]);
  const materialOrderMap = useMemo(() => { const m = {}; materialOrders.forEach(o => { if (o.quote_id) m[o.quote_id] = o; }); return m; }, [materialOrders]);
  const completedSet = useMemo(() => { const s = new Set(); quotes.forEach(q => { if (q.status === 'Sold Paid in Full' || reportMap[q.id]?.payment_3_verified) s.add(q.id); }); return s; }, [quotes, reportMap]);

  // Per-job derived context (lightweight — no schedule tasks/services at tree level)
  const jobCtx = useMemo(() => {
    const onlineByQuote = {}, orderedByQuote = {}, readinessByQuote = {}, readyByQuote = {};
    quotes.forEach(q => {
      const online = materialLineItems.filter(m => m.quote_id === q.id && m.source === 'Online');
      onlineByQuote[q.id] = { total: online.length };
      const mo = materialOrderMap[q.id];
      orderedByQuote[q.id] = !!(mo?.po_email_sent_date || mo?.finished_vendor_order_date || mo?.rough_vendor_order_date);
      const ctx = { report: reportMap[q.id], materialOrder: mo, materialLineItems: online, scheduleTasks: [], serviceLineItems: [] };
      const cl = computeJobChecklist(q, ctx);
      const rd = computeReadiness(cl);
      readinessByQuote[q.id] = rd;
      readyByQuote[q.id] = isReadyToStart(q, ctx);
    });
    return { onlineByQuote, orderedByQuote, readinessByQuote, readyByQuote };
  }, [quotes, materialLineItems, materialOrderMap, reportMap]);

  // Filtered + scoped jobs
  const visibleJobs = useMemo(() => {
    const sl = search.toLowerCase();
    return quotes.filter(q => {
      if (scope === 'next_6' && !NEXT_6.includes(getStartWeekCategory(q))) return false;
      const qv = QUICK_VIEWS.find(v => v.id === quickView);
      if (qv && !qv.filter(q, user, jobCtx)) return false;
      if (consultant !== 'all' && (q.sales_rep_name || 'unassigned') !== consultant) return false;
      if (pm !== 'all' && (q.project_manager_name || 'unassigned') !== pm) return false;
      if (contractor !== 'all' && !getAssignedContractors(q).includes(contractor)) return false;
      if (trade !== 'all' && !Object.keys(q.trade_contractors || {}).includes(trade) && !(trade === 'General' && (q.trade_contractors?.Labour || Object.values(q.trade_contractors || {}).some(Boolean)))) return false;
      if (conflictsOnly && getConflictReasons(q).length === 0) return false;
      if (unassignedOnly && !hasUnassignedTrades(q)) return false;
      if (search) {
        const hit = q.customer_name?.toLowerCase().includes(sl) || q.quote_number?.toLowerCase().includes(sl)
          || q.customer_address?.toLowerCase().includes(sl) || q.project_manager_name?.toLowerCase().includes(sl)
          || getAssignedContractors(q).some(c => c.toLowerCase().includes(sl));
        if (!hit) return false;
      }
      return true;
    });
  }, [quotes, scope, quickView, consultant, pm, contractor, trade, conflictsOnly, unassignedOnly, search, user, jobCtx]);

  // Per-job metrics for tree rows
  const metrics = useMemo(() => {
    const m = {};
    visibleJobs.forEach(q => {
      const startDate = getJobStartDate(q);
      const daysUntil = startDate ? differenceInCalendarDays(new Date(startDate + 'T12:00:00'), new Date()) : null;
      const rd = jobCtx.readinessByQuote[q.id] || { pct: 0, complete: 0, applicable: 0 };
      const conflicts = getConflictReasons(q).length;
      m[q.id] = {
        pct: rd.pct,
        readyToStart: jobCtx.readyByQuote[q.id],
        conflicts,
        unassignedTrades: hasUnassignedTrades(q),
        outstanding: Math.max(0, rd.applicable - rd.complete),
        daysUntil,
        band: readinessBand(rd.pct, jobCtx.readyByQuote[q.id], conflicts > 0, Object.keys(q.trade_contractors || {}).length > 0 || (q.trade_start_dates && Object.values(q.trade_start_dates).some(Boolean))),
      };
    });
    return m;
  }, [visibleJobs, jobCtx]);

  // Build tree
  const tree = useMemo(() => {
    const stageNodes = TREE_STAGES.map(st => {
      const stageJobs = visibleJobs.filter(q => getProjectStage(q, completedSet) === st.key);
      if (!stageJobs.length) return null;
      const weekNodes = WEEK_ORDER.map(wk => {
        const weekJobs = stageJobs.filter(q => getStartWeekCategory(q) === wk);
        if (!weekJobs.length) return null;
        const terrNodes = [...new Set(weekJobs.map(q => getTerritory(q)))]
          .sort((a, b) => (a === 'unassigned' ? 1 : 0) - (b === 'unassigned' ? 1 : 0) || a.localeCompare(b))
          .map(terr => {
            const jobs = weekJobs.filter(q => getTerritory(q) === terr)
              .sort((a, b) => {
                const sa = getJobStartDate(a) || '9999', sb = getJobStartDate(b) || '9999';
                if (sa !== sb) return sa.localeCompare(sb);
                return (metrics[b.id]?.outstanding || 0) - (metrics[a.id]?.outstanding || 0);
              });
            const key = `terr:${st.key}:${wk}:${terr}`;
            return {
              key, type: 'territory', level: 3,
              label: terr === 'unassigned' ? 'Unassigned Territory' : terr,
              jobs, badges: nodeBadges(jobs, metrics, jobCtx),
              children: jobs.map(q => ({ key: `job:${q.id}`, type: 'job', level: 4, job: q, badges: { total: 1, needsAction: metrics[q.id]?.outstanding ? 1 : 0, unassigned: hasUnassignedTrades(q) ? 1 : 0, conflicts: metrics[q.id]?.conflicts || 0, overdue: 0, ready: jobCtx.readyByQuote[q.id] ? 1 : 0 } })),
            };
          });
        const key = `week:${st.key}:${wk}`;
        const jobs = weekJobs;
        return { key, type: 'week', level: 2, label: WEEK_LABELS[wk], jobs, badges: nodeBadges(jobs, metrics, jobCtx), children: terrNodes };
      }).filter(Boolean);
      const key = `stage:${st.key}`;
      const jobs = stageJobs;
      return { key, type: 'stage', level: 1, label: st.label, jobs, badges: nodeBadges(jobs, metrics, jobCtx), children: weekNodes };
    }).filter(Boolean);
    return stageNodes;
  }, [visibleJobs, completedSet, metrics, jobCtx]);

  // Default expansion: open stages + weeks + territories that contain jobs (so jobs are visible by default)
  useEffect(() => {
    if (expanded) return; // user already has a persisted set
    const set = new Set();
    tree.forEach(st => { set.add(st.key); st.children.forEach(wk => { set.add(wk.key); wk.children.forEach(t => set.add(t.key)); }); });
    setExpanded(set);
  }, [tree, expanded]);

  useEffect(() => {
    try { sessionStorage.setItem(EXPAND_KEY, JSON.stringify([...expanded])); } catch {}
  }, [expanded]);

  const toggle = useCallback((key) => setExpanded(prev => {
    const next = new Set(prev || []);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  }), []);

  // Summary metrics (clickable)
  const summary = useMemo(() => {
    const in6 = quotes.filter(q => NEXT_6.includes(getStartWeekCategory(q)));
    const notReady = in6.filter(q => !jobCtx.readyByQuote[q.id]);
    const tentativeNeedConfirm = in6.filter(q => getProjectStage(q, completedSet) === 'Tentative');
    const unassignedC = in6.filter(q => hasUnassignedTrades(q));
    const conflicts = in6.filter(q => getConflictReasons(q).length > 0);
    const overdueTasks = in6.filter(q => (jobCtx.readinessByQuote[q.id]?.applicable - jobCtx.readinessByQuote[q.id]?.complete) > 0);
    const contractorRespOutstanding = in6.filter(q => Object.values(q.trade_start_dates || {}).some(Boolean) && !q.job_accepted_by_contractor);
    return [
      { id: 'six', label: 'Jobs starting within six weeks', value: in6.length, action: () => setScope('next_6') },
      { id: 'notready', label: 'Jobs not ready to start', value: notReady.length, action: () => { setScope('next_6'); setQuickView('all'); setSelectedId(null); }, color: 'text-amber-600' },
      { id: 'tentative', label: 'Tentative jobs requiring confirmation', value: tentativeNeedConfirm.length, action: () => setQuickView('tentative'), color: 'text-blue-600' },
      { id: 'unassignedC', label: 'Unassigned contractors', value: unassignedC.length, action: () => setQuickView('unassigned_c'), color: 'text-orange-600' },
      { id: 'resp', label: 'Contractor responses outstanding', value: contractorRespOutstanding.length, action: () => setQuickView('wait_contractor'), color: 'text-purple-600' },
      { id: 'conflicts', label: 'Scheduling conflicts', value: conflicts.length, action: () => setQuickView('conflicts'), color: 'text-red-600' },
      { id: 'overdue', label: 'Overdue scheduling tasks', value: overdueTasks.length, action: () => setQuickView('overdue_tasks'), color: 'text-rose-600' },
    ];
  }, [quotes, jobCtx, completedSet]);

  const selectedQuote = quotes.find(q => q.id === selectedId) || null;
  const selectedReport = selectedQuote ? reportMap[selectedQuote.id] : null;
  const selectedMaterialOrder = selectedQuote ? materialOrderMap[selectedQuote.id] : null;
  const selectedMaterialLineItems = selectedQuote ? materialLineItems.filter(m => m.quote_id === selectedQuote.id) : [];

  // Filter option lists derived from the scoped set
  const consultants = useMemo(() => ['all', ...new Set(quotes.map(q => q.sales_rep_name || 'unassigned'))].sort(), [quotes]);
  const pms = useMemo(() => ['all', ...new Set(quotes.map(q => q.project_manager_name || 'unassigned'))].sort(), [quotes]);
  const contractors = useMemo(() => ['all', ...new Set(quotes.flatMap(q => getAssignedContractors(q)))].sort(), [quotes]);
  const trades = useMemo(() => ['all', 'General', 'Plumbing', 'Electrical', 'HVAC', 'Tile', 'Carpentry', 'Painting', 'Drywall', 'Demolition'], []);

  const clearFilters = () => { setSearch(''); setQuickView('all'); setConsultant('all'); setPm('all'); setContractor('all'); setTrade('all'); setConflictsOnly(false); setUnassignedOnly(false); };
  const hasFilters = search || quickView !== 'all' || consultant !== 'all' || pm !== 'all' || contractor !== 'all' || trade !== 'all' || conflictsOnly || unassignedOnly;

  return (
    <div className="space-y-3">
      {/* Summary metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {summary.map(s => (
          <button key={s.id} onClick={s.action} className="text-left bg-card border rounded-lg p-2.5 hover:border-primary/40 hover:shadow-sm transition-all">
            <div className={`text-xl font-bold ${s.color || 'text-foreground'}`}>{s.value}</div>
            <div className="text-[10px] text-muted-foreground leading-tight">{s.label}</div>
          </button>
        ))}
      </div>

      {/* Quick views */}
      <div className="flex gap-1.5 flex-wrap">
        {QUICK_VIEWS.map(v => (
          <button key={v.id} onClick={() => setQuickView(v.id)}
            className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-all ${quickView === v.id ? 'bg-primary text-primary-foreground border-primary' : 'bg-card text-muted-foreground border-border hover:border-primary/40'}`}>
            {v.label}
          </button>
        ))}
      </div>

      {/* Filters row */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px] max-w-xs">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Search job #, customer, address, contractor…" value={search} onChange={e => setSearch(e.target.value)} className="pl-8 h-9" />
        </div>
        <div className="flex items-center gap-1">
          <Button variant={scope === 'next_6' ? 'default' : 'outline'} size="sm" className="h-9" onClick={() => setScope('next_6')}>Within 6 Weeks</Button>
          <Button variant={scope === 'all' ? 'default' : 'outline'} size="sm" className="h-9" onClick={() => setScope('all')}>All Jobs</Button>
        </div>
        <FilterSelect label="Consultant" value={consultant} onChange={setConsultant} options={consultants} />
        <FilterSelect label="PM" value={pm} onChange={setPm} options={pms} />
        <FilterSelect label="Contractor" value={contractor} onChange={setContractor} options={contractors} />
        <FilterSelect label="Trade" value={trade} onChange={setTrade} options={trades} />
        <button onClick={() => setConflictsOnly(v => !v)} className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1 ${conflictsOnly ? 'bg-red-50 text-red-700 border-red-200' : 'bg-card text-muted-foreground border-border'}`}><AlertTriangle className="w-3.5 h-3.5" />Conflicts</button>
        <button onClick={() => setUnassignedOnly(v => !v)} className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1 ${unassignedOnly ? 'bg-orange-50 text-orange-700 border-orange-200' : 'bg-card text-muted-foreground border-border'}`}><HardHat className="w-3.5 h-3.5" />Unassigned</button>
        {hasFilters && <button onClick={clearFilters} className="px-2 py-1.5 rounded-lg text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"><X className="w-3.5 h-3.5" />Clear</button>}
      </div>

      {/* Two-panel: tree + workspace */}
      <div className="grid lg:grid-cols-[360px_1fr] gap-3 lg:items-start">
        <div className="border rounded-xl bg-card h-[70vh] lg:h-[78vh] overflow-y-auto p-2 lg:sticky lg:top-2">
          <div className="flex items-center gap-1.5 px-1 pb-2 mb-1 border-b text-xs font-semibold text-muted-foreground sticky top-0 bg-card">
            <Layers className="w-3.5 h-3.5" />Scheduling Tree <span className="ml-auto text-muted-foreground/70">{visibleJobs.length} jobs</span>
          </div>
          <SchedulingTree nodes={tree} expanded={expanded || new Set()} onToggle={toggle} selectedId={selectedId} onSelect={q => setSelectedId(q.id)} metrics={metrics} />
        </div>
        <div className="border rounded-xl bg-card h-[70vh] lg:h-[78vh] overflow-hidden">
          {selectedQuote
            ? <JobWorkspace quote={selectedQuote} report={selectedReport} materialOrder={selectedMaterialOrder} materialLineItems={selectedMaterialLineItems} user={user} onOpenFull={() => onOpenFullJob?.(selectedQuote)} />
            : <div className="flex items-center justify-center h-full text-sm text-muted-foreground p-10 text-center">
              <div><Layers className="w-8 h-8 text-muted-foreground/30 mx-auto mb-2" /><p>Select a job from the tree to open its scheduling workspace.</p></div>
            </div>}
        </div>
      </div>
    </div>
  );
}

function nodeBadges(jobs, metrics, jobCtx) {
  const b = { total: jobs.length, needsAction: 0, unassigned: 0, conflicts: 0, overdue: 0, ready: 0 };
  jobs.forEach(q => {
    const m = metrics[q.id];
    if (m?.outstanding > 0) b.needsAction++;
    if (hasUnassignedTrades(q)) b.unassigned++;
    if ((m?.conflicts || 0) > 0) b.conflicts++;
    if (m?.daysUntil !== null && m.daysUntil < 0) b.overdue++;
    if (jobCtx.readyByQuote[q.id]) b.ready++;
  });
  return b;
}

function FilterSelect({ label, value, onChange, options }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-9 w-[140px] text-xs"><SelectValue placeholder={label} /></SelectTrigger>
      <SelectContent>
        {options.map(o => <SelectItem key={o} value={o} className="text-xs">{o === 'all' ? `All ${label}` : o === 'unassigned' ? 'Unassigned' : o}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}