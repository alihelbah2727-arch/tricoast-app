import React from 'react';
import { Input } from '@/components/ui/input';
import { Trash2 } from 'lucide-react';

/** One editable row of the rough material reference table. */
export default function ReferenceRow({ row, onChange, onRemove }) {
  const field = (key, className = '') => (
    <Input
      value={row[key] ?? ''}
      onChange={e => onChange(key, e.target.value)}
      className={`h-7 text-xs ${className}`}
    />
  );

  return (
    <tr className="border-b border-border/50">
      <td className="py-1 px-1 w-28">{field('section')}</td>
      <td className="py-1 px-1 min-w-[220px]">{field('name')}</td>
      <td className="py-1 px-1 w-32">{field('sku', 'font-mono')}</td>
      <td className="py-1 px-1 w-20">{field('unit')}</td>
      <td className="py-1 px-1 w-24">
        <Input
          type="number"
          value={row.unit_price ?? 0}
          onChange={e => onChange('unit_price', e.target.value)}
          className="h-7 text-xs text-right"
          min="0"
          step="0.01"
        />
      </td>
      <td className="py-1 px-1 w-24">{field('colour')}</td>
      <td className="py-1 px-1 min-w-[180px]">{field('notes')}</td>
      <td className="py-1 px-1 text-center">
        <button
          onClick={onRemove}
          className="text-muted-foreground hover:text-destructive p-1"
          title="Remove this row"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </td>
    </tr>
  );
}