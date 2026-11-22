import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { AlertTriangle, XCircle, CheckCircle2, ShieldCheck, ChevronRight } from 'lucide-react';
import { format, differenceInDays } from 'date-fns';
import CredentialBadge from './CredentialBadge';

export default function ComplianceOverview({ vendors, onSelectVendor }) {
  const { data: allCredentials = [], isLoading } = useQuery({
    queryKey: ['all-credentials-compliance'],
    queryFn: () => base44.entities.VendorCredential.list('-expiry_date', 2000),
  });

  const { data: allInstallers = [] } = useQuery({
    queryKey: ['all-installers'],
    queryFn: () => base44.entities.Installer.list('name', 1000),
  });

  const installerMap = useMemo(() => {
    const m = {};
    allInstallers.forEach(i => { m[i.id] = i; });
    return m;
  }, [allInstallers]);

  const vendorMap = useMemo(() => {
    const m = {};
    vendors.forEach(v => { m[v.id] = v; });
    return m;
  }, [vendors]);

  // Enrich credentials with vendor name and vendor id
  const enriched = useMemo(() => allCredentials.map(c => {
    let vendorId = null;
    let vendorName = null;
    if (c.owner_type === 'vendor') {
      vendorId = c.owner_id;
      vendorName = vendorMap[c.owner_id]?.name;
    } else {
      const inst = installerMap[c.owner_id];
      vendorId = inst?.vendor_id;
      vendorName = vendorMap[inst?.vendor_id]?.name;
    }
    return { ...c, vendorId, vendorName };
  }), [allCredentials, installerMap, vendorMap]);

  const expired = enriched.filter(c => c.status === 'Expired');
  const expiring = enriched.filter(c => c.status === 'Expiring Soon');
  const actionItems = [...expired, ...expiring];

  // Top vendors by alert count
  const vendorAlerts = useMemo(() => {
    const counts = {};
    actionItems.forEach(c => {
      if (!c.vendorId) return;
      if (!counts[c.vendorId]) counts[c.vendorId] = { vendor: vendorMap[c.vendorId], expired: 0, expiring: 0 };
      if (c.status === 'Expired') counts[c.vendorId].expired++;
      else counts[c.vendorId].expiring++;
    });
    return Object.values(counts).sort((a, b) => (b.expired + b.expiring) - (a.expired + a.expiring));
  }, [actionItems, vendorMap]);

  const totalActive = allCredentials.filter(c => c.status === 'Active' || c.status === 'No Expiry').length;

  if (isLoading) return <div className="flex justify-center py-16"><div className="w-7 h-7 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>;

  return (
    <div className="p-6 space-y-6 overflow-y-auto h-full">
      {/* KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card className="p-4 flex items-center gap-3">
          <div className="p-2 rounded-lg bg-red-50 shrink-0"><XCircle className="w-5 h-5 text-red-600" /></div>
          <div><p className="text-2xl font-bold">{expired.length}</p><p className="text-xs text-muted-foreground">Expired</p></div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <div className="p-2 rounded-lg bg-amber-50 shrink-0"><AlertTriangle className="w-5 h-5 text-amber-600" /></div>
          <div><p className="text-2xl font-bold">{expiring.length}</p><p className="text-xs text-muted-foreground">Expiring Soon</p></div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <div className="p-2 rounded-lg bg-emerald-50 shrink-0"><CheckCircle2 className="w-5 h-5 text-emerald-600" /></div>
          <div><p className="text-2xl font-bold">{totalActive}</p><p className="text-xs text-muted-foreground">Active / No Expiry</p></div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <div className="p-2 rounded-lg bg-slate-100 shrink-0"><ShieldCheck className="w-5 h-5 text-slate-600" /></div>
          <div><p className="text-2xl font-bold">{allCredentials.length}</p><p className="text-xs text-muted-foreground">Total Credentials</p></div>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Action Items */}
        <div>
          <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            Action Required ({actionItems.length})
          </h3>
          {actionItems.length === 0 ? (
            <Card className="p-8 text-center">
              <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-muted-foreground">All credentials are up to date!</p>
            </Card>
          ) : (
            <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
              {actionItems.map(c => {
                const daysLeft = c.expiry_date ? differenceInDays(new Date(c.expiry_date), new Date()) : null;
                return (
                  <Card
                    key={c.id}
                    className="p-3 cursor-pointer hover:shadow-sm transition-shadow"
                    onClick={() => c.vendorId && onSelectVendor(vendorMap[c.vendorId])}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold truncate">{c.owner_name}</span>
                          <CredentialBadge status={c.status} />
                        </div>
                        <p className="text-xs text-muted-foreground">{c.credential_type}{c.credential_label ? ` — ${c.credential_label}` : ''}</p>
                        {c.expiry_date && (
                          <p className={`text-xs font-medium mt-0.5 ${c.status === 'Expired' ? 'text-red-600' : 'text-amber-600'}`}>
                            {c.status === 'Expired'
                              ? `Expired ${format(new Date(c.expiry_date), 'MMM d, yyyy')}`
                              : `Expires in ${daysLeft} day${daysLeft !== 1 ? 's' : ''} · ${format(new Date(c.expiry_date), 'MMM d, yyyy')}`}
                          </p>
                        )}
                        {c.vendorName && c.owner_type === 'installer' && (
                          <p className="text-xs text-muted-foreground mt-0.5">Company: {c.vendorName}</p>
                        )}
                      </div>
                      <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>

        {/* Vendors with most alerts */}
        <div>
          <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
            <XCircle className="w-4 h-4 text-red-500" />
            Vendors Requiring Attention ({vendorAlerts.length})
          </h3>
          {vendorAlerts.length === 0 ? (
            <Card className="p-8 text-center">
              <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-muted-foreground">No vendor compliance issues.</p>
            </Card>
          ) : (
            <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
              {vendorAlerts.map(({ vendor, expired: exp, expiring: expir }) => (
                <Card
                  key={vendor?.id}
                  className="p-3 flex items-center justify-between gap-3 cursor-pointer hover:shadow-sm transition-shadow"
                  onClick={() => vendor && onSelectVendor(vendor)}
                >
                  <div>
                    <p className="text-sm font-semibold">{vendor?.name || 'Unknown'}</p>
                    <div className="flex items-center gap-2 mt-1">
                      {exp > 0 && <span className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">{exp} expired</span>}
                      {expir > 0 && <span className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">{expir} expiring soon</span>}
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}