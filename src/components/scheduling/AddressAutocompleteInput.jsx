import React, { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Loader2, MapPin, X } from 'lucide-react';
import { base44 } from '@/api/base44Client';

// Session cache so repeated/backspaced queries don't hit the lookup service again.
const suggestionCache = new Map();

/**
 * Single address field with type-ahead suggestions.
 * onChange(text) fires while typing; onSelect({label, lat, lng}) fires when a suggestion is picked.
 */
export default function AddressAutocompleteInput({ value, onChange, onSelect, onRemove, placeholder, inputClassName }) {
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  const wrapRef = useRef(null);
  const skipNext = useRef(false);
  const reqId = useRef(0);

  useEffect(() => {
    if (skipNext.current) {
      skipNext.current = false;
      return;
    }
    const q = (value || '').trim();
    if (q.length < 4) {
      setSuggestions([]);
      setOpen(false);
      return;
    }
    const id = ++reqId.current;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const key = q.toLowerCase();
        let list = suggestionCache.get(key);
        if (!list) {
          const res = await base44.functions.invoke('suggestAddresses', { query: q });
          list = res.data?.suggestions || [];
          suggestionCache.set(key, list);
        }
        if (id !== reqId.current) return;
        setSuggestions(list);
        setActive(-1);
        setOpen(list.length > 0);
      } catch {
        if (id === reqId.current) setSuggestions([]);
      } finally {
        if (id === reqId.current) setLoading(false);
      }
    }, 600);
    return () => clearTimeout(t);
  }, [value]);

  useEffect(() => {
    const onDoc = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const pick = (s) => {
    skipNext.current = true;
    setOpen(false);
    setSuggestions([]);
    onSelect?.(s);
  };

  const onKeyDown = (e) => {
    if (!open || !suggestions.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => (a + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => (a <= 0 ? suggestions.length - 1 : a - 1));
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      pick(suggestions[active]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div ref={wrapRef} className="relative flex items-center gap-1">
      <div className="relative flex-1">
        <MapPin className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => suggestions.length > 0 && setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          className={inputClassName || "h-8 text-xs pl-7 pr-7"}
          autoComplete="off"
        />
        {loading && <Loader2 className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 animate-spin text-muted-foreground" />}
      </div>
      {onRemove && (
        <button type="button" onClick={onRemove} className="text-muted-foreground hover:text-foreground" title="Remove stop">
          <X className="w-3.5 h-3.5" />
        </button>
      )}
      {open && suggestions.length > 0 && (
        <ul className="absolute z-50 left-0 right-5 top-full mt-1 max-h-56 overflow-auto rounded-md border border-border bg-popover shadow-md">
          {suggestions.map((s, i) => (
            <li key={`${s.label}-${i}`}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(s)}
                className={`w-full text-left px-2.5 py-1.5 text-xs flex items-start gap-1.5 ${
                  i === active ? 'bg-accent text-accent-foreground' : 'hover:bg-muted'
                }`}
              >
                <MapPin className="w-3 h-3 mt-0.5 shrink-0 opacity-60" />
                <span>{s.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}