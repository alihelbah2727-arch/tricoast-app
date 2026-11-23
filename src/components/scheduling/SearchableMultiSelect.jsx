import * as React from "react";
import { Check, ChevronsUpDown, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * Compact searchable multi-select used by the Gantt chart filters.
 * `values` is the array of selected option values; `onChange` receives the next array.
 */
export default function SearchableMultiSelect({
  options = [],
  values = [],
  onChange,
  placeholder = "All",
  searchPlaceholder = "Search…",
  emptyText = "No results found.",
  className,
}) {
  const [open, setOpen] = React.useState(false);
  const listRef = React.useRef(null);
  const selected = React.useMemo(() => new Set(values), [values]);

  // A dialog's scroll lock swallows wheel events for portalled content, so when the
  // browser did not move the list itself, the list is scrolled here.
  const handleListWheel = (e) => {
    const el = listRef.current;
    if (!el) return;
    const before = el.scrollTop;
    const delta = e.deltaY;
    requestAnimationFrame(() => {
      if (el.scrollTop === before) el.scrollTop = before + delta;
    });
  };

  const toggle = (value) => {
    const next = new Set(selected);
    if (next.has(value)) next.delete(value); else next.add(value);
    onChange(Array.from(next));
  };

  const label = selected.size === 0
    ? placeholder
    : selected.size === 1
      ? (options.find(o => selected.has(o.value))?.label || placeholder)
      : `${selected.size} selected`;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          role="combobox"
          aria-expanded={open}
          className={cn("h-8 w-full justify-between gap-1 px-2 font-normal text-xs", className)}
        >
          <span className={cn("truncate", selected.size === 0 && "text-muted-foreground")}>{label}</span>
          <span className="flex shrink-0 items-center gap-1">
            {selected.size > 0 && (
              <X
                className="h-3.5 w-3.5 opacity-50 hover:opacity-100"
                onClick={(e) => { e.stopPropagation(); e.preventDefault(); onChange([]); }}
              />
            )}
            <ChevronsUpDown className="h-3.5 w-3.5 opacity-50" />
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] min-w-[220px] p-0" align="start">
        <Command>
          <CommandInput placeholder={searchPlaceholder} className="h-8 text-xs" />
          <CommandList ref={listRef} onWheel={handleListWheel} className="max-h-64">
            <CommandEmpty className="py-4 text-xs">{emptyText}</CommandEmpty>
            <CommandGroup>
              {options.map(opt => (
                <CommandItem
                  key={opt.value}
                  value={opt.label}
                  onSelect={() => toggle(opt.value)}
                  className="text-xs"
                >
                  <Check className={cn("mr-2 h-3.5 w-3.5", selected.has(opt.value) ? "opacity-100" : "opacity-0")} />
                  <span className="truncate">{opt.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}