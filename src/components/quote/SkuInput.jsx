import React, { useState, useRef, useEffect } from 'react';
import { Input } from '@/components/ui/input';
import { ChevronDown, Package, X } from 'lucide-react';

// SKU field with a dropdown to pick "Customer Supplied". Choosing it fills the
// SKU value so the material line is no longer flagged incomplete for a missing
// SKU (customer is providing the material — no real SKU to record).
// The dropdown always offers a "Clear" option so the user can revert back to a
// free-text SKU after selecting "Customer Supplied".
export default function SkuInput({ value, onChange, disabled, className = 'h-7 text-xs px-2', placeholder = 'SKU' }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const isCustomerSupplied = value === 'Customer Supplied';
  const hasValue = !!(value && String(value).trim() !== '');

  return (
    <div ref={containerRef} className="relative flex items-stretch w-full">
      <Input
        className={`${className} rounded-r-none ${isCustomerSupplied ? 'bg-teal-50 border-teal-300 text-teal-800 font-medium' : ''}`}
        value={isCustomerSupplied ? 'Customer Supplied' : (value || '')}
        onChange={e => {
          // Typing replaces the "Customer Supplied" marker with free text.
          onChange(e.target.value);
        }}
        placeholder={placeholder}
        readOnly={disabled}
        disabled={disabled}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(o => !o)}
        className={`flex items-center justify-center w-7 rounded-r-md border border-l-0 border-input shrink-0 transition-colors ${
          disabled ? 'opacity-50 cursor-not-allowed bg-muted' : 'bg-muted/40 hover:bg-accent/20 text-foreground'
        }`}
        title="SKU options"
        aria-label="SKU options"
      >
        <ChevronDown className="w-3.5 h-3.5" />
      </button>
      {open && !disabled && containerRef.current && (
        <div
          className="fixed z-50 bg-popover border border-border rounded-md shadow-lg min-w-[200px]"
          style={{
            top: containerRef.current.getBoundingClientRect().bottom + 4,
            left: containerRef.current.getBoundingClientRect().left,
          }}
        >
          <button
            type="button"
            onMouseDown={e => { e.preventDefault(); onChange('Customer Supplied'); setOpen(false); }}
            className={`flex items-center gap-2 w-full px-2.5 py-2 text-xs text-left hover:bg-accent/10 ${isCustomerSupplied ? 'bg-teal-50 text-teal-800 font-medium' : 'text-foreground'}`}
          >
            <Package className="w-3.5 h-3.5 shrink-0" />
            <span>Customer Supplied</span>
          </button>
          {hasValue && (
            <button
              type="button"
              onMouseDown={e => { e.preventDefault(); onChange(''); setOpen(false); }}
              className="flex items-center gap-2 w-full px-2.5 py-2 text-xs text-left text-muted-foreground hover:bg-accent/10 border-t border-border"
            >
              <X className="w-3.5 h-3.5 shrink-0 opacity-60" />
              <span>{isCustomerSupplied ? 'Clear (use custom SKU)' : 'Clear SKU'}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}