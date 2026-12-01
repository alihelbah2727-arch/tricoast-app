import React from 'react';
import { cn } from '@/lib/utils';

/**
 * Horizontal, always-visible service filter for the quote catalog. Sits pinned
 * above the scrolling item list so the chosen group stays reachable while
 * scrolling, without opening a menu.
 */
export default function CatalogServiceFilter({
  services = [],
  value = 'all',
  onChange,
  disabled = false,
  labels = {},
  allLabel = 'All services',
}) {
  // The value stays the section's stored title; only the chip text is localised.
  const options = [
    { value: 'all', label: allLabel },
    ...services.map((name) => ({ value: name, label: labels[name] || name })),
  ];

  return (
    <div className="sticky top-0 z-10 border-b bg-background px-3 py-2">
      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Service filter">
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="tab"
              aria-selected={active}
              disabled={disabled}
              onClick={() => onChange?.(option.value)}
              className={cn(
                'h-7 shrink-0 whitespace-nowrap rounded-full border px-3 text-xs transition-colors',
                active
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-input bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground',
                disabled && 'cursor-not-allowed opacity-60',
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}