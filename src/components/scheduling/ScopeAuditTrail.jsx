import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { ChevronDown, ChevronRight, History, Loader2, UserCircle } from 'lucide-react';
import { formatPersonName } from '@/lib/displayName';

const formatEst = (iso) => {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('en-US', {
      timeZone: 'America/Toronto',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    });
  } catch {
    return iso;
  }
};

const ACTION_LABELS = {
  added: 'Added item',
  updated: 'Updated item',
  removed: 'Removed item',
  contractor_assigned: 'Contractor assigned',
  contractor_assigned_all: 'Contractor assigned (all lines)',
  scheduled: 'Trade scheduled',
  sched_all: 'Job scheduled',
  sent: 'Scope sent',
  review_requested: 'Review requested',
  mgmt_fee_toggled: 'Mgmt fee toggled',
  attachment_added: 'Attachment added',
  attachment_removed: 'Attachment removed',
};

const ACTION_COLORS = {
  added: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  updated: 'text-blue-700 bg-blue-50 border-blue-200',
  removed: 'text-red-700 bg-red-50 border-red-200',
  contractor_assigned: 'text-violet-700 bg-violet-50 border-violet-200',
  contractor_assigned_all: 'text-violet-700 bg-violet-50 border-violet-200',
  scheduled: 'text-teal-700 bg-teal-50 border-teal-200',
  sched_all: 'text-teal-700 bg-teal-50 border-teal-200',
  sent: 'text-primary bg-primary/10 border-primary/20',
  review_requested: 'text-amber-700 bg-amber-50 border-amber-200',
  mgmt_fee_toggled: 'text-orange-700 bg-orange-50 border-orange-200',
  attachment_added: 'text-slate-700 bg-slate-50 border-slate-200',
  attachment_removed: 'text-slate-700 bg-slate-50 border-slate-200',
};

export default function ScopeAuditTrail({ quoteId }) {
  const [open, setOpen] = useState(false);
  const { data: entries = [], isLoading } = useQuery({
    queryKey: ['scope-audit-trail', quoteId],
    queryFn: () => base44.entities.ScopeAuditLog.filter({ quote_id: quoteId }, '-created_date', 100),
    enabled: !!quoteId && open,
    staleTime: 0,
  });

  return (
    <div className="border rounded-xl bg-white shadow-sm overflow-hidden mb-4">
      <button
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-muted/20 transition-colors"
        onClick={() => setOpen(o => !o)}
      >
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-secondary" />
          <span className="text-sm font-bold text-foreground">Scope Audit Trail</span>
          <span className="text-xs text-muted-foreground">{entries.length > 0 ? `${entries.length} change${entries.length !== 1 ? 's' : ''}` : ''}</span>
        </div>
        {open ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
      </button>
      {open && (
        <div className="border-t px-4 py-3">
          {isLoading ? (
            <div className="flex justify-center py-3"><Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /></div>
          ) : entries.length === 0 ? (
            <p className="text-xs text-muted-foreground italic">No changes recorded yet.</p>
          ) : (
            <ul className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {entries.map((e) => (
                <li key={e.id} className="flex gap-2.5 text-xs">
                  <span className={`shrink-0 px-1.5 py-0.5 rounded border font-semibold ${ACTION_COLORS[e.action] || 'text-muted-foreground bg-muted border-border'}`}>
                    {ACTION_LABELS[e.action] || e.action}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-foreground break-words">
                      {e.trade && <span className="font-semibold">{e.trade}: </span>}
                      {e.description || '—'}
                    </p>
                    <p className="text-muted-foreground/70 mt-0.5 flex items-center gap-1.5">
                      <UserCircle className="w-3 h-3" />
                      {formatPersonName(e.actor_name) || e.actor_email || 'Unknown'}
                      {' · '}
                      {e.created_date ? formatEst(e.created_date) : ''}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}