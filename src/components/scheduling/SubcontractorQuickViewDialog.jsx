import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Mail, Phone, MapPin, UserCircle, ShieldCheck, CalendarClock, Users, AlertTriangle, FileText, ExternalLink, BadgeCheck } from 'lucide-react';
import { format } from 'date-fns';

const TRADE_COLORS = {
  Plumbing: 'bg-blue-50 text-blue-700',
  Electrical: 'bg-amber-50 text-amber-700',
  HVAC: 'bg-purple-50 text-purple-700',
  General: 'bg-slate-50 text-slate-700',
  Tile: 'bg-teal-50 text-teal-700',
  Carpentry: 'bg-orange-50 text-orange-700',
  Multiple: 'bg-gray-50 text-gray-700',
};

function expiryState(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr + 'T00:00:00');
  const daysLeft = Math.ceil((d - new Date()) / 86400000);
  return { d, daysLeft, expired: daysLeft < 0, soon: daysLeft >= 0 && daysLeft <= 30 };
}

function ComplianceRow({ label, dateStr, docUrl, docName }) {
  const st = expiryState(dateStr);
  if (!st && !docUrl) return null;
  return (
    <div className="flex items-start justify-between gap-2 py-1.5 border-b last:border-0">
      <div className="flex items-center gap-1.5 min-w-0">
        <ShieldCheck className={`w-3.5 h-3.5 shrink-0 ${st?.expired ? 'text-red-500' : st?.soon ? 'text-amber-500' : 'text-muted-foreground'}`} />
        <span className="text-xs text-muted-foreground">{label}</span>
      </div>
      <div className="text-right">
        {st ? (
          <span className={`text-xs font-medium ${st.expired ? 'text-red-600' : st.soon ? 'text-amber-600' : 'text-foreground'}`}>
            {format(st.d, 'MMM d, yyyy')}
            {st.expired && ' · Expired'}
            {st.soon && !st.expired && ` · ${st.daysLeft}d`}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground italic">No expiry</span>
        )}
        {docUrl && (
          <a href={docUrl} target="_blank" rel="noopener noreferrer" className="ml-2 text-xs text-primary hover:underline inline-flex items-center gap-0.5">
            <ExternalLink className="w-3 h-3" /> Doc
          </a>
        )}
      </div>
    </div>
  );
}

