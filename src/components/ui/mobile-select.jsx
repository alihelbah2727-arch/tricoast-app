"use client"

import * as React from "react"
import { ChevronDown, Check } from "lucide-react"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Drawer, DrawerContent, DrawerTrigger } from "@/components/ui/drawer"
import { cn } from "@/lib/utils"

/**
 * MobileSelect — Radix Select on desktop, vaul bottom-sheet on mobile (<768px).
 *
 * Drop-in alternative to <Select> for option lists. Pass an `options` array of
 * { value, label, disabled? } instead of <SelectItem> children so the same set
 * can render in both the dropdown and the bottom sheet.
 *
 * Props:
 *  - value, onValueChange, placeholder: standard Radix Select semantics
 *  - options: [{ value: string, label: string, disabled?: boolean }]
 *  - triggerClassName: applied to the trigger (desktop SelectTrigger + mobile button)
 *  - contentClassName: applied to the desktop SelectContent
 *  - disabled, ariaLabel
 */
function useIsMobile(breakpoint = 768) {
  const [isMobile, setIsMobile] = React.useState(() =>
    typeof window !== "undefined" && window.matchMedia
      ? window.matchMedia(`(max-width: ${breakpoint - 1}px)`).matches
      : false
  )
  React.useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return
    const mql = window.matchMedia(`(max-width: ${breakpoint - 1}px)`)
    const handler = (e) => setIsMobile(e.matches)
    mql.addEventListener("change", handler)
    return () => mql.removeEventListener("change", handler)
  }, [breakpoint])
  return isMobile
}

export function MobileSelect({
  value,
  onValueChange,
  options = [],
  placeholder,
  triggerClassName,
  contentClassName,
  disabled,
  ariaLabel,
}) {
  const isMobile = useIsMobile()
  const selected = options.find((o) => o.value === value)

  if (!isMobile) {
    return (
      <Select value={value} onValueChange={onValueChange} disabled={disabled}>
        <SelectTrigger className={triggerClassName} aria-label={ariaLabel}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent className={contentClassName}>
          {options.map((opt) => (
            <SelectItem key={opt.value} value={opt.value} disabled={opt.disabled}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    )
  }

  return <MobileSheetSelect
    value={value}
    onValueChange={onValueChange}
    options={options}
    placeholder={placeholder}
    triggerClassName={triggerClassName}
    disabled={disabled}
    ariaLabel={ariaLabel}
    selected={selected}
  />
}

function MobileSheetSelect({
  value,
  onValueChange,
  options,
  placeholder,
  triggerClassName,
  disabled,
  ariaLabel,
  selected,
}) {
  const [open, setOpen] = React.useState(false)

  return (
    <Drawer open={open} onOpenChange={setOpen}>
      <DrawerTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={ariaLabel}
          className={cn(
            "flex h-9 w-full items-center justify-between whitespace-nowrap rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm ring-offset-background focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50 [&>span]:line-clamp-1",
            triggerClassName
          )}
        >
          <span className={cn("truncate", !selected && "text-muted-foreground")}>
            {selected ? selected.label : placeholder}
          </span>
          <ChevronDown className="h-4 w-4 opacity-50" />
        </button>
      </DrawerTrigger>
      <DrawerContent className="max-h-[88dvh]">
        <div className="mx-auto w-full max-w-md px-4 pb-8 pt-2">
          {placeholder && (
            <p className="mb-1 text-sm font-medium text-muted-foreground">{placeholder}</p>
          )}
          <div className="max-h-[64dvh] overflow-y-auto overscroll-contain">
            {options.map((opt) => (
              <button
                key={opt.value}
                type="button"
                disabled={opt.disabled}
                onClick={() => {
                  onValueChange?.(opt.value)
                  setOpen(false)
                }}
                className={cn(
                  "flex w-full items-center justify-between rounded-md px-4 py-3 text-left text-base transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50",
                  opt.value === value && "bg-accent font-medium"
                )}
              >
                {opt.label}
                {opt.value === value && <Check className="h-4 w-4 text-primary" />}
              </button>
            ))}
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  )
}

export default MobileSelect