import React, { useState, useMemo, useEffect, useCallback, useRef, createContext, useContext } from 'react';
import { ChevronRight, ChevronDown, Circle, AlertTriangle, Clock, FileClock, MapPin, CornerDownRight, CalendarDays, Truck, Package, ExternalLink, CheckCircle2, Loader2, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { readinessColor, getPurchasingStageInfo } from '@/lib/purchasingChecklist';
import AddOnTypeBadge from '@/components/quote/AddOnTypeBadge';
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from '@/components/ui/tooltip';

// Row-level quick actions are supplied once by the hub and read by every JobRow
// through context, so the tree's several render sites don't each have to thread
// the handlers down.
const RowActionsContext = createContext(null);

// Rolled-up summary badges for a tree node.
export function Badges({ counts, nodeKey, onBadgeClick }) {
  const chip = (cat, show, children, cls) => show ? (
    <button
      onClick={(e) => { e.stopPropagation(); onBadgeClick?.(nodeKey, cat); }}
      title={`Filter to ${typeof children === 'string' ? children : 'these jobs'}`}
      className={`text-[10px] rounded px-1.5 py-0.5 cursor-pointer hover:opacity-80 ${cls}`}
    >{children}</button>
  ) : null;
  return (
    <div className="flex items-center gap-1.5 flex-wrap justify-end">
      <span className="text-[10px] text-muted-foreground bg-muted/60 rounded px-1.5 py-0.5">{counts.total} jobs</span>
      {counts.requiringAction > 0 && (
        <div className="flex items-center text-[10px] rounded overflow-hidden border border-amber-200 bg-amber-50">
          <button
            onClick={(e) => { e.stopPropagation(); onBadgeClick?.(nodeKey, 'requiringAction'); }}
            title="Filter to jobs needing action"
            className="px-1.5 py-0.5 text-amber-700 cursor-pointer hover:bg-amber-100"
          >{counts.requiringAction} action</button>
          {counts.overdueTasks > 0 && (
            <button
              onClick={(e) => { e.stopPropagation(); onBadgeClick?.(nodeKey, 'overdueTasks'); }}
              title="Filter to late jobs"
              className="px-1.5 py-0.5 text-red-700 bg-red-50/70 border-l border-amber-200 cursor-pointer hover:bg-red-100"
            >{counts.overdueTasks} late</button>
          )}
        </div>
      )}
      {chip('scheduled', counts.scheduled > 0, `${counts.scheduled} ready`, 'text-blue-700 bg-blue-50 border border-blue-200')}
      {chip('completed', counts.completed > 0, `${counts.completed} completed`, 'text-emerald-700 bg-emerald-50 border border-emerald-200')}
      {chip('pendingApprovals', counts.pendingApprovals > 0, `${counts.pendingApprovals} approvals`, 'text-purple-700 bg-purple-50 border border-purple-200')}
    </div>
  );
}

const ACCENT_BORDER = { red: 'border-red-500', amber: 'border-amber-500', emerald: 'border-emerald-500', blue: 'border-blue-500' };
const PROGRESS_FILL = { emerald: 'bg-emerald-500', blue: 'bg-blue-500', amber: 'bg-amber-500', red: 'bg-red-500' };

function MiniProgress({ pct }) {
  const c = readinessColor(pct);
  return (
    <div className="w-14 h-1.5 rounded-full bg-muted shrink-0 overflow-hidden">
      <div className={`h-full ${PROGRESS_FILL[c]}`} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
    </div>
  );
}

function nodeAccent(counts) {
  if (counts.overdueTasks > 0) return 'red';
  if (counts.requiringAction > 0) return 'amber';
  if (counts.total > 0 && counts.complete === counts.total) return 'emerald';
  return 'blue';
}

function NodeRow({ depth, icon, label, sublabel, counts, expanded, onToggle, selected, onSelect, accent, focused, rowKey, progress, sticky, accentColor, onBadgeClick, drilldownKey, infoText }) {
  const pad = { paddingLeft: `${depth * 16 + 10}px` };
  return (
    <div
      className={`flex items-center gap-2 py-1.5 pr-2 cursor-pointer rounded-md text-sm transition-colors ${accentColor ? `border-l-2 ${ACCENT_BORDER[accentColor]}` : ''} ${sticky ? 'sticky top-0 z-20 bg-card border-b shadow-sm' : ''} ${drilldownKey === rowKey ? 'bg-primary/5' : ''} ${selected ? 'bg-primary/10' : 'hover:bg-muted/40'} ${focused ? 'ring-2 ring-primary/60' : ''}`}
      style={pad}
      data-tree-key={rowKey}
      onClick={onSelect || onToggle}
    >
      <button onClick={(e) => { e.stopPropagation(); onToggle(); }} className="shrink-0 p-0.5 text-muted-foreground hover:text-foreground">
        {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
      </button>
      {icon}
      <span className="font-medium truncate flex-1 min-w-0">
        {infoText ? (
          <TooltipProvider delayDuration={200} skipDelayDuration={0}>
            <Tooltip>
              <TooltipTrigger asChild>
                <span tabIndex={0} className="underline decoration-dotted decoration-muted-foreground/40 underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring rounded">
                  {label}
                </span>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-xs text-left font-normal leading-relaxed">
                {infoText}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        ) : label}
      </span>
      {sublabel && <span className="text-[11px] text-muted-foreground truncate hidden sm:inline">{sublabel}</span>}
      {progress != null && <MiniProgress pct={progress} />}
      <Badges counts={counts} nodeKey={rowKey} onBadgeClick={onBadgeClick} />
    </div>
  );
}

export function JobRow({ job, depth, selected, onSelect, focused, rowKey }) {
  const actions = useContext(RowActionsContext) || {};
  const pad = { paddingLeft: `${depth * 16 + 10}px` };
  const c = readinessColor(job.readinessPct);
  // Row quick actions: a PO must exist, and "Arrived" keeps the safeguard the
  // action menu applies — nothing can arrive before something was ordered.
  // "Sent" uses the hub's canonical signal (computePurchasingChecklistSteps): the
  // order's own send dates, or a po_sent_date stamped on any of its materials.
  const mo = job.primaryOrder;
  const poSent = !!(mo?.po_email_sent_date || mo?.finished_vendor_order_date || mo?.rough_vendor_order_date)
    || (job.lineItems || []).some(m => !m.is_optional && m.material && m.po_sent_date);
  const canMarkArrived = !!actions.canEdit && !!mo && poSent && !mo.materials_arrived_date;
  const colorMap = { emerald: 'text-emerald-600', blue: 'text-blue-600', amber: 'text-amber-600', red: 'text-red-600' };
  const days = job.daysRemaining;
  const overdue = days !== null && days < 0;
  // Hover-over-progress tooltip: which stage this job is currently on.
  const stageTooltip = job.schedStatus
    ? `Scheduling stage: ${job.schedStatus}${job.stage ? ` · Purchasing: ${job.stage}` : ''} · ${job.readinessPct}% ready`
    : (job.stage ? `Purchasing stage: ${job.stage} · ${job.readinessPct}% ready` : `${job.readinessPct}% ready`);
  const relUpdated = (iso) => {
    if (!iso) return null;
    const d = new Date(iso); const diff = (Date.now() - d.getTime()) / 86400000;
    if (diff < 1) return 'today';
    if (diff < 2) return '1d ago';
    if (diff < 30) return `${Math.floor(diff)}d ago`;
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  };
  const upd = relUpdated(job.lastChecklistUpdate);
  return (
    <div
      className={`group flex items-center gap-2 py-1.5 pr-2 cursor-pointer rounded-md text-sm transition-colors ${selected ? 'bg-primary/15 border-l-2 border-primary' : 'hover:bg-muted/40'} ${focused ? 'ring-2 ring-primary/60' : ''}`}
      style={pad}
      data-tree-key={rowKey}
      onClick={() => onSelect(job)}
    >
      <span className="w-5 shrink-0" />
      <div className={`w-2 h-2 rounded-full shrink-0 ${overdue ? 'bg-red-500' : job.readyForStart ? 'bg-emerald-500' : 'bg-amber-400'}`} title={stageTooltip} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-medium truncate">{job.quote.customer_name}</span>
          {job.schedulerLabel && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200 font-semibold shrink-0" title={`Scheduler: ${job.schedulerLabel} (by district)`}>
              {job.schedulerLabel}
            </span>
          )}
          {job.addOnType && <AddOnTypeBadge quote={job.quote} />}
          {job.scopeChanged && (
            <span
              className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200 font-semibold shrink-0"
              title="Scope changed after the job was sold (after-sold notes updated or an AFS change order was raised)"
            >
              <ShieldAlert className="w-3 h-3" /> Scope Changed
            </span>
          )}
          {!job.addOnType && (job.childJobs?.length || 0) + (job.afsJobs?.length || 0) > 0 && (() => {
            // AFS changes are folded into the main job, so they count here too.
            const n = (job.childJobs?.length || 0) + (job.afsJobs?.length || 0);
            return (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold shrink-0">
                +{n} add-on{n !== 1 ? 's' : ''}
              </span>
            );
          })()}
        </div>
        <div className="text-[11px] text-muted-foreground truncate flex items-center gap-1">
          <span className="font-mono">{job.quote.quote_number || '—'}</span>
          {job.quote.renovation_type ? ` · ${job.quote.renovation_type}` : ''}
          {job.quote.customer_address ? ` · ${job.quote.customer_address}` : ''}
          {job.parentQuoteNumber && (
            <Link
              to={`/quote/${job.quote.parent_quote_id}`}
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-0.5 text-primary/80 hover:text-primary hover:underline shrink-0"
              title={`Parent quote ${job.parentQuoteNumber}`}
            >
              <CornerDownRight className="w-3 h-3" /> {job.parentQuoteNumber}
            </Link>
          )}
        </div>
      </div>
      {actions.onOpenPO && (
        <div className="hidden group-hover:flex items-center gap-1 shrink-0">
          <button
            onClick={(e) => { e.stopPropagation(); actions.onOpenPO(job); }}
            title="Open this job's purchase orders"
            className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded border border-border bg-card text-muted-foreground hover:text-primary hover:border-primary/40 transition-colors"
          >
            <ExternalLink className="w-3 h-3" /> PO
          </button>
          {canMarkArrived && (
            <button
              onClick={(e) => { e.stopPropagation(); actions.onMarkArrived(job); }}
              disabled={actions.markingArrivedId === job.quote.id}
              title={`Mark materials arrived today for ${job.quote.quote_number || job.quote.customer_name}`}
              className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 transition-colors"
            >
              {actions.markingArrivedId === job.quote.id
                ? <Loader2 className="w-3 h-3 animate-spin" />
                : <CheckCircle2 className="w-3 h-3" />}
              Arrived
            </button>
          )}
        </div>
      )}
      <div className="flex items-center gap-1.5 shrink-0">
        {job.exceptions > 0 && <AlertTriangle className="w-3.5 h-3.5 text-red-500" />}
        {job.pendingApprovals > 0 && <FileClock className="w-3.5 h-3.5 text-purple-500" />}
        {job.eta && (() => {
          const allHaveEta = job.eta.total > 0 && job.eta.withEta === job.eta.total;
          const allDelivered = job.eta.total > 0 && job.eta.delivered === job.eta.total;
          const tone = allDelivered
            ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
            : allHaveEta
              ? 'text-blue-700 bg-blue-50 border-blue-200'
              : 'text-amber-700 bg-amber-50 border-amber-200';
          const etaText = job.eta.earliest
            ? (job.eta.earliest === job.eta.latest
                ? `ETA ${format(new Date(job.eta.earliest + 'T12:00:00'), 'MMM d')}`
                : `ETA ${format(new Date(job.eta.earliest + 'T12:00:00'), 'MMM d')}-${format(new Date(job.eta.latest + 'T12:00:00'), 'MMM d')}`)
            : `${job.eta.total} online, no ETA`;
          const titleParts = [
            `Online materials: ${job.eta.total}`,
            `With ETA: ${job.eta.withEta}`,
            `Delivered: ${job.eta.delivered}`,
          ];
          if (job.eta.earliest) titleParts.push(`Earliest ETA: ${job.eta.earliest}`);
          if (job.eta.latest) titleParts.push(`Latest ETA: ${job.eta.latest}`);
          return (
            <span
              className={`hidden lg:inline-flex items-center gap-0.5 text-[10px] rounded px-1 py-px border ${tone}`}
              title={titleParts.join(' · ')}
            >
              <Truck className="w-3 h-3" />
              {etaText}
            </span>
          );
        })()}
        {job.materialsProgress && (() => {
          const { delivered, required } = job.materialsProgress;
          const allSent = delivered === required;
          const noneSent = delivered === 0;
          const tone = allSent
            ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
            : noneSent
              ? 'text-amber-700 bg-amber-50 border-amber-200'
              : 'text-blue-700 bg-blue-50 border-blue-200';
          return (
            <span
              className={`hidden lg:inline-flex items-center gap-0.5 text-[10px] rounded px-1 py-px border font-semibold ${tone}`}
              title={`Required materials sent: ${delivered}/${required}${allSent ? ' — all sent' : ''}`}
            >
              <Package className="w-3 h-3" />
              {delivered}/{required} sent
            </span>
          );
        })()}
        {job.outstandingTaskCount > 0 && (
          <span className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-1 py-px">{job.outstandingTaskCount}</span>
        )}
        <span className={`text-xs font-bold ${colorMap[c]}`} title={stageTooltip}>{job.readinessPct}%</span>
        {job.quote.job_start_date && (
          <span className="hidden sm:inline-flex text-[10px] text-muted-foreground items-center gap-0.5 whitespace-nowrap" title={`Start date ${job.quote.job_start_date}`}>
            <CalendarDays className="w-3 h-3" />
            {format(new Date(job.quote.job_start_date.includes('T') ? job.quote.job_start_date : job.quote.job_start_date + 'T12:00:00'), 'MMM d, yyyy')}
          </span>
        )}
        {days !== null && (
          <span className={`text-[10px] ${overdue ? 'text-red-600 font-semibold' : 'text-muted-foreground'} hidden md:inline`}>
            {overdue ? `${Math.abs(days)}d late` : `${days}d`}
          </span>
        )}
        {upd && (
          <span className="text-[10px] text-muted-foreground hidden xl:inline" title={`Checklist updated ${new Date(job.lastChecklistUpdate).toLocaleString()}`}>
           upd {upd}
          </span>
        )}
      </div>
    </div>
  );
}

export default function PurchasingTree({ stages, expanded, toggleNode, selectedJobId, onSelectJob, onBadgeDrilldown, drilldownKey, rowActions, hideStages = false }) {
  const [focusedKey, setFocusedKey] = useState(null);
  const containerRef = useRef(null);

  // Flat ordered list of visible nodes for keyboard navigation.
  const flat = useMemo(() => {
    const list = [];
    stages.forEach(stage => {
      const sk = `s:${stage.name}`;
      // Flat mode (PM hub): no stage level — territories are the top-level rows.
      if (!hideStages) list.push({ key: sk, type: 'stage', node: stage, parent: null });
      if (hideStages || expanded.has(sk)) {
        if (!hideStages) (stage.directJobs || []).forEach(job => {
          list.push({ key: job.quote.id, type: 'job', node: job, parent: sk });
          (job.childJobs || []).forEach(cj => list.push({ key: cj.quote.id, type: 'job', node: cj, parent: job.quote.id }));
        });
        (stage.territories || []).forEach(terr => {
          const tk = hideStages ? `t:${terr.name}` : `${sk}|t:${terr.name}`;
          list.push({ key: tk, type: 'territory', node: terr, parent: hideStages ? null : sk });
          if (expanded.has(tk)) {
            terr.jobs.forEach(job => {
              list.push({ key: job.quote.id, type: 'job', node: job, parent: tk });
              (job.childJobs || []).forEach(cj => list.push({ key: cj.quote.id, type: 'job', node: cj, parent: job.quote.id }));
            });
          }
        });
        if (!hideStages) (stage.weeks || []).forEach(week => {
          const wk = `${sk}|w:${week.value}`;
          list.push({ key: wk, type: 'week', node: week, parent: sk });
          if (expanded.has(wk)) {
            week.territories.forEach(terr => {
              const tk = `${wk}|t:${terr.name}`;
              list.push({ key: tk, type: 'territory', node: terr, parent: wk });
              if (expanded.has(tk)) {
              terr.jobs.forEach(job => {
                list.push({ key: job.quote.id, type: 'job', node: job, parent: tk });
                (job.childJobs || []).forEach(cj => list.push({ key: cj.quote.id, type: 'job', node: cj, parent: job.quote.id }));
              });
              }
            });
          }
        });
      }
    });
    return list;
  }, [stages, expanded, hideStages]);

  // Keep focused key valid; default to first node.
  useEffect(() => {
    if (flat.length === 0) { setFocusedKey(null); return; }
    setFocusedKey(prev => (prev && flat.some(n => n.key === prev) ? prev : flat[0].key));
  }, [flat]);

  // Scroll the focused row into view.
  useEffect(() => {
    if (!focusedKey || !containerRef.current) return;
    const el = containerRef.current.querySelector(`[data-tree-key="${CSS.escape(focusedKey)}"]`);
    if (el) el.scrollIntoView({ block: 'nearest' });
  }, [focusedKey]);

  const focusBy = useCallback((dir) => {
    setFocusedKey(prev => {
      const idx = flat.findIndex(n => n.key === prev);
      if (idx === -1) return flat[0]?.key || null;
      return flat[Math.max(0, Math.min(flat.length - 1, idx + dir))]?.key || prev;
    });
  }, [flat]);

  const handleKeyDown = useCallback((e) => {
    if (flat.length === 0) return;
    const cur = flat.find(n => n.key === focusedKey);
    if (!cur) return;
    const isExpandable = cur.type !== 'job';
    const isExpanded = isExpandable && expanded.has(cur.key);

    if (e.key === 'ArrowDown') { e.preventDefault(); focusBy(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusBy(-1); }
    else if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (isExpandable && !isExpanded) toggleNode(cur.key);
      else if (isExpandable && isExpanded) focusBy(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (isExpandable && isExpanded) toggleNode(cur.key);
      else if (cur.parent) setFocusedKey(cur.parent);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (cur.type === 'job') onSelectJob(cur.node);
      else if (isExpandable) toggleNode(cur.key);
    }
  }, [flat, focusedKey, expanded, toggleNode, onSelectJob, focusBy]);

  if (stages.length === 0) {
    return <div className="text-center py-12 text-sm text-muted-foreground">No jobs match the current filters.</div>;
  }
  return (
    <RowActionsContext.Provider value={rowActions || null}>
    <div
      ref={containerRef}
      tabIndex={0}
      role="tree"
      onKeyDown={handleKeyDown}
      className="space-y-0.5 outline-none focus-visible:ring-1 focus-visible:ring-ring rounded-md"
    >
      {stages.map(stage => {
        const stageKey = `s:${stage.name}`;
        const stageProgress = stage.counts.total ? Math.round(stage.counts.complete / stage.counts.total * 100) : 0;
        return (
          <div key={stage.name}>
            {!hideStages && (
            <NodeRow
              depth={0}
              icon={<Circle className="w-3.5 h-3.5 text-muted-foreground" />}
              label={stage.name}
              counts={stage.counts}
              expanded={expanded.has(stageKey)}
              onToggle={() => toggleNode(stageKey)}
              focused={focusedKey === stageKey}
              rowKey={stageKey}
              progress={stageProgress}
              sticky
              accentColor={nodeAccent(stage.counts)}
              onBadgeClick={onBadgeDrilldown}
              drilldownKey={drilldownKey}
              infoText={getPurchasingStageInfo(stage.name)}
            />
            )}
            {!hideStages && expanded.has(stageKey) && (stage.directJobs || []).map(job => (
              <div key={job.quote.id}>
                <JobRow
                  job={job}
                  depth={1}
                  selected={selectedJobId === job.quote.id}
                  onSelect={onSelectJob}
                  focused={focusedKey === job.quote.id}
                  rowKey={job.quote.id}
                />
                {(job.childJobs || []).map(cj => (
                  <JobRow
                    key={cj.quote.id}
                    job={cj}
                    depth={2}
                    selected={selectedJobId === cj.quote.id}
                    onSelect={onSelectJob}
                    focused={focusedKey === cj.quote.id}
                    rowKey={cj.quote.id}
                  />
                ))}
              </div>
            ))}
            {(hideStages || expanded.has(stageKey)) && (stage.territories || []).map(terr => {
              const terrKey = hideStages ? `t:${terr.name}` : `${stageKey}|t:${terr.name}`;
              return (
                <div key={terr.name}>
                  <NodeRow
                    depth={hideStages ? 0 : 1}
                    icon={<MapPin className="w-3.5 h-3.5 text-muted-foreground" />}
                    label={terr.name === 'unassigned' ? 'Unassigned Territory' : terr.name}
                    counts={terr.counts}
                    expanded={expanded.has(terrKey)}
                    onToggle={() => toggleNode(terrKey)}
                    focused={focusedKey === terrKey}
                    rowKey={terrKey}
                    progress={terr.counts.total ? Math.round(terr.counts.complete / terr.counts.total * 100) : 0}
                    onBadgeClick={onBadgeDrilldown}
                    drilldownKey={drilldownKey}
                  />
                  {expanded.has(terrKey) && terr.jobs.map(job => (
                    <div key={job.quote.id}>
                      <JobRow
                        job={job}
                        depth={hideStages ? 1 : 2}
                        selected={selectedJobId === job.quote.id}
                        onSelect={onSelectJob}
                        focused={focusedKey === job.quote.id}
                        rowKey={job.quote.id}
                      />
                      {(job.childJobs || []).map(cj => (
                        <JobRow
                          key={cj.quote.id}
                          job={cj}
                          depth={hideStages ? 2 : 3}
                          selected={selectedJobId === cj.quote.id}
                          onSelect={onSelectJob}
                          focused={focusedKey === cj.quote.id}
                          rowKey={cj.quote.id}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              );
            })}
            {!hideStages && expanded.has(stageKey) && (stage.weeks || []).map(week => {
              const weekKey = `${stageKey}|w:${week.value}`;
              return (
                <div key={week.value}>
                  <NodeRow
                    depth={1}
                    icon={<Clock className="w-3.5 h-3.5 text-muted-foreground" />}
                    label={week.label}
                    counts={week.counts}
                    expanded={expanded.has(weekKey)}
                    onToggle={() => toggleNode(weekKey)}
                    focused={focusedKey === weekKey}
                    rowKey={weekKey}
                    progress={week.counts.total ? Math.round(week.counts.complete / week.counts.total * 100) : 0}
                    onBadgeClick={onBadgeDrilldown}
                    drilldownKey={drilldownKey}
                  />
                  {expanded.has(weekKey) && week.territories.map(terr => {
                    const terrKey = `${weekKey}|t:${terr.name}`;
                    return (
                      <div key={terr.name}>
                        <NodeRow
                          depth={2}
                          icon={<MapPin className="w-3.5 h-3.5 text-muted-foreground" />}
                          label={terr.name === 'unassigned' ? 'Unassigned Territory' : terr.name}
                          counts={terr.counts}
                          expanded={expanded.has(terrKey)}
                          onToggle={() => toggleNode(terrKey)}
                          focused={focusedKey === terrKey}
                          rowKey={terrKey}
                          progress={terr.counts.total ? Math.round(terr.counts.complete / terr.counts.total * 100) : 0}
                          onBadgeClick={onBadgeDrilldown}
                          drilldownKey={drilldownKey}
                        />
                        {expanded.has(terrKey) && terr.jobs.map(job => (
                          <div key={job.quote.id}>
                            <JobRow
                              job={job}
                              depth={3}
                              selected={selectedJobId === job.quote.id}
                              onSelect={onSelectJob}
                              focused={focusedKey === job.quote.id}
                              rowKey={job.quote.id}
                            />
                            {(job.childJobs || []).map(cj => (
                              <JobRow
                                key={cj.quote.id}
                                job={cj}
                                depth={4}
                                selected={selectedJobId === cj.quote.id}
                                onSelect={onSelectJob}
                                focused={focusedKey === cj.quote.id}
                                rowKey={cj.quote.id}
                              />
                            ))}
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
    </RowActionsContext.Provider>
  );
}