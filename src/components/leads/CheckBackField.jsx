import React from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';

const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10); };

/**
 * New UI (owner, 2026-12-14, O29): "Check back on" for a lead put On Hold or Pending. The user
 * must answer: a date, or "Not sure". Needs attention skips the lead until the date.
 * value: { hold_check_back_date, hold_check_back_unsure }; onChange gets the same shape.
 */
export default function CheckBackField({ value = {}, onChange, error = false, className = '' }) {
  const date = value.hold_check_back_date || '';
  const unsure = value.hold_check_back_unsure === true;
  const missing = error && !date && !unsure;
  return (
    <div className={className} data-testid="check-back-field">
      <Label className="text-xs text-muted-foreground mb-1.5 block">Check back on *</Label>
      <div className="flex flex-wrap items-center gap-3">
        <Input
          type="date"
          min={tomorrow()}
          value={date}
          disabled={unsure}
          onChange={(e) => onChange({ hold_check_back_date: e.target.value, hold_check_back_unsure: false })}
          className={`w-44 bg-background text-foreground ${missing ? 'border-destructive' : ''}`}
          data-testid="check-back-date"
        />
        <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
          <Checkbox
            checked={unsure}
            onCheckedChange={(c) => onChange({ hold_check_back_date: '', hold_check_back_unsure: c === true })}
            data-testid="check-back-unsure"
          />
          Not sure
        </label>
      </div>
      <p className={`text-xs mt-1 ${missing ? 'text-destructive' : 'text-muted-foreground'}`}>
        {missing ? 'Pick a date, or tick "Not sure".' : 'Needs attention leaves the lead alone until this date.'}
      </p>
    </div>
  );
}
