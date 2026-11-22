import React, { useState, useRef, useEffect } from 'react';
import { Loader2, Pencil } from 'lucide-react';
import { cn } from '@/lib/utils';

// A compact inline-editable cell used in the AFS Material Changes table.
// Click the value to edit, Enter/blur to commit, Esc to cancel.
// `onCommit` receives the parsed (number) or trimmed (text) new value and
// should persist it; the spinner shows until the returned promise resolves.
export default function AfsInlineEdit({
  value,
  onCommit,
  type = 'text',
  disabled = false,
  placeholder = '—',
  className = '',
  inputClassName = '',
  displayClassName = '',
  format = null,
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(value ?? ''));
  const [saving, setSaving] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const display =
    typeof format === 'function'
      ? format(value)
      : type === 'number' && typeof value === 'number'
        ? value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : value ?? '';

  const commit = async () => {
    setEditing(false);
    if (type === 'number') {
      const n = parseFloat(draft);
      if (Number.isNaN(n)) {
        setDraft(String(value ?? ''));
        return;
      }
      if (n === Number(value)) return;
      setSaving(true);
      try {
        await onCommit(n);
      } finally {
        setSaving(false);
      }
    } else {
      const next = (draft || '').trim();
      if (next === (value ?? '')) return;
      setSaving(true);
      try {
        await onCommit(next);
      } finally {
        setSaving(false);
      }
    }
  };

  const cancel = () => {
    setEditing(false);
    setDraft(String(value ?? ''));
  };

  if (saving) {
    return <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" />;
  }

  if (editing) {
    return (
      <input
        ref={inputRef}
        type="text"
        inputMode={type === 'number' ? 'decimal' : 'text'}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') cancel();
        }}
        className={cn(
          'h-7 min-w-0 rounded border border-input bg-background px-1.5 text-xs outline-none focus:ring-1 focus:ring-ring',
          inputClassName,
        )}
      />
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        setDraft(String(value ?? ''));
        setEditing(true);
      }}
      className={cn(
        'group inline-flex items-center gap-1 rounded px-1 text-xs hover:bg-accent/40',
        disabled && 'cursor-default hover:bg-transparent',
        className,
      )}
    >
      <span className={displayClassName}>{display || placeholder}</span>
      {!disabled && (
        <Pencil className="h-2.5 w-2.5 text-muted-foreground opacity-0 group-hover:opacity-100" />
      )}
    </button>
  );
}