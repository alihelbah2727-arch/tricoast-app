import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Plus, Pencil, Trash2, Mail, Phone, UserCircle, ShieldCheck, FileText, ExternalLink, AlertTriangle, Send, Loader2, ClipboardList, Ban } from 'lucide-react';
import OnboardingChecklist from './OnboardingChecklist';
import { toast } from 'sonner';
import InstallerFormDialog from './InstallerFormDialog';
import CredentialFormDialog from './CredentialFormDialog';
import CredentialBadge from './CredentialBadge';
import BulkInstallersUploadDialog from './BulkInstallersUploadDialog';
import { format } from 'date-fns';

const TRADE_COLORS = {
  Plumbing:    'bg-blue-50 text-blue-700',
  Electrical:  'bg-amber-50 text-amber-700',
  HVAC:        'bg-purple-50 text-purple-700',
  General:     'bg-slate-50 text-slate-700',
  Tile:        'bg-teal-50 text-teal-700',
  Carpentry:   'bg-orange-50 text-orange-700',
  Multiple:    'bg-gray-50 text-gray-700',
};

function CredentialsList({ ownerId, ownerType, ownerName, vendorEmail }) {
  const queryClient = useQueryClient();
  const [credDialog, setCredDialog] = useState(null); // null | 'create' | credential obj
  const [sendingRenewal, setSendingRenewal] = useState(null);

  const handleRequestRenewal = async (cred) => {
    const email = vendorEmail;
    if (!email) { toast.error('No email address on file for this vendor.'); return; }
    setSendingRenewal(cred.id);
    const credLabel = cred.credential_type + (cred.credential_label ? ` — ${cred.credential_label}` : '');
    const expiryStr = cred.expiry_date ? new Date(cred.expiry_date).toLocaleDateString('en-CA', { dateStyle: 'long' }) : 'N/A';
    try {
      await base44.integrations.Core.SendEmail({
        to: email,
        subject: `Action Required: Please Renew Your ${credLabel}`,
        body: `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
            <h2 style="color:#1B2A4A;">Credential Renewal Required</h2>
            <p>Dear ${ownerName},</p>
            <p>This is a reminder that the following credential requires renewal:</p>
            <table style="width:100%;border-collapse:collapse;margin:16px 0;">
              <tr style="background:#f5f5f5;"><td style="padding:8px 12px;font-weight:600;">Credential</td><td style="padding:8px 12px;">${credLabel}</td></tr>
              <tr><td style="padding:8px 12px;font-weight:600;">Expiry Date</td><td style="padding:8px 12px;color:#dc2626;">${expiryStr}</td></tr>
              ${cred.issuing_authority ? `<tr style="background:#f5f5f5;"><td style="padding:8px 12px;font-weight:600;">Issuing Authority</td><td style="padding:8px 12px;">${cred.issuing_authority}</td></tr>` : ''}
            </table>
            <p>Please renew this credential as soon as possible and send us a copy of the updated document to remain in compliance.</p>
            <p>Thank you,<br/>Trico Astro Renovations Operations Team</p>
          </div>
        `,
      });
      toast.success(`Renewal request sent to ${email}`);
    } catch {
      toast.error('Failed to send renewal request.');
    } finally {
      setSendingRenewal(null);
    }
  };

  const { data: credentials = [] } = useQuery({
    queryKey: ['credentials', ownerId],
    queryFn: () => base44.entities.VendorCredential.filter({ owner_id: ownerId }),
    enabled: !!ownerId,
  });

  const createCred = useMutation({
    mutationFn: (data) => base44.entities.VendorCredential.create({ ...data, owner_id: ownerId, owner_type: ownerType, owner_name: ownerName }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['credentials', ownerId] }); toast.success('Credential added'); setCredDialog(null); },
  });

  const updateCred = useMutation({
    mutationFn: ({ id, data }) => base44.entities.VendorCredential.update(id, data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['credentials', ownerId] }); toast.success('Credential updated'); setCredDialog(null); },
  });

  const deleteCred = useMutation({
    mutationFn: (id) => base44.entities.VendorCredential.delete(id),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['credentials', ownerId] }); toast.success('Credential removed'); },
  });

  const isSaving = createCred.isPending || updateCred.isPending;

  const handleSave = (form) => {
    if (credDialog && credDialog !== 'create') updateCred.mutate({ id: credDialog.id, data: form });
    else createCred.mutate(form);
  };

  const expiredCount = credentials.filter(c => c.status === 'Expired').length;
  const expiringCount = credentials.filter(c => c.status === 'Expiring Soon').length;

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <h4 className="text-sm font-semibold text-foreground">Credentials & Documents</h4>
          {(expiredCount > 0 || expiringCount > 0) && (
            <span className="flex items-center gap-1 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
              <AlertTriangle className="w-3 h-3" />
              {expiredCount > 0 ? `${expiredCount} expired` : `${expiringCount} expiring`}
            </span>
          )}
        </div>
        <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => setCredDialog('create')}>
          <Plus className="w-3 h-3" /> Add
        </Button>
      </div>

      {credentials.length === 0 ? (
        <p className="text-sm text-muted-foreground italic">No credentials on file.</p>
      ) : (
        <div className="space-y-2">
          {credentials.map(c => (
            <div key={c.id} className="flex items-start justify-between gap-3 p-3 rounded-lg border bg-card">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-medium">{c.credential_type}{c.credential_label ? ` — ${c.credential_label}` : ''}</span>
                  <CredentialBadge status={c.status} />
                </div>
                {c.issuing_authority && <p className="text-xs text-muted-foreground mt-0.5">Issuer: {c.issuing_authority}{c.credential_number ? ` · #${c.credential_number}` : ''}</p>}
                {c.expiry_date && c.status !== 'No Expiry' && (
                  <p className="text-xs text-muted-foreground">Expires: {format(new Date(c.expiry_date), 'MMM d, yyyy')}</p>
                )}
                {c.document_url && (
                  <a href={c.document_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline mt-1">
                    <FileText className="w-3 h-3" /> View Document
                  </a>
                )}
              </div>
              <div className="flex gap-0.5 shrink-0 items-start">
                {(c.status === 'Expired' || c.status === 'Expiring Soon') && vendorEmail && (
                  <Button
                    variant="ghost" size="sm"
                    className="h-7 text-xs gap-1 text-amber-700 hover:text-amber-800 hover:bg-amber-50"
                    onClick={() => handleRequestRenewal(c)}
                    disabled={sendingRenewal === c.id}
                  >
                    {sendingRenewal === c.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                    Request
                  </Button>
                )}
                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setCredDialog(c)}><Pencil className="w-3 h-3" /></Button>
                <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => deleteCred.mutate(c.id)}><Trash2 className="w-3 h-3" /></Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <CredentialFormDialog
        open={!!credDialog}
        onClose={() => setCredDialog(null)}
        onSave={handleSave}
        credential={credDialog !== 'create' ? credDialog : null}
        ownerName={ownerName}
        isSaving={isSaving}
      />
    </div>
  );
}

function InstallerRow({ installer, onEdit, onDelete, vendorEmail }) {
  const [expanded, setExpanded] = useState(false);
  const tradeCls = TRADE_COLORS[installer.trade] || TRADE_COLORS.General;

  return (
    <div className="border rounded-lg overflow-hidden">
      <div className="flex items-center gap-3 p-3 cursor-pointer hover:bg-muted/30" onClick={() => setExpanded(e => !e)}>
        <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0">
          <UserCircle className="w-5 h-5 text-muted-foreground" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold">{installer.name}</p>
          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
            {installer.trade && <span className={`text-xs font-medium px-1.5 py-0.5 rounded ${tradeCls}`}>{installer.trade}</span>}
            {installer.is_restricted && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-300">
                <Ban className="w-3 h-3" /> Restricted
              </span>
            )}
            {installer.phone && <span className="text-xs text-muted-foreground">{installer.phone}</span>}
            {installer.email && <span className="text-xs text-muted-foreground">{installer.email}</span>}
          </div>
        </div>
        <div className="flex gap-0.5 shrink-0" onClick={e => e.stopPropagation()}>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onEdit(installer)}><Pencil className="w-3 h-3" /></Button>
          <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => onDelete(installer.id)}><Trash2 className="w-3 h-3" /></Button>
        </div>
      </div>
      {expanded && (
        <div className="px-4 pb-4 pt-1 border-t bg-muted/10">
          {installer.notes && <p className="text-xs text-muted-foreground mb-3">{installer.notes}</p>}
          <CredentialsList ownerId={installer.id} ownerType="installer" ownerName={installer.name} vendorEmail={installer.email || vendorEmail} />
        </div>
      )}
    </div>
  );
}

