// Sales search — a single search box that filters the list below it in place.
// It never opens a results dropdown: the typed term is passed up (debounced)
// and the lead or quote table beneath it narrows to the matches.
import React, { useState, useEffect, useRef } from 'react';
import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useLanguage } from '@/lib/LanguageContext';

const PLACEHOLDERS = {
  lead: 'Search leads by #, name, phone or Booking ID…',
  quote: 'Search quotes by customer name…',
};

export default function SalesSearchField({ scope = 'quote', value = '', onChange }) {
  const { label } = useLanguage();
  const [text, setText] = useState(value || '');
  const lastSent = useRef(value || '');

  // Keep the box in step when the parent clears or replaces the term.
  useEffect(() => {
    if ((value || '') !== lastSent.current) {
      lastSent.current = value || '';
      setText(value || '');
    }
  }, [value]);

  // Debounce so typing narrows the table without firing a read per keystroke.
  useEffect(() => {
    const t = setTimeout(() => {
      const next = text.trim();
      if (next !== lastSent.current) {
        lastSent.current = next;
        onChange?.(next);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [text, onChange]);

  const clear = () => {
    setText('');
    lastSent.current = '';
    onChange?.('');
  };

  return (
    <div className="relative w-full">
      <Search className="w-5 h-5 absolute left-4 top-1/2 -translate-y-1/2 text-[#e65f2e] pointer-events-none" />
      <Input
        value={text}
        onChange={e => setText(e.target.value)}
        placeholder={label(PLACEHOLDERS[scope] || PLACEHOLDERS.quote)}
        className="pl-12 pr-10 h-[46px] text-base font-semibold rounded-[14px] border-[#ddd4c7] bg-white shadow-[0_6px_18px_rgba(37,35,31,.06)] text-[#25231f] focus-visible:border-[#e65f2e] focus-visible:ring-[3px] focus-visible:ring-[rgba(230,95,46,.2)]"
        aria-label={label(scope === 'lead' ? 'Search leads' : 'Search quotes')}
      />
      {text && (
        <button
          type="button"
          onMouseDown={e => e.preventDefault()}
          onClick={clear}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1"
          aria-label="Clear search"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}