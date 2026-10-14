import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/use-toast';
import { Loader2, Pause, Play, Search, Store } from 'lucide-react';

// Per-store intake toggles for Lead Automation. Every store in the Store
// Catalog gets one on/off switch; pausing a store holds ALL of its incoming
// leads out of intake (they are not created) at every entry point. A store
// with no control record is not restricted and falls through to the Lead Type
// intake controls. State persists on the StoreIntakeControl entity.
export default function StoreIntakeControls() {
  const { toast } = useToast();
  const [stores, setStores] = useState([]);
  const [controls, setControls] = useState({}); // { store_number: { id, enabled } }
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState(null);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [catalog, list] = await Promise.all([
        base44.entities.StoreCatalog.list('store_number', 1000),
        base44.entities.StoreIntakeControl.list('-updated_date', 1000),
      ]);
      setStores(catalog || []);
      const map = {};
      (list || []).forEach((c) => {
        if (c.store_number) map[String(c.store_number)] = { id: c.id, enabled: c.enabled !== false };
      });
      setControls(map);
    } catch (e) {
      toast({ title: 'Could not load store intake controls', description: e?.message, variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const toggle = async (store, nextEnabled) => {
    const key = String(store.store_number);
    const prev = controls[key];
    setSavingKey(key);
    setControls((m) => ({ ...m, [key]: { id: prev?.id, enabled: nextEnabled } }));
    try {
      const me = await base44.auth.me();
      const data = { enabled: nextEnabled, store_name: store.store_name, updated_by_email: me?.email };
      const record = prev?.id
        ? await base44.entities.StoreIntakeControl.update(prev.id, data)
        : await base44.entities.StoreIntakeControl.create({ store_number: key, ...data });
      setControls((m) => ({ ...m, [key]: { id: record.id, enabled: record.enabled !== false } }));
      toast({
        title: nextEnabled ? `Intake resumed — Store ${key}` : `Intake paused — Store ${key}`,
        description: nextEnabled
          ? 'Leads for this store flow through intake normally.'
          : 'All incoming leads for this store will be held out and not created.',
      });
    } catch (e) {
      setControls((m) => ({ ...m, [key]: prev }));
      toast({ title: 'Could not update store intake', description: e?.message, variant: 'destructive' });
    } finally {
      setSavingKey(null);
    }
  };

  const filtered = useMemo(() => {
    const s = search.toLowerCase().trim();
    return stores.filter((st) =>
      !s || String(st.store_number).toLowerCase().includes(s) || (st.store_name || '').toLowerCase().includes(s)
    );
  }, [stores, search]);

  const pausedCount = stores.filter((st) => controls[String(st.store_number)]?.enabled === false).length;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border bg-card p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
              <Store className="w-4 h-4 text-primary" /> Store Intake Controls
            </h2>
            <p className="text-sm text-muted-foreground mt-1">
              Pause a store to hold all of its incoming leads out of intake (they are not created). Stores left on are still subject to the Lead Type controls above.
            </p>
          </div>
          <div className="shrink-0 text-right">
            <div className="text-2xl font-bold text-foreground">{pausedCount}</div>
            <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Paused</div>
          </div>
        </div>
        <div className="relative mt-3 max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by store number or name..."
            className="pl-8"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : filtered.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-8">No stores found.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map((store) => {
            const key = String(store.store_number);
            const enabled = controls[key]?.enabled !== false;
            return (
              <div
                key={store.id}
                className={`rounded-lg border p-3.5 flex items-center justify-between gap-3 transition-colors ${
                  enabled ? 'bg-card border-border' : 'bg-amber-50 border-amber-200 dark:bg-amber-950/30 dark:border-amber-900'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-foreground truncate">
                    #{store.store_number}{store.store_name ? ` — ${store.store_name}` : ''}
                  </div>
                  <div className={`text-[11px] mt-0.5 flex items-center gap-1 ${enabled ? 'text-muted-foreground' : 'text-amber-700 dark:text-amber-400'}`}>
                    {enabled ? <><Play className="w-3 h-3" /> Intake on</> : <><Pause className="w-3 h-3" /> Intake paused</>}
                  </div>
                </div>
                <Switch
                  checked={enabled}
                  disabled={savingKey === key}
                  onCheckedChange={(v) => toggle(store, v)}
                  aria-label={`Toggle intake for store ${store.store_number}`}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}