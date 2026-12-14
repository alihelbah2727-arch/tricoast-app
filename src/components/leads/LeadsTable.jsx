import React, { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Pencil, Trash2, ChevronDown, ChevronUp, ChevronsUpDown, GitBranch, ExternalLink, Eye, AlertTriangle } from 'lucide-react';
import { format } from 'date-fns';
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from '@/components/ui/tooltip';
import QuickActionsToolbar from '@/components/leads/QuickActionsToolbar';
import MergedDuplicatesSummary from '@/components/leads/MergedDuplicatesSummary';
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
  New: 'bg-blue-50 text-blue-700 border-blue-200',
  'In Progress': 'bg-amber-50 text-amber-700 border-amber-200',
  'On Hold': 'bg-slate-100 text-slate-600 border-slate-200',
  Pending: 'bg-purple-50 text-purple-700 border-purple-200',
  Lost: 'bg-red-50 text-red-700 border-red-200',
  Sold: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'No Opportunity': 'bg-slate-100 text-slate-600 border-slate-200',
};

function SortIcon({ column, sortCol, sortDir }) {
  if (sortCol !== column) return <ChevronsUpDown className="w-3.5 h-3.5 text-muted-foreground/50" />;
  return sortDir === 'asc'
    ? <ChevronUp className="w-3.5 h-3.5 text-primary" />
    : <ChevronDown className="w-3.5 h-3.5 text-primary" />;
}

// A booking_id that is a 24-char Mongo object-ID hash is bogus (auto-generated
// during an old lead-link reconciliation) and should not be displayed — child
// rows fall back to their parent's real booking ID in that case.
const isHashBookingId = (v) => !v || /^[0-9a-f]{24}$/i.test(String(v));

