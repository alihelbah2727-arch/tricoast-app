import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Search, AlertTriangle, CheckCircle, Clock } from 'lucide-react';
import { format, differenceInDays } from 'date-fns';
import { collectAllPages } from '@/lib/kpiPaging';

export default function HRCompliancePanel({ regionFilter = 'All Regions' }) {
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  // Every credential is listed and counted, and the owner lookups have to cover
  // all of them, so each collection is walked page by page to the end.
  const { data: credentials = [], isLoading } = useQuery({
    queryKey: ['vendorCredentials', regionFilter],
    queryFn: () => collectAllPages((cursor, pageSize) => base44.entities.VendorCredential.list({
      limit: pageSize,
      ...(cursor ? { cursor } : {}),
    })).then((result) => result.items),
  });

  const { data: installers = [] } = useQuery({
    queryKey: ['installers'],
    queryFn: () => collectAllPages((cursor, pageSize) => base44.entities.Installer.list({
      limit: pageSize,
      ...(cursor ? { cursor } : {}),
    })).then((result) => result.items),
  });

  const { data: vendors = [] } = useQuery({
    queryKey: ['vendors'],
    queryFn: () => collectAllPages((cursor, pageSize) => base44.entities.Vendor.list({
      limit: pageSize,
      ...(cursor ? { cursor } : {}),
    })).then((result) => result.items),
  });

  // Credentials can belong to a subcontractor company, not just a vendor or an
  // installer — resolving those owners is what lets a deactivated subcontractor
  // drop out of the active compliance list here too.
  const { data: subcontractors = [] } = useQuery({
    queryKey: ['subcontractors'],
    queryFn: () => base44.entities.Subcontractor.list('name', 500),
  });

  // Filter vendors/installers by region if needed
  const installerIds = new Set(installers.filter(i => regionFilter === 'All Regions' || !regionFilter || i.region === regionFilter).map(i => i.id));
  const vendorIds = new Set(vendors.filter(v => regionFilter === 'All Regions' || !regionFilter || v.region === regionFilter).map(v => v.id));
  
  const ownerMap = Object.fromEntries([
    ...installers.map(i => [i.id, { name: i.name, type: 'Installer', isActive: i.is_active !== false }]),
    ...vendors.map(v => [v.id, { name: v.name, type: 'Vendor', isActive: v.is_active !== false }]),
    ...subcontractors.map(s => [s.id, { name: s.name, type: 'Subcontractor', isActive: s.is_active !== false }]),
  ]);

  const today = new Date();

  const getStatus = (cred) => {
    if (!cred.expiry_date) return 'no-expiry';
    const exp = new Date(cred.expiry_date);
    const daysLeft = differenceInDays(exp, today);
    if (daysLeft < 0) return 'expired';
    if (daysLeft <= 30) return 'expiring';
    return 'valid';
  };

  const STATUS_CONFIG = {
    'expired': { label: 'Expired', icon: AlertTriangle, color: 'text-red-600', bg: 'bg-red-50', border: 'border-red-200' },
    'expiring': { label: 'Expiring Soon', icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200' },
    'valid': { label: 'Valid', icon: CheckCircle, color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200' },
    'no-expiry': { label: 'No Expiry', icon: CheckCircle, color: 'text-slate-500', bg: 'bg-slate-50', border: 'border-slate-200' },
  };

  const enriched = credentials.map(c => ({
    ...c,
    ownerInfo: ownerMap[c.owner_id],
    status: getStatus(c),
  }));

  const filtered = enriched.filter(c => {
    // Skip credentials whose owner (vendor/installer) has been disabled
    if (c.ownerInfo && c.ownerInfo.isActive === false) return false;
    const ownerName = c.ownerInfo?.name || '';
    const matchSearch = !search || ownerName.toLowerCase().includes(search.toLowerCase()) || c.credential_type?.toLowerCase().includes(search.toLowerCase());
    const matchStatus = !filterStatus || c.status === filterStatus;
    const matchRegion = regionFilter === 'All Regions' || !regionFilter || 
      (c.owner_type === 'installer' ? installerIds.has(c.owner_id) : vendorIds.has(c.owner_id));
    return matchSearch && matchStatus && matchRegion;
  });

  // Sort: expired first, then expiring, then valid
  const ORDER = { expired: 0, expiring: 1, valid: 2, 'no-expiry': 3 };
  filtered.sort((a, b) => ORDER[a.status] - ORDER[b.status]);

  const activeCreds = enriched.filter(c => !c.ownerInfo || c.ownerInfo.isActive !== false);
  const summary = {
    expired: activeCreds.filter(c => c.status === 'expired').length,
    expiring: activeCreds.filter(c => c.status === 'expiring').length,
    valid: activeCreds.filter(c => c.status === 'valid').length,
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        {[
          { key: 'expired', label: 'Expired', color: 'bg-red-50 border-red-200 text-red-700' },
          { key: 'expiring', label: 'Expiring (30d)', color: 'bg-amber-50 border-amber-200 text-amber-700' },
          { key: 'valid', label: 'Valid', color: 'bg-emerald-50 border-emerald-200 text-emerald-700' },
        ].map(({ key, label, color }) => (
          <button
            key={key}
            className={`rounded-xl p-3 border text-center transition-all ${color} ${filterStatus === key ? 'ring-2 ring-offset-1 ring-current' : 'hover:opacity-80'}`}
            onClick={() => setFilterStatus(prev => prev === key ? '' : key)}
          >
            <p className="text-2xl font-bold">{summary[key]}</p>
            <p className="text-xs font-medium">{label}</p>
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-muted-foreground" />
          <Input className="pl-8 h-9 text-sm" placeholder="Search by name or credential type..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
      </div>

      {isLoading ? (
        <div className="text-center py-12 text-muted-foreground text-sm">Loading...</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground text-sm">No credentials found.</div>
      ) : (
        <div className="space-y-2">
          {filtered.map(cred => {
            const cfg = STATUS_CONFIG[cred.status];
            const Icon = cfg.icon;
            const daysLeft = cred.expiry_date ? differenceInDays(new Date(cred.expiry_date), today) : null;
            return (
              <div key={cred.id} className={`flex items-center gap-4 rounded-xl border p-3 ${cfg.bg} ${cfg.border}`}>
                <Icon className={`w-4 h-4 shrink-0 ${cfg.color}`} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">
                    {cred.ownerInfo?.name || 'Unknown'} <span className="font-normal text-muted-foreground">({cred.ownerInfo?.type})</span>
                  </p>
                  <p className="text-xs text-muted-foreground">{cred.credential_type}{cred.credential_label ? ` — ${cred.credential_label}` : ''}</p>
                </div>
                <div className="shrink-0 text-right">
                  {cred.expiry_date ? (
                    <>
                      <p className="text-xs font-semibold text-foreground">{format(new Date(cred.expiry_date), 'MMM d, yyyy')}</p>
                      <p className={`text-xs ${cfg.color}`}>
                        {daysLeft < 0 ? `${Math.abs(daysLeft)}d overdue` : daysLeft === 0 ? 'Expires today' : `${daysLeft}d left`}
                      </p>
                    </>
                  ) : (
                    <p className="text-xs text-muted-foreground">No expiry</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}