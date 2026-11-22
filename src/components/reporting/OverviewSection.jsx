import React from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ArrowRight, ChevronDown } from 'lucide-react';

/**
 * One area block on the Reporting overview: a titled list of label/value rows
 * plus a single action that jumps to the detailed report for that area.
 * Clicking the card itself expands that area's report details inline.
 */
export default function OverviewSection({ title, icon: Icon, rows, action, onAction, expanded, onToggle }) {
  return (
    <Card
      role={onToggle ? 'button' : undefined}
      tabIndex={onToggle ? 0 : undefined}
      onClick={onToggle}
      onKeyDown={onToggle ? (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onToggle();
        }
      } : undefined}
      className={`p-5 flex flex-col transition-all ${onToggle ? 'cursor-pointer hover:border-primary/40 hover:shadow-md' : ''} ${expanded ? 'border-primary/50 ring-1 ring-primary/20' : ''}`}
    >
      <div className="flex items-center gap-2 mb-3">
        <Icon className="w-4 h-4 text-primary" />
        <h3 className="text-sm font-semibold flex-1">{title}</h3>
        {onToggle && (
          <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${expanded ? 'rotate-180' : ''}`} />
        )}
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
          onClick={(e) => {
            e.stopPropagation();
            onAction?.();
          }}
        >
          {action} <ArrowRight className="w-3.5 h-3.5" />
        </Button>
      )}
    </Card>
  );
}