// Chronological record of who owned this lead and who moved it — the
// accountability trail behind every internal reassignment.
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { format } from 'date-fns';
import { History, ArrowRight } from 'lucide-react';
import { formatPersonName } from '@/lib/displayName';

export default function LeadAssignmentHistory({ lead, className = '' }) {
  const { data: entries = [], isLoading } = useQuery({
    queryKey: ['leadAssignmentLog', lead?.id],
    queryFn: () => base44.entities.LeadAssignmentLog.filter({ lead_id: lead.id }, '-changed_at', 25),
    enabled: !!lead?.id,
  });

  if (!lead?.id) return null;

  return (
    <div className={`rounded-lg border bg-card p-3 ${className}`}>
      <div className="mb-2 flex items-center gap-1.5">
        <History className="h-3.5 w-3.5 text-muted-foreground" />
        <p className="text-xs font-semibold">Assignment History</p>
      </div>
      {isLoading ? (
        <p className="text-xs text-muted-foreground">Loading…</p>
      ) : entries.length === 0 ? (
        <p className="text-xs text-muted-foreground">No assignment changes recorded yet.</p>
      ) : (
        <ul className="space-y-2.5">
          {entries.map((entry) => {
            const oldLabel = formatPersonName(entry.old_rep_name) || entry.old_rep_email || 'Unassigned';
            const newLabel = formatPersonName(entry.new_rep_name) || entry.new_rep_email || 'Unassigned';
            const actor = formatPersonName(entry.actor_name) || entry.actor_email || 'system';
            return (
              <li key={entry.id} className="border-l-2 border-primary/30 pl-2.5">
                <div className="flex flex-wrap items-center gap-1 text-xs font-medium">
                  <span className="text-muted-foreground">{oldLabel}</span>
                  <ArrowRight className="h-3 w-3 shrink-0 text-muted-foreground" />
                  <span className="text-primary">{newLabel}</span>
                  {entry.source && (
                    <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                      {entry.source}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {entry.change_type === 'Initial assignment' ? 'Assigned' : 'Reassigned'} by {actor}
                  {entry.changed_at ? ` · ${format(new Date(entry.changed_at), 'MMM d, yyyy h:mm a')}` : ''}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}