export default function SubcontractorQuickViewDialog({ subcontractor, open, onClose }) {
  const subId = subcontractor?.id;

  const { data: entityInstallers = [] } = useQuery({
    queryKey: ['installers', subId],
    queryFn: () => base44.entities.Installer.filter({ vendor_id: subId }),
    enabled: !!subId && open,
  });

  if (!subcontractor) return null;

  const contacts = (subcontractor.contacts || []).filter(c => c && (c.name || c.email || c.phone));
  const hasLegacy = subcontractor.contact_person || subcontractor.email || subcontractor.phone;
  const embeddedInstallers = subcontractor.installers || [];
  const entityNames = new Set(entityInstallers.map(i => i.name?.toLowerCase()));
  const embeddedOnly = embeddedInstallers.filter(i => !entityNames.has(i.name?.toLowerCase()));
  const installers = [...entityInstallers, ...embeddedOnly];

  const tradeCls = TRADE_COLORS[subcontractor.trade] || TRADE_COLORS.General;

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <div className="flex items-center gap-2 flex-wrap pr-6">
            <DialogTitle className="text-lg">{subcontractor.name}</DialogTitle>
            {subcontractor.trade && <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${tradeCls}`}>{subcontractor.trade}</span>}
            {subcontractor.compliance_status && (
              <Badge className={`text-xs border ${
                subcontractor.compliance_status === 'Active' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                subcontractor.compliance_status === 'Expired' ? 'bg-red-50 text-red-700 border-red-200' :
                'bg-amber-50 text-amber-700 border-amber-200'
              }`}>{subcontractor.compliance_status}</Badge>
            )}
            {subcontractor.onboarding_status === 'Onboarding' && (
              <Badge className="bg-blue-50 text-blue-700 border-blue-200 text-xs">Onboarding</Badge>
            )}
          </div>
          <DialogDescription className="sr-only">Subcontractor details</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 -mt-1">
          {/* Region / address */}
          {(subcontractor.region || subcontractor.address) && (
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {subcontractor.region && <span className="text-xs text-muted-foreground">{subcontractor.region}</span>}
              {subcontractor.address && <span className="text-xs text-muted-foreground flex items-center gap-1"><MapPin className="w-3 h-3" />{subcontractor.address}</span>}
            </div>
          )}

          {/* Contacts */}
          {(contacts.length > 0 || hasLegacy) && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground mb-1.5 flex items-center gap-1"><UserCircle className="w-3.5 h-3.5" />Contacts</p>
              {contacts.length > 0 ? (
                <div className="space-y-1.5">
                  {contacts.map((c, idx) => (
                    <div key={idx} className="flex flex-wrap gap-x-4 gap-y-1 items-center">
                      {c.name && <span className="text-xs text-foreground font-medium">{c.name}</span>}
                      {c.email && <a href={`mailto:${c.email}`} className="text-xs text-muted-foreground flex items-center gap-1 hover:text-foreground"><Mail className="w-3 h-3" />{c.email}</a>}
                      {c.phone && <span className="text-xs text-muted-foreground flex items-center gap-1"><Phone className="w-3 h-3" />{c.phone}</span>}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {subcontractor.contact_person && <span className="text-xs text-foreground font-medium">{subcontractor.contact_person}</span>}
                  {subcontractor.email && <a href={`mailto:${subcontractor.email}`} className="text-xs text-muted-foreground flex items-center gap-1 hover:text-foreground"><Mail className="w-3 h-3" />{subcontractor.email}</a>}
                  {subcontractor.phone && <span className="text-xs text-muted-foreground flex items-center gap-1"><Phone className="w-3 h-3" />{subcontractor.phone}</span>}
                </div>
              )}
            </div>
          )}

          {/* Primary installer quick view */}
          {(subcontractor.installer_name || subcontractor.installer_email || subcontractor.installer_phone) && (
            <div className="pt-3 border-t">
              <p className="text-xs font-semibold text-muted-foreground mb-1.5 flex items-center gap-1"><UserCircle className="w-3.5 h-3.5" />Primary Installer</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {subcontractor.installer_name && <span className="text-xs text-foreground font-semibold">{subcontractor.installer_name}</span>}
                {subcontractor.installer_trade && <span className={`text-xs px-1.5 py-0 rounded ${TRADE_COLORS[subcontractor.installer_trade] || TRADE_COLORS.General}`}>{subcontractor.installer_trade}</span>}
                {subcontractor.installer_email && <a href={`mailto:${subcontractor.installer_email}`} className="text-xs text-muted-foreground flex items-center gap-1 hover:text-foreground"><Mail className="w-3 h-3" />{subcontractor.installer_email}</a>}
                {subcontractor.installer_phone && <span className="text-xs text-muted-foreground flex items-center gap-1"><Phone className="w-3 h-3" />{subcontractor.installer_phone}</span>}
              </div>
            </div>
          )}

          {/* Compliance */}
          {(subcontractor.liability_insurance_expiry || subcontractor.wsib_expiry || subcontractor.license_number || subcontractor.hst_number) && (
            <div className="pt-3 border-t">
              <p className="text-xs font-semibold text-muted-foreground mb-1 flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5" />Compliance</p>
              <div className="space-y-0">
                <ComplianceRow label="Liability Insurance" dateStr={subcontractor.liability_insurance_expiry} docUrl={subcontractor.liability_insurance_document_url} />
                <ComplianceRow label="WSIB" dateStr={subcontractor.wsib_expiry} docUrl={subcontractor.wsib_document_url} />
                {subcontractor.license_number && (
                  <div className="flex items-center justify-between gap-2 py-1.5 border-b last:border-0">
                    <span className="text-xs text-muted-foreground flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5" />License</span>
                    <span className="text-xs font-medium">{subcontractor.license_number}</span>
                  </div>
                )}
                {subcontractor.hst_number && (
                  <div className="flex items-center justify-between gap-2 py-1.5 border-b last:border-0">
                    <span className="text-xs text-muted-foreground flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5" />HST #</span>
                    <span className="text-xs font-medium">{subcontractor.hst_number}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Installers / Technicians */}
          <div className="pt-3 border-t">
            <p className="text-xs font-semibold text-muted-foreground mb-2 flex items-center gap-1">
              <Users className="w-3.5 h-3.5" />Installers / Technicians ({installers.length})
            </p>
            {installers.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">No installers on file.</p>
            ) : (
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {installers.map((inst, idx) => {
                  const restricted = inst.is_restricted;
                  const badgeSt = expiryState(inst.home_depot_badge_expiry || inst.home_depot_badges?.[0]?.expiry_date);
                  return (
                    <div key={inst.id || idx} className={`flex items-start gap-2 p-2 rounded-lg border ${restricted ? 'bg-red-50 border-red-200' : 'bg-card border-border'}`}>
                      <UserCircle className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-semibold">{inst.name}</span>
                          {inst.trade && <span className={`text-xs px-1.5 py-0 rounded ${TRADE_COLORS[inst.trade] || TRADE_COLORS.General}`}>{inst.trade}</span>}
                          {inst.capacity > 0 && (
                            <span className="text-xs text-muted-foreground flex items-center gap-0.5">
                              <Users className="w-3 h-3" />
                              {inst.current_job_count || 0}/{inst.capacity}
                            </span>
                          )}
                          {restricted && (
                            <span className="text-xs text-red-700 flex items-center gap-0.5 font-medium">
                              <AlertTriangle className="w-3 h-3" /> Restricted
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
                          {inst.email && <a href={`mailto:${inst.email}`} className="text-xs text-muted-foreground flex items-center gap-1 hover:text-foreground"><Mail className="w-3 h-3" />{inst.email}</a>}
                          {inst.phone && <span className="text-xs text-muted-foreground flex items-center gap-1"><Phone className="w-3 h-3" />{inst.phone}</span>}
                          {badgeSt && (
                            <span className={`text-xs flex items-center gap-0.5 ${badgeSt.expired ? 'text-red-600' : badgeSt.soon ? 'text-amber-600' : 'text-muted-foreground'}`}>
                              <BadgeCheck className="w-3 h-3" />HD badge {format(badgeSt.d, 'MMM d, yyyy')}{badgeSt.expired && ' · Exp'}{badgeSt.soon && !badgeSt.expired && ` · ${badgeSt.daysLeft}d`}
                            </span>
                          )}
                        </div>
                        {inst.restriction_reason && <p className="text-xs text-red-600 italic mt-0.5">{inst.restriction_reason}</p>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Notes */}
          {subcontractor.notes && (
            <div className="pt-3 border-t">
              <p className="text-xs font-semibold text-muted-foreground mb-1 flex items-center gap-1"><FileText className="w-3.5 h-3.5" />Notes</p>
              <p className="text-xs text-foreground whitespace-pre-wrap">{subcontractor.notes}</p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}