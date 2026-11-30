import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/components/ui/use-toast';
import { Store, Plus, Trash2, Pencil, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAllUsers } from '@/lib/useAllUsers';
import { formatPersonName } from '@/lib/displayName';

export default function StoreAssignmentManager() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: users = [] } = useAllUsers();
  const { data: stores = [] } = useQuery({ queryKey: ['stores'], queryFn: () => base44.entities.StoreCatalog.list('store_number', 500) });
  const { data: assignments = [] } = useQuery({ queryKey: ['store-assignments'], queryFn: () => base44.entities.StoreAssignment.list('-created_date', 1000) });

  const reps = useMemo(
    () => users.filter(u => u.email && (u.role === 'user' || u.role === 'consultant'))
      .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '')),
    [users]
  );

  const repName = email => formatPersonName(reps.find(r => r.email === email)?.full_name) || email;
  const storeName = num => stores.find(s => s.store_number === num)?.store_name || '';

  const [search, setSearch] = useState('');
  const [addStores, setAddStores] = useState([]);
  const [addRep, setAddRep] = useState('');

  const toggleAddStore = num => setAddStores(prev => prev.includes(num) ? prev.filter(n => n !== num) : [...prev, num]);
  const [editingId, setEditingId] = useState(null);
  const [editRep, setEditRep] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = [...assignments].sort((a, b) => (a.store_number || '').localeCompare(b.store_number || ''));
    if (!q) return list;
    return list.filter(a =>
      (a.store_number || '').toLowerCase().includes(q) ||
      (a.store_name || '').toLowerCase().includes(q) ||
      (a.rep_name || '').toLowerCase().includes(q) ||
      (a.rep_email || '').toLowerCase().includes(q)
    );
  }, [assignments, search]);

  const buildRepPayload = email => ({ rep_name: repName(email) });
  const storeData = num => ({ store_name: storeName(num), region: stores.find(s => s.store_number === num)?.region || '' });

  const addMutation = useMutation({
    mutationFn: async () => {
      if (!addStores.length || !addRep) throw new Error('Pick at least one store and a rep');
      const repLabel = repName(addRep);
      let created = 0, skipped = 0;
      // a store can have multiple reps — add a new assignment, skipping exact (store+rep) duplicates
      for (const storeNum of addStores) {
        const dup = assignments.find(a => a.store_number === storeNum && a.rep_email === addRep);
        if (dup) { skipped++; continue; }
        await base44.entities.StoreAssignment.create({
          store_number: storeNum,
          rep_email: addRep,
          ...buildRepPayload(addRep),
          ...storeData(storeNum),
        });
        created++;
      }
      return { created, skipped, repLabel };
    },
    onSuccess: ({ created, skipped, repLabel }) => {
      setAddStores([]); setAddRep('');
      queryClient.invalidateQueries({ queryKey: ['store-assignments'] });
      const desc = `${created} assignment${created !== 1 ? 's' : ''} added${skipped ? ` · ${skipped} skipped (already assigned)` : ''}`;
      toast({ title: 'Assignments saved', description: desc });
    },
    onError: e => toast({ variant: 'destructive', title: 'Save failed', description: e?.message || 'Could not save' }),
  });

  const updateRepMutation = useMutation({
    mutationFn: async ({ assignment, repEmail }) => {
      await base44.entities.StoreAssignment.update(assignment.id, {
        rep_email: repEmail,
        ...buildRepPayload(repEmail),
      });
    },
    onSuccess: () => {
      setEditingId(null); setEditRep('');
      queryClient.invalidateQueries({ queryKey: ['store-assignments'] });
      toast({ title: 'Assignment updated' });
    },
    onError: e => toast({ variant: 'destructive', title: 'Update failed', description: e?.message || 'Could not update' }),
  });

  const deleteMutation = useMutation({
    mutationFn: id => base44.entities.StoreAssignment.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['store-assignments'] });
      toast({ title: 'Assignment removed' });
    },
    onError: e => toast({ variant: 'destructive', title: 'Delete failed', description: e?.message || 'Could not delete' }),
  });

  return (
    <Card className="p-4">
      <div className="mb-3">
        <h3 className="text-sm font-semibold flex items-center gap-2">
          <Store className="w-4 h-4 text-primary" /> Store → Rep Assignments
        </h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          Maps stores to the reps who should receive their new leads — each store can have multiple reps, and a rep can cover multiple stores. New leads round-robin to whichever assigned rep has the lightest open-lead load.
        </p>
      </div>

      {/* Add new */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end mb-4 p-3 rounded-lg bg-muted/40">
        <div>
          <Label className="text-[11px] text-muted-foreground">Store(s)</Label>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" role="combobox" className="h-9 w-full justify-between text-sm font-normal">
                <span className="truncate">
                  {addStores.length === 0
                    ? 'Select stores…'
                    : `${addStores.length} store${addStores.length !== 1 ? 's' : ''} selected`}
                </span>
                <ChevronDown className="w-4 h-4 opacity-50 shrink-0" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[280px] p-0" align="start" onFocusOutside={(e) => e.preventDefault()}>
              <div className="flex items-center justify-between border-b px-3 py-2">
                <span className="text-xs font-medium">{addStores.length} selected</span>
                <Button variant="ghost" size="sm" className="h-6 text-xs px-2" onClick={() => setAddStores([])} disabled={!addStores.length}>Clear</Button>
              </div>
              <div className="max-h-64 overflow-y-auto p-1">
                {stores.length === 0 && <div className="px-2 py-3 text-xs text-muted-foreground">No stores in catalog</div>}
                {stores.map(s => {
                  const checked = addStores.includes(s.store_number);
                  return (
                    <button type="button" key={s.id} onClick={() => toggleAddStore(s.store_number)} className={cn("flex w-full items-center gap-2 rounded px-2 py-1.5 cursor-pointer hover:bg-accent text-left", checked && "bg-accent/50")}>
                      <Checkbox checked={checked} className="pointer-events-none" />
                      <span className="text-xs font-mono">{s.store_number}</span>
                      <span className="text-xs text-muted-foreground truncate">{s.store_name || 'Unnamed'}</span>
                    </button>
                  );
                })}
              </div>
            </PopoverContent>
          </Popover>
        </div>
        <div>
          <Label className="text-[11px] text-muted-foreground">Assign to rep</Label>
          <Select value={addRep} onValueChange={setAddRep}>
            <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Select rep" /></SelectTrigger>
            <SelectContent>
              {reps.map(r => <SelectItem key={r.id} value={r.email}>{formatPersonName(r.full_name) || r.email}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <Button className="h-9 gap-1" onClick={() => addMutation.mutate()} disabled={addMutation.isPending || addStores.length === 0 || !addRep}>
          <Plus className="w-4 h-4" /> Add Assignment
        </Button>
      </div>

      {/* Search */}
      <div className="mb-2">
        <Input
          placeholder="Search by store #, name, or rep..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="h-8 text-xs max-w-sm"
        />
      </div>

      {/* Table */}
      <div className="overflow-x-auto max-h-[420px] overflow-y-auto border rounded-lg">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-background">
            <tr className="border-b text-left">
              <th className="px-3 py-2 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Store</th>
              <th className="px-3 py-2 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Region</th>
              <th className="px-3 py-2 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Assigned Rep</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr><td colSpan={4} className="px-3 py-6 text-center text-muted-foreground text-xs">No assignments match</td></tr>
            )}
            {filtered.map(a => {
              const isEditing = editingId === a.id;
              return (
                <tr key={a.id} className="border-b last:border-0 hover:bg-muted/30">
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className="font-mono font-semibold text-xs text-foreground">{a.store_number}</span>
                    {a.store_name && <span className="text-muted-foreground block text-[11px] truncate max-w-[180px]">{a.store_name}</span>}
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{a.region || '—'}</td>
                  <td className="px-3 py-2">
                    {isEditing ? (
                      <div className="flex items-center gap-1">
                        <Select value={editRep || a.rep_email} onValueChange={setEditRep}>
                          <SelectTrigger className="h-7 text-xs w-44"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {reps.map(r => <SelectItem key={r.id} value={r.email}>{formatPersonName(r.full_name) || r.email}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        <Button size="sm" className="h-7 text-xs" onClick={() => updateRepMutation.mutate({ assignment: a, repEmail: editRep || a.rep_email })} disabled={updateRepMutation.isPending}>Save</Button>
                        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setEditingId(null); setEditRep(''); }}>Cancel</Button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-medium text-foreground">{a.rep_name || '—'}</span>
                        <span className="text-[11px] text-muted-foreground">{a.rep_email}</span>
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    {!isEditing && (
                      <div className="flex items-center justify-end gap-1">
                        <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => { setEditingId(a.id); setEditRep(a.rep_email); }} aria-label="Edit">
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-red-600 hover:text-red-700" onClick={() => deleteMutation.mutate(a.id)} aria-label="Remove">
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="text-[11px] text-muted-foreground mt-2">
        {assignments.length} assignment{assignments.length !== 1 ? 's' : ''} · {stores.length} stores in catalog
      </p>
    </Card>
  );
}