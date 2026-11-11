import React from 'react';
import { CalendarClock, Package, AlertTriangle, Check } from 'lucide-react';

/**
 * Who a job message can be routed to. Escalations go to Anthony Bruni.
 */
export const RECIPIENT_OPTIONS = [
  {
    value: 'Scheduling',
    label: 'Scheduling',
    hint: 'Start dates, access, deliveries',
    icon: CalendarClock,
    active: 'border-blue-300 bg-blue-50 text-blue-800',
    dot: 'bg-blue-500',
  },
  {
    value: 'Purchasing',
    label: 'Purchasing',
    hint: 'Materials, POs, ETAs',
    icon: Package,
    active: 'border-emerald-300 bg-emerald-50 text-emerald-800',
    dot: 'bg-emerald-500',
  },
  {
    value: 'Escalations',
    label: 'Anthony Bruni',
    hint: 'Escalations only',
    icon: AlertTriangle,
    active: 'border-amber-300 bg-amber-50 text-amber-900',
    dot: 'bg-amber-500',
  },
];

const BY_VALUE = Object.fromEntries(RECIPIENT_OPTIONS.map(o => [o.value, o]));

/** Multi-select chips for choosing one or more recipients of a job message. */
export function RecipientPicker({ value = [], onChange, disabled }) {
  const toggle = (v) =>
    onChange(value.includes(v) ? value.filter(x => x !== v) : [...value, v]);

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mr-0.5">To</span>
      {RECIPIENT_OPTIONS.map(opt => {
        const Icon = opt.icon;
        const on = value.includes(opt.value);
        return (
          <button
            key={opt.value}
            type="button"
            disabled={disabled}
            aria-pressed={on}
            title={opt.hint}
            onClick={() => toggle(opt.value)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
              on ? opt.active : 'border-border bg-background text-muted-foreground hover:bg-muted'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {opt.label}
            {on && <Check className="w-3 h-3.5" />}
          </button>
        );
      })}
    </div>
  );
}

/** Read-only chips showing who a sent message was routed to. */
export function RecipientChips({ recipients = [] }) {
  const list = (recipients || []).filter(r => BY_VALUE[r]);
  if (list.length === 0) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span className="text-[10px] text-muted-foreground">To</span>
      {list.map(r => (
        <span key={r} className="inline-flex items-center gap-1 text-[10px] font-medium text-foreground/80">
          <span className={`w-1.5 h-1.5 rounded-full ${BY_VALUE[r].dot}`} />
          {r === 'Escalations' ? 'Anthony Bruni (Escalations)' : r}
        </span>
      ))}
    </span>
  );
}