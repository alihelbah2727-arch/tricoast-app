import React from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ArrowRight } from 'lucide-react';

/**
 * One area block on the Reporting overview: a titled list of label/value rows
 * plus a single action that jumps to the detailed report for that area.
 */
export default function OverviewSection({ title, icon: Icon, rows, action, onAction }) {
  return (
    <Card className="p-5 flex flex-col">
      <div className="flex items-center gap-2 mb-3">
        <Icon className="w-4 h-4 text-primary" />
        <h3 className="text-sm font-semibold">{title}</h3>
      </div>
      <div className="space-y-2 flex-1">
        {rows.map((row) => (
          <div key={row.label} className="flex items-baseline justify-between gap-3 text-sm">
            <span className="text-muted-foreground">{row.label}</span>
            <span className={`font-medium tabular-nums ${row.tone || ''}`}>{row.value}</span>
          </div>
        ))}
      </div>
      {action && (
        <Button
          variant="ghost"
          size="sm"
          className="mt-3 self-start gap-1 px-2 text-primary hover:text-primary"
          onClick={onAction}
        >
          {action} <ArrowRight className="w-3.5 h-3.5" />
        </Button>
      )}
    </Card>
  );
}