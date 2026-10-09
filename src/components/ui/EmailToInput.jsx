import React, { useState, useRef } from 'react';
import { X } from 'lucide-react';

/**
 * Reusable email "To" field with chip recipients + autocomplete from recently-used
 * emails (provided via the `recent` prop). Supports single (`multiple={false}`,
 * value is a string) and multiple (default, value is an array) modes.
 * Persistence of the recent list is owned by the parent via `useRecentToEmails`.
 */
export default function EmailToInput({
  value,
  onChange,
  multiple = true,
  recent = [],
  placeholder = '',
  className = '',
  inputClassName = '',
  chipTone = 'primary', // 'primary' | 'muted' | 'blue'
}) {
  const [input, setInput] = useState('');
  const [showSug, setShowSug] = useState(false);
  const inputRef = useRef(null);

  const emails = multiple ? (Array.isArray(value) ? value : []) : [];
  const singleVal = !multiple ? (typeof value === 'string' ? value : '') : '';
  const query = multiple ? input : singleVal;
  const selected = multiple ? emails : (singleVal ? [singleVal] : []);
  const suggestions = recent
    .filter(e => !selected.includes(e) && e.toLowerCase().includes(query.toLowerCase()));

  const chipClass =
    chipTone === 'blue' ? 'bg-blue-50 text-blue-700'
    : chipTone === 'muted' ? 'bg-muted text-foreground'
    : 'bg-primary/10 text-primary';

  const addEmail = (email) => {
    const trimmed = (email || '').trim().replace(/,|;/g, '').toLowerCase();
    if (!trimmed) return;
    if (multiple) {
      if (!emails.includes(trimmed)) onChange([...emails, trimmed]);
    } else {
      onChange(trimmed);
    }
    setInput('');
    setShowSug(false);
  };

  const removeEmail = (email) => { if (multiple) onChange(emails.filter(e => e !== email)); };

  const handleKeyDown = (e) => {
    const pending = multiple ? input.trim() : singleVal.trim();
    if (e.key === 'Enter' || e.key === ',' || e.key === ';' || e.key === 'Tab') {
      if (pending) { e.preventDefault(); addEmail(multiple ? input : singleVal); }
    } else if (multiple && e.key === 'Backspace' && !input && emails.length > 0) {
      onChange(emails.slice(0, -1));
    }
  };

  if (multiple) {
    return (
      <div
        className={`flex flex-wrap gap-1.5 min-h-[36px] w-full rounded-md border border-input bg-transparent px-3 py-1.5 text-sm shadow-sm cursor-text focus-within:ring-1 focus-within:ring-ring ${className}`}
        onClick={() => inputRef.current?.focus()}
      >
        {emails.map(email => (
          <span key={email} className={`inline-flex items-center gap-1 ${chipClass} text-xs px-2 py-0.5 rounded-full`}>
            {email}
            <button type="button" onClick={(e) => { e.stopPropagation(); removeEmail(email); }} className="hover:text-destructive">
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
        <div className="relative flex-1 min-w-[120px]">
          <input
            ref={inputRef}
            type="text"
            placeholder={emails.length === 0 ? (placeholder || 'email@example.com') : ''}
            value={input}
            onChange={e => { setInput(e.target.value.toLowerCase().trim()); setShowSug(true); }}
            onKeyDown={handleKeyDown}
            onFocus={() => setShowSug(true)}
            onBlur={() => setTimeout(() => setShowSug(false), 150)}
            className="w-full bg-transparent outline-none placeholder:text-muted-foreground text-sm py-0.5"
          />
          {showSug && suggestions.length > 0 && (
            <div className="absolute top-full left-0 z-50 mt-1 w-64 bg-popover border rounded-md shadow-md py-1 max-h-40 overflow-y-auto">
              {suggestions.map(email => (
                <button
                  key={email}
                  type="button"
                  onMouseDown={(e) => { e.preventDefault(); addEmail(email); }}
                  className="w-full text-left px-3 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground truncate"
                >
                  {email}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // single mode
  return (
    <div className="relative">
      <input
        ref={inputRef}
        type="text"
        placeholder={placeholder || 'email@example.com'}
        value={singleVal}
        onChange={e => { onChange(e.target.value.toLowerCase().trim()); setShowSug(true); }}
        onKeyDown={handleKeyDown}
        onFocus={() => setShowSug(true)}
        onBlur={() => setTimeout(() => setShowSug(false), 150)}
        className={`w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring ${inputClassName || 'h-9'}`}
      />
      {showSug && suggestions.length > 0 && (
        <div className="absolute top-full left-0 z-50 mt-1 w-64 bg-popover border rounded-md shadow-md py-1 max-h-40 overflow-y-auto">
          {suggestions.map(email => (
            <button
              key={email}
              type="button"
              onMouseDown={(e) => { e.preventDefault(); onChange(email); setShowSug(false); }}
              className="w-full text-left px-3 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground truncate"
            >
              {email}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}