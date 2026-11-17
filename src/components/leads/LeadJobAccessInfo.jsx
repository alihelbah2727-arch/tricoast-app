// Job Access Info card on the Lead Details panel — editable site access details
// (buzz code, lockbox, concierge, secondary contact, parking).
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { KeyRound } from 'lucide-react';

export default function LeadJobAccessInfo({ lead, onSave }) {
  if (!lead) return null;
  return (
    <div className="rounded-lg border border-border bg-muted/20 p-3">
      <p className="text-xs font-semibold mb-2 flex items-center gap-1.5">
        <KeyRound className="w-3.5 h-3.5 text-muted-foreground" /> Job Access Info
      </p>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <Label className="text-[10px] text-muted-foreground">Buzz Code</Label>
          <input
            type="text"
            defaultValue={lead.buzz_code || ''}
            onBlur={e => onSave('buzz_code', e.target.value)}
            placeholder="e.g. 1234"
            className="w-full text-xs border border-input rounded-md px-2 py-1 bg-white focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>
        <div>
          <Label className="text-[10px] text-muted-foreground">Lockbox Code</Label>
          <input
            type="text"
            defaultValue={lead.lockbox_code || ''}
            onBlur={e => onSave('lockbox_code', e.target.value)}
            placeholder="e.g. 5678"
            className="w-full text-xs border border-input rounded-md px-2 py-1 bg-white focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>
        <div>
          <Label className="text-[10px] text-muted-foreground">Concierge?</Label>
          <div className="flex items-center gap-2 h-[26px]">
            <Switch
              checked={!!lead.has_concierge}
              onCheckedChange={(checked) => onSave('has_concierge', checked)}
            />
            <span className="text-xs text-muted-foreground">{lead.has_concierge ? 'Yes' : 'No'}</span>
          </div>
        </div>
        <div className="col-span-2 md:col-span-1">
          <Label className="text-[10px] text-muted-foreground">Concierge Info</Label>
          <input
            type="text"
            defaultValue={lead.concierge_info || ''}
            onBlur={e => onSave('concierge_info', e.target.value)}
            placeholder="Name, phone, hours..."
            className="w-full text-xs border border-input rounded-md px-2 py-1 bg-white focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>
        <div>
          <Label className="text-[10px] text-muted-foreground">Secondary Contact</Label>
          <input
            type="text"
            defaultValue={lead.secondary_contact || ''}
            onBlur={e => onSave('secondary_contact', e.target.value)}
            placeholder="Name + phone"
            className="w-full text-xs border border-input rounded-md px-2 py-1 bg-white focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>
        <div className="col-span-2 md:col-span-1">
          <Label className="text-[10px] text-muted-foreground">Parking Instructions</Label>
          <input
            type="text"
            defaultValue={lead.parking_instructions || ''}
            onBlur={e => onSave('parking_instructions', e.target.value)}
            placeholder="e.g. Driveway, street only"
            className="w-full text-xs border border-input rounded-md px-2 py-1 bg-white focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>
      </div>
    </div>
  );
}