// Job Access Info card on the Lead Details panel — editable site access details
// (buzz code, lockbox, concierge, secondary contact, parking).
// Collapsed by default on phones so the overview stays short; open on desktop where
// there is room for the fields.
import { useState } from 'react';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { ChevronDown, KeyRound } from 'lucide-react';

const fieldClass = "w-full min-h-[44px] text-base sm:min-h-0 sm:text-xs border border-input rounded-md px-2 py-2 sm:py-[3px] bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-ring";

const isDesktop = () =>
  typeof window !== 'undefined' && window.matchMedia('(min-width: 640px)').matches;

export default function LeadJobAccessInfo({ lead, onSave, hasSoldJob = false }) {
  // New UI: the crew needs this once a job is sold. Before that it stays folded unless
  // something has already been entered (a buzz code for the site visit, for example).
  const filled = Boolean(lead && (lead.buzz_code || lead.lockbox_code || lead.secondary_contact || lead.parking || lead.parking_info || lead.concierge_info || lead.has_concierge));
  const [open, setOpen] = useState(() => isDesktop() && (hasSoldJob || filled));
  if (!lead) return null;

  return (
    <div className="rounded-lg border border-border bg-muted/20 px-3 py-2">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen(o => !o)}
          aria-expanded={open}
          className="flex min-h-[44px] flex-1 items-center gap-1.5 text-left sm:min-h-0"
        >
          <KeyRound className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
          <span className="text-xs font-semibold">Job Access Info</span>
          <ChevronDown className={`w-3.5 h-3.5 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        <label className="flex min-h-[44px] cursor-pointer items-center gap-1.5 sm:min-h-0">
          <span className="text-[10px] text-muted-foreground">Concierge</span>
          <Switch
            checked={!!lead.has_concierge}
            onCheckedChange={(checked) => onSave('has_concierge', checked)}
            className="scale-90"
          />
        </label>
      </div>

      {open && (
        <div className="mt-1.5 grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2 sm:gap-y-1 lg:grid-cols-4">
          <div>
            <Label className="text-[10px] text-muted-foreground">Buzz Code</Label>
            <input
              type="text"
              defaultValue={lead.buzz_code || ''}
              onBlur={e => onSave('buzz_code', e.target.value)}
              placeholder="e.g. 1234"
              className={fieldClass}
            />
          </div>
          <div>
            <Label className="text-[10px] text-muted-foreground">Lockbox Code</Label>
            <input
              type="text"
              defaultValue={lead.lockbox_code || ''}
              onBlur={e => onSave('lockbox_code', e.target.value)}
              placeholder="e.g. 5678"
              className={fieldClass}
            />
          </div>
          <div>
            <Label className="text-[10px] text-muted-foreground">Secondary Contact</Label>
            <input
              type="text"
              defaultValue={lead.secondary_contact || ''}
              onBlur={e => onSave('secondary_contact', e.target.value)}
              placeholder="Name + phone"
              className={fieldClass}
            />
          </div>
          <div>
            <Label className="text-[10px] text-muted-foreground">Parking</Label>
            <input
              type="text"
              defaultValue={lead.parking_instructions || ''}
              onBlur={e => onSave('parking_instructions', e.target.value)}
              placeholder="e.g. Driveway"
              className={fieldClass}
            />
          </div>
          <div className="sm:col-span-2">
            <Label className="text-[10px] text-muted-foreground">Concierge Info</Label>
            <input
              type="text"
              defaultValue={lead.concierge_info || ''}
              onBlur={e => onSave('concierge_info', e.target.value)}
              placeholder="Name, phone, hours..."
              className={fieldClass}
            />
          </div>
        </div>
      )}
    </div>
  );
}