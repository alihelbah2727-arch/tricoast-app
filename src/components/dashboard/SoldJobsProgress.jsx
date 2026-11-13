import React, { useEffect, useMemo, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ArrowRight, ArrowLeft, CheckCircle2, Clock, AlertTriangle, Package, CalendarClock, FileCheck, Circle, PanelRightOpen, Search, Filter, Star, Loader2, ArrowUpDown, CalendarRange } from 'lucide-react';
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent,
  DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuLabel,
} from '@/components/ui/dropdown-menu';
import { formatCurrency } from '@/lib/quoteUtils';
import { QUOTE_SORT_OPTIONS, sortQuotesByMode } from '@/lib/quoteSortOptions';
import JobDetailDrawer from '@/components/scheduling/JobDetailDrawer';
import JobGanttSheet from '@/components/dashboard/JobGanttSheet';
import { base44 } from '@/api/base44Client';
import { useToast } from '@/components/ui/use-toast';

/**
 * Job progress stages aligned with ActionItemsPanel steps:
 * 1. Awaiting Customer Signature (10%)
 * 2. Contract Signed / Awaiting P1 (18%)
 * 3. Payment 1 Verified (25%)
 * 4. Material ETAs Confirmed (35%)
 * 5. Trade Dates Scheduled (45%)
 *    → Tentative Start Called (50%)
 *    → Confirmed Start Called (55%)
 * 6. Materials On-Site (60%)
 * 7. Actioned / In Progress (65%)
 * 8. Awaiting Payment 2 (70%)
 * 9. Payment 2 Verified (75%)
 * 10. Awaiting Payment 3 (80%)
 * 11. Payment 3 / Paid in Full (90%)
 * 12. Completed (100%)
 */
function getJobStage(quote, report) {
  const hasTradeDates = quote.trade_start_dates && Object.keys(quote.trade_start_dates).some(k => quote.trade_start_dates[k]);
  const materialsOnSite = quote.materials_completion_notified;
  const schedulingActioned = quote.scheduling_notified;
  const docComplete = quote.documentation_status === 'complete';
  const isPaidInFull = quote.status === 'Sold Paid in Full';
  const calledConfirmed = quote.called_confirmed_start;
  const calledTentative = quote.called_tentative_start;
  const contractSigned = !!quote.customer_signature_date || !!quote.customer_signature;
  const repSigned = !!quote.rep_signature;

  const p1Verified = report?.payment_1_verified;
  const p2Verified = report?.payment_2_verified;
  const p3Verified = report?.payment_3_verified;

  // ── Terminal stages ──────────────────────────────────────────────────
  if (isPaidInFull && docComplete) {
    return { label: 'Completed', color: 'bg-emerald-500', textColor: 'text-emerald-700', bg: 'bg-emerald-50', pct: 100 };
  }
  if (isPaidInFull || p3Verified) {
    return { label: 'Paid in Full', color: 'bg-emerald-400', textColor: 'text-emerald-700', bg: 'bg-emerald-50', pct: 90 };
  }

  // ── P2 verified — construction underway ─────────────────────────────
  if (p2Verified) {
    return { label: 'Awaiting Final Payment', color: 'bg-purple-500', textColor: 'text-purple-700', bg: 'bg-purple-50', pct: 80 };
  }

  // ── In Progress (actioned + scheduled + materials) ───────────────────
  if (schedulingActioned && hasTradeDates) {
    if (materialsOnSite) {
      return { label: 'In Progress', color: 'bg-blue-500', textColor: 'text-blue-700', bg: 'bg-blue-50', pct: 70 };
    }
    return { label: 'Awaiting 2nd Payment', color: 'bg-violet-400', textColor: 'text-violet-700', bg: 'bg-violet-50', pct: 65 };
  }

  // ── Scheduled ───────────────────────────────────────────────────────
  if (hasTradeDates) {
    if (calledConfirmed) {
      return { label: 'Start Date Confirmed', color: 'bg-indigo-600', textColor: 'text-indigo-700', bg: 'bg-indigo-50', pct: 55 };
    }
    if (calledTentative) {
      return { label: 'Tentative Start Called', color: 'bg-indigo-400', textColor: 'text-indigo-700', bg: 'bg-indigo-50', pct: 50 };
    }
    return { label: 'Tentative Dates Scheduled', color: 'bg-indigo-500', textColor: 'text-indigo-700', bg: 'bg-indigo-50', pct: 45 };
  }

  // ── P1 verified — pre-scheduling steps ──────────────────────────────
  if (p1Verified) {
    return { label: 'Payment 1 Verified', color: 'bg-teal-500', textColor: 'text-teal-700', bg: 'bg-teal-50', pct: 35 };
  }

  // ── Contract signed — awaiting payment ──────────────────────────────
  if (contractSigned) {
    return { label: 'Contract Signed', color: 'bg-cyan-500', textColor: 'text-cyan-700', bg: 'bg-cyan-50', pct: 18 };
  }
  if (repSigned) {
    return { label: 'Awaiting Customer Signature', color: 'bg-orange-400', textColor: 'text-orange-700', bg: 'bg-orange-50', pct: 12 };
  }

  return { label: 'Awaiting Contract', color: 'bg-slate-400', textColor: 'text-slate-600', bg: 'bg-slate-50', pct: 8 };
}

