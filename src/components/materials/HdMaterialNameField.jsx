import React, { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Store } from 'lucide-react';
import HdMaterialPanel from '@/components/quote/HdMaterialPanel';

/**
 * Material name field used by the purchasing flows (purchase orders, standalone
 * POs, PO generation, send-PO rows). Typing still edits the material name
 * exactly as before; the orange Home Depot button beside it opens the very same
 * Home Depot Canada catalog panel the quote builder uses, and picking a product
 * hands its name, SKU, price and description back to the caller.
 */
export default function HdMaterialNameField({
  value,
  onChange,
  onPick,
  placeholder = 'Material name',
  className = 'h-8 text-sm',
  disabled,
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="flex items-center gap-1 min-w-0">
      <Input
        value={value || ''}
        placeholder={placeholder}
        disabled={disabled}
        onChange={e => onChange?.(e.target.value)}
        className={`${className} flex-1 min-w-0`}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="shrink-0 w-6 flex items-center justify-center self-stretch rounded border border-orange-300 bg-orange-50 text-orange-700 hover:bg-orange-100 disabled:opacity-50"
        title="Search Home Depot"
      >
        <Store className="w-3 h-3" />
      </button>

      <HdMaterialPanel open={open} onOpenChange={setOpen} onSelect={(product) => onPick?.(product)} />
    </div>
  );
}