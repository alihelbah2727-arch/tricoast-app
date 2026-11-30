import React, { useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Clock } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { formatPersonName } from '@/lib/displayName';

const OPEN_STATUSES = ['New', 'In Progress', 'On Hold', 'Pending'];
const STALE_MS = 48 * 60 * 60 * 1000; // 48 hours
// Leads untouched longer than this are auto-closed as No Opportunity and no
// longer surface in this "needs attention" banner — they're too old to chase.
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function toMs(dateStr) {
  if (!dateStr) return 0;
  const t = new Date(dateStr).getTime();
  return isNaN(t) ? 0 : t;
}

export default function NonactionedLeadsBanner({ leads = [], leadActivities = [], onLeadClick }) {
  const [expanded, setExpanded] = useState(false);

  const nonactioned = useMemo(() => {
    const now = Date.now();

    // Latest activity timestamp per lead (from LeadActivity logs)
    const lastActivityByLead = {};
    leadActivities.forEach(a => {
      if (!a.lead_id) return;
      const t = toMs(a.created_date);
      if (t && (!lastActivityByLead[a.lead_id] || t > lastActivityByLead[a.lead_id])) {
        lastActivityByLead[a.lead_id] = t;
      }
    });

    return leads
      .filter(l => OPEN_STATUSES.includes(l.status))
      .map(l => {
        const conversationTs = Array.isArray(l.conversation)
          ? l.conversation.reduce((max, m) => {
              const t = toMs(m.timestamp);
              return t > max ? t : max;
            }, 0)
          : 0;
        const lastActivity = Math.max(
          toMs(l.updated_date),
          toMs(l.created_date),
          toMs(l.date_lead_captured),
          conversationTs,
          lastActivityByLead[l.id] || 0
        );
        return { lead: l, lastActivity };
      })
      .filter(({ lastActivity, lead }) => {
        // Use lead.created_date as the baseline when no activity has been recorded yet
        const baseline = lastActivity || toMs(lead.created_date) || toMs(lead.date_lead_captured);
        if (!baseline || baseline <= 0) return false;
        const ageMs = now - baseline;
        // Stale (48h+) but not yet past the auto-close window (30d) — older ones
        // are auto-closed by cleanupStaleLeads and hidden here regardless.
        return ageMs > STALE_MS && ageMs <= MAX_AGE_MS;
      })
      .sort((a, b) => a.lastActivity - b.lastActivity);
  }, [leads, leadActivities]);

  if (nonactioned.length === 0) return null;

  const oldestDays = Math.max(1, Math.round((Date.now() - nonactioned[0].lastActivity) / (24 * 60 * 60 * 1000)));

  return (
    <Card className="p-0 border-amber-200 bg-amber-50 overflow-hidden">
      <div className="flex items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5 text-amber-600" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-amber-900">
              {nonactioned.length} lead{nonactioned.length !== 1 ? 's' : ''} need attention — no activity in 48h+
            </p>
            <p className="text-xs text-amber-700 mt-0.5 flex items-center gap-1">
              <Clock className="w-3 h-3" />
              Oldest untouched: {oldestDays} day{oldestDays !== 1 ? 's' : ''} ago
            </p>
          </div>
        </div>
        <button
          onClick={() => setExpanded(v => !v)}
          className="flex items-center gap-1 text-xs font-medium text-amber-700 hover:text-amber-900 transition-colors shrink-0"
        >
          {expanded ? 'Hide' : 'Show'}
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {expanded && (
        <div className="border-t border-amber-200 bg-white/60 max-h-64 overflow-y-auto">
          {nonactioned.map(({ lead, lastActivity }) => {
            const daysAgo = Math.max(1, Math.round((Date.now() - lastActivity) / (24 * 60 * 60 * 1000)));
            return (
              <button
                key={lead.id}
                onClick={() => onLeadClick?.(lead)}
                className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-amber-100/60 transition-colors border-b border-amber-100 last:border-0"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{lead.customer_name}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    {lead.renovation_type || '—'}{lead.assigned_to_name ? ` · ${formatPersonName(lead.assigned_to_name)}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant="outline" className="text-xs border-amber-300 text-amber-700 bg-amber-50">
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