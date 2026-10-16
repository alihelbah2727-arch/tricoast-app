import React from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Save, AlertTriangle, Clock, MapPin } from 'lucide-react';
import { OFFICE_ADDRESS, ROUTING_SUPPORTS_AVOID } from '@/lib/routePlannerPrefs';

/**
 * Shared route-planner preference controls: start time, finish time, route
 * ordering, optional office return, avoid tolls, avoid highways.
 *
 * Used in both "saved defaults" and "per-route override" contexts — the parent
 * owns the prefs object and persists defaults via onSave.
 */
export default function RoutePlannerPreferences({
  prefs,
  onChange,
  onSave,
  saving,
  storeWindow, // { open, close } | null  → drives the store-hours notice
  showOrderToggle = true,
  compact = false,
}) {
  if (!prefs) return null;
  const set = (patch) => onChange?.({ ...prefs, ...patch });

  const finishCheck = storeWindow
    ? null
    : { usedDefault: true, window: { open: '06:00', close: '22:00' } };
  const showAvoidNotice = (prefs.avoid_tolls || prefs.avoid_highways) && !ROUTING_SUPPORTS_AVOID;

  return (
    <div className={`rounded-md border border-border bg-muted/20 ${compact ? 'p-2' : 'p-2.5'} space-y-2`}>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <Label className="text-[10px] text-muted-foreground mb-1 flex items-center gap-1">
            <Clock className="w-3 h-3" /> Start time
          </Label>
          <Input
            type="time"
            value={prefs.start_time || ''}
            onChange={(e) => set({ start_time: e.target.value })}
            className="h-8 text-xs"
          />
        </div>
        <div>
          <Label className="text-[10px] text-muted-foreground mb-1 flex items-center gap-1">
            <Clock className="w-3 h-3" /> Finish time
          </Label>
          <Input
            type="time"
            value={prefs.finish_time || ''}
            onChange={(e) => set({ finish_time: e.target.value })}
            className="h-8 text-xs"
          />
        </div>
      </div>

      {showOrderToggle && (
        <div>
          <Label className="text-[10px] text-muted-foreground mb-1 block">Route order</Label>
          <Select value={prefs.route_order || 'nearest_first'} onValueChange={(v) => set({ route_order: v })}>
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="nearest_first">Shortest → furthest</SelectItem>
              <SelectItem value="furthest_first">Furthest → shortest</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <Label className="text-[11px] flex items-center gap-1.5 cursor-pointer">
          <MapPin className="w-3 h-3 text-muted-foreground" /> Return to office
        </Label>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-muted-foreground hidden sm:inline">4 Abacus Road</span>
          <Switch checked={!!prefs.return_to_office} onCheckedChange={(v) => set({ return_to_office: v })} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex items-center justify-between gap-2 text-[11px] cursor-pointer">
          <span>Avoid tolls</span>
          <Switch checked={!!prefs.avoid_tolls} onCheckedChange={(v) => set({ avoid_tolls: v })} />
        </label>
        <label className="flex items-center justify-between gap-2 text-[11px] cursor-pointer">
          <span>Avoid highways</span>
          <Switch checked={!!prefs.avoid_highways} onCheckedChange={(v) => set({ avoid_highways: v })} />
        </label>
      </div>

      {(finishCheck?.usedDefault || (storeWindow && !storeWindow.open)) && (
        <p className="text-[10px] text-amber-600 flex items-start gap-1">
          <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" />
          No store hours set for this route — finish time validated against the default window {finishCheck?.window?.open || '06:00'}–{finishCheck?.window?.close || '22:00'}.
        </p>
      )}
      {storeWindow && storeWindow.open && (
        <p className="text-[10px] text-muted-foreground">
          Store hours: {storeWindow.open}–{storeWindow.close}
        </p>
      )}
      {showAvoidNotice && (
        <p className="text-[10px] text-amber-600 flex items-start gap-1">
          <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" />
          The current routing provider (public OSRM) does not support toll/highway avoidance — these toggles are recorded but not applied to the drawn route.
        </p>
      )}

      {onSave && (
        <Button size="sm" variant="outline" onClick={onSave} disabled={saving} className="gap-1.5 w-full h-8 text-xs">
          <Save className="w-3 h-3" /> {saving ? 'Saving…' : 'Save as my defaults'}
        </Button>
      )}
    </div>
  );
}