import * as React from "react"

import { cn } from "@/lib/utils"

const Input = React.forwardRef(({ className, type, ...props }, ref) => {
  const isNumber = type === 'number';
  return (
    (<input
      type={isNumber ? 'text' : type}
      inputMode={isNumber ? 'decimal' : undefined}
      pattern={isNumber ? '[0-9]*[.,]?[0-9]*' : undefined}
      onKeyDown={isNumber ? (e) => {
        const allowed = ['Backspace','Delete','Tab','Escape','Enter','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','.'];
        if (allowed.includes(e.key)) return;
        if (e.key === '.' && e.currentTarget.value.includes('.')) { e.preventDefault(); return; }
        if (!/^[0-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey) e.preventDefault();
      } : undefined}
      className={cn(
        "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        className
      )}
      ref={ref}
      {...props} />)
  );
})
Input.displayName = "Input"

export { Input }