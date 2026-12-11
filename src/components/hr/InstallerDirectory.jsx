import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Search, Phone, Mail, AlertTriangle, CheckCircle, Building2 } from 'lucide-react';
import { escapeRegex } from '@/lib/catalogMatching';
import { collectAllPages } from '@/lib/kpiPaging';

const TRADE_COLORS = {
  Carpentry:    'bg-amber-50 text-amber-700',
  Countertops:  'bg-stone-50 text-stone-700',
  Electrical:   'bg-yellow-50 text-yellow-700',
  Glass:        'bg-cyan-50 text-cyan-700',
  HVAC:         'bg-emerald-50 text-emerald-700',
  Labour:       'bg-slate-50 text-slate-700',
  Multiple:     'bg-purple-50 text-purple-700',
  Painting:     'bg-rose-50 text-rose-700',
  Plumbing:     'bg-blue-50 text-blue-700',
  Remediation:  'bg-orange-50 text-orange-700',
  Tile:         'bg-teal-50 text-teal-700',
};

export default function InstallerDirectory({ regionFilter = 'All Regions' }) {
  const [search, setSearch] = useState('');
  const [filterTrade, setFilterTrade] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [sortBy, setSortBy] = useState('name_asc');

  // Only installers matching the trade, status and typed search picked on screen
  // are read; the chosen sort stays in the list below.
  const searchTerm = search.trim();
  const { data: installers = [], isLoading } = useQuery({
    queryKey: ['installers', regionFilter, filterTrade, filterStatus, searchTerm],
    queryFn: () => base44.entities.Installer.filter({
      ...(searchTerm ? {
        $or: [
          { name: { $regex: escapeRegex(searchTerm), $options: 'i' } },
          { email: { $regex: escapeRegex(searchTerm), $options: 'i' } },
        ],
      } : {}),
      ...(filterTrade ? { trade: filterTrade } : {}),
      ...(filterStatus === 'active'
        ? { is_active: true, is_restricted: { $ne: true } }
        : filterStatus === 'restricted'
          ? { is_restricted: true }
          : filterStatus === 'inactive'
            ? { is_active: { $ne: true } }
            : {}),
    }),
  });

  // Each installer card names its vendor and its credential warnings, so both
  // lookup collections are walked page by page to cover every card.
  const { data: vendors = [] } = useQuery({
    queryKey: ['vendors'],
    queryFn: () => collectAllPages((cursor, pageSize) => base44.entities.Vendor.list({
      limit: pageSize,
      ...(cursor ? { cursor } : {}),
    })).then((result) => result.items),
  });

  const { data: credentials = [] } = useQuery({
    queryKey: ['vendorCredentials'],
    queryFn: () => collectAllPages((cursor, pageSize) => base44.entities.VendorCredential.list({
      limit: pageSize,
      ...(cursor ? { cursor } : {}),
    })).then((result) => result.items),
  });

  const vendorMap = Object.fromEntries(vendors.map(v => [v.id, v]));

  const today = new Date();
  const in30Days = new Date(); in30Days.setDate(today.getDate() + 30);

  const getCredStatus = (installerId) => {
    const creds = credentials.filter(c => c.owner_id === installerId && c.owner_type === 'installer');
    const expired = creds.some(c => c.expiry_date && new Date(c.expiry_date) < today);
    const expiringSoon = creds.some(c => c.expiry_date && new Date(c.expiry_date) >= today && new Date(c.expiry_date) <= in30Days);
    if (expired) return 'expired';
    if (expiringSoon) return 'expiring';
    return 'ok';
  };

  // The roster arrives already narrowed to the trade, status and typed search
  // picked on screen; only the chosen sort is applied here.
  const filtered = [...installers].sort((a, b) => {
    if (sortBy === 'name_asc') return (a.name || '').localeCompare(b.name || '');
    if (sortBy === 'name_desc') return (b.name || '').localeCompare(a.name || '');
    if (sortBy === 'trade') return (a.trade || '').localeCompare(b.trade || '');
    if (sortBy === 'newest') return new Date(b.created_date || 0) - new Date(a.created_date || 0);
    return 0;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 items-center">
        <div className="relative min-w-52 flex-1">
          <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-muted-foreground" />
          <Input className="pl-8 h-9 text-sm" placeholder="Search installers..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select className="h-9 text-sm border border-input rounded-md px-2 bg-transparent focus:outline-none" value={filterTrade} onChange={e => setFilterTrade(e.target.value)}>
          <option value="">All Trades</option>
          {['Carpentry','Countertops','Electrical','Glass','HVAC','Labour','Multiple','Painting','Plumbing','Remediation','Tile'].map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        <select className="h-9 text-sm border border-input rounded-md px-2 bg-transparent focus:outline-none" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="restricted">Restricted</option>
          <option value="inactive">Inactive</option>
        </select>
        <select className="h-9 text-sm border border-input rounded-md px-2 bg-transparent focus:outline-none" value={sortBy} onChange={e => setSortBy(e.target.value)}>
          <option value="name_asc">Name A→Z</option>
          <option value="name_desc">Name Z→A</option>
          <option value="trade">Trade</option>
          <option value="newest">Newest Added</option>
        </select>
      </div>

      {isLoading ? (
        <div className="text-center py-12 text-muted-foreground text-sm">Loading...</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground text-sm">No installers found.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map(installer => {
            const vendor = vendorMap[installer.vendor_id];
            const credStatus = getCredStatus(installer.id);
            return (
              <div key={installer.id} className={`bg-card border rounded-xl p-4 space-y-3 hover:shadow-md transition-shadow ${installer.is_restricted ? 'border-red-200' : 'border-border'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${installer.is_restricted ? 'bg-red-100 text-red-700' : 'bg-primary/10 text-primary'}`}>
                      {installer.name?.split(' ').map(n => n[0]).slice(0,2).join('').toUpperCase()}
                    </div>
                    <div>
                      <p className="font-semibold text-sm text-foreground">{installer.name}</p>
                      {vendor && <p className="text-xs text-muted-foreground flex items-center gap-1"><Building2 className="w-3 h-3" />{vendor.name}</p>}
                    </div>
                  </div>
                  <div className="shrink-0">
                    {installer.is_restricted ? (
                      <span className="text-xs font-medium rounded-full px-2 py-0.5 bg-red-50 text-red-700 flex items-center gap-1"><AlertTriangle className="w-3 h-3" />Restricted</span>
                    ) : installer.is_active ? (
                      <span className="text-xs font-medium rounded-full px-2 py-0.5 bg-emerald-50 text-emerald-700 flex items-center gap-1"><CheckCircle className="w-3 h-3" />Active</span>
                    ) : (
                      <span className="text-xs font-medium rounded-full px-2 py-0.5 bg-slate-100 text-slate-600">Inactive</span>
                    )}
                  </div>
                </div>

                <div className="flex gap-2 flex-wrap">
                  {installer.trade && <span className={`text-xs font-medium rounded-full px-2 py-0.5 ${TRADE_COLORS[installer.trade] || 'bg-muted text-muted-foreground'}`}>{installer.trade}</span>}
                  {credStatus === 'expired' && <span className="text-xs font-medium rounded-full px-2 py-0.5 bg-red-50 text-red-700">⚠ Expired Creds</span>}
                  {credStatus === 'expiring' && <span className="text-xs font-medium rounded-full px-2 py-0.5 bg-amber-50 text-amber-700">⚠ Expiring Soon</span>}
                </div>

                <div className="space-y-1 text-xs text-muted-foreground">
                  {installer.email && <div className="flex items-center gap-1.5"><Mail className="w-3 h-3 shrink-0" /><span className="truncate">{installer.email}</span></div>}
                  {installer.phone && <div className="flex items-center gap-1.5"><Phone className="w-3 h-3 shrink-0" />{installer.phone}</div>}
                </div>

                {installer.is_restricted && installer.restriction_reason && (
                  <div className="text-xs text-red-700 bg-red-50 rounded-md px-2 py-1.5 border border-red-100">
                    {installer.restriction_reason}
                  </div>
                )}

                {installer.notes && (
                  <div className="text-xs text-muted-foreground border-t border-border pt-2 line-clamp-2">{installer.notes}</div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}