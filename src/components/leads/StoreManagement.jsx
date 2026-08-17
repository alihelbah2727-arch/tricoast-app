import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { Store, Plus, Trash2, Pencil, ChevronDown, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAllUsers } from '@/lib/useAllUsers';

const DEFAULT_LEAD_TYPES = [
  '3PC Bathroom',
  '4 Piece Bathroom',
  'Powder Room',
  'Basement Bath New Build',
  'Full Kitchen Renovation',
  'Miscellaneous Fees',
  'Tub to Shower Conversion',
  'Tile Install',
];

function MultiSelect({ value, onChange, options, placeholder, allowCustom }) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState('');
  const selected = value || [];
  const toggle = (v) => onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]);
  const addCustom = () => {
    const v = custom.trim();
    if (!v) return;
    if (!selected.includes(v)) onChange([...selected, v]);
    setCustom('');
  };
  const labelFor = (v) => options.find((o) => o.value === v)?.label || v;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" role="combobox" className="h-9 w-full justify-between text-sm font-normal">
          <span className="truncate text-left">
            {selected.length === 0 ? placeholder : selected.map(labelFor).join(', ')}
          </span>
          <ChevronDown className="w-4 h-4 opacity-50 shrink-0" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0" align="start" onFocusOutside={(e) => e.preventDefault()}>
        {allowCustom && (
          <div className="flex items-center gap-1 border-b px-2 py-2">
            <Input
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              placeholder="Add custom…"
              className="h-7 text-xs"
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } }}
            />
            <Button type="button" size="sm" className="h-7 px-2" onClick={addCustom}>Add</Button>
          </div>
        )}
        <div className="max-h-60 overflow-y-auto py-1">
          {options.length === 0 && (
            <div className="px-3 py-2 text-xs text-muted-foreground">No options.</div>
          )}
          {options.map((o) => {
            const active = selected.includes(o.value);
            return (
              <button
                type="button"
                key={o.value}
                onClick={() => toggle(o.value)}
                className={cn(
                  'w-full flex items-center gap-2 px-3 py-1.5 text-sm hover:bg-accent/50 text-left',
                  active && 'bg-primary/5'
                )}
              >
                <span className={cn(
                  'h-3.5 w-3.5 rounded-sm border flex items-center justify-center shrink-0',
                  active ? 'bg-primary border-primary text-primary-foreground' : 'border-input'
                )}>
                  {active && <span className="text-[8px] leading-none">✓</span>}
                </span>
                <span className="text-xs">{o.label}</span>
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

const EMPTY = {
  id: null,
  store_number: '',
  store_name: '',
  district: '',
  address: '',
  status: 'Active',
  lead_types: [],
  representative_emails: [],
  rep_percentages: [],
  lead_type_rep_percentages: {},
};

export default function StoreManagement() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: users = [] } = useAllUsers();
  const { data: stores = [] } = useQuery({ queryKey: ['stores'], queryFn: () => base44.entities.StoreCatalog.list('store_number', 1000) });
  const { data: renoSettings = [] } = useQuery({
    queryKey: ['appSettings', 'renovation_types'],
    queryFn: () => base44.entities.AppSettings.filter({ key: 'renovation_types' }),
  });
  // Legacy store -> rep mappings from the old routing system. Pulled once and
  // folded into unified store records so prior rep assignments carry over.
  const { data: legacyStoreAssignments = [] } = useQuery({
    queryKey: ['store-assignments-legacy'],
    queryFn: () => base44.entities.StoreAssignment.list('-created_date', 1000),
  });

  const reps = useMemo(
    () => users.filter((u) => u.email && (u.role === 'user' || u.role === 'consultant')).sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '')),
    [users]
  );

  const leadTypeOptions = useMemo(() => {
    let base = null;
    if (renoSettings.length > 0) {
      try {
        const v = JSON.parse(renoSettings[0].value);
        if (Array.isArray(v) && v.length) base = v;
      } catch (e) { base = null; }
    }
    const known = new Set(base || DEFAULT_LEAD_TYPES);
    stores.forEach((s) => (s.lead_types || []).forEach((t) => known.add(t)));
    return Array.from(known).map((v) => ({ value: v, label: v }));
  }, [renoSettings, stores]);

  const repOptions = reps.map((r) => ({ value: r.email, label: r.full_name || r.email }));
  const repName = (email) => reps.find((r) => r.email === email)?.full_name || email;

  // Maintain rep_percentages parallel to representative_emails when the rep set
  // changes, and realign any per-lead-type override arrays to the new rep order.
  const handleRepsChange = (newEmails) => {
    setForm((prev) => {
      const oldBy = {};
      (prev.representative_emails || []).forEach((e, i) => {
        oldBy[String(e).toLowerCase()] = (prev.rep_percentages || [])[i] ?? 0;
      });
      const newPcts = newEmails.map((e) => oldBy[String(e).toLowerCase()] ?? 0);
      // Realign per-lead-type overrides to the new reps length/order.
      const newOverrides = {};
      Object.entries(prev.lead_type_rep_percentages || {}).forEach(([t, arr]) => {
        if (!Array.isArray(arr)) return;
        newOverrides[t] = newEmails.map((_, i) => {
          const oldIdx = (prev.representative_emails || []).findIndex((e) => String(e).toLowerCase() === String(newEmails[i]).toLowerCase());
          return oldIdx >= 0 && oldIdx < arr.length ? Number(arr[oldIdx]) || 0 : 0;
        });
      });
      return { ...prev, representative_emails: newEmails, rep_percentages: newPcts, lead_type_rep_percentages: newOverrides };
    });
  };

  // Prune per-lead-type overrides when lead types are removed.
  const handleLeadTypesChange = (newTypes) => {
    setForm((prev) => {
      const o = { ...(prev.lead_type_rep_percentages || {}) };
      Object.keys(o).forEach((t) => { if (!newTypes.includes(t)) delete o[t]; });
      return { ...prev, lead_types: newTypes, lead_type_rep_percentages: o };
    });
  };

  // One-time backfill: merge legacy StoreAssignment reps into matching stores.
  useEffect(() => {
    if (!stores.length || !legacyStoreAssignments.length) return;
    let cancelled = false;
    (async () => {
      const byStore = new Map();
      for (const a of legacyStoreAssignments) {
        if (!a.rep_email) continue;
        const arr = byStore.get(String(a.store_number)) || [];
        arr.push({ email: a.rep_email, name: a.rep_name || repName(a.rep_email) });
        byStore.set(String(a.store_number), arr);
      }
      let updatedCount = 0;
      for (const s of stores) {
        const legacy = byStore.get(String(s.store_number));
        if (!legacy || !legacy.length) continue;
        const existingEmails = new Set((s.representative_emails || []).map((e) => e.toLowerCase()));
        const mergedEmails = [...(s.representative_emails || [])];
        const mergedNames = [...(s.rep_names || [])];
        for (const r of legacy) {
          if (!existingEmails.has(r.email.toLowerCase())) {
            mergedEmails.push(r.email);
            mergedNames.push(r.name);
            existingEmails.add(r.email.toLowerCase());
          }
        }
        if (mergedEmails.length !== (s.representative_emails || []).length) {
          if (cancelled) return;
          try {
            await base44.entities.StoreCatalog.update(s.id, {
              representative_emails: mergedEmails,
              rep_names: mergedNames,
              rep_percentages: new Array(mergedEmails.length).fill(
                mergedEmails.length ? Math.round(100 / mergedEmails.length) : 0
              ),
            });
            updatedCount++;
          } catch (e) { /* ignore individual failures */ }
        }
      }
      if (updatedCount > 0 && !cancelled) {
        queryClient.invalidateQueries({ queryKey: ['stores'] });
        toast({ title: 'Reps imported', description: `${updatedCount} store${updatedCount !== 1 ? 's' : ''} updated with existing rep assignments` });
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stores, legacyStoreAssignments]);

  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = [...stores].sort((a, b) => (a.store_number || '').localeCompare(b.store_number || ''));
    if (!q) return list;
    return list.filter((s) =>
      (s.store_number || '').toLowerCase().includes(q) ||
      (s.store_name || '').toLowerCase().includes(q) ||
      (s.district || '').toLowerCase().includes(q)
    );
  }, [stores, search]);

  const openAdd = () => { setForm(EMPTY); setOpen(true); };
  const openEdit = (s) => {
    const repsArr = Array.isArray(s.representative_emails) ? s.representative_emails : [];
    let pcts = Array.isArray(s.rep_percentages) ? s.rep_percentages.map((p) => Number(p) || 0) : [];
    const sum = pcts.reduce((a, b) => a + (Number(b) || 0), 0);
    if (repsArr.length > 0 && (sum === 0 || pcts.length !== repsArr.length)) {
      pcts = new Array(repsArr.length).fill(Math.round(100 / repsArr.length));
    }
    const overrides = (s.lead_type_rep_percentages && typeof s.lead_type_rep_percentages === 'object') ? { ...s.lead_type_rep_percentages } : {};
    // Realign each override array to current reps length (best-effort).
    Object.keys(overrides).forEach((t) => {
      const arr = Array.isArray(overrides[t]) ? overrides[t].map((p) => Number(p) || 0) : [];
      if (arr.length !== repsArr.length) {
        const aligned = new Array(repsArr.length).fill(0);
        for (let i = 0; i < Math.min(arr.length, repsArr.length); i++) aligned[i] = arr[i];
        overrides[t] = aligned;
      }
    });
    setForm({
      id: s.id,
      store_number: s.store_number || '',
      store_name: s.store_name || '',
      district: s.district || '',
      address: s.address || '',
      status: s.status || 'Active',
      lead_types: Array.isArray(s.lead_types) ? s.lead_types : [],
      representative_emails: repsArr,
      rep_percentages: pcts,
      lead_type_rep_percentages: overrides,
    });
    setOpen(true);
  };

  const save = async () => {
    if (!form.store_number || !form.store_name) {
      toast({ variant: 'destructive', title: 'Missing fields', description: 'Store ID and Name are required' });
      return;
    }
    const dup = stores.find((s) => s.id !== form.id && s.store_number === form.store_number);
    if (dup) {
      toast({ variant: 'destructive', title: 'Duplicate Store ID', description: `Store ${form.store_number} already exists` });
      return;
    }
    setSaving(true);
    const normalizedPcts = form.representative_emails.map((_, i) => {
      const v = Number((form.rep_percentages || [])[i]);
      return !isFinite(v) || v < 0 ? 0 : Math.round(v);
    });
    const normalizedOverrides = {};
    Object.entries(form.lead_type_rep_percentages || {}).forEach(([t, arr]) => {
      if (!Array.isArray(arr)) return;
      const aligned = new Array(form.representative_emails.length).fill(0);
      for (let i = 0; i < Math.min(arr.length, form.representative_emails.length); i++) {
        const v = Number(arr[i]);
        aligned[i] = !isFinite(v) || v < 0 ? 0 : Math.round(v);
      }
      normalizedOverrides[t] = aligned;
    });
    const payload = {
      store_number: form.store_number,
      store_name: form.store_name,
      district: form.district,
      address: form.address,
      status: form.status,
      lead_types: form.lead_types,
      representative_emails: form.representative_emails,
      rep_names: form.representative_emails.map(repName),
      rep_percentages: normalizedPcts,
      lead_type_rep_percentages: normalizedOverrides,
    };
    try {
      if (form.id) await base44.entities.StoreCatalog.update(form.id, payload);
      else await base44.entities.StoreCatalog.create(payload);
      queryClient.invalidateQueries({ queryKey: ['stores'] });
      toast({ title: form.id ? 'Store updated' : 'Store added' });
      setOpen(false);
    } catch (e) {
      toast({ variant: 'destructive', title: 'Save failed', description: e?.message || 'Could not save' });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (s) => {
    if (!window.confirm(`Delete store ${s.store_number} — ${s.store_name}?`)) return;
    try {
      await base44.entities.StoreCatalog.delete(s.id);
      queryClient.invalidateQueries({ queryKey: ['stores'] });
      toast({ title: 'Store removed' });
    } catch (e) {
      toast({ variant: 'destructive', title: 'Delete failed', description: e?.message || 'Could not delete' });
    }
  };

  const overrideCount = (s) => (s.lead_type_rep_percentages && typeof s.lead_type_rep_percentages === 'object'
    ? Object.keys(s.lead_type_rep_percentages).length : 0);

  return (
    <Card className="p-4">
      <div className="flex items-start justify-between mb-4 gap-3 flex-wrap">
        <div>
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Store className="w-4 h-4 text-primary" /> Stores
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5 max-w-2xl">
            Each store holds the routing config used to auto-assign inbound leads: which reps cover it, which lead types it handles, and its status. New leads match the store by ID, distribute among its reps by target percentage (respecting rep capacity), and only route through stores whose lead types include the lead's type.
          </p>
        </div>
        <Button className="h-9 gap-1" onClick={openAdd}>
          <Plus className="w-4 h-4" /> Add Store
        </Button>
      </div>

      {/* Search */}
      <div className="mb-2">
        <Input
          placeholder="Search by store #, name, or district..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-8 text-xs max-w-sm"
        />
      </div>

      {/* Table */}
      <div className="overflow-x-auto max-h-[440px] overflow-y-auto border rounded-lg">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-background">
            <tr className="border-b text-left">
              <th className="px-3 py-2 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Store</th>
              <th className="px-3 py-2 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">District</th>
              <th className="px-3 py-2 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
              <th className="px-3 py-2 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Lead Types</th>
              <th className="px-3 py-2 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Representatives</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr><td colSpan={6} className="px-3 py-8 text-center text-muted-foreground text-xs">No stores. Add one to start routing leads.</td></tr>
            )}
            {filtered.map((s) => (
              <tr key={s.id} className="border-b last:border-0 hover:bg-muted/30 align-top">
                <td className="px-3 py-2 whitespace-nowrap">
                  <span className="font-mono font-semibold text-xs text-foreground">{s.store_number}</span>
                  {s.store_name && <span className="text-muted-foreground block text-[11px] truncate max-w-[160px]">{s.store_name}</span>}
                  {s.address && <span className="text-muted-foreground/70 block text-[10px] truncate max-w-[160px]">{s.address}</span>}
                </td>
                <td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">{s.district || '—'}</td>
                <td className="px-3 py-2">
                  <span className={cn('text-[11px] px-2 py-0.5 rounded-full font-medium', s.status === 'Inactive' ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700')}>
                    {s.status || 'Active'}
                  </span>
                </td>
                <td className="px-3 py-2">
                  {(s.lead_types || []).length === 0 ? (
                    <span className="text-[11px] text-muted-foreground/60">All types</span>
                  ) : (
                    <div className="flex flex-wrap gap-1 max-w-[220px]">
                      {(s.lead_types || []).slice(0, 3).map((t) => (
                        <span key={t} className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">{t}</span>
                      ))}
                      {(s.lead_types || []).length > 3 && <span className="text-[10px] text-muted-foreground">+{(s.lead_types || []).length - 3}</span>}
                    </div>
                  )}
                </td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-1 max-w-[260px]">
                    {(s.representative_emails || []).length === 0 && <span className="text-[11px] text-muted-foreground/60">No reps</span>}
                    {(s.representative_emails || []).map((e, i) => {
                      const pct = Array.isArray(s.rep_percentages) ? s.rep_percentages[i] : null;
                      return (
                        <span key={e} className="text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary">
                          {(s.rep_names || [])[i] || repName(e)}{pct != null && pct !== '' ? ` · ${pct}%` : ''}
                        </span>
                      );
                    })}
                    {overrideCount(s) > 0 && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground" title="Per-lead-type rep overrides configured">
                        +{overrideCount(s)} type override{overrideCount(s) !== 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-3 py-2 text-right whitespace-nowrap">
                  <div className="flex items-center justify-end gap-1">
                    <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => openEdit(s)} aria-label="Edit">
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                    <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-red-600 hover:text-red-700" onClick={() => remove(s)} aria-label="Delete">
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-[11px] text-muted-foreground mt-2">
        {stores.length} store{stores.length !== 1 ? 's' : ''} · {stores.filter((s) => s.status !== 'Inactive').length} active
      </p>

      {/* Add / Edit dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2">
              <Store className="w-4 h-4 text-primary" />
              {form.id ? 'Edit Store' : 'Add Store'}
            </DialogTitle>
          </DialogHeader>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-1">
            {/* Left column */}
            <div className="space-y-3">
              <div>
                <Label className="text-[11px] text-muted-foreground mb-1.5 block">ID</Label>
                <Input
                  value={form.store_number}
                  onChange={(e) => setForm({ ...form, store_number: e.target.value })}
                  placeholder="e.g. 7158"
                  className="h-9"
                />
              </div>
              <div>
                <Label className="text-[11px] text-muted-foreground mb-1.5 block">District</Label>
                <Input
                  value={form.district}
                  onChange={(e) => setForm({ ...form, district: e.target.value })}
                  placeholder="e.g. 158"
                  className="h-9"
                />
              </div>
              <div>
                <Label className="text-[11px] text-muted-foreground mb-1.5 block">Lead Types</Label>
                <MultiSelect
                  value={form.lead_types}
                  onChange={handleLeadTypesChange}
                  options={leadTypeOptions}
                  placeholder="All types (leave empty to accept any)"
                  allowCustom
                />
                {form.lead_types.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {form.lead_types.map((t) => (
                      <span key={t} className="inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded bg-muted text-foreground">
                        {t}
                        <button type="button" onClick={() => handleLeadTypesChange(form.lead_types.filter((x) => x !== t))} className="text-muted-foreground hover:text-destructive">
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <Label className="text-[11px] text-muted-foreground mb-1.5 block">Address</Label>
                <Textarea
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="e.g. 2056 Bank St"
                  rows={2}
                  className="text-sm resize-none"
                />
              </div>
            </div>

            {/* Right column */}
            <div className="space-y-3">
              <div>
                <Label className="text-[11px] text-muted-foreground mb-1.5 block">Name</Label>
                <Input
                  value={form.store_name}
                  onChange={(e) => setForm({ ...form, store_name: e.target.value })}
                  placeholder="e.g. SOUTH KEYS"
                  className="h-9"
                />
              </div>
              <div>
                <Label className="text-[11px] text-muted-foreground mb-1.5 block">Status</Label>
                <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v })}>
                  <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Active">Active</SelectItem>
                    <SelectItem value="Inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-[10px] text-muted-foreground mt-1">Inactive stores are skipped by lead routing.</p>
              </div>
              <div>
                <Label className="text-[11px] text-muted-foreground mb-1.5 block">Representatives</Label>
                <MultiSelect
                  value={form.representative_emails}
                  onChange={handleRepsChange}
                  options={repOptions}
                  placeholder="Select reps…"
                />
                {form.representative_emails.length > 0 && (
                  <div className="mt-1.5 space-y-1">
                    {form.representative_emails.map((e, i) => (
                      <div key={e} className="flex items-center gap-2 text-[11px]">
                        <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary flex-1 truncate">{repName(e)}</span>
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          value={(form.rep_percentages || [])[i] ?? 0}
                          onChange={(ev) => {
                            const v = Number(ev.target.value);
                            setForm((prev) => {
                              const pcts = [...(prev.rep_percentages || [])];
                              while (pcts.length < prev.representative_emails.length) pcts.push(0);
                              pcts[i] = !isFinite(v) || v < 0 ? 0 : v;
                              return { ...prev, rep_percentages: pcts };
                            });
                          }}
                          className="h-7 w-16 text-xs text-right"
                        />
                        <span className="text-muted-foreground">%</span>
                        <button
                          type="button"
                          onClick={() => handleRepsChange(form.representative_emails.filter((x) => x !== e))}
                          className="opacity-70 hover:opacity-100"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                    {(() => {
                      const sum = (form.rep_percentages || []).reduce((a, b) => a + (Number(b) || 0), 0);
                      return (
                        <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                          <span>Total: <span className={sum === 100 ? 'text-emerald-600 font-medium' : 'text-amber-600 font-medium'}>{sum}%</span></span>
                          <button
                            type="button"
                            className="text-primary hover:underline"
                            onClick={() => setForm((prev) => ({
                              ...prev,
                              rep_percentages: prev.representative_emails.length
                                ? new Array(prev.representative_emails.length).fill(Math.round(100 / prev.representative_emails.length))
                                : [],
                            }))}
                          >
                            Distribute evenly
                          </button>
                        </div>
                      );
                    })()}
                  </div>
                )}
                <p className="text-[10px] text-muted-foreground mt-1">New leads distribute among these reps by the percentages on the left.</p>
              </div>
            </div>
          </div>

          {/* Per-lead-type rep percentage overrides */}
          {form.lead_types.length > 0 && form.representative_emails.length > 0 && (
            <div className="border-t pt-3 space-y-2">
              <div>
                <Label className="text-[11px] text-muted-foreground block">Per-Lead-Type Rep Percentages</Label>
                <p className="text-[10px] text-muted-foreground mt-0.5">Override the default split when a lead's type matches. Unchecked types use the store's default percentages above.</p>
              </div>
              <div className="space-y-2">
                {form.lead_types.map((t) => {
                  const overrides = form.lead_type_rep_percentages || {};
                  const arr = overrides[t];
                  const enabled = Array.isArray(arr) && arr.length === form.representative_emails.length;
                  const total = enabled ? (arr || []).reduce((s, b) => s + (Number(b) || 0), 0) : 0;
                  return (
                    <div key={t} className="border rounded-md p-2 bg-muted/20">
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                          <Checkbox
                            checked={enabled}
                            onCheckedChange={(checked) => {
                              setForm((prev) => {
                                const o = { ...(prev.lead_type_rep_percentages || {}) };
                                if (checked) {
                                  o[t] = prev.representative_emails.length
                                    ? new Array(prev.representative_emails.length).fill(Math.round(100 / prev.representative_emails.length))
                                    : [];
                                } else {
                                  delete o[t];
                                }
                                return { ...prev, lead_type_rep_percentages: o };
                              });
                            }}
                          />
                          <span>{t}</span>
                        </label>
                        {enabled && (
                          <span className="text-[10px] text-muted-foreground">
                            Total: <span className={total === 100 ? 'text-emerald-600 font-medium' : 'text-amber-600 font-medium'}>{total}%</span>
                          </span>
                        )}
                      </div>
                      {enabled ? (
                        <div className="space-y-1">
                          {form.representative_emails.map((e, i) => (
                            <div key={e} className="flex items-center gap-2 text-[11px]">
                              <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary flex-1 truncate">{repName(e)}</span>
                              <Input
                                type="number"
                                min={0}
                                max={100}
                                value={(arr || [])[i] ?? 0}
                                onChange={(ev) => {
                                  const v = Number(ev.target.value);
                                  setForm((prev) => {
                                    const o = { ...(prev.lead_type_rep_percentages || {}) };
                                    const arr2 = [...(o[t] || [])];
                                    while (arr2.length < prev.representative_emails.length) arr2.push(0);
                                    arr2[i] = !isFinite(v) || v < 0 ? 0 : v;
                                    o[t] = arr2;
                                    return { ...prev, lead_type_rep_percentages: o };
                                  });
                                }}
                                className="h-7 w-16 text-xs text-right"
                              />
                              <span className="text-muted-foreground">%</span>
                            </div>
                          ))}
                          <div className="flex items-center justify-end text-[10px] text-muted-foreground pt-0.5">
                            <button
                              type="button"
                              className="text-primary hover:underline"
                              onClick={() => setForm((prev) => ({
                                ...prev,
                                lead_type_rep_percentages: {
                                  ...(prev.lead_type_rep_percentages || {}),
                                  [t]: prev.representative_emails.length
                                    ? new Array(prev.representative_emails.length).fill(Math.round(100 / prev.representative_emails.length))
                                    : [],
                                },
                              }))}
                            >
                              Distribute evenly
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-[10px] text-muted-foreground/70">Uses store default percentage distribution</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={save} disabled={saving}>
              {saving ? 'Saving…' : form.id ? 'Save Changes' : 'Add Store'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}