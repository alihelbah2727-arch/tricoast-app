import React, { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Pencil, Trash2, ChevronDown, ChevronUp, ChevronsUpDown, GitBranch, ExternalLink, Eye } from 'lucide-react';
import { format } from 'date-fns';
import LeadProgressBar from '@/components/leads/LeadProgressBar';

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

function LeadRow({ lead, isChild, isAdmin, allQuotes, allReports, allMaterialOrders, onOpen, onEdit, onDelete, children }) {
  const quotes = allQuotes.filter(q => q.lead_id === lead.id);
  const latestQuote = quotes[0];
  const report = allReports.find(r => r.quote_id === latestQuote?.id);
  const materialOrder = allMaterialOrders.find(mo => mo.quote_id === latestQuote?.id);

  return (
    <>
      <tr
        className={`group border-b border-border/50 hover:bg-muted/40 transition-colors cursor-pointer ${isChild ? 'bg-muted/20' : ''}`}
        onClick={() => onOpen(lead)}
      >
        <td className="px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="font-mono text-sm text-foreground">
              {lead.booking_id || lead.lead_number ? `#${lead.booking_id || lead.lead_number}` : '—'}
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity"
              onClick={(e) => {
                e.stopPropagation();
                onOpen(lead);
              }}
            >
              <Eye className="w-3.5 h-3.5" />
            </Button>
          </div>
        </td>
        <td className="px-4 py-3">
          <div className="flex items-center gap-2">
            {isChild && <div className="w-4 h-4 border-l-2 border-b-2 border-primary/30 rounded-bl ml-1 shrink-0" />}
            <div>
              <div className="font-medium text-sm text-foreground flex items-center gap-1.5">
                {lead.customer_name}
                {children && children.length > 0 && (
                  <span className="text-xs text-muted-foreground font-normal flex items-center gap-0.5">
                    <GitBranch className="w-3 h-3" />{children.length}
                  </span>
                )}
              </div>
              {lead.address && (
                <div className="text-xs text-muted-foreground truncate max-w-[200px]">{lead.address}</div>
              )}
            </div>
          </div>
        </td>
        <td className="px-4 py-3 text-sm text-muted-foreground">
          <div>{lead.phone || '—'}</div>
          {lead.email && <div className="text-xs truncate max-w-[160px]">{lead.email}</div>}
        </td>
        <td className="px-4 py-3">
          {lead.renovation_type ? (
            <Badge variant="outline" className="text-xs whitespace-nowrap">{lead.renovation_type}</Badge>
          ) : <span className="text-muted-foreground text-xs">—</span>}
        </td>
        <td className="px-4 py-3 text-sm text-muted-foreground">
          {lead.store_number ? (
            <div>
              <div className="text-xs font-medium text-foreground">{lead.store_number}</div>
              {lead.store_name && <div className="text-xs">{lead.store_name}</div>}
            </div>
          ) : '—'}
        </td>
        <td className="px-4 py-3 text-sm text-muted-foreground">
          {lead.assigned_to_name || '—'}
        </td>
        <td className="px-4 py-3 min-w-[180px]">
          <LeadProgressBar lead={lead} quote={latestQuote} report={report} materialOrder={materialOrder} />
        </td>
        <td className="px-4 py-3 text-xs text-muted-foreground">
          {latestQuote ? (
            <div>
              <div className="font-medium text-foreground text-xs">
                {latestQuote.status === 'Sold' || latestQuote.status === 'Sold Paid in Full' ? 'Job' : 'Quote'} {latestQuote.quote_number}
              </div>
              <div className={`text-xs ${latestQuote.status === 'Sold' ? 'text-emerald-600' : 'text-muted-foreground'}`}>{latestQuote.status}</div>
            </div>
          ) : <span className="text-muted-foreground/50">No quote</span>}
        </td>
        <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
          {lead.created_date ? format(new Date(lead.created_date), 'MMM d, yyyy') : '—'}
        </td>
        <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onEdit(lead)}>
              <Pencil className="w-3.5 h-3.5" />
            </Button>
            {isAdmin && (
              <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => onDelete(lead.id)}>
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            )}
          </div>
        </td>
      </tr>
      {children}
    </>
  );
}

export default function LeadsTable({ leads, allQuotes, allReports = [], allMaterialOrders = [], isAdmin, onOpen, onEdit, onDelete }) {
  const [sortCol, setSortCol] = useState('created_date');
  const [sortDir, setSortDir] = useState('desc');

  const handleSort = (col) => {
    if (sortCol === col) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortCol(col);
      setSortDir('asc');
    }
  };

  const topLevel = leads.filter(l => !l.parent_lead_id);
  const children = leads.filter(l => !!l.parent_lead_id);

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

  return (
    <div className="rounded-xl border bg-card shadow overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 border-b">
            <tr>
              {colHeader('Lead ID', 'lead_number')}
              {colHeader('Customer', 'customer_name')}
              {colHeader('Contact', 'phone')}
              {colHeader('Renovation', 'renovation_type')}
              {colHeader('Store', 'store_number')}
              {colHeader('Assigned To', 'assigned_to_name')}
              {colHeader('Progress', 'status')}
              <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap">Quote</th>
              {colHeader('Created', 'created_date')}
              <th className="px-4 py-3 w-20" />
            </tr>
          </thead>
          <tbody>
            {sorted.map(lead => {
              const leadChildren = children.filter(c => c.parent_lead_id === lead.id);
              return (
                <LeadRow
                  key={lead.id}
                  lead={lead}
                  isAdmin={isAdmin}
                  allQuotes={allQuotes}
                  allReports={allReports}
                  allMaterialOrders={allMaterialOrders}
                  onOpen={onOpen}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  children={leadChildren.map(child => (
                    <LeadRow
                      key={child.id}
                      lead={child}
                      isChild
                      isAdmin={isAdmin}
                      allQuotes={allQuotes}
                      allReports={allReports}
                      allMaterialOrders={allMaterialOrders}
                      onOpen={onOpen}
                      onEdit={onEdit}
                      onDelete={onDelete}
                    />
                  ))}
                />
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="px-4 py-2.5 border-t bg-muted/30 text-xs text-muted-foreground">
        {leads.length} lead{leads.length !== 1 ? 's' : ''}
      </div>
    </div>
  );
}