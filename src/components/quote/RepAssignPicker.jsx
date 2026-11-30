import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Combobox } from '@/components/ui/combobox';
import { formatPersonName } from '@/lib/displayName';

export default function RepAssignPicker({ repName, repEmail, onSelect, className = '' }) {
  const { data: employees = [] } = useQuery({
    queryKey: ['employees-sales'],
    queryFn: () => base44.entities.Employee.filter({ department: 'Sales', status: 'Active' }, 'full_name', 200),
    select: (data) => [...data].sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '')),
    staleTime: 5 * 60 * 1000,
  });

  const options = employees.map(e => ({
    value: e.email,
    label: formatPersonName(e.full_name) || e.email,
  }));

  // If the current rep isn't in employees list, add them as an option so the combobox shows correctly
  const currentInList = employees.find(e => e.email === repEmail);
  if (repEmail && !currentInList) {
    options.unshift({ value: repEmail, label: formatPersonName(repName) || repEmail });
  }

  return (
    <Combobox
      className={className || undefined}
      options={options}
      value={repEmail || ''}
      onValueChange={(email) => {
        const emp = employees.find(e => e.email === email);
        if (emp) {
          // Normalize to lowercase so the stored rep email matches the
          // lowercase user-account email used by RLS read rules. Without this,
          // quotes assigned with a mixed-case email are invisible to the rep.
          onSelect(emp.full_name, (emp.email || '').toLowerCase().trim(), emp.phone || '');
        }
      }}
      placeholder={formatPersonName(repName) || 'Select sales rep...'}
      searchPlaceholder="Search by name or email..."
      emptyText="No sales reps found."
    />
  );
}