import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Loader2, Save, Search, Store } from 'lucide-react';
import { toast } from 'sonner';

const sameSet = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));

export default function StoreSelector({ defaultOpen = false, className = 'mt-[25px]' }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const canEdit = ['admin', 'data_admin'].includes(user?.role);
  const [open, setOpen] = useState(defaultOpen);
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState(new Set());

  const { data: stores = [], isLoading: storesLoading } = useQuery({
    queryKey: ['aiCallingStoreCatalog'],
    queryFn: () => base44.entities.StoreCatalog.filter({ status: 'Active' }, 'store_number', 1000),
  });
  const { data: settings, isLoading: settingsLoading } = useQuery({
    queryKey: ['aiCallingSettings'],
    queryFn: async () => (await base44.entities.AICallingSettings.list('-updated_date', 1))[0] || null,
  });

  const filterOn = !!settings?.store_filter_enabled;
  const saved = useMemo(
    () => new Set((settings?.allowed_store_numbers || []).map((s) => String(s).trim())),
    [settings],
  );

  // Until a selection has been saved, every store is eligible — show them all ticked.
  useEffect(() => {
    if (settingsLoading || storesLoading) return;
    setPicked(filterOn ? new Set(saved) : new Set(stores.map((s) => String(s.store_number).trim())));
  }, [settingsLoading, storesLoading, filterOn, saved, stores]);

  const save = useMutation({
    mutationFn: () => base44.functions.invoke('saveAICallingStores', { store_numbers: [...picked] }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['aiCallingSettings'] });
      toast.success(`AI calling enabled for ${picked.size} store${picked.size === 1 ? '' : 's'}`);
    },
    onError: (e) => toast.error('Save failed: ' + (e.message || 'error')),
  });

  const visible = stores.filter((s) => {
    const q = search.trim().toLowerCase();
    return !q || `${s.store_number} ${s.store_name} ${s.district || ''}`.toLowerCase().includes(q);
  });
  const toggle = (sn, on) => setPicked((p) => {
    const n = new Set(p);
    on ? n.add(sn) : n.delete(sn);
    return n;
  });
  const setVisible = (on) => setPicked((p) => {
    const n = new Set(p);
    visible.forEach((s) => (on ? n.add(String(s.store_number).trim()) : n.delete(String(s.store_number).trim())));
    return n;
  });

  const baseline = filterOn ? saved : new Set(stores.map((s) => String(s.store_number).trim()));
  const dirty = !sameSet(picked, baseline) || (!filterOn && stores.length > 0);
  const loading = storesLoading || settingsLoading;

  return (
    <section className={className}>
      <div className="border border-[#e0e5f4] rounded-[14px] bg-[#f8f9ff]">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left"
        >
          <span className="flex items-center gap-2 text-[14px] font-semibold text-[#17235e]">
            <Store className="w-4 h-4" /> Stores to call
          </span>
          <span className="text-[12px] text-[#687394]">
            {loading ? 'Loading…' : filterOn
              ? `${saved.size} of ${stores.length} stores selected`
              : 'All stores (no selection saved)'}
          </span>
        </button>

        {open && (
          <div className="px-4 pb-4 space-y-3">
            <p className="text-[12px] text-[#687394]">
              Only leads from the selected stores are queued and called. Stores come from Lead Automation.
              {filterOn && saved.size === 0 && <b className="text-[#d65340]"> No stores selected — no leads will be called.</b>}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#7a84a2]" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search stores…" className="pl-8 h-8 text-xs bg-white" />
              </div>
              <button type="button" onClick={() => setVisible(true)} disabled={!canEdit} className="px-2.5 py-1.5 rounded-[8px] border border-[#e0e5f3] bg-white text-[11px] font-semibold text-[#4d5b91] disabled:opacity-40">Select all{search ? ' shown' : ''}</button>
              <button type="button" onClick={() => setVisible(false)} disabled={!canEdit} className="px-2.5 py-1.5 rounded-[8px] border border-[#e0e5f3] bg-white text-[11px] font-semibold text-[#4d5b91] disabled:opacity-40">Clear{search ? ' shown' : ''}</button>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => save.mutate()}
                  disabled={save.isPending || !dirty}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] bg-[#ff765f] text-white text-[11px] font-semibold disabled:opacity-40"
                >
                  {save.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  Save ({picked.size})
                </button>
              )}
            </div>

            {loading ? (
              <div className="py-6 grid place-items-center"><Loader2 className="w-5 h-5 animate-spin text-[#7a84a2]" /></div>
            ) : (
              <div className="max-h-[260px] overflow-y-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-1.5">
                {visible.map((s) => {
                  const sn = String(s.store_number).trim();
                  return (
                    <label key={s.id} className="flex items-center gap-2 px-2.5 py-2 rounded-[9px] border border-[#e0e5f3] bg-white text-[12px] cursor-pointer">
                      <Checkbox checked={picked.has(sn)} disabled={!canEdit} onCheckedChange={(v) => toggle(sn, !!v)} />
                      <span className="font-semibold text-[#17235e]">{sn}</span>
                      <span className="truncate text-[#687394]">{s.store_name}</span>
                    </label>
                  );
                })}
                {visible.length === 0 && <div className="col-span-full py-4 text-center text-[12px] text-[#7a84a2]">No stores found.</div>}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}