import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';

// Store scope picker for Lead Type Intake Controls: "All stores (global)" or one
// active store from the Store Catalog.
export default function StoreScopeSelect({ value, onChange, globalValue }) {
  const { data: stores = [] } = useQuery({
    queryKey: ['intakeControlStores'],
    queryFn: () => base44.entities.StoreCatalog.filter({ status: 'Active' }, 'store_number', 1000),
  });

  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">Apply settings to</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={globalValue}>All stores (global)</SelectItem>
          {stores.map((s) => (
            <SelectItem key={s.id} value={String(s.store_number).trim()}>
              {s.store_number}{s.store_name ? ` — ${s.store_name}` : ''}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}