import React, { useEffect, useState, useCallback } from 'react';
import { base44 } from '@/api/base44Client';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/use-toast';
import { LEAD_TYPES } from '@/lib/leadTypeMap';
import { Loader2, Pause, Play, ShieldAlert } from 'lucide-react';

// Per-Lead-Type intake toggles for Lead Automation. Each canonical Lead Type
// gets one on/off switch; turning a type off holds its incoming leads out of
// intake (they are not created) at every entry point. State persists on the
// LeadTypeIntakeControl entity.
export default function LeadTypeIntakeControls() {
  const { toast } = useToast();
  const [controls, setControls] = useState({}); // { lead_type: { id, enabled } }
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await base44.entities.LeadTypeIntakeControl.list('-updated_date', 200);
      const map = {};
      (list || []).forEach((c) => {
        // Allow-list semantics: a type is enabled only when its control record
        // explicitly says so. Types with no record are NOT on the allow-list.
        if (c.lead_type) map[c.lead_type] = { id: c.id, enabled: c.enabled === true };
      });
      setControls(map);
    } catch (e) {
      toast({ title: 'Could not load intake controls', description: e?.message, variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const toggle = async (leadType, nextEnabled) => {
    setSavingKey(leadType);
    const prev = controls[leadType];
    // Optimistic update
    setControls((prevMap) => ({ ...prevMap, [leadType]: { id: prev?.id, enabled: nextEnabled } }));
    try {
      let record;
      if (prev?.id) {
        record = await base44.entities.LeadTypeIntakeControl.update(prev.id, { enabled: nextEnabled });
      } else {
        record = await base44.entities.LeadTypeIntakeControl.create({ lead_type: leadType, enabled: nextEnabled });
      }
      setControls((prevMap) => ({ ...prevMap, [leadType]: { id: record.id, enabled: record.enabled !== false } }));
      toast({
        title: nextEnabled ? `Intake resumed — ${leadType}` : `Intake paused — ${leadType}`,
        description: nextEnabled
          ? 'New leads of this type will flow through intake normally.'
          : 'Incoming leads of this type will be held out and not created.',
      });
    } catch (e) {
      // Revert on failure
      setControls((prevMap) => ({ ...prevMap, [leadType]: prev }));
      toast({ title: 'Could not update intake control', description: e?.message, variant: 'destructive' });
    } finally {
      setSavingKey(null);
    }
  };

  const allowedCount = LEAD_TYPES.filter((t) => controls[t]?.enabled === true).length;

  return (
    <div className="space-y-5">
      <div className="rounded-lg border bg-card p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-primary" /> Lead Type Intake Controls
            </h2>
            <p className="text-sm text-muted-foreground mt-1">
              Enabled Lead Types are the intake allow-list — only these types are accepted. Toggle a Lead Type off to hold its incoming leads out of intake (they are not created). Lead Types with no toggle are not accepted.
            </p>
          </div>
          <div className="shrink-0 text-right">
            <div className="text-2xl font-bold text-foreground">{allowedCount}</div>
            <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Allowed</div>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {LEAD_TYPES.map((leadType) => {
            const enabled = controls[leadType]?.enabled === true;
            const busy = savingKey === leadType;
            return (
              <div
                key={leadType}
                className={`rounded-lg border p-3.5 flex items-center justify-between gap-3 transition-colors ${
                  enabled ? 'bg-card border-border' : 'bg-amber-50 border-amber-200 dark:bg-amber-950/30 dark:border-amber-900'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-foreground truncate">{leadType}</div>
                  <div className={`text-[11px] mt-0.5 flex items-center gap-1 ${enabled ? 'text-muted-foreground' : 'text-amber-700 dark:text-amber-400'}`}>
                    {enabled ? <><Play className="w-3 h-3" /> Intake on</> : <><Pause className="w-3 h-3" /> Intake paused</>}
                  </div>
                </div>
                <Switch
                  checked={enabled}
                  disabled={busy}
                  onCheckedChange={(v) => toggle(leadType, v)}
                  aria-label={`Toggle intake for ${leadType}`}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}