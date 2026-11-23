import React from 'react';
import { Clock, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from '@/components/ui/select';
import { START_OPTIONS, END_OPTIONS, normalizeRange } from '@/lib/dayHours';

/**
 * Compact per-weekday visible-hours control for the Master Calendar day view.
 * Shows the weekday whose day is open and lets the user pick the hours drawn.
 */
export default function DayHoursBar({ weekdayLabel, value, onChange, onReset }) {
  return (
    <div className="flex flex-wrap items-center gap-2 pb-3 mb-3 border-b border-border">
      <span className="text-xs font-semibold flex items-center gap-1.5 text-muted-foreground">
        <Clock className="w-3.5 h-3.5" /> {weekdayLabel} hours
      </span>
      <div className="flex items-center gap-1.5">
        <Select
          value={value.start}
          onValueChange={(v) => onChange(normalizeRange(v, value.end))}
        >
          <SelectTrigger className="h-8 w-[94px] text-xs" aria-label={`${weekdayLabel} start time`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {START_OPTIONS.map((h) => (
              <SelectItem key={h} value={h} className="text-xs">{h}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-xs text-muted-foreground">to</span>
        <Select
          value={value.end}
          onValueChange={(v) => onChange(normalizeRange(value.start, v))}
        >
          <SelectTrigger className="h-8 w-[94px] text-xs" aria-label={`${weekdayLabel} end time`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {END_OPTIONS.map((h) => (
              <SelectItem key={h} value={h} className="text-xs">{h}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button
        variant="ghost"
        size="sm"
        onClick={onReset}
        className="h-8 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground"
        title={`Reset ${weekdayLabel} to 08:00–18:00`}
      >
        <RotateCcw className="w-3 h-3" /> Reset
      </Button>
    </div>
  );
}