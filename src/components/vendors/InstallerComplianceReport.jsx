import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AlertTriangle, XCircle, CheckCircle2, UserCircle, ChevronRight, FileX, Ban, ShieldCheck, Search, ShieldAlert, Plus, Upload } from 'lucide-react';
import { format, differenceInDays } from 'date-fns';
import { toast } from 'sonner';

// Required credential types every installer should have
const REQUIRED_INSTALLER_CREDENTIALS = ['WSIB/WCB', 'Liability Insurance'];

const TRADE_COLORS = {
  Plumbing:   'bg-blue-50 text-blue-700 border-blue-200',
  Electrical: 'bg-amber-50 text-amber-700 border-amber-200',
  HVAC:       'bg-purple-50 text-purple-700 border-purple-200',
  General:    'bg-slate-50 text-slate-700 border-slate-200',
  Tile:       'bg-teal-50 text-teal-700 border-teal-200',
  Carpentry:  'bg-orange-50 text-orange-700 border-orange-200',
};

export default function InstallerComplianceReport({ vendors, onSelectVendor, onBulkUpload }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('non-compliant'); // 'non-compliant' | 'restricted' | 'all'

  const { data: allInstallers = [], isLoading: loadingInstallers } = useQuery({
    queryKey: ['all-installers'],
    queryFn: () => base44.entities.Installer.list('name', 1000),
  });

  const { data: allCredentials = [], isLoading: loadingCreds } = useQuery({
    queryKey: ['all-credentials-compliance'],
    queryFn: () => base44.entities.VendorCredential.list('-expiry_date', 2000),
  });

  const restrictMutation = useMutation({
    mutationFn: ({ id, is_restricted, restriction_reason }) =>
      base44.entities.Installer.update(id, { is_restricted, restriction_reason: restriction_reason || '' }),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ['all-installers'] });
      queryClient.invalidateQueries({ queryKey: ['installers'] });
      toast.success(vars.is_restricted ? 'Installer restricted from new jobs' : 'Installer restriction lifted');
    },
  });

  const vendorMap = useMemo(() => {
    const m = {};
    vendors.forEach(v => { m[v.id] = v; });
    return m;
  }, [vendors]);

  const credsByInstaller = useMemo(() => {
    const m = {};
    allCredentials.filter(c => c.owner_type === 'installer').forEach(c => {
      if (!m[c.owner_id]) m[c.owner_id] = [];
      m[c.owner_id].push(c);
    });
    return m;
  }, [allCredentials]);

  const allRows = useMemo(() => {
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
      .sort((a, b) => {
        // Restricted first, then by severity
        if (a.installer.is_restricted !== b.installer.is_restricted) return a.installer.is_restricted ? -1 : 1;
        return (b.expiredCreds.length + b.missingTypes.length) - (a.expiredCreds.length + a.missingTypes.length);
      });
  }, [allInstallers, credsByInstaller, vendorMap]);

  const nonCompliantRows = allRows.filter(r => r.hasIssues);
  const restrictedRows = allRows.filter(r => r.installer.is_restricted);

  const displayRows = useMemo(() => {
    let rows = filter === 'non-compliant' ? nonCompliantRows
             : filter === 'restricted' ? restrictedRows
             : allRows;
    if (search.trim()) {
      const q = search.toLowerCase();
      rows = rows.filter(r =>
        r.installer.name.toLowerCase().includes(q) ||
        (r.vendor?.name || '').toLowerCase().includes(q) ||
        (r.installer.trade || '').toLowerCase().includes(q)
      );
    }
    return rows;
  }, [filter, nonCompliantRows, restrictedRows, allRows, search]);

  const totalExpired = nonCompliantRows.reduce((s, r) => s + r.expiredCreds.length, 0);
  const totalExpiring = nonCompliantRows.reduce((s, r) => s + r.expiringCreds.length, 0);
  const totalMissing = nonCompliantRows.reduce((s, r) => s + r.missingTypes.length, 0);

  const isLoading = loadingInstallers || loadingCreds;

  if (isLoading) return (
    <div className="flex justify-center py-16">
      <div className="w-7 h-7 border-4 border-muted border-t-primary rounded-full animate-spin" />
    </div>
  );

  return (
    <div className="p-6 space-y-5 overflow-y-auto h-full">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-primary" />
            Installer Compliance Dashboard
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5">Review non-compliant installers and restrict them from new jobs.</p>
        </div>
        <Button onClick={onBulkUpload} variant="outline" size="sm" className="gap-2 shrink-0">
          <Upload className="w-4 h-4" /> Bulk Upload
        </Button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="p-4 flex items-center gap-3">
          <div className="p-2 rounded-lg bg-red-50 shrink-0"><XCircle className="w-5 h-5 text-red-600" /></div>
          <div><p className="text-2xl font-bold">{totalExpired}</p><p className="text-xs text-muted-foreground">Expired</p></div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <div className="p-2 rounded-lg bg-amber-50 shrink-0"><AlertTriangle className="w-5 h-5 text-amber-600" /></div>
          <div><p className="text-2xl font-bold">{totalExpiring}</p><p className="text-xs text-muted-foreground">Expiring Soon</p></div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <div className="p-2 rounded-lg bg-slate-100 shrink-0"><FileX className="w-5 h-5 text-slate-600" /></div>
          <div><p className="text-2xl font-bold">{totalMissing}</p><p className="text-xs text-muted-foreground">Missing Docs</p></div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <div className="p-2 rounded-lg bg-red-100 shrink-0"><Ban className="w-5 h-5 text-red-700" /></div>
          <div><p className="text-2xl font-bold">{restrictedRows.length}</p><p className="text-xs text-muted-foreground">Restricted</p></div>
        </Card>
      </div>

      {/* Filters + Search + Bulk Upload */}
      <div className="flex flex-col sm:flex-row gap-2 items-start sm:items-center">
        <div className="flex gap-1 flex-wrap">
          {[
            { key: 'non-compliant', label: `Non-Compliant (${nonCompliantRows.length})` },
            { key: 'restricted', label: `Restricted (${restrictedRows.length})` },
            { key: 'all', label: `All Installers (${allRows.length})` },
          ].map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`text-xs font-medium px-3 py-1.5 rounded-md transition-colors ${filter === key ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:text-foreground'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <Button variant="outline" size="sm" onClick={onBulkUpload} className="gap-1 shrink-0">
          <Plus className="w-3.5 h-3.5" /> Bulk Upload
        </Button>
        <div className="relative sm:ml-auto w-full sm:w-56">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search installers..." className="pl-8 h-8 text-sm" />
        </div>
      </div>

      {/* Installer List */}
      {displayRows.length === 0 ? (
        <Card className="p-12 text-center">
          <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto mb-3" />
          <p className="text-sm font-medium">
            {filter === 'non-compliant' ? 'All installers are fully compliant!' :
             filter === 'restricted' ? 'No installers are currently restricted.' :
             'No installers found.'}
          </p>
        </Card>
      ) : (
        <div className="space-y-2">
          {displayRows.map(({ installer, vendor, expiredCreds, expiringCreds, missingTypes }) => {
            const isRestricted = !!installer.is_restricted;
            const tradeCls = TRADE_COLORS[installer.trade] || TRADE_COLORS.General;
            return (
              <Card
                key={installer.id}
                className={`p-4 transition-shadow ${isRestricted ? 'border-red-300 bg-red-50/40' : 'hover:shadow-sm'}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    {/* Header */}
                    <div className="flex items-center gap-2 flex-wrap mb-1.5">
                      <UserCircle className="w-4 h-4 text-muted-foreground shrink-0" />
                      <span className="text-sm font-semibold">{installer.name}</span>
                      {installer.trade && (
                        <span className={`text-xs font-medium px-1.5 py-0 rounded border ${tradeCls}`}>{installer.trade}</span>
                      )}
                      {vendor && (
                        <span
                          className="text-xs text-muted-foreground hover:text-primary cursor-pointer underline-offset-2 hover:underline"
                          onClick={() => onSelectVendor(vendor)}
                        >
                          {vendor.name}
                        </span>
                      )}
                      {isRestricted && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-300">
                          <Ban className="w-3 h-3" /> Restricted
                        </span>
                      )}
                    </div>

                    {/* Issues */}
                    {(expiredCreds.length > 0 || expiringCreds.length > 0 || missingTypes.length > 0) && (
                      <div className="space-y-1 mt-1.5">
                        {expiredCreds.map(c => (
                          <div key={c.id} className="flex items-center gap-2 text-xs">
                            <XCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
                            <span className="font-medium text-red-700">{c.credential_type}</span>
                            <span className="text-red-500">— Expired {c.expiry_date ? format(new Date(c.expiry_date), 'MMM d, yyyy') : ''}</span>
                          </div>
                        ))}
                        {expiringCreds.map(c => {
                          const days = c.expiry_date ? differenceInDays(new Date(c.expiry_date), new Date()) : null;
                          return (
                            <div key={c.id} className="flex items-center gap-2 text-xs">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                              <span className="font-medium text-amber-700">{c.credential_type}</span>
                              <span className="text-amber-600">— Expires in {days} day{days !== 1 ? 's' : ''} ({c.expiry_date ? format(new Date(c.expiry_date), 'MMM d, yyyy') : ''})</span>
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
                    )}

                    {isRestricted && installer.restriction_reason && (
                      <p className="text-xs text-red-600 mt-1.5 italic">Reason: {installer.restriction_reason}</p>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex flex-col gap-1.5 shrink-0">
                    {isRestricted ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs gap-1 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                        disabled={restrictMutation.isPending}
                        onClick={() => restrictMutation.mutate({ id: installer.id, is_restricted: false, restriction_reason: '' })}
                      >
                        <ShieldCheck className="w-3 h-3" /> Lift Restriction
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs gap-1 border-red-300 text-red-700 hover:bg-red-50"
                        disabled={restrictMutation.isPending}
                        onClick={() => restrictMutation.mutate({
                          id: installer.id,
                          is_restricted: true,
                          restriction_reason: [
                            ...expiredCreds.map(c => `${c.credential_type} expired`),
                            ...missingTypes.map(t => `${t} missing`),
                          ].join(', ') || 'Non-compliant',
                        })}
                      >
                        <Ban className="w-3 h-3" /> Restrict
                      </Button>
                    )}
                    {vendor && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs gap-1"
                        onClick={() => onSelectVendor(vendor)}
                      >
                        <ChevronRight className="w-3 h-3" /> View
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}