export default function VendorDetailPanel({ vendor, onEdit, onClose }) {
  const queryClient = useQueryClient();
  const [installerDialog, setInstallerDialog] = useState(null); // null | 'create' | installer obj
  const [showBulkInstallers, setShowBulkInstallers] = useState(false);

  const { data: installers = [] } = useQuery({
    queryKey: ['installers', vendor.id],
    queryFn: () => base44.entities.Installer.filter({ vendor_id: vendor.id }),
    enabled: !!vendor.id,
  });

  const createInstaller = useMutation({
    mutationFn: (data) => base44.entities.Installer.create({ ...data, vendor_id: vendor.id }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['installers', vendor.id] }); toast.success('Installer added'); setInstallerDialog(null); },
  });

  const updateInstaller = useMutation({
    mutationFn: ({ id, data }) => base44.entities.Installer.update(id, data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['installers', vendor.id] }); toast.success('Installer updated'); setInstallerDialog(null); },
  });

  const deleteInstaller = useMutation({
    mutationFn: (id) => base44.entities.Installer.delete(id),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['installers', vendor.id] }); toast.success('Installer removed'); },
  });

  const isSavingInstaller = createInstaller.isPending || updateInstaller.isPending;

  const handleSaveInstaller = (form) => {
    if (installerDialog && installerDialog !== 'create') updateInstaller.mutate({ id: installerDialog.id, data: form });
    else createInstaller.mutate(form);
  };

  const tradeCls = TRADE_COLORS[vendor.trade] || TRADE_COLORS.General;

  return (
    <div className="flex flex-col h-full">
      {/* Vendor header */}
      <div className="p-5 border-b bg-muted/20">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-bold">{vendor.name}</h2>
              {vendor.trade && <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${tradeCls}`}>{vendor.trade}</span>}
            </div>
            {vendor.region && <p className="text-sm text-muted-foreground">{vendor.region}</p>}
          </div>
          <Button variant="outline" size="sm" className="gap-1.5 shrink-0" onClick={() => onEdit(vendor)}>
            <Pencil className="w-3.5 h-3.5" /> Edit
          </Button>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3">
          {vendor.contact_person && <span className="text-sm text-muted-foreground flex items-center gap-1"><UserCircle className="w-3.5 h-3.5" />{vendor.contact_person}</span>}
          {vendor.email && <a href={`mailto:${vendor.email}`} className="text-sm text-muted-foreground flex items-center gap-1 hover:text-foreground"><Mail className="w-3.5 h-3.5" />{vendor.email}</a>}
          {vendor.phone && <span className="text-sm text-muted-foreground flex items-center gap-1"><Phone className="w-3.5 h-3.5" />{vendor.phone}</span>}
        </div>
        {vendor.notes && <p className="text-xs text-muted-foreground mt-2 pt-2 border-t">{vendor.notes}</p>}
      </div>

      <Tabs defaultValue={vendor.onboarding_status === 'Onboarding' ? 'onboarding' : 'installers'} className="flex-1 flex flex-col overflow-hidden">
        <TabsList className="mx-5 mt-4 mb-0 shrink-0">
          {vendor.onboarding_status === 'Onboarding' && (
            <TabsTrigger value="onboarding" className="gap-1.5 text-blue-700"><ClipboardList className="w-3.5 h-3.5" />Onboarding</TabsTrigger>
          )}
          <TabsTrigger value="installers" className="gap-1.5"><UserCircle className="w-3.5 h-3.5" />Installers ({installers.length})</TabsTrigger>
          <TabsTrigger value="credentials" className="gap-1.5"><ShieldCheck className="w-3.5 h-3.5" />Company Credentials</TabsTrigger>
        </TabsList>

        {vendor.onboarding_status === 'Onboarding' && (
          <TabsContent value="onboarding" className="flex-1 overflow-y-auto mt-0">
            <OnboardingChecklist vendor={vendor} />
          </TabsContent>
        )}

        <TabsContent value="installers" className="flex-1 overflow-y-auto p-5 mt-0">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold">Individual Installers</h3>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => setShowBulkInstallers(true)}>
                <Plus className="w-3 h-3" /> Bulk Upload
              </Button>
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => setInstallerDialog('create')}>
                <Plus className="w-3 h-3" /> Add Installer
              </Button>
            </div>
          </div>
          {installers.length === 0 ? (
            <div className="text-center py-8">
              <UserCircle className="w-10 h-10 text-muted-foreground/30 mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">No installers added yet.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {installers.map(inst => (
                <InstallerRow
                  key={inst.id}
                  installer={inst}
                  onEdit={(i) => setInstallerDialog(i)}
                  onDelete={(id) => deleteInstaller.mutate(id)}
                  vendorEmail={vendor.email}
                />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="credentials" className="flex-1 overflow-y-auto p-5 mt-0">
          <CredentialsList ownerId={vendor.id} ownerType="vendor" ownerName={vendor.name} vendorEmail={vendor.email} />
        </TabsContent>
      </Tabs>

      <InstallerFormDialog
        open={!!installerDialog}
        onClose={() => setInstallerDialog(null)}
        onSave={handleSaveInstaller}
        installer={installerDialog !== 'create' ? installerDialog : null}
        vendorName={vendor.name}
        isSaving={isSavingInstaller}
      />

      <BulkInstallersUploadDialog
        open={showBulkInstallers}
        onClose={() => setShowBulkInstallers(false)}
        vendorId={vendor.id}
        vendorName={vendor.name}
        onUploadComplete={() => {
          queryClient.invalidateQueries({ queryKey: ['installers', vendor.id] });
          queryClient.invalidateQueries({ queryKey: ['all-installers'] });
        }}
      />
    </div>
  );
}