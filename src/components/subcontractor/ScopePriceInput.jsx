import React, { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * A small editable price in the Scope Documents panel: shows the amount the
 * installer's document carries and saves what is typed on blur or Enter. Clearing
 * the field removes the subcontractor's price, restoring the approved one.
 */
export default function ScopePriceInput({ value, onSave, title, className }) {
  const [draft, setDraft] = useState(value == null ? '' : String(value));

  useEffect(() => { setDraft(value == null ? '' : String(value)); }, [value]);

  const commit = () => {
    const raw = draft.trim();
    if (raw === '') {
      if (value !== null && value !== undefined) onSave?.(null);
      return;
    }
    const n = Number(raw.replace(/[^0-9.\-]/g, ''));
    if (!Number.isFinite(n)) {
      setDraft(value == null ? '' : String(value));
      return;
    }
    if (n !== value) onSave?.(n);
    else setDraft(String(n));
  };

  return (
    <input
      value={draft}
      onChange={e => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      inputMode="decimal"
      title={title}
      className={cn(
        'w-24 text-right text-xs tabular-nums border border-input rounded px-1.5 py-0.5 bg-white focus:outline-none focus:ring-1 focus:ring-ring',
        className,
      )}
    />
  );
}