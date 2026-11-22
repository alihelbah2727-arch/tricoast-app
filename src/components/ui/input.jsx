import * as React from "react"

import { cn } from "@/lib/utils"

const Input = React.forwardRef(({ className, type, onChange, ...props }, ref) => {
  const isNumber = type === 'number';
  const isEmail = type === 'email';

  // Email autocorrect: normalize the typed value to trimmed lowercase on every
  // change so canonical addresses are saved and routed consistently across the OS.
  const handleChange = (e) => {
    if (isEmail) {
      const raw = e.target.value;
      const normalized = raw.toLowerCase().trim();
      if (normalized !== raw) e.target.value = normalized;
    }
    onChange?.(e);
  };

  return (
    (<input
      type={isNumber ? 'text' : type}
      inputMode={isNumber ? 'decimal' : undefined}
      className={cn(
        "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        className
      )}
      ref={ref}
      onChange={isEmail ? handleChange : onChange}
      {...props} />)
  );
})
Input.displayName = "Input"

export { Input }