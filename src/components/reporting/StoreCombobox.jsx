import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Combobox } from '@/components/ui/combobox';

/**
 * Searchable store picker for the Reporting filters — same control as the
 * Consultant / Renovation Type / Lead Type comboboxes, so every filter in the
 * bar behaves the same way. Options come from the active store catalog and the
 * value is the store NUMBER (the key quotes and leads carry).
 */
export default function StoreCombobox({ value = 'all', onValueChange, className = 'h-8 text-sm w-52' }) {
  const { data: stores = [] } = useQuery({
    queryKey: ['reportingStoreCatalog'],
    queryFn: () => base44.entities.StoreCatalog.list('store_number', 1000),
    staleTime: 10 * 60 * 1000,
  });

  const options = React.useMemo(() => {
    const seen = new Set();
    const rows = [];
    stores.forEach((s) => {
      const number = String(s.store_number || '').trim();
      if (!number || seen.has(number)) return;
      seen.add(number);
      rows.push({ value: number, label: s.store_name ? `${number} — ${s.store_name}` : number });
    });
    return [{ value: 'all', label: 'All stores' }, ...rows.sort((a, b) => a.value.localeCompare(b.value, undefined, { numeric: true }))];
  }, [stores]);

  return (
    <Combobox
      options={options}
      value={value}
      onValueChange={onValueChange}
      placeholder="All stores"
      searchPlaceholder="Search stores..."
      emptyText="No stores found."
      className={className}
    />
  );
}