import React, { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Pencil, Trash2, ChevronDown, ChevronUp, ChevronsUpDown, GitBranch, ExternalLink, Eye, AlertTriangle } from 'lucide-react';
import { format } from 'date-fns';
import LeadProgressBar from '@/components/leads/LeadProgressBar';
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from '@/components/ui/tooltip';
import QuickActionsToolbar from '@/components/leads/QuickActionsToolbar';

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

function LeadRow({ lead, isChild, isAdmin, allQuotes, allReports, allMaterialOrders, onlineOrderDateByQuote, onOpen, onEdit, onDelete, onQuickEmail, onQuickLogCall, onQuickCreateQuote, onQuickMoveToSold, children, expanded, onToggleExpand }) {
  const quotes = allQuotes.filter(q => q.lead_id === lead.id);
  const latestQuote = quotes[0];
  const report = allReports.find(r => r.quote_id === latestQuote?.id);
  const materialOrder = allMaterialOrders.find(mo => mo.quote_id === latestQuote?.id);
  const hasChildren = children && children.length > 0;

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
        <td className="px-2 py-3">
          <div className="flex items-center gap-1">
            <div className="font-mono text-xs text-foreground">
              {lead.booking_id ? `#${lead.booking_id}` : '—'}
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
                {hasChildren && (
                  <span className="text-xs text-muted-foreground font-normal flex items-center gap-0.5 shrink-0">
                    <GitBranch className="w-3 h-3" />{children.length}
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
          {lead.renovation_type ? (
            <Badge variant="outline" className="text-xs truncate block max-w-full">{lead.renovation_type}</Badge>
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
        <td className="px-2 py-3 text-xs text-muted-foreground truncate">
          {lead.assigned_to_name || '—'}
        </td>
        <td className="px-2 py-3">
          <LeadProgressBar lead={lead} quote={latestQuote} report={report} materialOrder={materialOrder} onlineOrderDateByQuote={onlineOrderDateByQuote} />
        </td>
        <td className="px-2 py-3 text-xs text-muted-foreground">
          {latestQuote ? (
            <div>
              <div className="font-medium text-foreground text-xs truncate">
                {latestQuote.status === 'Sold' || latestQuote.status === 'Sold Paid in Full' ? 'Job' : 'Quote'} {latestQuote.quote_number}
              </div>
              <div className={`text-xs ${latestQuote.status === 'Sold' ? 'text-emerald-600' : 'text-muted-foreground'}`}>{latestQuote.status}</div>
            </div>
          ) : <span className="text-muted-foreground/50">No quote</span>}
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
      {expanded && children}
    </>
  );
}

export default function LeadsTable({ leads, allChildren = [], allQuotes, allReports = [], allMaterialOrders = [], onlineOrderDateByQuote = {}, isAdmin, onOpen, onEdit, onDelete, onQuickEmail, onQuickLogCall, onQuickCreateQuote, onQuickMoveToSold, autoExpandIds }) {
  const [sortCol, setSortCol] = useState('created_date');
  const [sortDir, setSortDir] = useState('desc');
  const [expandedRows, setExpandedRows] = useState({});
  const [showAll, setShowAll] = useState(false);
  const PAGE_SIZE = 15;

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
    if (sortCol === 'created_date') {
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

  return (
    <div className="rounded-xl border bg-card shadow overflow-hidden">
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
                {lead.assigned_to_name && <span>Rep: {lead.assigned_to_name}</span>}
                {lead.renovation_type && <Badge variant="outline" className="text-xs">{lead.renovation_type}</Badge>}
              </div>
              {latestQuote && (
                <div className="text-xs">
                  <span className="text-muted-foreground">Quote: </span>
                  <span className="font-medium">{latestQuote.quote_number}</span>
                  <span className={`ml-1 ${latestQuote.status === 'Sold' ? 'text-emerald-600' : 'text-muted-foreground'}`}>{latestQuote.status}</span>
                </div>
              )}
              <LeadProgressBar lead={lead} quote={latestQuote} report={report} materialOrder={materialOrder} onlineOrderDateByQuote={onlineOrderDateByQuote} />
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
                <div className="text-xs text-muted-foreground flex items-center gap-1">
                  <GitBranch className="w-3 h-3" /> {leadChildren.length} related lead{leadChildren.length !== 1 ? 's' : ''}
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
              <th className="w-[120px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground select-none" onClick={() => handleSort('lead_number')}><div className="flex items-center gap-1">Lead ID<SortIcon column="lead_number" sortCol={sortCol} sortDir={sortDir} /></div></th>
              <th className="w-[160px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground select-none" onClick={() => handleSort('customer_name')}><div className="flex items-center gap-1">Customer<SortIcon column="customer_name" sortCol={sortCol} sortDir={sortDir} /></div></th>
              <th className="w-[130px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground select-none" onClick={() => handleSort('phone')}><div className="flex items-center gap-1">Contact<SortIcon column="phone" sortCol={sortCol} sortDir={sortDir} /></div></th>
              <th className="w-[130px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground select-none" onClick={() => handleSort('renovation_type')}><div className="flex items-center gap-1">Renovation<SortIcon column="renovation_type" sortCol={sortCol} sortDir={sortDir} /></div></th>
              <th className="w-[80px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground select-none" onClick={() => handleSort('store_number')}><div className="flex items-center gap-1">Store<SortIcon column="store_number" sortCol={sortCol} sortDir={sortDir} /></div></th>
              <th className="w-[110px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground select-none" onClick={() => handleSort('assigned_to_name')}><div className="flex items-center gap-1">Assigned<SortIcon column="assigned_to_name" sortCol={sortCol} sortDir={sortDir} /></div></th>
              <th className="w-[160px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground select-none" onClick={() => handleSort('status')}><div className="flex items-center gap-1">Progress<SortIcon column="status" sortCol={sortCol} sortDir={sortDir} /></div></th>
              <th className="w-[90px] px-2 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Quote</th>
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
                  isAdmin={isAdmin}
                  allQuotes={allQuotes}
                  allReports={allReports}
                  allMaterialOrders={allMaterialOrders}
                  onlineOrderDateByQuote={onlineOrderDateByQuote}
                  onOpen={onOpen}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  onQuickEmail={onQuickEmail}
                  onQuickLogCall={onQuickLogCall}
                  onQuickCreateQuote={onQuickCreateQuote}
                  onQuickMoveToSold={onQuickMoveToSold}
                  expanded={isExpanded}
                  onToggleExpand={() => toggleExpand(lead.id)}
                  children={leadChildren.map(child => (
                    <LeadRow
                      key={child.id}
                      lead={child}
                      isChild
                      isAdmin={isAdmin}
                      allQuotes={allQuotes}
                      allReports={allReports}
                      allMaterialOrders={allMaterialOrders}
                      onlineOrderDateByQuote={onlineOrderDateByQuote}
                      onOpen={onOpen}
                      onEdit={onEdit}
                      onDelete={onDelete}
                      onQuickEmail={onQuickEmail}
                      onQuickLogCall={onQuickLogCall}
                      onQuickCreateQuote={onQuickCreateQuote}
                      onQuickMoveToSold={onQuickMoveToSold}
                    />
                  ))}
                />
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="px-4 py-2.5 border-t bg-muted/30 flex items-center justify-between gap-2 flex-wrap">
        <span className="text-xs text-muted-foreground">
          {leads.length + allChildren.length} lead{(leads.length + allChildren.length) !== 1 ? 's' : ''} ({leads.length} unique customer{leads.length !== 1 ? 's' : ''})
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