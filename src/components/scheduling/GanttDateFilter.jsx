import React, { useState } from 'react';
import { format } from 'date-fns';
import { CalendarDays, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';

/** Single-date filter for the Gantt chart — shows only bars running on that day. */
export default function GanttDateFilter({ value, onChange }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="flex items-center">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className={`h-8 text-xs gap-1.5 ${value ? 'border-primary/60 text-primary' : ''}`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            {value ? format(value, 'MMM d, yyyy') : 'Any date'}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            selected={value || undefined}
            onSelect={(d) => { onChange(d ? new Date(d) : null); if (d) setOpen(false); }}
            initialFocus
          />
        </PopoverContent>
      </Popover>
      {value && (
        <button
          type="button"
          onClick={() => onChange(null)}
          className="ml-1 text-muted-foreground hover:text-foreground"
          title="Clear date"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}