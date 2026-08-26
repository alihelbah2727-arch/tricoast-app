import { useState } from 'react';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { Button } from '@/components/ui/button';
import { ChevronDown, Check } from 'lucide-react';

export default function MobileSelect({ value, onValueChange, placeholder, options, className }) {
  const [open, setOpen] = useState(false);
  const label = options.find(o => o.value === value)?.label ?? '';
  // Radix Select does not allow empty-string SelectItem values, so map "" to a
  // sentinel for the desktop dropdown and translate it back on change.
  const EMPTY = '__empty__';
  const toRadixValue = (v) => (v === '' ? EMPTY : v);
  const fromRadixValue = (v) => (v === EMPTY ? '' : v);

  return (
    <>
      {/* Mobile / tablet: bottom-sheet selector */}
      <div className="lg:hidden">
        <Button type="button" variant="outline" onClick={() => setOpen(true)} className={`w-full justify-between font-normal ${className || ''}`}>
          <span className={label ? '' : 'text-muted-foreground'}>{label || placeholder}</span>
          <ChevronDown className="w-4 h-4 opacity-50" />
        </Button>
        <Drawer open={open} onOpenChange={setOpen}>
          <DrawerContent className="max-h-[70vh]">
            <DrawerHeader className="pb-2">
              <DrawerTitle>{placeholder || 'Select'}</DrawerTitle>
            </DrawerHeader>
            <div className="overflow-y-auto px-4 pb-6 space-y-1 overscroll-contain">
              {options.map(o => (
                <button
                  key={o.value || EMPTY}
                  type="button"
                  onClick={() => { onValueChange?.(o.value); setOpen(false); }}
                  className={`w-full text-left px-4 rounded-lg text-sm min-h-[44px] flex items-center justify-between ${o.value === value ? 'bg-primary/10 text-primary font-medium' : 'hover:bg-muted'}`}
                >
                  <span>{o.label}</span>
                  {o.value === value && <Check className="w-4 h-4" />}
                </button>
              ))}
            </div>
          </DrawerContent>
        </Drawer>
      </div>

      {/* Desktop: standard shadcn select (unchanged) */}
      <div className="hidden lg:block">
        <Select value={toRadixValue(value)} onValueChange={v => onValueChange?.(fromRadixValue(v))}>
          <SelectTrigger className={className}><SelectValue placeholder={placeholder} /></SelectTrigger>
          <SelectContent>
            {options.map(o => <SelectItem key={o.value || EMPTY} value={toRadixValue(o.value)}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
    </>
  );
}