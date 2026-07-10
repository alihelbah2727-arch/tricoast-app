import React, { useState, useRef } from 'react';
import { Pencil, Check, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';

export default function QuoteLabelEditor({ quoteId, label, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const inputRef = useRef(null);

  const startEdit = () => {
    setValue(label || '');
    setEditing(true);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const commit = async () => {
    setEditing(false);
    const trimmed = value.trim();
    await base44.entities.Quote.update(quoteId, { quote_label: trimmed });
    if (onSaved) onSaved(trimmed);
  };

  const cancel = () => {
    setEditing(false);
    setValue('');
  };

  if (editing) {
    return (
      <div className="flex items-center gap-1">
        <Input
          ref={inputRef}
          value={value}
          onChange={e => setValue(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') cancel(); }}
          placeholder="Add a label..."
          className="h-7 text-sm w-44 px-2"
        />
        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={commit}>
          <Check className="w-3.5 h-3.5 text-emerald-600" />
        </Button>
        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={cancel}>
          <X className="w-3.5 h-3.5 text-muted-foreground" />
        </Button>
      </div>
    );
  }

  return (
    <button onClick={startEdit} className="flex items-center gap-1 group/label">
      {label ? (
        <span className="text-sm font-medium text-primary bg-primary/10 px-2 py-0.5 rounded-full">{label}</span>
      ) : (
        <span className="text-xs text-muted-foreground/50 italic opacity-0 group-hover/label:opacity-100 transition-opacity">+ Add label</span>
      )}
      <Pencil className="w-3 h-3 text-muted-foreground opacity-0 group-hover/label:opacity-100 transition-opacity" />
    </button>
  );
}