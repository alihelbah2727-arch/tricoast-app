import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { LEAD_TYPES } from '@/lib/leadTypeMap';
import StoreScopeSelect from '@/components/leads/StoreScopeSelect';
import { Loader2, Pause, Play, ShieldAlert, RotateCcw } from 'lucide-react';

const GLOBAL = '__global__';

// Per-Lead-Type intake toggles for Lead Automation, scoped globally or to a
// single store. A record without store_number is the global setting; a record
// with store_number overrides the global setting for that store. Turning a type
// off holds its incoming leads out of intake at every entry point.
export default function LeadTypeIntakeControls() {
  const { toast } = useToast();
  const [scope, setScope] = useState(GLOBAL);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await base44.entities.LeadTypeIntakeControl.list('-updated_date', 2000);
      setRecords(list || []);
    } catch (e) {
      toast({ title: 'Could not load intake controls', description: e?.message, variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  // { lead_type: { id, enabled } } for global records and for the selected store
  const { globalMap, storeMap } = useMemo(() => {
    const g = {};
    const s = {};
    records.forEach((c) => {
      if (!c.lead_type) return;
      const cStore = c.store_number ? String(c.store_number).trim() : '';
      if (!cStore) g[c.lead_type] = { id: c.id, enabled: c.enabled === true };
      else if (scope !== GLOBAL && cStore === scope) s[c.lead_type] = { id: c.id, enabled: c.enabled === true };
    });
    return { globalMap: g, storeMap: s };
  }, [records, scope]);

  const isStoreScope = scope !== GLOBAL;
  const effective = (leadType) => {
    if (isStoreScope && storeMap[leadType]) return storeMap[leadType].enabled;
    return globalMap[leadType]?.enabled === true;
  };

  const toggle = async (leadType, nextEnabled) => {
    setSavingKey(leadType);
    const existing = isStoreScope ? storeMap[leadType] : globalMap[leadType];
    try {
      if (existing?.id) {
        await base44.entities.LeadTypeIntakeControl.update(existing.id, { enabled: nextEnabled });
      } else {
        await base44.entities.LeadTypeIntakeControl.create({
          lead_type: leadType,
          enabled: nextEnabled,
          ...(isStoreScope ? { store_number: scope } : {}),
        });
      }
      await load();
      toast({
        title: nextEnabled ? `Intake resumed — ${leadType}` : `Intake paused — ${leadType}`,
        description: isStoreScope
          ? `Applies to store ${scope} only.`
          : 'Applies to every store without its own setting for this type.',
      });
    } catch (e) {
      toast({ title: 'Could not update intake control', description: e?.message, variant: 'destructive' });
    } finally {
      setSavingKey(null);
    }
  };

  // Remove a store override so the store follows the global setting again.
  const resetOverride = async (leadType) => {
    const existing = storeMap[leadType];
    if (!existing?.id) return;
    setSavingKey(leadType);
    try {
      await base44.entities.LeadTypeIntakeControl.delete(existing.id);
      await load();
      toast({ title: `${leadType} now follows the global setting` });
    } catch (e) {
      toast({ title: 'Could not reset override', description: e?.message, variant: 'destructive' });
    } finally {
      setSavingKey(null);
    }
  };

  const allowedCount = LEAD_TYPES.filter((t) => effective(t)).length;

  return (
    <div className="space-y-5">
      <div className="rounded-lg border bg-card p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-primary" /> Lead Type Intake Controls
            </h2>
            <p className="text-sm text-muted-foreground mt-1">
              Enabled Lead Types are the intake allow-list — only these types are accepted. Choose a store to enable or pause Lead Types for that store only; a store setting overrides the global setting. Lead Types with no setting are not accepted.
            </p>
          </div>
          <div className="shrink-0 text-right">
            <div className="text-2xl font-bold text-foreground">{allowedCount}</div>
            <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Allowed</div>
          </div>
        </div>
        <div className="mt-4 max-w-md">
          <StoreScopeSelect value={scope} onChange={setScope} globalValue={GLOBAL} />
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {LEAD_TYPES.map((leadType) => {
            const enabled = effective(leadType);
            const overridden = isStoreScope && !!storeMap[leadType];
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
                    {isStoreScope && (
                      <span className="text-muted-foreground">· {overridden ? 'store setting' : 'global setting'}</span>
                    )}
                  </div>
                  {overridden && (
                    <Button
                      variant="link"
                      size="sm"
                      className="h-auto p-0 mt-1 text-[11px]"
                      disabled={busy}
                      onClick={() => resetOverride(leadType)}
                    >
                      <RotateCcw className="w-3 h-3 mr-1" /> Use global setting
                    </Button>
                  )}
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