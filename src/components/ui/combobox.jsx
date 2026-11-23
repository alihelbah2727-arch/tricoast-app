import * as React from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export function Combobox({ options = [], value, onValueChange, onChange, placeholder = "Select...", searchPlaceholder = "Search...", emptyText = "No results found.", disabled = false, className, onOpenChange, onSearchChange }) {
  const handleChange = onValueChange || onChange;
  const [open, setOpen] = React.useState(false);
  const listRef = React.useRef(null);

  // A dialog's scroll lock swallows wheel events for content portalled outside
  // it, so when the browser did not move the list itself, the list is scrolled here.
  const handleListWheel = (e) => {
    const el = listRef.current;
    if (!el) return;
    const before = el.scrollTop;
    const delta = e.deltaY;
    requestAnimationFrame(() => {
      if (el.scrollTop === before) el.scrollTop = before + delta;
    });
  };

  const selected = options.find(o => o.value === value);

  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); onOpenChange?.(next); }}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn("w-full justify-between font-normal", className)}
        >
          <span className="truncate">{selected ? selected.label : placeholder}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
        <Command shouldFilter={!onSearchChange}>
          <CommandInput placeholder={searchPlaceholder} onValueChange={onSearchChange} />
          <CommandList ref={listRef} onWheel={handleListWheel}>
            <CommandEmpty>{emptyText}</CommandEmpty>
            <CommandGroup>
              {options.map(opt => (
                <CommandItem
                  key={opt.value}
                  value={opt.label}
                  onSelect={() => {
                    handleChange(opt.value);
                    setOpen(false);
                  }}
                >
                  <Check className={cn("mr-2 h-4 w-4", value === opt.value ? "opacity-100" : "opacity-0")} />
                  {opt.label}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}