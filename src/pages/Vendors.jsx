import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Building2, Plus, Search, UserCircle, AlertTriangle, ChevronRight, ShieldCheck, Users } from 'lucide-react';
import { toast } from 'sonner';
import VendorFormDialog from '@/components/vendors/VendorFormDialog';
import VendorDetailPanel from '@/components/vendors/VendorDetailPanel';
import ComplianceOverview from '@/components/vendors/ComplianceOverview';
import VendorOnboardingWizard from '@/components/vendors/VendorOnboardingWizard';
import InstallerComplianceReport from '@/components/vendors/InstallerComplianceReport';
import BulkInstallersUploadDialog from '@/components/vendors/BulkInstallersUploadDialog';
import { useAuth } from '@/lib/AuthContext';

const TRADE_COLORS = {
  Plumbing:    'bg-blue-50 text-blue-700 border-blue-200',
  Electrical:  'bg-amber-50 text-amber-700 border-amber-200',
  HVAC:        'bg-purple-50 text-purple-700 border-purple-200',
  General:     'bg-slate-50 text-slate-700 border-slate-200',
  Tile:        'bg-teal-50 text-teal-700 border-teal-200',
  Carpentry:   'bg-orange-50 text-orange-700 border-orange-200',
  Multiple:    'bg-gray-50 text-gray-700 border-gray-200',
};

