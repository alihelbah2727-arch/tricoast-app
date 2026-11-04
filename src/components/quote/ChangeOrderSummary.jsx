import React from 'react';
import { formatCurrency } from '@/lib/quoteUtils';

/**
 * Original / approved changes / credits / revised job value for one job family.
 * Same numbers as lib/jobRollup uses for dashboards, KPIs, reports and commissions.
 */
export default function ChangeOrderSummary({ family }) {
  if (!family) return null;

  const tiles = [
    { label: 'Original contract value', value: formatCurrency(family.originalValue), tone: 'text-foreground' },
    { label: 'Approved changes', value: `+${formatCurrency(family.approvedChanges)}`, tone: family.approvedChanges ? 'text-emerald-700' : 'text-muted-foreground' },
    { label: 'Credits', value: `−${formatCurrency(family.creditsAbs)}`, tone: family.creditsAbs ? 'text-amber-700' : 'text-muted-foreground' },
    { label: 'Revised job value', value: formatCurrency(family.revisedValue), tone: 'text-primary' },
  ];

  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {tiles.map((tile) => (
        <div key={tile.label} className="rounded-lg border bg-background p-3">
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{tile.label}</p>
          <p className={`text-lg font-bold ${tile.tone}`}>{tile.value}</p>
        </div>
      ))}
    </div>
  );
}