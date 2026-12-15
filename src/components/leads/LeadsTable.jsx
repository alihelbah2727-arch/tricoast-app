import React, { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Pencil, Trash2, ChevronDown, ChevronUp, ChevronsUpDown, GitBranch, ExternalLink, Eye, AlertTriangle } from 'lucide-react';
import { format } from 'date-fns';
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from '@/components/ui/tooltip';
import QuickActionsToolbar from '@/components/leads/QuickActionsToolbar';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { otherLeadsOf } from '@/lib/repeatCustomers';
import LeadOriginBadge from '@/components/leads/LeadOriginBadge';
import { resolveLeadType } from '@/lib/leadTypeMap';
import { formatPersonName } from '@/lib/displayName';

// Renders the Automated/Manual badge plus the creator's name (for manual
// leads) or the lead source (for automated leads). `created_by` is the
// creator's email for person-created leads and a `service+<id>` string for
// automation-created leads — see leadIntakeScope.js.
function LeadOriginCell({ lead, usersByEmail }) {
  const isAutomated = String(lead.created_by || '').startsWith('service+');
  const creator = !isAutomated
    ? (formatPersonName(usersByEmail[String(lead.created_by || '').toLowerCase()]?.full_name) || lead.created_by)
    : null;
  return (
    <div className="flex flex-col gap-0.5 min-w-0">
      <LeadOriginBadge lead={lead} />
      {isAutomated
        ? (lead.source ? <span className="text-[10px] text-muted-foreground truncate">{lead.source}</span> : null)
        : (creator ? <span className="text-[10px] text-muted-foreground truncate" title={lead.created_by}>{creator}</span> : null)}
    </div>
  );
}

