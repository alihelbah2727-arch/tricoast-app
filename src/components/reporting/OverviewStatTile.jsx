import React from 'react';
import { Card } from '@/components/ui/card';

/**
 * One headline number on the Reporting overview — label, big value, optional
 * supporting line and icon. Purely presentational.
 */
export default function OverviewStatTile({ label, value, sub, icon: Icon, tone = 'text-foreground' }) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground truncate">{label}</p>
          <p className={`text-2xl font-semibold mt-1 tabular-nums ${tone}`}>{value}</p>
          {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
        </div>
        {Icon && <Icon className={`w-4 h-4 shrink-0 opacity-60 ${tone}`} />}
      </div>
    </Card>
  );
}