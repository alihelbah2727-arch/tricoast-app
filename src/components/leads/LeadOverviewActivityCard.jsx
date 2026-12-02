// Quick activity logging directly on the Lead Overview tab, so a consultant can
// record an interaction without switching to the Activity Log tab.
import React from 'react';
import { PhoneCall, CalendarClock, MessageSquare, MessageSquareText, Mail, ArrowRight, History, ShoppingCart } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { parseServerTimestamp } from '@/lib/dateUtils';
import ActivityLogComposer from '@/components/leads/ActivityLogComposer';
import ExpandableNote from '@/components/leads/ExpandableNote';
import { formatPersonName } from '@/lib/displayName';

const TYPE_ICONS = {
  phone_call: PhoneCall,
  text: MessageSquareText,
  follow_up: CalendarClock,
  note: MessageSquare,
  email: Mail,
  status_change: ArrowRight,
  material_shopping: ShoppingCart,
};

export default function LeadOverviewActivityCard({ lead, currentUser, activities = [], onLogged, onViewAll }) {
  const recent = [...activities]
    .sort((a, b) => {
      const av = a.created_date ? parseServerTimestamp(a.created_date).getTime() : 0;
      const bv = b.created_date ? parseServerTimestamp(b.created_date).getTime() : 0;
      return bv - av;
    })
    .slice(0, 3);

  return (
    <div className="rounded-lg border bg-card p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
          <History className="w-3.5 h-3.5 text-primary" /> Activity
        </p>
        {onViewAll && activities.length > 0 && (
          <button
            type="button"
            onClick={onViewAll}
            className="text-xs font-medium text-primary hover:underline"
          >
            View all ({activities.length})
          </button>
        )}
      </div>

      <ActivityLogComposer
        lead={lead}
        currentUser={currentUser}
        onLogged={onLogged}
        defaultOpen={false}
      />

      {recent.length > 0 && (
        <div className="divide-y">
          {recent.map(a => {
            const Icon = TYPE_ICONS[a.type] || MessageSquare;
            return (
              <div key={a.id} className="flex items-start gap-2 py-2 first:pt-0 last:pb-0">
                <Icon className="w-3.5 h-3.5 mt-0.5 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-foreground truncate">{a.title || 'Activity'}</p>
                  {a.notes && <ExpandableNote text={a.notes} className="text-xs text-muted-foreground" />}
                  <p className="text-[11px] text-muted-foreground/80 mt-0.5">
                    {formatPersonName(a.actor_name) || a.actor_email || 'Unknown'}
                    {a.created_date ? ` · ${formatDistanceToNow(parseServerTimestamp(a.created_date), { addSuffix: true })}` : ''}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}