import React, { useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Clock } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { formatPersonName } from '@/lib/displayName';
import { staleLeads } from '@/lib/leadContact';

// Leads untouched longer than this are auto-closed as No Opportunity and no
// longer surface in this "needs attention" banner — they're too old to chase.
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export default function NonactionedLeadsBanner({ leads = [], leadActivities = [], quotes = [], onLeadClick }) {
  const [expanded, setExpanded] = useState(false);

  // New UI: "no activity" means no contact with the customer, not "record not saved" (src/lib/leadContact.js).
  const nonactioned = useMemo(() => staleLeads(leads, leadActivities, quotes, { maxAgeMs: MAX_AGE_MS }), [leads, leadActivities, quotes]);

  if (nonactioned.length === 0) return null;

  const oldestDays = Math.max(1, Math.round((Date.now() - nonactioned[0].lastActivity) / (24 * 60 * 60 * 1000)));

  return (
    <Card className="p-0 border-amber-200 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-500/10 overflow-hidden">
      <div className="flex items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-full bg-amber-100 dark:bg-amber-500/20 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-amber-900 dark:text-amber-100">
              {nonactioned.length} lead{nonactioned.length !== 1 ? 's' : ''} need attention — no contact with the customer in 48h+
            </p>
            <p className="text-xs text-amber-700 dark:text-amber-300 mt-0.5 flex items-center gap-1">
              <Clock className="w-3 h-3" />
              Longest without contact: {oldestDays} day{oldestDays !== 1 ? 's' : ''} ago
            </p>
          </div>
        </div>
        <button
          onClick={() => setExpanded(v => !v)}
          className="flex items-center gap-1 text-xs font-medium text-amber-700 hover:text-amber-900 dark:text-amber-300 dark:hover:text-amber-100 transition-colors shrink-0"
        >
          {expanded ? 'Hide' : 'Show'}
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {expanded && (
        <div className="border-t border-amber-200 bg-white/60 dark:border-amber-500/30 dark:bg-black/20 max-h-64 overflow-y-auto">
          {nonactioned.map(({ lead, lastActivity }) => {
            const daysAgo = Math.max(1, Math.round((Date.now() - lastActivity) / (24 * 60 * 60 * 1000)));
            return (
              <button
                key={lead.id}
                onClick={() => onLeadClick?.(lead)}
                className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-amber-100/60 dark:hover:bg-amber-500/15 transition-colors border-b border-amber-100 dark:border-amber-500/20 last:border-0"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{lead.customer_name}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    {lead.renovation_type || '—'}{lead.assigned_to_name ? ` · ${formatPersonName(lead.assigned_to_name)}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant="outline" className="text-xs border-amber-300 text-amber-700 bg-amber-50 dark:border-amber-500/50 dark:text-amber-200 dark:bg-amber-500/15">
                    {daysAgo} day{daysAgo !== 1 ? 's' : ''} ago
                  </Badge>
                  <Badge variant="outline" className="text-xs">{lead.status}</Badge>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </Card>
  );
}