function MissingInfoBadge({ missingFields, size = 'w-3 h-3' }) {
  if (!missingFields.length) return null;
  const label = `Missing: ${missingFields.join(', ')}`;
  return (
    <TooltipProvider delayDuration={100}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex items-center" aria-label={label} tabIndex={0}>
            <AlertTriangle className={`${size} text-amber-500 shrink-0`} />
          </span>
        </TooltipTrigger>
        <TooltipContent side="top" className="max-w-xs">
          <span className="font-semibold">Missing info</span>
          <ul className="mt-0.5 list-disc pl-4">
            {missingFields.map(f => <li key={f}>{f}</li>)}
          </ul>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

const STATUS_COLORS = {
  New: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-200 dark:border-blue-400/30',
  'In Progress': 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-400/30',
  'On Hold': 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-500/15 dark:text-slate-200 dark:border-slate-400/30',
  Pending: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/15 dark:text-purple-200 dark:border-purple-400/30',
  Lost: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-200 dark:border-red-400/30',
  Sold: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-200 dark:border-emerald-400/30',
  'No Opportunity': 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-500/15 dark:text-slate-200 dark:border-slate-400/30',
};

// New UI: the status as one short line (coloured dot, status, reason) instead of a pill plus a
// separate reason line, so the Lead ID cell stays two lines. Full reason on hover.
const STATUS_DOT = {
  New: 'bg-blue-500', 'In Progress': 'bg-amber-500', 'On Hold': 'bg-slate-400', Pending: 'bg-purple-500',
  Lost: 'bg-red-500', Sold: 'bg-emerald-500', 'No Opportunity': 'bg-slate-400', Cancelled: 'bg-slate-400',
};
const STATUS_TEXT = {
  New: 'text-blue-700 dark:text-blue-300', 'In Progress': 'text-amber-700 dark:text-amber-300', 'On Hold': 'text-slate-600 dark:text-slate-300',
  Pending: 'text-purple-700 dark:text-purple-300', Lost: 'text-red-700 dark:text-red-300', Sold: 'text-emerald-700 dark:text-emerald-300',
  'No Opportunity': 'text-slate-600 dark:text-slate-300', Cancelled: 'text-slate-600 dark:text-slate-300',
};
const REASON_STATUSES = new Set(['Lost', 'No Opportunity', 'On Hold', 'Pending', 'Cancelled']);
const reasonOf = (lead) => {
  if (!REASON_STATUSES.has(lead?.status)) return { short: '', full: '' };
  const code = String(lead.closing_reason_category || '').trim();
  const text = String(lead.closing_reason_notes || '').trim();
  const short = code ? code.replace(/^Quoted Virtually - (.*)$/, '$1 (virtual quote)').replace(/^Quoted - /, '') : text;
  return { short, full: [code, text].filter(Boolean).join(': ') };
};
// New UI (owner, 2026-12-14): the check-back date of an On Hold / Pending lead.
const checkBackText = (lead) => {
  if (!['On Hold', 'Pending'].includes(lead?.status)) return '';
  const d = String(lead.hold_check_back_date || '').slice(0, 10);
  if (d) return `back ${new Date(d + 'T12:00:00').toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })}`;
  return lead.hold_check_back_unsure ? 'back: not sure' : '';
};

export function StatusLine({ lead, className = '' }) {
  if (!lead?.status) return null;
  const { short, full } = reasonOf(lead);
  return (
    <div className={`flex min-w-0 items-center gap-1.5 text-[11px] leading-tight ${className}`} title={full ? `${lead.status}: ${full}` : lead.status} data-testid="status-line">
      <span className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[lead.status] || 'bg-slate-400'}`} />
      <span className={`shrink-0 font-semibold ${STATUS_TEXT[lead.status] || 'text-muted-foreground'}`}>{lead.status}</span>
      {short && <span className="truncate text-muted-foreground" data-testid="status-reason">· {short}</span>}
      {checkBackText(lead) && <span className="shrink-0 text-muted-foreground" data-testid="status-check-back">· {checkBackText(lead)}</span>}
    </div>
  );
}

function SortIcon({ column, sortCol, sortDir }) {
  if (sortCol !== column) return <ChevronsUpDown className="w-3.5 h-3.5 text-muted-foreground/50" />;
  return sortDir === 'asc'
    ? <ChevronUp className="w-3.5 h-3.5 text-primary" />
    : <ChevronDown className="w-3.5 h-3.5 text-primary" />;
}

// A booking_id that is a 24-char Mongo object-ID hash is bogus (auto-generated
// during an old lead-link reconciliation) and is not displayed: the lead number is shown instead.
const isHashBookingId = (v) => !v || /^[0-9a-f]{24}$/i.test(String(v));

// New UI: marks a lead whose customer has other leads (rule: src/lib/repeatCustomers.js).
// Clicking it lists those leads, each one opens on its own.
export function RepeatBadge({ others, onOpen }) {
  if (!others?.length) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-violet-300 bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700 hover:bg-violet-100 dark:border-violet-400/40 dark:bg-violet-500/15 dark:text-violet-200"
          title={`Repeat customer: ${others.length} other lead${others.length === 1 ? '' : 's'}. Click to see them.`}
          data-testid="repeat-badge"
        >
          <GitBranch className="h-3 w-3" /> Repeat · {others.length + 1} leads
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0" onClick={(e) => e.stopPropagation()}>
        <div className="border-b px-3 py-2 text-xs font-semibold">Other leads for this customer</div>
        <div className="max-h-72 divide-y overflow-y-auto">
          {others.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => onOpen(o)}
              className="flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left text-xs hover:bg-muted/50"
              data-testid="repeat-other"
            >
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono font-semibold text-primary">#{o.booking_id || o.lead_number || '—'}</span>
                {o.status && <span className={`rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${STATUS_COLORS[o.status] || 'bg-slate-100 text-slate-600 border-slate-200'}`}>{o.status}</span>}
                {o.lead_type && <span className="text-muted-foreground">{o.lead_type}</span>}
              </span>
              <span className="text-muted-foreground">
                {[o.created_date ? format(new Date(o.created_date), 'MMM d, yyyy') : null, o.assigned_to_name ? formatPersonName(o.assigned_to_name) : 'No consultant', o.store_number ? `Store ${o.store_number}` : null].filter(Boolean).join(' · ')}
              </span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function LeadRow({ nextStep, showAssigned = false, lead, isAdmin, allQuotes, allReports, allMaterialOrders, onlineOrderDateByQuote, usersByEmail, onOpen, onEdit, onDelete, onQuickEmail, onQuickLogCall, onQuickCreateQuote, onQuickMoveToSold, repeatOthers, groupStart, canBulkDelete, isSelected, onToggleSelect }) {
  const quotes = allQuotes.filter(q => q.lead_id === lead.id);
  const latestQuote = quotes[0];
  const report = allReports.find(r => r.quote_id === latestQuote?.id);
  const materialOrder = allMaterialOrders.find(mo => mo.quote_id === latestQuote?.id);
  // Lead type may be blank on the lead — derive it from the lead's (or its
  // latest quote's) renovation type so the column is never empty.
  const effectiveLeadType = resolveLeadType(lead, quotes);
  const displayBookingId = isHashBookingId(lead.booking_id) ? (lead.lead_number || '') : lead.booking_id;

  const missingFields = [
    !lead.phone && 'phone number',
    !lead.assigned_to_email && 'assigned rep',
    !lead.site_visit_date && 'site visit date',
  ].filter(Boolean);
  const missingLabel = missingFields.length > 0 ? `Missing: ${missingFields.join(', ')}` : '';

  return (
    <>
      <tr
        className={`group border-b border-border/50 hover:bg-muted/40 transition-colors cursor-pointer ${groupStart ? 'border-t-2 border-t-violet-300 dark:border-t-violet-400/40' : ''}`}
        onClick={() => onOpen(lead)}
      >
        {canBulkDelete && (
          <td className="px-2 py-3" onClick={e => e.stopPropagation()}>
            <Checkbox
              checked={isSelected}
              onCheckedChange={(c) => onToggleSelect(lead.id, !!c)}
            />
          </td>
        )}
        <td className="px-2 py-3">
          <div className="flex items-center gap-1">
            <div className="min-w-0 truncate whitespace-nowrap font-mono text-xs text-foreground" title={displayBookingId ? `#${displayBookingId}` : undefined}>
              {displayBookingId ? `#${displayBookingId}` : '—'}
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={(e) => {
                e.stopPropagation();
                onOpen(lead);
              }}
            >
              <Eye className="w-3.5 h-3.5" />
            </Button>
          </div>
          <StatusLine lead={lead} className="mt-1" />
        </td>
        <td className="px-2 py-3">
          <div className="flex items-center gap-1">
            <div className="min-w-0">
              <div className="font-medium text-xs text-foreground flex items-center gap-1 truncate">
                {lead.customer_name}
                {missingFields.length > 0 && <span className="inline-flex" onClick={e => e.stopPropagation()}><MissingInfoBadge missingFields={missingFields} /></span>}
              </div>
              {lead.address && (
                <div className="text-xs text-muted-foreground truncate">{lead.address}</div>
              )}
              {repeatOthers?.length > 0 && <div className="mt-1"><RepeatBadge others={repeatOthers} onOpen={onOpen} /></div>}
            </div>
          </div>
        </td>
        <td className="px-2 py-3 text-xs text-muted-foreground">
          <div className="truncate">{lead.phone || '—'}</div>
          {lead.email && <div className="text-xs truncate">{lead.email}</div>}
        </td>
        <td className="px-2 py-3">
          {effectiveLeadType ? (
            <Badge variant="outline" className="text-xs truncate block max-w-full">{effectiveLeadType}</Badge>
          ) : <span className="text-muted-foreground text-xs">—</span>}
        </td>
        <td className="px-2 py-3 text-xs text-muted-foreground">
          {lead.store_number ? (
            <div>
              <div className="text-xs font-medium text-foreground">{lead.store_number}</div>
              {lead.store_name && <div className="text-xs truncate">{lead.store_name}</div>}
            </div>
          ) : '—'}
        </td>
        {nextStep !== undefined ? (
          <td className="px-2 py-3 text-xs" data-testid="lead-next-step">
            {nextStep ? (
              <span className={nextStep.urgent ? 'inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300' : 'text-muted-foreground'}>
                {nextStep.text}
              </span>
            ) : '—'}
          </td>
        ) : null}
        {/* New UI: a sales manager sees the next step and whose lead it is */}
        {(nextStep === undefined || showAssigned) && (
          <td className="px-2 py-3 text-xs text-muted-foreground truncate" data-testid="lead-assigned">
            {formatPersonName(lead.assigned_to_name) || '—'}
          </td>
        )}
        <td className="px-2 py-3">
          <LeadOriginCell lead={lead} usersByEmail={usersByEmail} />
        </td>
        <td className="px-2 py-3 text-xs text-muted-foreground">
          {lead.created_date ? format(new Date(lead.created_date), 'MMM d yy') : '—'}
        </td>
        <td className="px-2 py-3 text-xs text-muted-foreground max-w-[160px]">
          {lead.notes ? (
            <span className="line-clamp-2 break-words" title={lead.notes}>{lead.notes}</span>
          ) : '—'}
        </td>
        <td className={`px-2 py-3 sticky right-0 z-10 border-l border-border bg-card group-hover:bg-muted/40`} onClick={e => e.stopPropagation()}>
          <div className="flex items-center justify-end gap-0.5">
            <QuickActionsToolbar
              lead={lead}
              onEmail={onQuickEmail}
              onLogCall={onQuickLogCall}
              onCreateQuote={onQuickCreateQuote}
              onMoveToSold={onQuickMoveToSold}
            />
            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => onEdit(lead)}>
              <Pencil className="w-3 h-3" />
            </Button>
            {isAdmin && (
              <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive hover:text-destructive" onClick={() => onDelete(lead.id)}>
                <Trash2 className="w-3 h-3" />
              </Button>
            )}
          </div>
        </td>
      </tr>
    </>
  );
}

