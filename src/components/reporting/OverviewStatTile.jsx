import React from 'react';
import { Card } from '@/components/ui/card';

/**
 * One headline number on the Reporting overview — label, big value, optional
 * supporting line and icon. Clicking it expands the matching report details.
 */
export default function OverviewStatTile({ label, value, sub, icon: Icon, tone = 'text-foreground', expanded, onClick }) {
  return (
    <Card
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={onClick ? (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      } : undefined}
      className={`group p-4 transition-all ${onClick ? 'cursor-pointer hover:border-primary/40 hover:shadow-md' : ''} ${expanded ? 'border-primary/50 ring-1 ring-primary/20' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground truncate">{label}</p>
          <p className={`text-2xl font-semibold mt-1 tabular-nums ${tone}`}>{value}</p>
          {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
        </div>
        {Icon && <Icon className={`w-4 h-4 shrink-0 opacity-60 ${tone}`} />}
      </div>
      {onClick && (
        <p className={`text-[10px] uppercase tracking-wide mt-2 transition-opacity ${expanded ? 'text-primary opacity-100' : 'text-primary/70 opacity-0 group-hover:opacity-100'}`}>
          {expanded ? 'Records shown below' : 'View records →'}
        </p>
      )}
    </Card>
  );
}