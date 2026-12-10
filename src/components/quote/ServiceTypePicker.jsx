import React from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

/**
 * Service-type dropdown for one service line in the Quote Builder. The options
 * are the renovation-scoped catalog types plus every type already used on the
 * quote, so a saved row never loses its label.
 */
export default function ServiceTypePicker({ value, options = [], onChange, mobile = false, labelFor = null }) {
  // Display-only wording (a Quebec quote reads its catalog types in French); the
  // option value stays the stored catalog type so pricing and matching are untouched.
  const display = (type) => (labelFor ? labelFor(type) : type);
  return (
    <Select value={value || ''} onValueChange={onChange}>
      <SelectTrigger className={mobile ? 'h-11 text-xs' : 'h-7 text-xs'} aria-label="Service">
        <SelectValue placeholder="Service" />
      </SelectTrigger>
      <SelectContent>
        {options.map((type) => (
          <SelectItem key={type} value={type}>{display(type)}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}