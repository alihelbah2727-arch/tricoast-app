import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Search, HardHat, MapPin, Mail, Phone, BadgeCheck, AlertTriangle, Clock, ExternalLink, Wrench } from 'lucide-react';
import { Link } from 'react-router-dom';

const TRADE_CONFIG = {
  Plumbing:    { color: 'bg-blue-50 text-blue-700 border-blue-200' },
  Electrical:  { color: 'bg-amber-50 text-amber-700 border-amber-200' },
  HVAC:        { color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  Tile:        { color: 'bg-purple-50 text-purple-700 border-purple-200' },
  Carpentry:   { color: 'bg-orange-50 text-orange-700 border-orange-200' },
  Labour:      { color: 'bg-teal-50 text-teal-700 border-teal-200' },
  Painting:    { color: 'bg-pink-50 text-pink-700 border-pink-200' },
  Countertops: { color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  Glass:       { color: 'bg-cyan-50 text-cyan-700 border-cyan-200' },
  Remediation: { color: 'bg-red-50 text-red-700 border-red-200' },
  Multiple:    { color: 'bg-slate-50 text-slate-700 border-slate-200' },
};

const COMPLIANCE_CONFIG = {
  Active:  { icon: BadgeCheck,    color: 'bg-emerald-100 text-emerald-700' },
  Pending: { icon: Clock,         color: 'bg-amber-100 text-amber-700' },
  Expired: { icon: AlertTriangle, color: 'bg-red-100 text-red-700' },
};

function isExpiringSoon(dateStr) {
  if (!dateStr) return false;
  const expiry = new Date(dateStr + 'T12:00:00');
  const days = (expiry - new Date()) / (1000 * 60 * 60 * 24);
  return days >= 0 && days <= 30;
}

function isExpired(dateStr) {
  if (!dateStr) return false;
  return new Date(dateStr + 'T12:00:00') < new Date();
}

export default function SubcontractorsTab() {
  const [search, setSearch] = useState('');
  const [tradeFilter, setTradeFilter] = useState('All');
  const [regionFilter, setRegionFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');

  const { data: subcontractors = [], isLoading } = useQuery({
    queryKey: ['scheduling-subcontractors'],
    queryFn: () => base44.entities.Subcontractor.list(null, 500),
  });

  const allTrades = useMemo(() =>
    ['All', ...new Set(subcontractors.map(s => s.trade).filter(Boolean))].sort(),
  [subcontractors]);

  const allRegions = useMemo(() =>
    ['All', ...new Set(subcontractors.map(s => s.region).filter(Boolean))].sort(),
  [subcontractors]);

  const filtered = useMemo(() => {
    return subcontractors
      .filter(s => s.is_active !== false && !s.parent_subcontractor_id)
      .filter(s => {
        const matchSearch = !search ||
          s.name?.toLowerCase().includes(search.toLowerCase()) ||
          s.contacts?.some(c => c.name?.toLowerCase().includes(search.toLowerCase()) || c.email?.toLowerCase().includes(search.toLowerCase()));
        const matchTrade = tradeFilter === 'All' || s.trade === tradeFilter;
        const matchRegion = regionFilter === 'All' || s.region === regionFilter;
        const matchStatus = statusFilter === 'All' || s.compliance_status === statusFilter;
        return matchSearch && matchTrade && matchRegion && matchStatus;
      })
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }, [subcontractors, search, tradeFilter, regionFilter, statusFilter]);

  const stats = useMemo(() => {
    const active = filtered.filter(s => s.compliance_status === 'Active').length;
    const pending = filtered.filter(s => s.compliance_status === 'Pending').length;
    const expired = filtered.filter(s => s.compliance_status === 'Expired').length;
    const expiringSoon = filtered.filter(s =>
      isExpiringSoon(s.liability_insurance_expiry) || isExpiringSoon(s.wsib_expiry)
    ).length;
    return { total: filtered.length, active, pending, expired, expiringSoon };
  }, [filtered]);

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <p className="text-sm text-muted-foreground">
          {isLoading ? 'Loading subcontractors…' : `${stats.total} subcontractor${stats.total !== 1 ? 's' : ''}`}
        </p>
        <Link to="/subcontractors">
          <Button variant="outline" size="sm" className="gap-1.5">
            <ExternalLink className="w-3.5 h-3.5" /> Manage Subcontractors
          </Button>
        </Link>
      </div>

      {/* Stats */}
      <div className="grid gap-4 sm:grid-cols-4 mb-6">
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-emerald-50"><BadgeCheck className="w-5 h-5 text-emerald-600" /></div>
            <div><p className="text-xs text-muted-foreground font-medium">Compliant</p><p className="text-2xl font-bold">{stats.active}</p></div>
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-amber-50"><Clock className="w-5 h-5 text-amber-600" /></div>
            <div><p className="text-xs text-muted-foreground font-medium">Pending</p><p className="text-2xl font-bold">{stats.pending}</p></div>
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-red-50"><AlertTriangle className="w-5 h-5 text-red-600" /></div>
            <div><p className="text-xs text-muted-foreground font-medium">Expired</p><p className="text-2xl font-bold">{stats.expired}</p></div>
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-orange-50"><AlertTriangle className="w-5 h-5 text-orange-600" /></div>
            <div><p className="text-xs text-muted-foreground font-medium">Expiring ≤30d</p><p className="text-2xl font-bold">{stats.expiringSoon}</p></div>
          </div>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Search by name or contact…" value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
        </div>
        <Select value={tradeFilter} onValueChange={setTradeFilter}>
          <SelectTrigger className="w-[160px]"><SelectValue placeholder="Trade" /></SelectTrigger>
          <SelectContent>{allTrades.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={regionFilter} onValueChange={setRegionFilter}>
          <SelectTrigger className="w-[160px]"><SelectValue placeholder="Region" /></SelectTrigger>
          <SelectContent>{allRegions.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-[160px]"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All Statuses</SelectItem>
            <SelectItem value="Active">Active</SelectItem>
            <SelectItem value="Pending">Pending</SelectItem>
            <SelectItem value="Expired">Expired</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* List */}
      {isLoading ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <HardHat className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-muted-foreground">No subcontractors match your filters.</p>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map(s => {
            const tradeConfig = TRADE_CONFIG[s.trade] || TRADE_CONFIG.Multiple;
            const compConfig = COMPLIANCE_CONFIG[s.compliance_status] || COMPLIANCE_CONFIG.Pending;
            const CompIcon = compConfig.icon;
            const primaryContact = s.contacts?.[0];
            const contactName = primaryContact?.name || s.contact_person || s.installer_name;
            const contactEmail = primaryContact?.email || s.email || s.installer_email;
            const contactPhone = primaryContact?.phone || s.phone || s.installer_phone;
            const liExpired = isExpired(s.liability_insurance_expiry);
            const wsibExpired = isExpired(s.wsib_expiry);
            const liExpiring = isExpiringSoon(s.liability_insurance_expiry);
            const wsibExpiring = isExpiringSoon(s.wsib_expiry);

            return (
              <Card key={s.id} className="p-4 hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm truncate">{s.name}</p>
                    {s.region && <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5"><MapPin className="w-3 h-3" />{s.region}</p>}
                  </div>
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${compConfig.color}`}>
                    <CompIcon className="w-3 h-3" />{s.compliance_status || 'Pending'}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5 mb-3">
                  {s.trade && (
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium border ${tradeConfig.color}`}>
                      <Wrench className="w-3 h-3" />{s.trade}
                    </span>
                  )}
                  {s.onboarding_status === 'Active' && (
                    <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-teal-50 text-teal-700 border border-teal-200">Onboarded</span>
                  )}
                </div>

                {(contactName || contactEmail || contactPhone) && (
                  <div className="space-y-1 text-xs text-muted-foreground border-t pt-2">
                    {contactName && <p className="font-medium text-foreground">{contactName}</p>}
                    {contactEmail && <p className="flex items-center gap-1.5 truncate"><Mail className="w-3 h-3 shrink-0" />{contactEmail}</p>}
                    {contactPhone && <p className="flex items-center gap-1.5"><Phone className="w-3 h-3 shrink-0" />{contactPhone}</p>}
                  </div>
                )}

                {(liExpired || wsibExpired || liExpiring || wsibExpiring) && (
                  <div className="mt-2 pt-2 border-t space-y-1">
                    {s.liability_insurance_expiry && (liExpired || liExpiring) && (
                      <p className={`text-xs flex items-center gap-1 ${liExpired ? 'text-red-600' : 'text-amber-600'}`}>
                        <AlertTriangle className="w-3 h-3" /> Liability {liExpired ? 'expired' : 'expiring'} {new Date(s.liability_insurance_expiry + 'T12:00:00').toLocaleDateString()}
                      </p>
                    )}
                    {s.wsib_expiry && (wsibExpired || wsibExpiring) && (
                      <p className={`text-xs flex items-center gap-1 ${wsibExpired ? 'text-red-600' : 'text-amber-600'}`}>
                        <AlertTriangle className="w-3 h-3" /> WSIB {wsibExpired ? 'expired' : 'expiring'} {new Date(s.wsib_expiry + 'T12:00:00').toLocaleDateString()}
                      </p>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}