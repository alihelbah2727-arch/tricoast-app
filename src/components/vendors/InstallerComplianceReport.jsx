import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle, XCircle, CheckCircle2, UserCircle, ChevronRight, FileX } from 'lucide-react';
import { format, differenceInDays } from 'date-fns';

// Required credential types every installer should have
const REQUIRED_INSTALLER_CREDENTIALS = [
  'WSIB/WCB',
  'Liability Insurance',
];

export default function InstallerComplianceReport({ vendors, onSelectVendor }) {
  const { data: allInstallers = [], isLoading: loadingInstallers } = useQuery({
    queryKey: ['all-installers'],
    queryFn: () => base44.entities.Installer.list('name', 1000),
  });

  const { data: allCredentials = [], isLoading: loadingCreds } = useQuery({
    queryKey: ['all-credentials-compliance'],
    queryFn: () => base44.entities.VendorCredential.list('-expiry_date', 2000),
  });

  const vendorMap = useMemo(() => {
    const m = {};
    vendors.forEach(v => { m[v.id] = v; });
    return m;
  }, [vendors]);

  // Map installer credentials
  const credsByInstaller = useMemo(() => {
    const m = {};
    allCredentials.filter(c => c.owner_type === 'installer').forEach(c => {
      if (!m[c.owner_id]) m[c.owner_id] = [];
      m[c.owner_id].push(c);
    });
    return m;
  }, [allCredentials]);

  // Build installer rows with issues
  const installerRows = useMemo(() => {
    return allInstallers
      .filter(i => i.is_active !== false)
      .map(installer => {
        const creds = credsByInstaller[installer.id] || [];
        const expiredCreds = creds.filter(c => c.status === 'Expired');
        const expiringCreds = creds.filter(c => c.status === 'Expiring Soon');
        const credTypes = creds.map(c => c.credential_type);
        const missingTypes = REQUIRED_INSTALLER_CREDENTIALS.filter(r => !credTypes.includes(r));
        const vendor = vendorMap[installer.vendor_id];

        const hasIssues = expiredCreds.length > 0 || expiringCreds.length > 0 || missingTypes.length > 0;
        return { installer, vendor, expiredCreds, expiringCreds, missingTypes, hasIssues };
      })
      .filter(r => r.hasIssues)
      .sort((a, b) => (b.expiredCreds.length + b.missingTypes.length) - (a.expiredCreds.length + a.missingTypes.length));
  }, [allInstallers, credsByInstaller, vendorMap]);

  const totalExpired = installerRows.reduce((s, r) => s + r.expiredCreds.length, 0);
  const totalExpiring = installerRows.reduce((s, r) => s + r.expiringCreds.length, 0);
  const totalMissing = installerRows.reduce((s, r) => s + r.missingTypes.length, 0);

  const isLoading = loadingInstallers || loadingCreds;

  if (isLoading) return (
    <div className="flex justify-center py-16">
      <div className="w-7 h-7 border-4 border-muted border-t-primary rounded-full animate-spin" />
    </div>
  );

  return (
    <div className="p-6 space-y-6 overflow-y-auto h-full">
      <div>
        <h2 className="text-base font-semibold">Installer Compliance Report</h2>
        <p className="text-sm text-muted-foreground mt-0.5">Installers with expiring credentials or missing required documents.</p>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-3 gap-4">
        <Card className="p-4 flex items-center gap-3">
          <div className="p-2 rounded-lg bg-red-50 shrink-0"><XCircle className="w-5 h-5 text-red-600" /></div>
          <div><p className="text-2xl font-bold">{totalExpired}</p><p className="text-xs text-muted-foreground">Expired Credentials</p></div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <div className="p-2 rounded-lg bg-amber-50 shrink-0"><AlertTriangle className="w-5 h-5 text-amber-600" /></div>
          <div><p className="text-2xl font-bold">{totalExpiring}</p><p className="text-xs text-muted-foreground">Expiring Soon</p></div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <div className="p-2 rounded-lg bg-slate-100 shrink-0"><FileX className="w-5 h-5 text-slate-600" /></div>
          <div><p className="text-2xl font-bold">{totalMissing}</p><p className="text-xs text-muted-foreground">Missing Documents</p></div>
        </Card>
      </div>

      {/* Installer List */}
      {installerRows.length === 0 ? (
        <Card className="p-12 text-center">
          <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto mb-3" />
          <p className="text-sm font-medium">All installers are fully compliant!</p>
          <p className="text-xs text-muted-foreground mt-1">No expiring credentials or missing documents found.</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {installerRows.map(({ installer, vendor, expiredCreds, expiringCreds, missingTypes }) => (
            <Card
              key={installer.id}
              className="p-4 cursor-pointer hover:shadow-sm transition-shadow"
              onClick={() => vendor && onSelectVendor(vendor)}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  {/* Header */}
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <UserCircle className="w-4 h-4 text-muted-foreground shrink-0" />
                    <span className="text-sm font-semibold">{installer.name}</span>
                    {installer.trade && (
                      <Badge variant="outline" className="text-xs">{installer.trade}</Badge>
                    )}
                    {vendor && (
                      <span className="text-xs text-muted-foreground">· {vendor.name}</span>
                    )}
                  </div>

                  {/* Issues */}
                  <div className="space-y-1.5 mt-2">
                    {expiredCreds.map(c => (
                      <div key={c.id} className="flex items-center gap-2 text-xs">
                        <XCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
                        <span className="font-medium text-red-700">{c.credential_type}</span>
                        <span className="text-red-500">
                          — Expired {c.expiry_date ? format(new Date(c.expiry_date), 'MMM d, yyyy') : ''}
                        </span>
                      </div>
                    ))}
                    {expiringCreds.map(c => {
                      const days = c.expiry_date ? differenceInDays(new Date(c.expiry_date), new Date()) : null;
                      return (
                        <div key={c.id} className="flex items-center gap-2 text-xs">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          <span className="font-medium text-amber-700">{c.credential_type}</span>
                          <span className="text-amber-600">
                            — Expires in {days} day{days !== 1 ? 's' : ''} ({c.expiry_date ? format(new Date(c.expiry_date), 'MMM d, yyyy') : ''})
                          </span>
                        </div>
                      );
                    })}
                    {missingTypes.map(type => (
                      <div key={type} className="flex items-center gap-2 text-xs">
                        <FileX className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span className="font-medium text-slate-700">{type}</span>
                        <span className="text-slate-500">— Document missing</span>
                      </div>
                    ))}
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0 mt-1" />
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}