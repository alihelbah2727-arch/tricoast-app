// Progress dates for a lead — pre-qualifying and site visit — plus the site visit
// time window and the "notify the rep" action. Kept out of the lead header so the
// overview can stay focused on activity and quotes.
import React from 'react';
import { CalendarCheck, CalendarClock, Clock, Send, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { formatSiteVisitWindow } from '@/components/quote/SiteVisitTimeWindowDialog';

const dateClass = 'w-full min-h-[44px] text-base sm:min-h-0 sm:text-xs border border-input rounded-md px-2 py-2 sm:py-[5px] bg-white focus:outline-none focus:ring-1 focus:ring-ring';

export default function LeadSchedulingCard({
  lead,
  onPreQualifyingChange,
  onSiteVisitChange,
  onEditWindow,
  onNotifyRep,
  notifying = false,
  canNotify = false,
}) {
  if (!lead) return null;

  return (
    <div className="rounded-lg border bg-card p-3 space-y-2">
      <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
        <CalendarClock className="w-3.5 h-3.5 text-primary" /> Progress Dates
      </p>

      <div>
        <Label className="text-[10px] uppercase tracking-wide text-muted-foreground flex items-center gap-1 mb-1">
          <CalendarCheck className="w-3 h-3" /> Pre-qualifying
        </Label>
        <input
          type="date"
          value={lead.pre_qualifying_date || ''}
          onChange={e => onPreQualifyingChange?.(e.target.value)}
          className={dateClass}
        />
      </div>

      <div>
        <Label className="text-[10px] uppercase tracking-wide text-muted-foreground flex items-center gap-1 mb-1">
          <CalendarClock className="w-3 h-3" /> Site visit
        </Label>
        <input
          type="date"
          value={lead.site_visit_date || ''}
          onChange={e => onSiteVisitChange?.(e.target.value)}
          className={dateClass}
        />
      </div>

      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="text-xs text-muted-foreground inline-flex items-center gap-1 min-w-0">
          <Clock className="w-3 h-3 shrink-0" />
          <span className="truncate">
            {lead.site_visit_time_window
              ? formatSiteVisitWindow(lead.site_visit_time_window, lead.site_visit_start_time, lead.site_visit_end_time)
              : 'No time window'}
          </span>
        </span>
        <button type="button" onClick={onEditWindow} className="text-[11px] font-medium text-primary hover:underline shrink-0">
          {lead.site_visit_time_window ? 'edit' : 'set'}
        </button>
      </div>

      {lead.quote_created_from_site_visit && (
        <span className="inline-block text-[11px] bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full font-medium">
          Quote created from site visit ✓
        </span>
      )}

      {canNotify && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!lead.site_visit_date || !lead.assigned_to_email || notifying}
          onClick={onNotifyRep}
          className="w-full h-11 sm:h-7 text-xs gap-1.5"
        >
          {notifying ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
          Notify Rep
        </Button>
      )}
    </div>
  );
}