export default function Vendors() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [selectedVendor, setSelectedVendor] = useState(null);
  const [vendorDialog, setVendorDialog] = useState(null); // null | 'create' | vendor obj
  const [view, setView] = useState('vendors'); // 'vendors' | 'compliance' | 'installers'
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showBulkInstallers, setShowBulkInstallers] = useState(false);

  const { data: vendors = [], isLoading } = useQuery({
    queryKey: ['vendors'],
    queryFn: () => base44.entities.Vendor.list('name', 500),
  });

  const { data: allInstallers = [] } = useQuery({
    queryKey: ['all-installers'],
    queryFn: () => base44.entities.Installer.list('name', 1000),
  });

  const { data: allCredentials = [] } = useQuery({
    queryKey: ['all-credentials'],
    queryFn: () => base44.entities.VendorCredential.list('-expiry_date', 2000),
  });

  const createVendor = useMutation({
    mutationFn: (data) => base44.entities.Vendor.create(data),
    onSuccess: (v) => { queryClient.invalidateQueries({ queryKey: ['vendors'] }); toast.success('Vendor added'); setVendorDialog(null); setSelectedVendor(v); },
  });

  const updateVendor = useMutation({
    mutationFn: ({ id, data }) => base44.entities.Vendor.update(id, data),
    onSuccess: (v, { id }) => { queryClient.invalidateQueries({ queryKey: ['vendors'] }); toast.success('Vendor updated'); setVendorDialog(null); if (selectedVendor?.id === id) setSelectedVendor(v); },
  });

  const deleteVendor = useMutation({
    mutationFn: (id) => base44.entities.Vendor.delete(id),
    onSuccess: (_, id) => { queryClient.invalidateQueries({ queryKey: ['vendors'] }); toast.success('Vendor deleted'); if (selectedVendor?.id === id) setSelectedVendor(null); },
  });

  const isSaving = createVendor.isPending || updateVendor.isPending;

  const handleSaveVendor = (form) => {
    if (vendorDialog && vendorDialog !== 'create') updateVendor.mutate({ id: vendorDialog.id, data: form });
    else createVendor.mutate(form);
  };

  const handleOnboardingComplete = async ({ vendor: vendorForm, requiredDocs, installer, sendWelcome }) => {
    // 1. Create the vendor
    const newVendor = await base44.entities.Vendor.create({ ...vendorForm, onboarding_status: 'Onboarding' });
    queryClient.invalidateQueries({ queryKey: ['vendors'] });

    // 2. Create placeholder credentials for required docs
    for (const docType of requiredDocs) {
      await base44.entities.VendorCredential.create({
        owner_id: newVendor.id,
        owner_type: 'vendor',
        owner_name: newVendor.name,
        credential_type: docType,
        status: 'Active',
      });
    }
    queryClient.invalidateQueries({ queryKey: ['credentials', newVendor.id] });

    // 3. Create installer if provided
    if (installer && installer.name) {
      await base44.entities.Installer.create({ ...installer, vendor_id: newVendor.id });
      queryClient.invalidateQueries({ queryKey: ['installers', newVendor.id] });
      queryClient.invalidateQueries({ queryKey: ['all-installers'] });
    }

    // 4. Send welcome email
    if (sendWelcome && newVendor.email) {
      try {
        await base44.integrations.Core.SendEmail({
          to: newVendor.email,
          subject: `Welcome to Our Vendor Network — ${newVendor.name}`,
          body: `
            <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
              <h2 style="color:#1B2A4A;">Welcome to Trico Astro Renovations!</h2>
              <p>Dear ${newVendor.contact_person || newVendor.name},</p>
              <p>We're pleased to welcome you as an approved vendor partner. To complete your onboarding, please submit the following documents:</p>
              <ul style="line-height:2;">${requiredDocs.map(d => `<li>${d}</li>`).join('')}</ul>
              <p>Please send copies to <a href="mailto:operations@tricoastrenovations.com">operations@tricoastrenovations.com</a>.</p>
              <p>Regards,<br/>Trico Astro Renovations Operations Team</p>
            </div>
          `,
        });
        await base44.entities.Vendor.update(newVendor.id, { welcome_email_sent: true });
      } catch { /* email failure is non-blocking */ }
    }

    setShowOnboarding(false);
    setSelectedVendor(newVendor);
    toast.success(`${newVendor.name} added and onboarding started!`);
  };

  const filtered = vendors.filter(v =>
    !search || v.name.toLowerCase().includes(search.toLowerCase()) ||
    (v.trade || '').toLowerCase().includes(search.toLowerCase()) ||
    (v.region || '').toLowerCase().includes(search.toLowerCase())
  );

  // Compute alert counts per vendor
  const alertsByVendor = {};
  allCredentials.forEach(c => {
    if (c.status === 'Expired' || c.status === 'Expiring Soon') {
      // Find which vendor this belongs to
      const vendorId = c.owner_type === 'vendor' ? c.owner_id :
        allInstallers.find(i => i.id === c.owner_id)?.vendor_id;
      if (vendorId) {
        if (!alertsByVendor[vendorId]) alertsByVendor[vendorId] = { expired: 0, expiring: 0 };
        if (c.status === 'Expired') alertsByVendor[vendorId].expired++;
        else alertsByVendor[vendorId].expiring++;
      }
    }
  });

  // Summary stats
  const totalExpired = allCredentials.filter(c => c.status === 'Expired').length;
  const totalExpiring = allCredentials.filter(c => c.status === 'Expiring Soon').length;

  return (
    <div className="flex h-[calc(100vh-80px)] overflow-hidden gap-0">
      {/* Left: Vendor list */}
      <div className="w-80 shrink-0 flex flex-col border-r bg-background overflow-hidden">
        <div className="p-4 border-b">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Building2 className="w-5 h-5 text-primary" />
              <h1 className="text-lg font-bold">Subcontractors</h1>
            </div>
            <Button size="sm" className="gap-1.5 h-8 text-xs" onClick={() => setShowOnboarding(true)}>
              <Plus className="w-3.5 h-3.5" /> Add
            </Button>
          </div>
          <div className="flex gap-1 mb-3">
            <button
              onClick={() => setView('vendors')}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 text-xs font-medium py-1.5 rounded-md transition-colors ${view === 'vendors' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:text-foreground'}`}
            >
              <Building2 className="w-3 h-3" />
              <span className="leading-tight">Subcontractors</span>
            </button>
            <button
              onClick={() => setView('compliance')}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 text-xs font-medium py-1.5 rounded-md transition-colors relative ${view === 'compliance' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:text-foreground'}`}
            >
              <ShieldCheck className="w-3 h-3" />
              <span className="leading-tight">Compliance</span>
              {(totalExpired > 0 || totalExpiring > 0) && <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-red-500" />}
            </button>
            <button
              onClick={() => setView('installers')}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 text-xs font-medium py-1.5 rounded-md transition-colors relative ${view === 'installers' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:text-foreground'}`}
            >
              <div className="flex items-center gap-0.5">
                <Users className="w-3 h-3" />
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-4 w-4 hover:bg-primary/20"
                  onClick={(e) => { e.stopPropagation(); setShowBulkInstallers(true); }}
                >
                  <Plus className="w-2.5 h-2.5" />
                </Button>
              </div>
              <span className="leading-tight">Installers</span>
            </button>
          </div>

          {(totalExpired > 0 || totalExpiring > 0) && (
            <div className="flex items-center gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium mb-3">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              {totalExpired > 0 && <span>{totalExpired} expired</span>}
              {totalExpired > 0 && totalExpiring > 0 && <span>·</span>}
              {totalExpiring > 0 && <span>{totalExpiring} expiring soon</span>}
            </div>
          )}

          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search subcontractors..." className="pl-8 h-8 text-sm" />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto" style={{ display: view === 'compliance' ? 'none' : undefined }}>
          {isLoading ? (
            <div className="flex justify-center py-12"><div className="w-7 h-7 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-12">
              <Building2 className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">{search ? 'No results' : 'No subcontractors yet'}</p>
            </div>
          ) : (
            filtered.map(v => {
              const alerts = alertsByVendor[v.id];
              const installerCount = allInstallers.filter(i => i.vendor_id === v.id).length;
              const isSelected = selectedVendor?.id === v.id;
              const tradeCls = TRADE_COLORS[v.trade] || TRADE_COLORS.General;

              return (
                <div
                  key={v.id}
                  onClick={() => setSelectedVendor(v)}
                  className={`flex items-center gap-3 px-4 py-3 cursor-pointer border-b hover:bg-muted/30 transition-colors ${isSelected ? 'bg-primary/5 border-l-2 border-l-primary' : ''}`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold truncate">{v.name}</p>
                      {v.onboarding_status === 'Onboarding' && (
                        <span className="text-xs font-medium px-1.5 py-0 rounded-full bg-blue-50 text-blue-700 border border-blue-200">Onboarding</span>
                      )}
                      {alerts && (alerts.expired > 0 || alerts.expiring > 0) && (
                        <AlertTriangle className={`w-3.5 h-3.5 shrink-0 ${alerts.expired > 0 ? 'text-red-500' : 'text-amber-500'}`} />
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      {v.trade && <span className={`text-xs font-medium px-1.5 py-0 rounded border ${tradeCls}`}>{v.trade}</span>}
                      <span className="text-xs text-muted-foreground flex items-center gap-1"><UserCircle className="w-3 h-3" />{installerCount}</span>
                      {v.region && <span className="text-xs text-muted-foreground">{v.region}</span>}
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right: detail panel or compliance overview */}
      <div className="flex-1 overflow-hidden bg-background">
        {view === 'compliance' ? (
          <ComplianceOverview
            vendors={vendors}
            onSelectVendor={(v) => { setSelectedVendor(v); setView('vendors'); }}
          />
        ) : view === 'installers' ? (
          <InstallerComplianceReport
            vendors={vendors}
            onSelectVendor={(v) => { setSelectedVendor(v); setView('vendors'); }}
            onBulkUpload={() => setShowBulkInstallers(true)}
          />
        ) : selectedVendor ? (
          <VendorDetailPanel
            vendor={vendors.find(v => v.id === selectedVendor.id) || selectedVendor}
            onEdit={(v) => setVendorDialog(v)}
            onClose={() => setSelectedVendor(null)}
          />
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
            <Building2 className="w-16 h-16 opacity-20 mb-4" />
            <p className="text-sm font-medium">Select a vendor to view details</p>
            <p className="text-xs mt-1">Manage installers, credentials, and compliance documents</p>
          </div>
        )}
      </div>

      <VendorFormDialog
        open={!!vendorDialog}
        onClose={() => setVendorDialog(null)}
        onSave={handleSaveVendor}
        vendor={vendorDialog !== 'create' ? vendorDialog : null}
        isSaving={isSaving}
      />

      <VendorOnboardingWizard
        open={showOnboarding}
        onClose={() => setShowOnboarding(false)}
        onComplete={handleOnboardingComplete}
      />

      <BulkInstallersUploadDialog
        open={showBulkInstallers}
        onClose={() => setShowBulkInstallers(false)}
      />
    </div>
  );
}