import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Search, AlertTriangle, CheckCircle, Clock, ShieldCheck, BadgeCheck, FileText, Users, Building2 } from 'lucide-react';
import { differenceInDays, format } from 'date-fns';
import { effectiveWsib, effectiveLiability, isMergedCredentialType } from '@/lib/complianceStatus';

const REGIONS = ['All Regions', 'Ontario', 'British Columbia', 'Calgary', 'Edmonton', 'National'];

function getDaysLeft(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return null;
  return differenceInDays(d, new Date());
}

function getStatusFromDays(daysLeft) {
  if (daysLeft === null) return 'none';
  if (daysLeft < 0) return 'expired';
  if (daysLeft <= 30) return 'expiring';
  return 'valid';
}

const STATUS_CONFIG = {
  expired:  { label: 'Expired',       color: 'text-red-600',     bg: 'bg-red-50',     border: 'border-red-200',     icon: AlertTriangle },
  expiring: { label: 'Expiring Soon', color: 'text-amber-600',   bg: 'bg-amber-50',   border: 'border-amber-200',   icon: Clock },
  valid:    { label: 'Valid',          color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200', icon: CheckCircle },
  none:     { label: 'No Expiry',     color: 'text-slate-500',   bg: 'bg-slate-50',   border: 'border-slate-200',   icon: CheckCircle },
};

function StatusBadge({ status }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.none;
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
      <Icon className="w-3 h-3" />{cfg.label}
    </span>
  );
}

function DaysLabel({ daysLeft }) {
  if (daysLeft === null) return <span className="text-xs text-muted-foreground">—</span>;
  if (daysLeft < 0) return <span className="text-xs font-semibold text-red-600">{Math.abs(daysLeft)}d overdue</span>;
  if (daysLeft === 0) return <span className="text-xs font-semibold text-red-600">Expires today</span>;
  if (daysLeft <= 30) return <span className="text-xs font-semibold text-amber-600">{daysLeft}d left</span>;
  return <span className="text-xs text-muted-foreground">{daysLeft}d left</span>;
}

