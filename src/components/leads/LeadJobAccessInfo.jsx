// Job Access Info card on the Lead Details panel — editable site access details
// (buzz code, lockbox, concierge, secondary contact, parking).
// Compact by design: the lead header and this card share one row, so every pixel
// of height here pushes the action tabs further down the screen.
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { KeyRound } from 'lucide-react';

const fieldClass = "w-full text-xs border border-input rounded-md px-2 py-[3px] bg-white focus:outline-none focus:ring-1 focus:ring-ring";

export default function LeadJobAccessInfo({ lead, onSave }) {
  if (!lead) return null;
  return (
    <div className="rounded-lg border border-border bg-muted/20 px-3 py-2">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <p className="text-xs font-semibold flex items-center gap-1.5">
          <KeyRound className="w-3.5 h-3.5 text-muted-foreground" /> Job Access Info
        </p>
        <label className="flex items-center gap-1.5 cursor-pointer">
          <span className="text-[10px] text-muted-foreground">Concierge</span>
          <Switch
            checked={!!lead.has_concierge}
            onCheckedChange={(checked) => onSave('has_concierge', checked)}
            className="scale-90"
          />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-x-2 gap-y-1">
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
        <div className="col-span-2">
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
    </div>
  );
}