const TIMELINE_STEPS = [
  {
    key: 'lead_created',
    label: 'Lead Created',
    check: (q, r, od, ma) => true,
    date:  (q, r, od, ma, lcd) => lcd?.[q.lead_id] || null,
  },
  {
    key: 'in_progress',
    label: 'In Progress',
    check: (q, r, od) => true,
    date:  (q, r, od) => null,
  },
  {
    key: 'site_visit',
    label: 'Site Visit Date',
    check: (q, r, od) => !!q.site_visit_date,
    date:  (q, r, od) => q.site_visit_date || null,
  },
  {
    key: 'quote_created',
    label: 'Quote Created',
    check: (q, r, od) => true,
    date:  (q, r, od) => q.quote_date || null,
  },
  {
    key: 'rep_signed',
    label: 'Rep Signature',
    check: (q, r, od) => !!q.rep_signature,
    date:  (q, r, od) => q.rep_signature_date || null,
  },
  {
    key: 'contract_signed',
    label: 'Contract Signed',
    check: (q, r, od) => !!(q.customer_signature_date || q.customer_signature),
    date:  (q, r, od) => q.customer_signature_date || null,
  },
  {
    key: 'p1_verified',
    label: 'Payment 1 Verified',
    check: (q, r, od) => !!r?.payment_1_verified,
    date:  (q, r, od) => r?.payment_1_date || null,
  },
  {
    key: 'rough_materials_generated',
    label: 'Rough Materials Generated',
    check: (q, r, od) => !!r?.payment_1_verified,
    date:  (q, r, od) => null,
  },
  {
    key: 'rough_materials_sent',
    label: 'Sent to PM for Approval',
    check: (q, r, od) => !!r?.payment_1_verified && !!q.project_manager_email,
    date:  (q, r, od) => null,
  },
  {
    key: 'tentative_called',
    label: 'Tentative Start Called',
    check: (q, r, od) => !!q.called_tentative_start,
    date:  (q, r, od) => null,
  },
  {
    key: 'trade_scheduled',
    label: 'Tentative Dates Scheduled',
    check: (q, r, od) => !!(q.trade_start_dates && Object.values(q.trade_start_dates).some(v => v)),
    date:  (q, r, od) => {
      if (!q.trade_start_dates) return null;
      const dates = Object.values(q.trade_start_dates).filter(Boolean).sort();
      return dates[0] || null;
    },
  },
  {
    key: 'subcontractor_approved',
    label: 'Job Approved by Subcontractor',
    check: (q, r, od) => !!q.job_accepted_by_contractor,
    date:  (q, r, od) => q.job_accepted_at || null,
  },
  {
    key: 'online_materials_ordered',
    label: 'Online Materials Ordered',
    check: (q, r, od) => !!(od && od[q.id]),
    date:  (q, r, od) => (od && od[q.id]) || null,
  },
  {
    key: 'confirmed_called',
    label: 'Start Date Confirmed',
    check: (q, r, od) => !!q.called_confirmed_start,
    date:  (q, r, od) => null,
  },
  {
    key: 'materials_onsite',
    label: 'Materials On-Site',
    check: (q, r, od, ma) => !!q.materials_completion_notified || !!(ma && ma[q.id]),
    date:  (q, r, od, ma) => (ma && ma[q.id]) || null,
  },
  {
    key: 'p2_verified',
    label: 'Payment 2 Verified',
    check: (q, r, od) => !!r?.payment_2_verified,
    date:  (q, r, od) => r?.payment_2_date || null,
  },
  {
    key: 'p3_paid_in_full',
    label: 'Payment 3 / Paid in Full',
    check: (q, r, od) => !!r?.payment_3_verified || q.status === 'Sold Paid in Full',
    date:  (q, r, od) => r?.payment_3_date || null,
  },
  {
    key: 'completed',
    label: 'Completed',
    check: (q, r, od) => q.status === 'Sold Paid in Full' && q.documentation_status === 'complete',
    date:  (q, r, od) => null,
  },
  {
    key: 'voc',
    label: 'VOC',
    check: (q, r, od) => q.voc_review_status === 'approved' || q.voc_review_status === 'declined',
    date:  (q, r, od) => q.voc_review_responded_at || null,
  },
];