export default function LeadsTable({ nextSteps = null, showAssigned = false, leads, repeatIndex = null, groupRepeats = false, allQuotes, allReports = [], allMaterialOrders = [], onlineOrderDateByQuote = {}, usersByEmail = {}, isAdmin, onOpen, onEdit, onDelete, onBulkDelete, onQuickEmail, onQuickLogCall, onQuickCreateQuote, onQuickMoveToSold }) {
  const [sortCol, setSortCol] = useState('created_date');
  const [sortDir, setSortDir] = useState('desc');
  const [showAll, setShowAll] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const PAGE_SIZE = 15;

  const canBulkDelete = isAdmin && typeof onBulkDelete === 'function';

  const toggleSelect = (id, checked) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (checked) next.add(id); else next.delete(id);
      return next;
    });
  };

  const visibleIds = () => (showAll ? sorted : sorted.slice(0, PAGE_SIZE)).map(l => l.id);
  const allVisibleSelected = () => {
    const ids = visibleIds();
    return ids.length > 0 && ids.every(id => selectedIds.has(id));
  };
  const toggleSelectAll = (checked) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (checked) visibleIds().forEach(id => next.add(id));
      else visibleIds().forEach(id => next.delete(id));
      return next;
    });
  };
  const clearSelection = () => setSelectedIds(new Set());
  const handleBulkDelete = () => {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    onBulkDelete(ids);
    clearSelection();
  };


  const handleSort = (col) => {
    if (sortCol === col) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortCol(col);
      setSortDir('asc');
    }
  };

  const byColumn = [...leads].sort((a, b) => {
    let av = a[sortCol] || '';
    let bv = b[sortCol] || '';
    if (sortCol === 'lead_type') {
      av = resolveLeadType(a, allQuotes.filter(q => q.lead_id === a.id)).toLowerCase();
      bv = resolveLeadType(b, allQuotes.filter(q => q.lead_id === b.id)).toLowerCase();
    } else if (sortCol === 'created_date') {
      av = new Date(av).getTime() || 0;
      bv = new Date(bv).getTime() || 0;
    } else {
      av = String(av).toLowerCase();
      bv = String(bv).toLowerCase();
    }
    if (av < bv) return sortDir === 'asc' ? -1 : 1;
    if (av > bv) return sortDir === 'asc' ? 1 : -1;
    return 0;
  });
  // Repeat customers view: each customer's leads sit together, in the order of the
  // customer's first lead in the chosen sort.
  const sorted = (() => {
    if (!groupRepeats || !repeatIndex) return byColumn;
    const groups = new Map();
    for (const l of byColumn) {
      const key = repeatIndex.groupOf.get(l.id) || l.id;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(l);
    }
    return [...groups.values()].flat();
  })();
  const othersOf = (lead) => otherLeadsOf(repeatIndex, lead);

  const colHeader = (label, col) => (
    <th
      className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground select-none whitespace-nowrap"
      onClick={() => handleSort(col)}
    >
      <div className="flex items-center gap-1">
        {label}
        <SortIcon column={col} sortCol={sortCol} sortDir={sortDir} />
      </div>
    </th>
  );

  const visibleRows = showAll ? sorted : sorted.slice(0, PAGE_SIZE);
  const hiddenCount = sorted.length - PAGE_SIZE;

  return (
    <div className="rounded-xl border bg-card shadow overflow-hidden">
      {/* Bulk action bar */}
      {canBulkDelete && selectedIds.size > 0 && (
        <div className="flex items-center justify-between gap-2 px-4 py-2 bg-destructive/5 border-b border-destructive/20">
          <span className="text-xs font-medium text-foreground">
            {selectedIds.size} lead{selectedIds.size !== 1 ? 's' : ''} selected
          </span>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={clearSelection}>Clear</Button>
            <Button variant="destructive" size="sm" className="h-7 gap-1.5" onClick={handleBulkDelete}>
              <Trash2 className="w-3.5 h-3.5" /> Delete selected
            </Button>
          </div>
        </div>
      )}
      {/* Mobile card view */}
      <div className="block sm:hidden divide-y">
        {visibleRows.map(lead => {
          const quotes = allQuotes.filter(q => q.lead_id === lead.id);
          const latestQuote = quotes[0];
          const report = allReports.find(r => r.quote_id === latestQuote?.id);
          const materialOrder = allMaterialOrders.find(mo => mo.quote_id === latestQuote?.id);
          return (
            <div key={lead.id} className="p-4 space-y-3 hover:bg-muted/30 cursor-pointer" onClick={() => onOpen(lead)}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex items-center gap-2">
                  {canBulkDelete && (
                    <Checkbox
                      checked={selectedIds.has(lead.id)}
                      onCheckedChange={(c) => toggleSelect(lead.id, !!c)}
                      onClick={(e) => e.stopPropagation()}
                    />
                  )}
                  <div className="min-w-0">
                  <div className="font-semibold text-sm truncate flex items-center gap-1">
                    {lead.customer_name}
                    <RepeatBadge others={othersOf(lead)} onOpen={onOpen} />
                    {(() => {
                      const mf = [
                        !lead.phone && 'phone number',
                        !lead.assigned_to_email && 'assigned rep',
                        !lead.site_visit_date && 'site visit date',
                      ].filter(Boolean);
                      if (!mf.length) return null;
                      return <MissingInfoBadge missingFields={mf} size="w-3.5 h-3.5" />;
                    })()}
                  </div>
                  {lead.address && <div className="text-xs text-muted-foreground truncate mt-0.5">{lead.address}</div>}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0" onClick={e => e.stopPropagation()}>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onOpen(lead)}>
                    <Eye className="w-3.5 h-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onEdit(lead)}>
                    <Pencil className="w-3.5 h-3.5" />
                  </Button>
                  {isAdmin && (
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => onDelete(lead.id)}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <StatusLine lead={lead} className="basis-full" />
                {lead.phone && <span>{lead.phone}</span>}
                {lead.store_number && <span>Store {lead.store_number}</span>}
                {lead.assigned_to_name && <span>Rep: {formatPersonName(lead.assigned_to_name)}</span>}
                {(() => { const lt = resolveLeadType(lead, allQuotes.filter(q => q.lead_id === lead.id)); return lt ? <Badge variant="outline" className="text-xs">{lt}</Badge> : null; })()}
                <LeadOriginCell lead={lead} usersByEmail={usersByEmail} />
              </div>
              {latestQuote && (
                <div className="text-xs">
                  <span className="text-muted-foreground">Quote: </span>
                  <span className="font-medium">{latestQuote.quote_number}</span>
                  <span className={`ml-1 ${latestQuote.status === 'Sold' ? 'text-emerald-600' : 'text-muted-foreground'}`}>{latestQuote.status}</span>
                </div>
              )}
              <div className="flex items-center gap-1 pt-1" onClick={e => e.stopPropagation()}>
                <QuickActionsToolbar
                  lead={lead}
                  onEmail={onQuickEmail}
                  onLogCall={onQuickLogCall}
                  onCreateQuote={onQuickCreateQuote}
                  onMoveToSold={onQuickMoveToSold}
                />
                <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => onOpen(lead)}>
                  <Eye className="w-3.5 h-3.5" /> Details
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop table view */}
      <div className="hidden sm:block overflow-x-auto">
        <table className="w-full text-sm table-fixed min-w-[900px]">
          <thead className="bg-muted/50 border-b">
            <tr>
              {canBulkDelete && (
                <th className="w-[40px] px-2 py-3 text-left">
                  <Checkbox
                    checked={allVisibleSelected()}
                    onCheckedChange={(c) => toggleSelectAll(!!c)}
                  />
                </th>
              )}
              <th className="w-[150px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground select-none" onClick={() => handleSort('lead_number')}><div className="flex items-center gap-1">Lead ID<SortIcon column="lead_number" sortCol={sortCol} sortDir={sortDir} /></div></th>
              <th className="w-[160px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground select-none" onClick={() => handleSort('customer_name')}><div className="flex items-center gap-1">Customer<SortIcon column="customer_name" sortCol={sortCol} sortDir={sortDir} /></div></th>
              <th className="w-[220px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground select-none" onClick={() => handleSort('phone')}><div className="flex items-center gap-1">Contact<SortIcon column="phone" sortCol={sortCol} sortDir={sortDir} /></div></th>
              <th className="w-[130px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground select-none" onClick={() => handleSort('lead_type')}><div className="flex items-center gap-1">Lead Type<SortIcon column="lead_type" sortCol={sortCol} sortDir={sortDir} /></div></th>
              <th className="w-[80px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground select-none" onClick={() => handleSort('store_number')}><div className="flex items-center gap-1">Store<SortIcon column="store_number" sortCol={sortCol} sortDir={sortDir} /></div></th>
              {nextSteps ? (
                <th className="w-[150px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider" title={showAssigned ? 'What to do next on this lead. Highlighted ones need attention now.' : 'What to do next on this lead. Highlighted ones are on your Do now list.'}>Next step</th>
              ) : null}
              {(!nextSteps || showAssigned) && (
                <th className="w-[110px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground select-none" onClick={() => handleSort('assigned_to_name')}><div className="flex items-center gap-1">Assigned<SortIcon column="assigned_to_name" sortCol={sortCol} sortDir={sortDir} /></div></th>
              )}
              <th className="w-[130px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Origin</th>
              <th className="w-[90px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground select-none" onClick={() => handleSort('created_date')}><div className="flex items-center gap-1">Created<SortIcon column="created_date" sortCol={sortCol} sortDir={sortDir} /></div></th>
              <th className="w-[160px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Notes</th>
              <th className={`${isAdmin ? 'w-[150px]' : 'w-[124px]'} px-2 py-3 text-right text-xs font-semibold text-muted-foreground uppercase tracking-wider pr-3 sticky right-0 z-10 bg-muted/50 border-l border-border`}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((lead, i) => {
              const groupKey = groupRepeats ? repeatIndex?.groupOf.get(lead.id) : null;
              const groupStart = !!groupKey && i > 0 && repeatIndex.groupOf.get(visibleRows[i - 1].id) !== groupKey;
              return (
                <LeadRow
                  key={lead.id}
                  lead={lead}
                  nextStep={nextSteps ? (nextSteps[lead.id] || null) : undefined}
                  showAssigned={showAssigned}
                  isAdmin={isAdmin}
                  allQuotes={allQuotes}
                  allReports={allReports}
                  allMaterialOrders={allMaterialOrders}
                  onlineOrderDateByQuote={onlineOrderDateByQuote}
                  usersByEmail={usersByEmail}
                  onOpen={onOpen}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  onQuickEmail={onQuickEmail}
                  onQuickLogCall={onQuickLogCall}
                  onQuickCreateQuote={onQuickCreateQuote}
                  onQuickMoveToSold={onQuickMoveToSold}
                  repeatOthers={othersOf(lead)}
                  groupStart={groupStart}
                  canBulkDelete={canBulkDelete}
                  isSelected={selectedIds.has(lead.id)}
                  onToggleSelect={toggleSelect}
                />
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="px-4 py-2.5 border-t bg-muted/30 flex items-center justify-between gap-2 flex-wrap">
        <span className="text-xs text-muted-foreground">
          {leads.length} lead{leads.length !== 1 ? 's' : ''}
        </span>
        {sorted.length > PAGE_SIZE && (
          <button
            className="text-xs text-primary hover:underline flex items-center gap-1 font-medium"
            onClick={() => setShowAll(v => !v)}
          >
            {showAll ? (
              <><ChevronUp className="w-3.5 h-3.5" /> Show less</>
            ) : (
              <><ChevronDown className="w-3.5 h-3.5" /> Show {hiddenCount} more</>
            )}
          </button>
        )}
      </div>
    </div>
  );
}