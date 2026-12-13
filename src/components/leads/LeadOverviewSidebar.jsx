// Lead Overview pieces below the quotes (new UI: one column): the dates before the
// quote, site access info and the lead settings. The customer's own details are in
// LeadCustomerCard, shown at the top of the lead.
import React from 'react';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import LeadSchedulingCard from '@/components/leads/LeadSchedulingCard';
import LeadJobAccessInfo from '@/components/leads/LeadJobAccessInfo';
import AICallActions from '@/components/leads/AICallActions';

function Row({ icon: Icon, label, children }) {
  if (!children) return null;
  return (
    <div className="flex items-start gap-2 py-1">
      <Icon className="w-3.5 h-3.5 text-muted-foreground mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-[10px] uppercase tracking-wide text-muted-foreground leading-tight">{label}</p>
        <div className="text-xs text-foreground leading-snug break-words">{children}</div>
      </div>
    </div>
  );
}

export default function LeadOverviewSidebar({
  only = null, // 'dates' | 'access' | 'settings': show just that piece
  hasSoldJob = false,
  lead,
  onSaveAccess,
  onPreQualifyingChange,
  onSiteVisitChange,
  onEditWindow,
  onNotifyRep,
  notifyingRep = false,
  canNotifyRep = false,
  onPrivateChange,
  showAiActions = false,
  showAiQueue = true,
}) {
  if (!lead) return null;

  return (
    <div className="space-y-3">
      {(!only || only === 'dates') && (
      <LeadSchedulingCard
        lead={lead}
        onPreQualifyingChange={onPreQualifyingChange}
        onSiteVisitChange={onSiteVisitChange}
        onEditWindow={onEditWindow}
        onNotifyRep={onNotifyRep}
        notifying={notifyingRep}
        canNotify={canNotifyRep}
      />
      )}

      {(!only || only === 'access') && <LeadJobAccessInfo lead={lead} onSave={onSaveAccess} hasSoldJob={hasSoldJob || only === 'access'} />}

      {(!only || only === 'settings') && (
      <div className="rounded-lg border bg-card p-3 space-y-2">
        <p className="text-xs font-semibold text-foreground">Lead Settings</p>
        <div className="flex items-center gap-2">
          <Switch id={`lead-private-${lead.id}`} checked={!!lead.is_private} onCheckedChange={onPrivateChange} />
          <Label htmlFor={`lead-private-${lead.id}`} className="text-xs font-medium cursor-pointer">
            Private Lead
          </Label>
          {lead.is_private && (
            <span className="text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full font-medium">TriCoast contract</span>
          )}
        </div>
        {showAiActions && <AICallActions lead={lead} showQueue={showAiQueue} />}
      </div>
      )}
    </div>
  );
}