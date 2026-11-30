// Right-hand column of the Lead Overview: the secondary details grouped in one
// place (address, project, store, source), the progress dates, site access info and
// the lead settings that used to crowd the header.
import React from 'react';
import { MapPin, Building2, Hammer, Calendar, UserCheck, Lock, Sparkles } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import LeadSchedulingCard from '@/components/leads/LeadSchedulingCard';
import LeadJobAccessInfo from '@/components/leads/LeadJobAccessInfo';
import AICallActions from '@/components/leads/AICallActions';
import LeadAddressLink from '@/components/leads/LeadAddressLink';
import { formatPersonName } from '@/lib/displayName';

function Row({ icon: Icon, label, children }) {
  if (!children) return null;
  return (
    <div className="flex items-start gap-2 py-1.5">
      <Icon className="w-3.5 h-3.5 text-muted-foreground mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-[10px] uppercase tracking-wide text-muted-foreground leading-tight">{label}</p>
        <div className="text-xs text-foreground leading-snug break-words">{children}</div>
      </div>
    </div>
  );
}

export default function LeadOverviewSidebar({
  lead,
  createdLabel,
  creatorName,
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

  const storeLabel = [lead.store_number, lead.store_name].filter(Boolean).join(' · ');
  const locationLabel = [lead.district, lead.region].filter(Boolean).join(' · ');
  const projectLabel = [lead.renovation_type || lead.lead_type, lead.project_type].filter(Boolean).join(' · ');
  const hasAddress = lead.address || lead.city || lead.postal_code;

  return (
    <div className="space-y-3">
      <div className="rounded-lg border bg-card p-3">
        <p className="text-xs font-semibold text-foreground mb-1">Lead Details</p>
        <div className="divide-y divide-border/60">
          <Row icon={MapPin} label="Address">
            {hasAddress && (
              <LeadAddressLink address={lead.address} city={lead.city} region={lead.region} postalCode={lead.postal_code} />
            )}
          </Row>
          <Row icon={Hammer} label="Project">{projectLabel || null}</Row>
          <Row icon={Building2} label="Store">{storeLabel || null}</Row>
          <Row icon={MapPin} label="Area">{locationLabel || null}</Row>
          <Row icon={Sparkles} label="Source">{lead.source || null}</Row>
          <Row icon={UserCheck} label="Assigned Rep">{formatPersonName(lead.assigned_to_name) || lead.assigned_to_email || 'Unassigned'}</Row>
          <Row icon={Calendar} label="Lead Created">
            {createdLabel ? `${createdLabel}${creatorName ? ` · by ${creatorName}` : ''}` : null}
          </Row>
          <Row icon={Lock} label="Reference">
            {[lead.booking_id && `Booking ID No. ${lead.booking_id}`, lead.lead_number && `Lead #${lead.lead_number}`]
              .filter(Boolean)
              .join(' · ') || null}
          </Row>
        </div>
      </div>

      <LeadSchedulingCard
        lead={lead}
        onPreQualifyingChange={onPreQualifyingChange}
        onSiteVisitChange={onSiteVisitChange}
        onEditWindow={onEditWindow}
        onNotifyRep={onNotifyRep}
        notifying={notifyingRep}
        canNotify={canNotifyRep}
      />

      <LeadJobAccessInfo lead={lead} onSave={onSaveAccess} />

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
    </div>
  );
}