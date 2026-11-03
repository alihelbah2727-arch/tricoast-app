import React, { useMemo } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { labelKey } from '@/lib/dedupeLabels';

/**
 * Line-item dropdown for one service line: lists that row's catalog items
 * (deduped, one entry per service) and always keeps the row's current value as
 * an option so a saved line can never show blank.
 */
export default function LineItemPicker({ value, items = [], onChange, mobile = false, disabled = false }) {
  const options = useMemo(() => {
    const seen = new Set();
    const out = [];
    items.forEach((item) => {
      const name = String(item.line_item || '').trim();
      if (!name) return;
      const key = labelKey(name);
      if (seen.has(key)) return;
      seen.add(key);
      out.push(name);
    });
    if (value && !seen.has(labelKey(value))) out.push(value);
    return out.sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
  }, [items, value]);

  return (
    <Select value={value || ''} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger className={mobile ? 'h-11 text-xs' : 'h-7 text-xs'} aria-label="Line item">
        <SelectValue placeholder="Select line item" />
      </SelectTrigger>
      <SelectContent>
        {options.map((name) => (
          <SelectItem key={name} value={name}>{name}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}