function LeadRow({ nextStep, lead, isChild, parentBookingId, isAdmin, allQuotes, allReports, allMaterialOrders, onlineOrderDateByQuote, usersByEmail, onOpen, onEdit, onDelete, onQuickEmail, onQuickLogCall, onQuickCreateQuote, onQuickMoveToSold, duplicateLeads, expanded, onToggleExpand, canBulkDelete, isSelected, onToggleSelect }) {
  const quotes = allQuotes.filter(q => q.lead_id === lead.id);
  const latestQuote = quotes[0];
  const report = allReports.find(r => r.quote_id === latestQuote?.id);
  const materialOrder = allMaterialOrders.find(mo => mo.quote_id === latestQuote?.id);
  const hasChildren = duplicateLeads && duplicateLeads.length > 0;
  // Lead type may be blank on the lead — derive it from the lead's (or its
  // latest quote's) renovation type so the column is never empty.
  const effectiveLeadType = resolveLeadType(lead, quotes);
  // Child rows carry the parent's lead ID when their own booking_id is a bogus
  // database hash or missing — never show the raw Mongo _id on a child card.
  const displayBookingId = isChild && isHashBookingId(lead.booking_id)
    ? parentBookingId
    : lead.booking_id;

  const missingFields = [
    !lead.phone && 'phone number',
    !lead.assigned_to_email && 'assigned rep',
    !lead.site_visit_date && 'site visit date',
  ].filter(Boolean);
  const missingLabel = missingFields.length > 0 ? `Missing: ${missingFields.join(', ')}` : '';

  return (
    <>
      <tr
        className={`group border-b border-border/50 hover:bg-muted/40 transition-colors cursor-pointer ${isChild ? 'bg-muted/20' : ''}`}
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
            <div className="font-mono text-xs text-foreground">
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
          {lead.status && STATUS_COLORS[lead.status] && (
            <span className={`inline-block mt-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium border ${STATUS_COLORS[lead.status]}`}>
              {lead.status}
            </span>
          )}
        </td>
        <td className="px-2 py-3">
          <div className="flex items-center gap-1">
            {isChild && <div className="w-3 h-3 border-l-2 border-b-2 border-primary/30 rounded-bl shrink-0 ml-1" />}
            {hasChildren && (
              <Button
                variant="ghost"
                size="icon"
                className="h-5 w-5 shrink-0 text-muted-foreground hover:text-foreground"
                onClick={(e) => { e.stopPropagation(); onToggleExpand(); }}
              >
                {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5 -rotate-90" />}
              </Button>
            )}
            <div className="min-w-0">
              <div className="font-medium text-xs text-foreground flex items-center gap-1 truncate">
                {lead.customer_name}
                {missingFields.length > 0 && <span className="inline-flex" onClick={e => e.stopPropagation()}><MissingInfoBadge missingFields={missingFields} /></span>}
                {lead._linkedTo && (
                  <span
                    className="shrink-0 rounded-full border border-primary/30 bg-primary/5 px-1.5 py-0.5 text-[10px] font-medium text-primary"
                    title="This lead is linked to another lead for the same customer. It shows on its own here because it matches the filters and its main lead does not."
                    data-testid="linked-to"
                  >
                    linked to #{lead._linkedTo.booking_id || '—'}{lead._linkedTo.status ? ` (${lead._linkedTo.status})` : ''}
                  </span>
                )}
                {hasChildren && (
                  <span className="text-xs text-muted-foreground font-normal flex items-center gap-0.5 shrink-0" title={`${duplicateLeads.length} other lead${duplicateLeads.length === 1 ? '' : 's'} for this customer (open the row to see them)`}>
                    <GitBranch className="w-3 h-3" />{duplicateLeads.length}
                  </span>
                )}
              </div>
              {lead.address && (
                <div className="text-xs text-muted-foreground truncate">{lead.address}</div>
              )}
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
        ) : (
          <td className="px-2 py-3 text-xs text-muted-foreground truncate">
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
        <td className={`px-2 py-3 sticky right-0 z-10 border-l border-border ${isChild ? 'bg-muted/20' : 'bg-card'} group-hover:bg-muted/40`} onClick={e => e.stopPropagation()}>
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
      {expanded && hasChildren && (
        <MergedDuplicatesSummary parent={lead} duplicates={duplicateLeads} onOpen={onOpen} />
      )}
    </>
  );
}

export default function LeadsTable({ nextSteps = null, leads, allChildren = [], allQuotes, allReports = [], allMaterialOrders = [], onlineOrderDateByQuote = {}, usersByEmail = {}, isAdmin, onOpen, onEdit, onDelete, onBulkDelete, onQuickEmail, onQuickLogCall, onQuickCreateQuote, onQuickMoveToSold, autoExpandIds }) {
  const [sortCol, setSortCol] = useState('created_date');
  const [sortDir, setSortDir] = useState('desc');
  const [expandedRows, setExpandedRows] = useState({});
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

  const toggleExpand = (id) => setExpandedRows(prev => ({ ...prev, [id]: !prev[id] }));

  const handleSort = (col) => {
    if (sortCol === col) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortCol(col);
      setSortDir('asc');
    }
  };

  // leads = top-level (deduplicated), allChildren = all child leads
  const topLevel = leads;
  const children = allChildren;

  const sorted = [...topLevel].sort((a, b) => {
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
  // Linked leads counted only under rows that are on the list (the filters apply to them too).
  const shownIds = new Set(leads.map((l) => l.id));
  const shownLinked = allChildren.filter((c) => shownIds.has(c.parent_lead_id)).length;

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
          const leadChildren = children.filter(c => c.parent_lead_id === lead.id);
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
                {lead.status && STATUS_COLORS[lead.status] && (
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium border ${STATUS_COLORS[lead.status]}`}>{lead.status}</span>
                )}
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
              {leadChildren.length > 0 && (
                <div className="pt-1">
                  <button
                    className="text-xs text-primary hover:underline flex items-center gap-1 font-medium"
                    onClick={(e) => { e.stopPropagation(); toggleExpand(lead.id); }}
                  >
                    <GitBranch className="w-3 h-3" />
                    {leadChildren.length} merged duplicate{leadChildren.length !== 1 ? 's' : ''}
                    {expandedRows[lead.id] ? <ChevronDown className="w-3 h-3" /> : <ChevronDown className="w-3 h-3 -rotate-90" />}
                  </button>
                  {expandedRows[lead.id] && (
                    <div className="mt-2 space-y-1.5">
                      {leadChildren.map(dup => (
                        <div
                          key={dup.id}
                          className="text-xs rounded-md border border-border/60 bg-muted/20 px-2 py-1.5 cursor-pointer hover:bg-muted/40"
                          onClick={(e) => { e.stopPropagation(); onOpen(dup); }}
                        >
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-primary font-semibold">#{dup.booking_id || '—'}</span>
                            {dup.status && <span className="text-[10px] text-muted-foreground">{dup.status}</span>}
                            {dup.store_number && <span className="text-[10px] text-muted-foreground">Store {dup.store_number}</span>}
                          </div>
                          {dup.notes && <div className="text-[11px] text-muted-foreground mt-0.5 line-clamp-1">{dup.notes}</div>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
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
              <th className="w-[120px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground select-none" onClick={() => handleSort('lead_number')}><div className="flex items-center gap-1">Lead ID<SortIcon column="lead_number" sortCol={sortCol} sortDir={sortDir} /></div></th>
              <th className="w-[160px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground select-none" onClick={() => handleSort('customer_name')}><div className="flex items-center gap-1">Customer<SortIcon column="customer_name" sortCol={sortCol} sortDir={sortDir} /></div></th>
              <th className="w-[130px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground select-none" onClick={() => handleSort('phone')}><div className="flex items-center gap-1">Contact<SortIcon column="phone" sortCol={sortCol} sortDir={sortDir} /></div></th>
              <th className="w-[130px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground select-none" onClick={() => handleSort('lead_type')}><div className="flex items-center gap-1">Lead Type<SortIcon column="lead_type" sortCol={sortCol} sortDir={sortDir} /></div></th>
              <th className="w-[80px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground select-none" onClick={() => handleSort('store_number')}><div className="flex items-center gap-1">Store<SortIcon column="store_number" sortCol={sortCol} sortDir={sortDir} /></div></th>
              {nextSteps ? (
                <th className="w-[150px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider" title="What to do next on this lead. Highlighted ones are on your Do now list.">Next step</th>
              ) : (
                <th className="w-[110px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground select-none" onClick={() => handleSort('assigned_to_name')}><div className="flex items-center gap-1">Assigned<SortIcon column="assigned_to_name" sortCol={sortCol} sortDir={sortDir} /></div></th>
              )}
              <th className="w-[130px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Origin</th>
              <th className="w-[90px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground select-none" onClick={() => handleSort('created_date')}><div className="flex items-center gap-1">Created<SortIcon column="created_date" sortCol={sortCol} sortDir={sortDir} /></div></th>
              <th className="w-[160px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Notes</th>
              <th className="w-[210px] px-2 py-3 text-right text-xs font-semibold text-muted-foreground uppercase tracking-wider pr-3 sticky right-0 z-10 bg-muted/50 border-l border-border">Actions</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map(lead => {
              const leadChildren = children.filter(c => c.parent_lead_id === lead.id);
              const isExpanded = expandedRows[lead.id] ?? (autoExpandIds?.has(lead.id) ?? false);
              return (
                <LeadRow
                  key={lead.id}
                  lead={lead}
                  nextStep={nextSteps ? (nextSteps[lead.id] || null) : undefined}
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
                  duplicateLeads={leadChildren}
                  expanded={isExpanded}
                  onToggleExpand={() => toggleExpand(lead.id)}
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
          {leads.length + shownLinked} lead{(leads.length + shownLinked) !== 1 ? 's' : ''} ({leads.length} unique customer{leads.length !== 1 ? 's' : ''})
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