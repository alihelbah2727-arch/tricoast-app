import React, { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Clock } from 'lucide-react';

/**
 * Preset site visit time windows. Selecting one fills the start/end times;
 * the user can also override with custom start & end times.
 */
const WINDOW_PRESETS = [
  { key: 'morning',   label: 'Morning',   start: '09:00', end: '12:00' },
  { key: 'afternoon', label: 'Afternoon', start: '12:00', end: '16:00' },
  { key: 'evening',   label: 'Evening',   start: '16:00', end: '19:00' },
  { key: 'all_day',   label: 'All Day',   start: '08:00', end: '17:00' },
];

/**
 * Human-readable label for a saved site visit time window.
 * Exported so Lead Details / Quote Builder can display the chosen window inline.
 */
export function formatSiteVisitWindow(window, start, end) {
  if (!window) return '';
  if (window === 'all_day') return 'All Day';
  if (window === 'custom') return [start, end].filter(Boolean).join(' – ');
  const labels = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening' };
  const base = labels[window] || window;
  return (start && end) ? `${base} (${start}–${end})` : base;
}

/**
 * Dialog that prompts the user to pick a preset time window OR set a custom
 * start & end time for a site visit. Surfaced automatically when a site visit
 * date is selected in lead details or the quote builder.
 */
export default function SiteVisitTimeWindowDialog({
  open, date,
  initialWindow, initialStart, initialEnd,
  onConfirm, onClose,
}) {
  const [window, setWindow] = useState(initialWindow || '');
  const [start, setStart] = useState(initialStart || '');
  const [end, setEnd] = useState(initialEnd || '');

  // Reset to the incoming values whenever the dialog opens
  useEffect(() => {
    if (open) {
      setWindow(initialWindow || '');
      setStart(initialStart || '');
      setEnd(initialEnd || '');
    }
  }, [open, initialWindow, initialStart, initialEnd]);

  const pickPreset = (p) => {
    setWindow(p.key);
    setStart(p.start);
    setEnd(p.end);
  };

  const setCustom = (s, e) => {
    setWindow('custom');
    setStart(s);
    setEnd(e);
  };

  const canSave = window === 'custom'
    ? (!!start && !!end && start <= end)
    : !!window;

  const handleSave = () => {
    if (!canSave) return;
    onConfirm({
      site_visit_time_window: window,
      site_visit_start_time: start,
      site_visit_end_time: end,
    });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { /* non-skippable: ignore close attempts; only onConfirm closes */ }}>
      <DialogContent
        className="max-w-md"
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-primary" />
            Site Visit Time Window
            {date && <span className="text-sm text-muted-foreground font-normal">· {date}</span>}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label className="text-xs text-muted-foreground mb-2 block">Select a window</Label>
            <div className="grid grid-cols-2 gap-2">
              {WINDOW_PRESETS.map(p => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => pickPreset(p)}
                  className={`flex flex-col items-start gap-0.5 p-3 rounded-lg border text-left transition-colors ${
                    window === p.key
                      ? 'border-primary bg-primary/5 text-primary'
                      : 'border-border hover:bg-muted/40 text-foreground'
                  }`}
                >
                  <span className="text-sm font-medium">{p.label}</span>
                  <span className="text-xs text-muted-foreground">{p.start} – {p.end}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Or set a custom start & end time</Label>
            <div className="flex items-center gap-2">
              <Input type="time" value={start} onChange={e => setCustom(e.target.value, end)} className="h-9" />
              <span className="text-muted-foreground">–</span>
              <Input type="time" value={end} onChange={e => setCustom(start, e.target.value)} className="h-9" />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button onClick={handleSave} disabled={!canSave}>Save Time Window</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}