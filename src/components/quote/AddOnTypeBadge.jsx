import React from 'react';
import { getAddOnType, ADD_ON_TYPE_BADGES } from '@/lib/quoteUtils';

/**
 * Renders the add-on type badge (AFS / CR / A+) for a quote, or nothing for regular quotes.
 * Used in QuotesDashboard rows and Scheduling hub cards.
 */
export default function AddOnTypeBadge({ quote, className = '' }) {
  const type = getAddOnType(quote);
  if (!type) return null;
  const cfg = ADD_ON_TYPE_BADGES[type];
  if (!cfg) return null;
  return (
    <span
      title={cfg.title}
      className={`inline-flex items-center px-1.5 py-0.5 rounded-full border text-[10px] font-semibold leading-none ${cfg.cls} ${className}`}
    >
      {cfg.label}
    </span>
  );
}