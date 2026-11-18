import React from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Repeat } from 'lucide-react';
import { buildOccurrenceDates, describeRecurrence } from '@/lib/meetingRecurrence';

/**
 * Recurrence controls for the virtual meeting form: off / daily / weekly /
 * monthly on a custom interval, always ending on a chosen date. The summary line
 * shows exactly how many meetings will be created before anything is saved.
 */
export default function RecurrenceFields({
  startDate,
  enabled,
  onEnabledChange,
  frequency,
  interval,
  until,
  onFrequencyChange,
  onIntervalChange,
  onUntilChange,
}) {
  const plan = enabled
    ? buildOccurrenceDates({ startDate, frequency, interval, until })
    : { dates: [] };
  const count = (plan.dates || []).length;

  return (
    <div className="rounded-lg border border-border bg-muted/20 p-3">
      <label className="flex items-center gap-2 cursor-pointer select-none">
        <Checkbox checked={enabled} onCheckedChange={(v) => onEnabledChange(!!v)} />
        <span className="text-xs font-medium flex items-center gap-1.5">
          <Repeat className="w-3.5 h-3.5" /> Repeat this meeting
        </span>
      </label>

      {enabled && (
        <div className="mt-3 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-[11px] text-muted-foreground">Repeats</Label>
              <Select value={frequency} onValueChange={onFrequencyChange}>
                <SelectTrigger className="mt-1 h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="daily">Daily</SelectItem>
                  <SelectItem value="weekly">Weekly</SelectItem>
                  <SelectItem value="monthly">Monthly</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-[11px] text-muted-foreground">
                Every {frequency === 'daily' ? 'days' : frequency === 'monthly' ? 'months' : 'weeks'}
              </Label>
              <Input
                type="number"
                min={1}
                max={12}
                value={interval}
                onChange={(e) => onIntervalChange(e.target.value)}
                className="mt-1 h-8 text-xs"
              />
            </div>
          </div>

          <div>
            <Label className="text-[11px] text-muted-foreground">Repeat until</Label>
            <input
              type="date"
              value={until || ''}
              onChange={(e) => onUntilChange(e.target.value)}
              className="mt-1 flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>

          {plan.error ? (
            <p className="text-[11px] text-red-600">{plan.error}</p>
          ) : (
            <p className="text-[11px] text-muted-foreground">
              <span className="font-medium text-foreground">{count} {count === 1 ? 'meeting' : 'meetings'}</span>
              {' · '}{describeRecurrence({ frequency, interval, until })}
              {plan.truncated ? ` · the first ${count} are created, so shorten the range for more` : ''}
            </p>
          )}
        </div>
      )}
    </div>
  );
}