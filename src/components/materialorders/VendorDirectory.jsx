import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Search, Phone, Mail, MapPin, Building2 } from 'lucide-react';

const TRADE_COLORS = {
  Plumbing:   'bg-blue-50 text-blue-700 border-blue-200',
  Electrical: 'bg-amber-50 text-amber-700 border-amber-200',
  HVAC:       'bg-emerald-50 text-emerald-700 border-emerald-200',
  General:    'bg-slate-50 text-slate-700 border-slate-200',
};

export default function VendorDirectory() {
  const [search, setSearch] = useState('');

  const { data: vendors = [], isLoading } = useQuery({
    queryKey: ['vendors'],
    queryFn: () => base44.entities.Vendor.list('name', 200),
  });

  const filtered = vendors.filter(v => {
    const q = search.toLowerCase();
    return (
      !q ||
      v.name?.toLowerCase().includes(q) ||
      v.contact_person?.toLowerCase().includes(q) ||
      v.notes?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="mt-8">
      <div className="flex items-center gap-2 mb-4">
        <Building2 className="w-5 h-5 text-muted-foreground" />
        <h2 className="text-sm font-semibold">Vendor Directory</h2>
        <span className="text-xs text-muted-foreground">({vendors.length} vendors)</span>
      </div>

      <div className="relative mb-4">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Search vendors by name, contact, or notes..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8">
          <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-8">No vendors found</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map(v => (
            <Card key={v.id} className="p-4">
              <div className="flex items-start justify-between gap-2 mb-2">
                <div>
                  <p className="font-semibold text-sm">{v.name}</p>
                  {v.contact_person && (
                    <p className="text-xs text-muted-foreground">{v.contact_person}</p>
                  )}
                </div>
              </div>
              <div className="space-y-1">
                {v.phone && (
                  <a href={`tel:${v.phone}`} className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
                    <Phone className="w-3 h-3 shrink-0" /> {v.phone}
                  </a>
                )}
                {v.email && (
                  <a href={`mailto:${v.email}`} className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
                    <Mail className="w-3 h-3 shrink-0" /> {v.email}
                  </a>
                )}
                {v.address && (
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <MapPin className="w-3 h-3 shrink-0" /> {v.address}
                  </div>
                )}
                {v.notes && (
                  <p className="text-xs text-muted-foreground/70 mt-1 pt-1 border-t">{v.notes}</p>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}