import React from 'react';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Save, UserCog } from 'lucide-react';
import { formatPersonName } from '@/lib/displayName';

/**
 * Phone layout for Rep Capacity. The wide table on desktop doesn't work on a
 * narrow screen (eight columns of switches and date pickers), so each rep gets a
 * stacked card with the same controls and the same handlers.
 */
export default function RepCapacityMobileList({
  reps,
  draftFor,
  setDraft,
  dirtyFor,
  openCountByRep,
  onSave,
  saving,
  onAssignCoverage,
}) {
  return (
    <div className="space-y-2 md:hidden">
      {reps.length === 0 && (
        <p className="py-6 text-center text-xs text-muted-foreground">No sales reps found</p>
      )}
      {reps.map(rep => {
        const draft = draftFor(rep.email);
        const open = openCountByRep[rep.email] || 0;
        const overCap = draft.max_open_leads > 0 && open >= draft.max_open_leads;
        const dirty = dirtyFor(rep.email);
        return (
          <div key={rep.email} className="rounded-lg border border-border bg-card p-3 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">{formatPersonName(rep.full_name) || '—'}</p>
                <p className="truncate text-[11px] text-muted-foreground">{rep.email}</p>
              </div>
              <span className={`shrink-0 rounded-md border border-border px-2 py-0.5 text-[11px] ${overCap ? 'text-red-600 font-semibold' : 'text-muted-foreground'}`}>
                {open} open{draft.max_open_leads > 0 ? ` / ${draft.max_open_leads}` : ''}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex items-center justify-between gap-2 rounded-md border border-border px-2.5 py-2">
                <span className="text-xs text-muted-foreground">Active</span>
                <Switch checked={draft.is_active} onCheckedChange={v => setDraft(rep.email, { is_active: v })} />
              </label>
              <label className="flex items-center justify-between gap-2 rounded-md border border-border px-2.5 py-2">
                <span className="text-xs text-muted-foreground">On leave</span>
                <Switch checked={draft.on_leave} onCheckedChange={v => setDraft(rep.email, { on_leave: v })} />
              </label>
            </div>

            {draft.on_leave && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <p className="mb-1 text-[11px] text-muted-foreground">Leave start</p>
                  <Input type="date" value={draft.leave_start_date} onChange={e => setDraft(rep.email, { leave_start_date: e.target.value })} className="h-9 text-xs" />
                </div>
                <div>
                  <p className="mb-1 text-[11px] text-muted-foreground">Leave end</p>
                  <Input type="date" value={draft.leave_end_date} onChange={e => setDraft(rep.email, { leave_end_date: e.target.value })} className="h-9 text-xs" />
                </div>
              </div>
            )}

            <div>
              <p className="mb-1 text-[11px] text-muted-foreground">Max open leads (0 = unlimited)</p>
              <Input
                type="number"
                min={0}
                value={draft.max_open_leads}
                onChange={e => setDraft(rep.email, { max_open_leads: e.target.value })}
                className="h-9 text-xs"
                placeholder="0 = ∞"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              {draft.on_leave && draft.leave_end_date && (
                <Button size="sm" variant="outline" className="h-9 flex-1 gap-1 text-xs" onClick={() => onAssignCoverage(rep)}>
                  <UserCog className="w-3 h-3" /> Assign Coverage
                </Button>
              )}
              <Button
                size="sm"
                variant={dirty ? 'default' : 'outline'}
                className="h-9 flex-1 gap-1 text-xs"
                onClick={() => onSave(rep)}
                disabled={saving || !dirty}
              >
                <Save className="w-3 h-3" /> Save
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}