import React from 'react';
import { Badge } from '@/components/ui/badge';
import { CalendarDays, Database } from 'lucide-react';

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`;
  return `${(value / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export default function RecoveryPointList({ points, selectedPrefix, onSelect }) {
  if (!points.length) {
    return <p className="text-sm text-muted-foreground">No verified recovery points are available yet.</p>;
  }
  return (
    <div className="max-h-72 overflow-y-auto rounded-md border divide-y">
      {points.map((point) => {
        const active = point.prefix === selectedPrefix;
        return (
          <button
            key={`${point.kind}-${point.prefix}`}
            type="button"
            onClick={() => onSelect(point)}
            className={`w-full flex items-center gap-3 px-3 py-2 text-left text-sm hover:bg-muted/50 ${active ? 'bg-primary/10' : ''}`}
          >
            <CalendarDays className="w-4 h-4 text-muted-foreground shrink-0" />
            <span className="font-medium">{point.date}</span>
            <Badge variant={point.kind === 'monthly' ? 'default' : 'secondary'} className="capitalize">{point.kind}</Badge>
            <span className="text-xs text-muted-foreground capitalize">{point.trigger}</span>
            <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
              <Database className="w-3.5 h-3.5" />
              {point.records ? `${point.records.toLocaleString()} records · ` : ''}{formatBytes(point.bytes)}
            </span>
          </button>
        );
      })}
    </div>
  );
}