// VOC status badge config — defined before JobProgressRow uses it
const VOC_CONFIG = {
  none:      { label: 'VOC',        color: 'bg-slate-100 text-slate-500' },
  requested: { label: 'VOC Sent',   color: 'bg-amber-100 text-amber-700' },
  approved:  { label: 'VOC ✓',      color: 'bg-emerald-100 text-emerald-700' },
  declined:  { label: 'VOC ✗',      color: 'bg-red-100 text-red-700' },
};

function fmt(dateStr) {
  if (!dateStr) return null;
  try { return new Date(dateStr).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' }); }
  catch { return null; }
}

function StepsTooltip({ quote, report, onlineOrderDate, materialsArrived, anchorRect, leadCreatedDateByQuote }) {
  if (!anchorRect) return null;

  // Position: fixed above the anchor, centered
  const tooltipWidth = 240;
  let left = anchorRect.left + anchorRect.width / 2 - tooltipWidth / 2;
  // Clamp to viewport
  left = Math.max(8, Math.min(left, window.innerWidth - tooltipWidth - 8));
  const top = anchorRect.top - 8; // we'll use translateY(-100%) to push it above

  return (
    <div
      className="fixed z-[9999] bg-popover border rounded-xl shadow-2xl p-3 pointer-events-none"
      style={{ left, top, width: tooltipWidth, transform: 'translateY(-100%)' }}
    >
      <p className="text-xs font-semibold text-foreground mb-2.5 uppercase tracking-wide">Job Timeline</p>
      <ul className="space-y-1.5">
        {TIMELINE_STEPS.map((step, idx) => {
          const done = step.check(quote, report, onlineOrderDate, materialsArrived, leadCreatedDateByQuote);
          const isCurrentStage = !done && TIMELINE_STEPS.slice(0, idx).every(s => s.check(quote, report, onlineOrderDate, materialsArrived, leadCreatedDateByQuote));
          const dateStr = done ? fmt(step.date(quote, report, onlineOrderDate, materialsArrived, leadCreatedDateByQuote)) : null;
          return (
            <li key={step.key} className="flex items-start gap-2 text-xs">
              <span className="mt-0.5 shrink-0">
                {done
                  ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  : isCurrentStage
                    ? <Clock className="w-3.5 h-3.5 text-amber-500" />
                    : <Circle className="w-3.5 h-3.5 text-muted-foreground/30" />
                }
              </span>
              <span className="flex-1">
                <span className={
                  done ? 'text-muted-foreground line-through'
                  : isCurrentStage ? 'text-amber-700 font-semibold'
                  : 'text-muted-foreground/50'
                }>
                  {step.label}
                </span>
                {dateStr && (
                  <span className="block text-[10px] text-emerald-600 font-medium mt-0.5">{dateStr}</span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function JobProgressRow({ quote, report, onlineOrderDate, materialsArrived, onClick, onViewDetails, onVocRequest, leadCreatedDateByQuote }) {
  const stage = getJobStage(quote, report);
  const [anchorRect, setAnchorRect] = useState(null);
  const [vocLoading, setVocLoading] = useState(false);
  const progressRef = useRef(null);
  const hasTradeDates = quote.trade_start_dates && Object.values(quote.trade_start_dates).some(v => v);
  const nextDate = hasTradeDates
    ? Object.values(quote.trade_start_dates).filter(Boolean).sort()[0]
    : null;

  const vocStatus = quote.voc_review_status || 'none';
  const vocCfg = VOC_CONFIG[vocStatus] || VOC_CONFIG.none;
  const canRequestVoc = (vocStatus === 'none' || vocStatus === 'requested') && !!quote.project_manager_email;

  const handleMouseEnter = () => {
    if (progressRef.current) {
      setAnchorRect(progressRef.current.getBoundingClientRect());
    }
  };
  const handleMouseLeave = () => setAnchorRect(null);

  const handleVocClick = async (e) => {
    e.stopPropagation();
    if (!canRequestVoc || vocLoading) return;
    setVocLoading(true);
    await onVocRequest(quote);
    setVocLoading(false);
  };

  return (
    <div
      className="p-3 rounded-lg hover:bg-muted/40 cursor-pointer transition-colors border"
      onClick={onClick}
    >
      {/* Top row: name + amount + actions */}
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-semibold truncate">{quote.customer_name}</p>
            {quote.quote_number && (
              <span className="text-xs text-muted-foreground shrink-0">#{quote.quote_number}</span>
            )}
          </div>
          <p className="text-xs text-muted-foreground truncate mt-0.5">
            {quote.renovation_type}{quote.sales_rep_name ? ` · ${quote.sales_rep_name}` : ''}
          </p>
          {nextDate && (
            <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
              <CalendarClock className="w-3 h-3 shrink-0" />
              Trade starts {new Date(nextDate).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <p className="text-sm font-bold">{formatCurrency(quote.total || 0)}</p>
          <button
            onClick={handleVocClick}
            disabled={!canRequestVoc || vocLoading}
            title={
              vocStatus === 'none' && !quote.project_manager_email
                ? 'Assign a PM first to request VOC review'
                : vocStatus === 'none'
                ? 'Request VOC review from PM'
                : vocCfg.label
            }
            className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors ${
              vocStatus === 'none' && canRequestVoc
                ? 'border border-dashed border-slate-300 text-slate-400 hover:border-primary hover:text-primary'
                : `${vocCfg.color} cursor-default`
            } disabled:opacity-50`}
          >
            {vocLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Star className="w-3 h-3" />}
            <span className="hidden sm:inline">{vocLoading ? 'Sending…' : vocStatus === 'none' ? 'VOC' : vocCfg.label}</span>
          </button>
          <button
            onClick={e => { e.stopPropagation(); onViewDetails(quote); }}
            className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
            title="View job details"
          >
            <PanelRightOpen className="w-4 h-4" />
          </button>
          <ArrowRight className="w-4 h-4 text-muted-foreground shrink-0" />
        </div>
      </div>

      {/* Progress bar + stage badge */}
      <div
        ref={progressRef}
        className="mt-2"
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-1">
          <span className={`text-xs font-medium ${stage.textColor}`}>{stage.label}</span>
          <span className="text-xs text-muted-foreground">{stage.pct}%</span>
        </div>
        <div className="h-2 w-full bg-muted rounded-full overflow-hidden cursor-help">
          <div className={`h-full rounded-full transition-all ${stage.color}`} style={{ width: `${stage.pct}%` }} />
        </div>
      </div>

      {anchorRect && <StepsTooltip quote={quote} report={report} onlineOrderDate={onlineOrderDate} materialsArrived={materialsArrived} anchorRect={anchorRect} leadCreatedDateByQuote={leadCreatedDateByQuote} />}
    </div>
  );
}

// How many jobs the Job Search shows before the user expands it
const PAGE_SIZE = 25;

// Grouped filters: label → array of stage labels they match
const FILTER_GROUPS = [
  { key: 'all',            label: 'All',                stageLabels: null },
  { key: 'pre_contract',   label: 'Pre-Contract',      stageLabels: ['Awaiting Contract', 'Awaiting Customer Signature'] },
  { key: 'p1_pending',     label: 'Awaiting P1',        stageLabels: ['Contract Signed'] },
  { key: 'ready_sched',    label: 'Ready to Schedule',  stageLabels: ['Payment 1 Verified'] },
  { key: 'scheduled',     label: 'Scheduled',          stageLabels: ['Tentative Dates Scheduled', 'Tentative Start Called', 'Start Date Confirmed'] },
  { key: 'in_construction', label: 'In Construction',  stageLabels: ['Awaiting 2nd Payment', 'In Progress'] },
  { key: 'finalizing',     label: 'Finalizing',         stageLabels: ['Awaiting Final Payment', 'Paid in Full', 'Completed'] },
];

export default function SoldJobsProgress({ soldQuotes = [], quoteReports = [], onlineOrderDateByQuote = {}, materialsArrivedByQuote = {}, onQuoteUpdated, leadCreatedDateByQuote = {} }) {
  const navigate = useNavigate();
  const { toast } = useToast();

  const reportsByQuoteId = useMemo(() => {
    const map = {};
    quoteReports.forEach(r => { if (r.quote_id) map[r.quote_id] = r; });
    return map;
  }, [quoteReports]);

  const getReport = (quote) => reportsByQuoteId[quote.id] || null;
  const [activeFilter, setActiveFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [repFilter, setRepFilter] = useState('all');
  const [regionFilter, setRegionFilter] = useState('all');
  const [renoTypeFilter, setRenoTypeFilter] = useState('all');
  const [sortMode, setSortMode] = useState('updated_desc');
  const [drawerQuote, setDrawerQuote] = useState(null);
  const [ganttJob, setGanttJob] = useState(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Reset back to the first page whenever the result set changes
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [activeFilter, search, repFilter, regionFilter, renoTypeFilter, sortMode]);

  const handleVocRequest = async (quote) => {
    if (!quote.project_manager_email) {
      toast({ title: 'No PM assigned', description: 'Please assign a project manager before requesting a VOC review.', variant: 'destructive' });
      return;
    }
    try {
      const res = await base44.functions.invoke('requestVocReview', { quote_id: quote.id });
      const data = res.data;
      if (data?.success) {
        toast({ title: 'VOC Request Sent', description: `Review request emailed to ${quote.project_manager_name || quote.project_manager_email}.` });
        if (onQuoteUpdated) onQuoteUpdated();
      } else {
        toast({ title: 'Failed to send VOC request', description: data?.error || 'Unknown error', variant: 'destructive' });
      }
    } catch (err) {
      toast({ title: 'Error', description: err?.response?.data?.error || err?.message || 'Something went wrong', variant: 'destructive' });
    }
  };

  // Derive unique reps and regions from the quotes
  const repOptions = useMemo(() => {
    const names = [...new Set(soldQuotes.map(q => q.sales_rep_name).filter(Boolean))].sort();
    return names;
  }, [soldQuotes]);

  const regionOptions = useMemo(() => {
    const regions = [...new Set(soldQuotes.map(q => q.region).filter(Boolean))].sort();
    return regions;
  }, [soldQuotes]);

  const renoTypeOptions = useMemo(() => {
    const types = [...new Set(soldQuotes.map(q => q.renovation_type).filter(Boolean))].sort();
    return types;
  }, [soldQuotes]);

  // Count per filter group
  const filterCounts = useMemo(() => {
    const counts = { all: soldQuotes.length };
    FILTER_GROUPS.slice(1).forEach(g => {
      counts[g.key] = soldQuotes.filter(q => g.stageLabels.includes(getJobStage(q, getReport(q)).label)).length;
    });
    return counts;
  }, [soldQuotes, reportsByQuoteId]);

  const applyFilter = (quotes) => {
    let result = quotes;
    const group = FILTER_GROUPS.find(g => g.key === activeFilter);
    if (group && group.stageLabels) {
      result = result.filter(q => group.stageLabels.includes(getJobStage(q, getReport(q)).label));
    }
    if (repFilter !== 'all') {
      result = result.filter(q => q.sales_rep_name === repFilter);
    }
    if (regionFilter !== 'all') {
      result = result.filter(q => q.region === regionFilter);
    }
    if (renoTypeFilter !== 'all') {
      result = result.filter(q => q.renovation_type === renoTypeFilter);
    }
    if (search.trim()) {
      const s = search.trim().toLowerCase();
      result = result.filter(q =>
        (q.customer_name || '').toLowerCase().includes(s) ||
        (q.quote_number || '').toLowerCase().includes(s) ||
        (q.sales_rep_name || '').toLowerCase().includes(s) ||
        (q.renovation_type || '').toLowerCase().includes(s)
      );
    }
    return result;
  };

  const activeJobs = sortQuotesByMode(
    applyFilter(soldQuotes.filter(q => q.status === 'Sold')),
    sortMode
  );

  const completedJobs = sortQuotesByMode(
    applyFilter(soldQuotes.filter(q => q.status === 'Sold Paid in Full')),
    sortMode
  );

  // Show the first PAGE_SIZE jobs (active first, then paid in full) and expand in
  // PAGE_SIZE increments until every matching job is visible.
  const totalMatches = activeJobs.length + completedJobs.length;
  const activeShown = activeJobs.slice(0, visibleCount);
  const remainingSlots = Math.max(0, visibleCount - activeShown.length);
  const completedShown = completedJobs.slice(0, remainingSlots);
  const hasMore = totalMatches > visibleCount;

  const sortLabel = QUOTE_SORT_OPTIONS.find(o => o.value === sortMode)?.label || 'Sort';

  return (
    <section>
      <div className="flex items-center justify-between mb-3">
        <h2 className="exec-head text-[20px] tracking-[0.06em] text-[#17243a]">Job Search</h2>
        <button
          onClick={() => navigate('/scheduling')}
          className="flex items-center gap-1 text-[12px] font-semibold text-[#d95c2b] hover:underline"
        >
          View Scheduling <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      {/* Search + dropdowns */}
      <div className="flex flex-col sm:flex-row gap-2 mb-3">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
          <Input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by customer, quote #, rep, type..."
            className="pl-8 h-8 text-xs"
          />
        </div>
        {repOptions.length > 0 && (
          <Select value={repFilter} onValueChange={setRepFilter}>
            <SelectTrigger className="h-8 text-xs w-full sm:w-44">
              <SelectValue placeholder="All Reps" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Reps</SelectItem>
              {repOptions.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
        {regionOptions.length > 0 && (
          <Select value={regionFilter} onValueChange={setRegionFilter}>
            <SelectTrigger className="h-8 text-xs w-full sm:w-40">
              <SelectValue placeholder="All Regions" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Regions</SelectItem>
              {regionOptions.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
        {renoTypeOptions.length > 0 && (
          <Select value={renoTypeFilter} onValueChange={setRenoTypeFilter}>
            <SelectTrigger className="h-8 text-xs w-full sm:w-48">
              <SelectValue placeholder="All Reno Types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Reno Types</SelectItem>
              {renoTypeOptions.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-input bg-card text-muted-foreground hover:bg-muted text-xs font-medium transition-colors shrink-0">
              <ArrowUpDown className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{sortLabel}</span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel className="text-xs text-muted-foreground">Sort results by</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={sortMode} onValueChange={setSortMode}>
              {QUOTE_SORT_OPTIONS.map(o => (
                <DropdownMenuRadioItem key={o.value} value={o.value} className="text-xs">{o.label}</DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Grouped filter pills */}
      <div className="flex flex-wrap gap-2 mb-4">
        {FILTER_GROUPS.map(g => {
          const count = filterCounts[g.key] ?? 0;
          const isActive = activeFilter === g.key;
          return (
            <button
              key={g.key}
              onClick={() => setActiveFilter(isActive ? 'all' : g.key)}
              className={`text-xs px-3 py-1 rounded-full font-medium transition-colors flex items-center gap-1.5 ${isActive ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/70'}`}
            >
              {g.label}
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${isActive ? 'bg-white/20' : 'bg-background'}`}>{count}</span>
            </button>
          );
        })}
      </div>

      {drawerQuote ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <button
              onClick={() => setDrawerQuote(null)}
              className="flex items-center gap-1 text-[12px] font-semibold text-[#d95c2b] hover:underline"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Job Search
            </button>
            <button
              onClick={() => setGanttJob(drawerQuote)}
              title="Open this job's Gantt schedule"
              className="flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-input bg-card text-muted-foreground hover:bg-muted text-xs font-medium transition-colors"
            >
              <CalendarRange className="w-3.5 h-3.5 text-orange-600" /> Gantt
            </button>
          </div>
          <JobDetailDrawer quote={drawerQuote} inline onClose={() => setDrawerQuote(null)} />
        </div>
      ) : soldQuotes.length === 0 ? (
        <Card className="rounded-none border-[#e7dfd1] bg-[#fbf9f4] p-8 text-center text-sm text-[#5b6577] shadow-none">No active sold jobs.</Card>
      ) : (
        <Card className="divide-y divide-[#e7dfd1] overflow-hidden rounded-none border-[#e7dfd1] bg-[#fbf9f4] shadow-none">
          {activeShown.length > 0 && (
            <div>
              <div className="px-3 py-2 bg-muted/30">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Active Jobs ({activeJobs.length})</p>
              </div>
              <div className="p-2 space-y-1">
                {activeShown.map(q => (
                  <JobProgressRow key={q.id} quote={q} report={getReport(q)} onlineOrderDate={onlineOrderDateByQuote} materialsArrived={materialsArrivedByQuote} leadCreatedDateByQuote={leadCreatedDateByQuote} onClick={() => navigate(`/quote/${q.id}`)} onViewDetails={setDrawerQuote} onVocRequest={handleVocRequest} />
                ))}
              </div>
            </div>
          )}
          {completedShown.length > 0 && (
            <div>
              <div className="px-3 py-2 bg-muted/30">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Paid in Full ({completedJobs.length})</p>
              </div>
              <div className="p-2 space-y-1">
                {completedShown.map(q => (
                  <JobProgressRow key={q.id} quote={q} report={getReport(q)} onlineOrderDate={onlineOrderDateByQuote} materialsArrived={materialsArrivedByQuote} leadCreatedDateByQuote={leadCreatedDateByQuote} onClick={() => navigate(`/quote/${q.id}`)} onViewDetails={setDrawerQuote} onVocRequest={handleVocRequest} />
                ))}
              </div>
            </div>
          )}
          {hasMore && (
            <div className="p-2">
              <button
                onClick={() => setVisibleCount(c => c + PAGE_SIZE)}
                className="w-full py-2 rounded-lg border border-dashed border-input text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              >
                Show {Math.min(PAGE_SIZE, totalMatches - visibleCount)} more of {totalMatches - visibleCount} remaining
              </button>
            </div>
          )}
        </Card>
      )}

      <JobGanttSheet job={ganttJob} open={!!ganttJob} onOpenChange={(o) => !o && setGanttJob(null)} />
    </section>
  );
}