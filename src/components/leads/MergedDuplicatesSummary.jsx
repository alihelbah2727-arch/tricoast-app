import React from 'react';
import { format } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Eye, GitMerge, Info } from 'lucide-react';
import { formatPersonName } from '@/lib/displayName';

const STATUS_COLORS = {
  New: 'bg-blue-50 text-blue-700 border-blue-200',
  'In Progress': 'bg-amber-50 text-amber-700 border-amber-200',
  'On Hold': 'bg-slate-100 text-slate-600 border-slate-200',
  Pending: 'bg-purple-50 text-purple-700 border-purple-200',
  Lost: 'bg-red-50 text-red-700 border-red-200',
  Sold: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'No Opportunity': 'bg-slate-100 text-slate-600 border-slate-200',
};

// A single merged-summary panel that consolidates all duplicate leads under
// one parent row. Instead of rendering each duplicate as its own table row,
// the parent expands into this compact, combined view of every duplicate's
// key details (booking ID, created date, status, store, rep, notes) so the
// table stays one-row-per-customer while the duplicate details remain
// inspectable.
// What the panel is, shown on hover. Nothing is merged in the data: each lead stays its own record.
const LINKED_LEADS_HELP =
  'Other lead records for the same customer, shown under their main lead so the list has one row per customer. ' +
  'Nothing is merged: each lead keeps its own status, quotes and activity, and must be worked or closed on its own. ' +
  'A lead lands here when it was created for a customer who already had a lead (same email or same name), ' +
  'for example from New Quote, Add lead, a bulk import or the email intake, when someone linked it in Duplicates Review, ' +
  'or when two leads are identical (same customer, booking number, status and consultant). ' +
  'Check each status: an open lead under a Lost or No Opportunity lead still needs work, or closing.';

export default function MergedDuplicatesSummary({ parent, duplicates, onOpen }) {
  if (!duplicates || duplicates.length === 0) return null;

  const count = duplicates.length;

  // Combined details — gather distinct values across all duplicates for an
  // at-a-glance merged summary before the per-duplicate breakdown.
  const stores = Array.from(new Set(duplicates.map(d => d.store_number).filter(Boolean)));
  const reps = Array.from(new Set(duplicates.map(d => d.assigned_to_name).filter(Boolean)));
  const leadTypes = Array.from(new Set(duplicates.map(d => d.lead_type).filter(Boolean)));
  const statuses = Array.from(new Set(duplicates.map(d => d.status).filter(Boolean)));

  return (
    <tr className="bg-muted/20">
      <td colSpan={9} className="px-4 py-3">
        <div className="rounded-lg border border-primary/20 bg-card overflow-hidden">
          {/* Header */}
          <div className="flex items-center gap-2 px-3 py-2 bg-primary/5 border-b border-primary/10" title={LINKED_LEADS_HELP}>
            <GitMerge className="w-4 h-4 text-primary" />
            <span className="text-sm font-semibold text-foreground">
              Other leads for this customer
            </span>
            <span className="text-xs px-1.5 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">
              {count} linked
            </span>
            <span className="inline-flex cursor-help items-center gap-1 text-xs text-muted-foreground" data-testid="linked-leads-help" aria-label={LINKED_LEADS_HELP}>
              <Info className="w-3.5 h-3.5" /> What is this?
            </span>
            <span className="text-xs text-muted-foreground ml-auto hidden sm:block">
              Main lead: <span className="font-mono">#{parent.booking_id || '—'}</span>{parent.status ? ` (${parent.status})` : ''}
            </span>
          </div>

          {/* Combined details strip */}
          <div className="px-3 py-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground border-b border-border/50 bg-muted/20">
            {stores.length > 0 && (
              <span><span className="text-muted-foreground/70">Stores:</span> <span className="font-medium text-foreground">{stores.join(', ')}</span></span>
            )}
            {reps.length > 0 && (
              <span><span className="text-muted-foreground/70">Reps:</span> <span className="font-medium text-foreground">{reps.join(', ')}</span></span>
            )}
            {leadTypes.length > 0 && (
              <span><span className="text-muted-foreground/70">Types:</span> <span className="font-medium text-foreground">{leadTypes.join(', ')}</span></span>
            )}
            {statuses.length > 0 && (
              <span className="flex items-center gap-1">
                <span className="text-muted-foreground/70">Statuses:</span>
                {statuses.map(s => (
                  <span key={s} className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium border ${STATUS_COLORS[s] || 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                    {s}
                  </span>
                ))}
              </span>
            )}
          </div>

          {/* Per-duplicate breakdown */}
          <div className="divide-y divide-border/40">
            {duplicates.map(dup => (
              <div key={dup.id} className="flex items-start gap-3 px-3 py-2 hover:bg-muted/30 transition-colors">
                <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-mono text-xs text-primary font-semibold shrink-0">
                    #{dup.booking_id || '—'}
                  </span>
                  {dup.status && STATUS_COLORS[dup.status] && (
                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium border ${STATUS_COLORS[dup.status]}`}>
                      {dup.status}
                    </span>
                  )}
                  {dup.lead_type && (
                    <Badge variant="outline" className="text-[10px]">{dup.lead_type}</Badge>
                  )}
                  {dup.store_number && (
                    <span className="text-xs text-muted-foreground">Store {dup.store_number}</span>
                  )}
                  {dup.assigned_to_name && (
                    <span className="text-xs text-muted-foreground">Rep: {formatPersonName(dup.assigned_to_name)}</span>
                  )}
                  <span className="text-xs text-muted-foreground">
                    {dup.created_date ? format(new Date(dup.created_date), 'MMM d yy') : '—'}
                  </span>
                  {dup.notes && (
                    <span className="text-xs text-muted-foreground line-clamp-1 flex-1 min-w-0" title={dup.notes}>
                      {dup.notes}
                    </span>
                  )}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs shrink-0"
                  onClick={() => onOpen(dup)}
                >
                  <Eye className="w-3.5 h-3.5" /> View
                </Button>
              </div>
            ))}
          </div>
        </div>
      </td>
    </tr>
  );
}