export default function SubcontractorComplianceTracker({ subcontractors = [], onSelectProfile }) {
  const [region, setRegion] = useState('All Regions');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('all'); // 'all' | 'subcontractor' | 'installer'
  const [tradeFilter, setTradeFilter] = useState('');
  const [gapFilter, setGapFilter] = useState(''); // 'complete' | 'incomplete' | 'expiredInsurance' | 'missingWsib' | 'missingHst' | 'missingLicense'
  const [docTypeFilter, setDocTypeFilter] = useState('');

  const { data: credentials = [] } = useQuery({
    queryKey: ['all-vendor-credentials'],
    queryFn: () => base44.entities.VendorCredential.list(null, 2000),
  });

  const { data: installers = [] } = useQuery({
    queryKey: ['all-installers-compliance'],
    queryFn: () => base44.entities.Installer.list(null, 2000),
  });

  // Only active, non-archived subcontractors should appear in compliance
  const activeSubs = useMemo(() => subcontractors.filter(s => !s.archived && s.is_active !== false), [subcontractors]);

  // Build flat compliance rows from all sources
  const rows = useMemo(() => {
    const result = [];

    // Index credentials by owner so built-in fields can merge with renewals
    const credByOwner = {};
    credentials.forEach((c) => {
      if (!credByOwner[c.owner_id]) credByOwner[c.owner_id] = [];
      credByOwner[c.owner_id].push(c);
    });

    // 1. Subcontractor built-in fields (WSIB, Liability Insurance), merged
    //    with any renewed VendorCredential of the same type.
    activeSubs.forEach(s => {
      const subRegion = s.region || '';
      if (region !== 'All Regions' && subRegion !== region) return;

      const subCreds = credByOwner[s.id] || [];
      const wsib = effectiveWsib(s, subCreds);
      const liability = effectiveLiability(s, subCreds);
      const items = [
        { docType: 'Liability Insurance', expiry: liability.expiry, docUrl: liability.docUrl },
        { docType: 'WSIB / WCB',          expiry: wsib.expiry,        docUrl: wsib.docUrl },
      ];
      items.forEach(({ docType, expiry, docUrl }) => {
        const daysLeft = getDaysLeft(expiry);
        result.push({
          id: `sub-${s.id}-${docType}`,
          entityType: 'subcontractor',
          subcontractorId: s.id,
          name: s.name,
          region: subRegion,
          trade: s.trade || '',
          docType,
          expiry: expiry || null,
          daysLeft,
          status: expiry ? getStatusFromDays(daysLeft) : 'none',
          docUrl: docUrl || null,
        });
      });

      // HD Badges on the subcontractor itself
      (s.home_depot_badges || []).forEach((badge, bi) => {
        const daysLeft = getDaysLeft(badge.expiry_date);
        result.push({
          id: `sub-${s.id}-hdbadge-${bi}`,
          entityType: 'subcontractor',
          subcontractorId: s.id,
          name: s.name,
          region: subRegion,
          trade: s.trade || '',
          docType: `HD Badge${badge.installer_name ? ` (${badge.installer_name})` : ''}`,
          expiry: badge.expiry_date || null,
          daysLeft,
          status: badge.expiry_date ? getStatusFromDays(daysLeft) : 'none',
          docUrl: badge.document_url || null,
        });
      });
    });

    // 2. VendorCredentials (skip WSIB/Liability — merged into built-in rows above)
    credentials.forEach(c => {
      if (isMergedCredentialType(c)) return;
      // Find the owning subcontractor to get region
      const ownerSub = activeSubs.find(s => s.id === c.owner_id);
      if (!ownerSub) return; // skip credentials tied to inactive/archived subs
      const subRegion = ownerSub?.region || '';
      if (region !== 'All Regions' && subRegion !== region) return;

      const daysLeft = getDaysLeft(c.expiry_date);
      result.push({
        id: `cred-${c.id}`,
        entityType: 'subcontractor',
        subcontractorId: ownerSub?.id || c.owner_id,
        name: ownerSub?.name || c.owner_name || 'Unknown',
        region: subRegion,
        trade: ownerSub?.trade || '',
        docType: c.credential_type + (c.credential_label ? ` — ${c.credential_label}` : ''),
        expiry: c.expiry_date || null,
        daysLeft,
        status: c.expiry_date ? getStatusFromDays(daysLeft) : 'none',
        docUrl: c.document_url || null,
      });
    });

    // 3. Installer entity records
    installers.forEach(inst => {
      // Match to subcontractor by vendor_id for region
      const parentSub = activeSubs.find(s => s.id === inst.vendor_id);
      if (!parentSub) return; // skip installers tied to inactive/archived subs
      const instRegion = inst.region || parentSub?.region || '';
      if (region !== 'All Regions' && instRegion !== region) return;

      const fields = [
        { docType: 'Liability Insurance', expiry: inst.liability_insurance_expiry },
        { docType: 'WSIB / WCB',          expiry: inst.wsib_expiry },
        { docType: 'License',             expiry: inst.license_expiry },
        { docType: 'HD Badge',            expiry: inst.home_depot_badge_expiry, docUrl: inst.home_depot_badge_document_url },
      ];

      // Multiple HD Badges
      if (inst.home_depot_badges?.length > 0) {
        inst.home_depot_badges.forEach((b, bi) => {
          const daysLeft = getDaysLeft(b.expiry_date);
          result.push({
            id: `inst-${inst.id}-hdbadge-${bi}`,
            entityType: 'installer',
            installerId: inst.id,
            subcontractorId: parentSub?.id || inst.vendor_id,
            name: inst.name,
            parentName: parentSub?.name || '',
            region: instRegion,
            trade: inst.trade || '',
            docType: `HD Badge${b.installer_name && b.installer_name !== inst.name ? ` (${b.installer_name})` : ''}`,
            expiry: b.expiry_date || null,
            daysLeft,
            status: b.expiry_date ? getStatusFromDays(daysLeft) : 'none',
            docUrl: b.document_url || null,
          });
        });
        // Skip flat HD Badge field if badges array is present
        fields.splice(3, 1);
      }

      fields.forEach(({ docType, expiry, docUrl }) => {
        if (!expiry && docType !== 'HD Badge') return; // only show if there's data
        const daysLeft = getDaysLeft(expiry);
        result.push({
          id: `inst-${inst.id}-${docType}`,
          entityType: 'installer',
          installerId: inst.id,
          subcontractorId: parentSub?.id || inst.vendor_id,
          name: inst.name,
          parentName: parentSub?.name || '',
          region: instRegion,
          trade: inst.trade || '',
          docType,
          expiry: expiry || null,
          daysLeft,
          status: expiry ? getStatusFromDays(daysLeft) : 'none',
          docUrl: docUrl || null,
        });
      });
    });

    return result;
  }, [activeSubs, credentials, installers, region]);

  // Per-subcontractor gap metrics
  const gapMetrics = useMemo(() => {
    const scopedSubs = activeSubs.filter(s =>
      region === 'All Regions' || (s.region || '') === region
    );
    const total = scopedSubs.length;
    let complete = 0, expiredInsurance = 0, missingWsib = 0, missingHst = 0, missingLicense = 0;
    const completeNames = new Set(), incompleteNames = new Set(), expiredInsuranceNames = new Set(),
      missingWsibNames = new Set(), missingHstNames = new Set(), missingLicenseNames = new Set();
    const credByOwnerGap = {};
    credentials.forEach((c) => {
      if (!credByOwnerGap[c.owner_id]) credByOwnerGap[c.owner_id] = [];
      credByOwnerGap[c.owner_id].push(c);
    });
    scopedSubs.forEach(s => {
      const subCreds = credByOwnerGap[s.id] || [];
      const wsib = effectiveWsib(s, subCreds);
      const liability = effectiveLiability(s, subCreds);
      const liabilityOk = liability.expiry && getDaysLeft(liability.expiry) >= 0;
      const wsibOk = !!(wsib.expiry || wsib.docUrl);
      const hstOk = !!(s.hst_number);
      const licenseOk = !!(s.license_number || s.license_document_url);
      if (liabilityOk && wsibOk && hstOk && licenseOk) { complete++; completeNames.add(s.name); } else incompleteNames.add(s.name);
      if (liability.expiry && getDaysLeft(liability.expiry) < 0) { expiredInsurance++; expiredInsuranceNames.add(s.name); }
      if (!wsibOk) { missingWsib++; missingWsibNames.add(s.name); }
      if (!hstOk) { missingHst++; missingHstNames.add(s.name); }
      if (!licenseOk) { missingLicense++; missingLicenseNames.add(s.name); }
    });
    return { total, complete, incomplete: total - complete, expiredInsurance, missingWsib, missingHst, missingLicense,
      completeNames, incompleteNames, expiredInsuranceNames, missingWsibNames, missingHstNames, missingLicenseNames };
  }, [activeSubs, region, credentials]);

  const gapNameSet = useMemo(() => {
    if (!gapFilter) return null;
    const map = {
      complete: gapMetrics.completeNames, incomplete: gapMetrics.incompleteNames,
      expiredInsurance: gapMetrics.expiredInsuranceNames, missingWsib: gapMetrics.missingWsibNames,
      missingHst: gapMetrics.missingHstNames, missingLicense: gapMetrics.missingLicenseNames,
    };
    return map[gapFilter] || null;
  }, [gapFilter, gapMetrics]);

  // Filter
  const filtered = useMemo(() => {
    return rows.filter(r => {
      if (gapNameSet && !gapNameSet.has(r.name)) return false;
      if (statusFilter && r.status !== statusFilter) return false;
      if (typeFilter !== 'all' && r.entityType !== typeFilter) return false;
      if (tradeFilter && r.trade !== tradeFilter) return false;
      if (docTypeFilter && docCategory(r.docType) !== docTypeFilter) return false;
      if (search) {
        const s = search.toLowerCase();
        if (!r.name.toLowerCase().includes(s) && !(r.parentName || '').toLowerCase().includes(s) && !r.docType.toLowerCase().includes(s)) return false;
      }
      return true;
    }).sort((a, b) => {
      const order = { expired: 0, expiring: 1, valid: 2, none: 3 };
      return (order[a.status] ?? 3) - (order[b.status] ?? 3);
    });
  }, [rows, statusFilter, typeFilter, tradeFilter, search, gapNameSet, docTypeFilter]);

  const docCategory = (docType) => (docType || '').split(' (')[0].split(' — ')[0].trim() || 'Other';

  const docTypes = useMemo(() => {
    const set = new Set(rows.map(r => docCategory(r.docType)).filter(Boolean));
    return Array.from(set).sort();
  }, [rows]);

  const trades = useMemo(() => {
    const t = new Set(rows.map(r => r.trade).filter(Boolean));
    return Array.from(t).sort();
  }, [rows]);

  // Summary counts
  const summary = useMemo(() => ({
    expired:  rows.filter(r => r.status === 'expired').length,
    expiring: rows.filter(r => r.status === 'expiring').length,
    valid:    rows.filter(r => r.status === 'valid').length,
  }), [rows]);

  return (
    <div className="space-y-4">
      {/* Region filter */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-sm font-medium text-muted-foreground">Region:</span>
        {REGIONS.map(r => (
          <button
            key={r}
            onClick={() => setRegion(r)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${region === r ? 'bg-secondary text-secondary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
          >
            {r}
          </button>
        ))}
      </div>

      {/* Condensed KPI strip — gap metrics + record status in one row */}
      <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-8 gap-2">
        {[
          { scope: 'gap', key: 'complete',         label: 'Complete',          value: gapMetrics.complete,         cls: 'text-emerald-700' },
          { scope: 'gap', key: 'incomplete',       label: 'Incomplete',        value: gapMetrics.incomplete,       cls: 'text-slate-600' },
          { scope: 'gap', key: 'expiredInsurance', label: 'Exp. Insurance',    value: gapMetrics.expiredInsurance, cls: 'text-red-700' },
          { scope: 'gap', key: 'missingWsib',      label: 'No WSIB',           value: gapMetrics.missingWsib,      cls: 'text-orange-700' },
          { scope: 'gap', key: 'missingLicense',   label: 'No Business Licence', value: gapMetrics.missingLicense,   cls: 'text-amber-700' },
          { scope: 'status', key: 'expired',        label: 'Expired',           value: summary.expired,             cls: 'text-red-700' },
          { scope: 'status', key: 'expiring',      label: 'Expiring 30d',      value: summary.expiring,            cls: 'text-amber-700' },
          { scope: 'status', key: 'valid',         label: 'Valid',             value: summary.valid,               cls: 'text-emerald-700' },
        ].map(({ scope, key, label, value, cls }) => {
          const active = scope === 'gap' ? gapFilter === key : statusFilter === key;
          const onClick = scope === 'gap'
            ? () => setGapFilter(prev => prev === key ? '' : key)
            : () => setStatusFilter(prev => prev === key ? '' : key);
          return (
            <button
              key={`${scope}-${key}`}
              onClick={onClick}
              className={`rounded-lg px-2 py-2 border text-center transition-all cursor-pointer bg-card ${active ? `ring-2 ring-offset-1 ${cls} ring-current` : 'hover:bg-muted/40'}`}
            >
              <p className={`text-lg font-bold leading-none ${cls}`}>{value}</p>
              <p className="text-[11px] font-medium leading-tight mt-1 text-muted-foreground">{label}</p>
            </button>
          );
        })}
      </div>

      {/* Trade filter */}
      {trades.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium text-muted-foreground">Trade:</span>
          <button
            onClick={() => setTradeFilter('')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${!tradeFilter ? 'bg-secondary text-secondary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
          >All</button>
          {trades.map(t => (
            <button
              key={t}
              onClick={() => setTradeFilter(prev => prev === t ? '' : t)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${tradeFilter === t ? 'bg-secondary text-secondary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
            >{t}</button>
          ))}
        </div>
      )}

      {/* Document type filter */}
      {docTypes.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium text-muted-foreground">Doc Type:</span>
          <button
            onClick={() => setDocTypeFilter('')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${!docTypeFilter ? 'bg-secondary text-secondary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
          >All</button>
          {docTypes.map(t => (
            <button
              key={t}
              onClick={() => setDocTypeFilter(prev => prev === t ? '' : t)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${docTypeFilter === t ? 'bg-secondary text-secondary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
            >{t}</button>
          ))}
        </div>
      )}

      {/* Search + type filter */}
      <div className="flex gap-2 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-muted-foreground" />
          <Input className="pl-8 h-9 text-sm" placeholder="Search by name or document type..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <div className="flex gap-1">
          {[['all', 'All'], ['subcontractor', 'Companies'], ['installer', 'Installers']].map(([val, label]) => (
            <button
              key={val}
              onClick={() => setTypeFilter(val)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all border ${typeFilter === val ? 'bg-secondary text-secondary-foreground border-secondary' : 'bg-muted text-muted-foreground border-border hover:bg-muted/80'}`}
            >
              {val === 'subcontractor' && <Building2 className="w-3 h-3 inline mr-1" />}
              {val === 'installer' && <Users className="w-3 h-3 inline mr-1" />}
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Results count */}
      <p className="text-xs text-muted-foreground">{filtered.length} record{filtered.length !== 1 ? 's' : ''}</p>

      {/* Rows */}
      {filtered.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground text-sm">
          <ShieldCheck className="w-10 h-10 opacity-20 mx-auto mb-3" />
          No compliance records found.
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map(row => {
            const cfg = STATUS_CONFIG[row.status];
            return (
              <div
                key={row.id}
                onClick={() => onSelectProfile?.(row)}
                className={`flex items-center gap-4 rounded-xl border p-3 ${cfg.bg} ${cfg.border} ${onSelectProfile ? 'cursor-pointer hover:shadow-sm hover:border-primary/40 transition-all' : ''}`}
              >
                <div className="shrink-0">
                  {row.entityType === 'installer'
                    ? <Users className={`w-4 h-4 ${cfg.color}`} />
                    : <Building2 className={`w-4 h-4 ${cfg.color}`} />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">
                    {row.name}
                    {row.entityType === 'installer' && row.parentName && (
                      <span className="text-muted-foreground font-normal"> · {row.parentName}</span>
                    )}
                  </p>
                  <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                    <span className="text-xs text-muted-foreground">{row.docType}</span>
                    {row.trade && <span className="text-xs text-muted-foreground">· {row.trade}</span>}
                    {row.region && <span className="text-xs text-muted-foreground">· {row.region}</span>}
                  </div>
                </div>
                <div className="shrink-0 text-right space-y-1">
                  <StatusBadge status={row.status} />
                  {row.expiry ? (
                    <div>
                      {(() => { const d = new Date(row.expiry); return isNaN(d.getTime()) ? null : <p className="text-xs font-medium text-foreground">{format(d, 'MMM d, yyyy')}</p>; })()}
                      <DaysLabel daysLeft={row.daysLeft} />
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">No date on file</p>
                  )}
                </div>
                {row.docUrl && (
                  <a href={row.docUrl} target="_blank" rel="noopener noreferrer" className="shrink-0 text-xs text-primary hover:underline flex items-center gap-1">
                    <FileText className="w-3.5 h-3.5" /> View
                  </a>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}