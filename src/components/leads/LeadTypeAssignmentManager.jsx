import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { Tags, Plus, Trash2, Pencil } from 'lucide-react';

const DEFAULT_RENOVATION_TYPES = [
  '3PC Bathroom',
  '4 Piece Bathroom',
  'Powder Room',
  'Basement Bath New Build',
  'Full Kitchen Renovation',
  'Miscellaneous Fees',
  'Tub to Shower Conversion',
  'Tile Install',
];

export default function LeadTypeAssignmentManager() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: users = [] } = useQuery({ queryKey: ['users'], queryFn: () => base44.entities.User.list() });
  const { data: renoSettings = [] } = useQuery({
    queryKey: ['appSettings', 'renovation_types'],
    queryFn: () => base44.entities.AppSettings.filter({ key: 'renovation_types' }),
  });
  const { data: assignments = [] } = useQuery({
    queryKey: ['lead-type-assignments'],
    queryFn: () => base44.entities.LeadTypeAssignment.list('-created_date', 1000),
  });

  const leadTypes = useMemo(() => {
    if (renoSettings.length > 0) {
      try { const v = JSON.parse(renoSettings[0].value); if (Array.isArray(v) && v.length) return v; } catch {}
    }
    return DEFAULT_RENOVATION_TYPES;
  }, [renoSettings]);

  const reps = useMemo(
    () => users.filter(u => u.email && (u.role === 'user' || u.role === 'consultant'))
      .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '')),
    [users]
  );

  const repName = email => reps.find(r => r.email === email)?.full_name || email;

  const [search, setSearch] = useState('');
  const [addType, setAddType] = useState('');
  const [addRep, setAddRep] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editRep, setEditRep] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = [...assignments].sort((a, b) => (a.renovation_type || '').localeCompare(b.renovation_type || ''));
    if (!q) return list;
    return list.filter(a =>
      (a.renovation_type || '').toLowerCase().includes(q) ||
      (a.rep_name || '').toLowerCase().includes(q) ||
      (a.rep_email || '').toLowerCase().includes(q)
    );
  }, [assignments, search]);

  const buildRepPayload = email => ({ rep_name: repName(email) });

  const addMutation = useMutation({
    mutationFn: async () => {
      if (!addType || !addRep) throw new Error('Pick a lead type and a rep');
      // one rep per lead type — replace existing if present
      const existing = assignments.find(a => a.renovation_type === addType);
      const payload = { renovation_type: addType, rep_email: addRep, ...buildRepPayload(addRep) };
      if (existing) {
        await base44.entities.LeadTypeAssignment.update(existing.id, payload);
      } else {
        await base44.entities.LeadTypeAssignment.create(payload);
      }
    },
    onSuccess: () => {
      setAddType(''); setAddRep('');
      queryClient.invalidateQueries({ queryKey: ['lead-type-assignments'] });
      toast({ title: 'Assignment saved', description: 'New leads of this type will route to the selected rep' });
    },
    onError: e => toast({ variant: 'destructive', title: 'Save failed', description: e?.message || 'Could not save' }),
  });

  const updateRepMutation = useMutation({
    mutationFn: async ({ assignment, repEmail }) => {
      await base44.entities.LeadTypeAssignment.update(assignment.id, {
        rep_email: repEmail,
        ...buildRepPayload(repEmail),
      });
    },
    onSuccess: () => {
      setEditingId(null); setEditRep('');
      queryClient.invalidateQueries({ queryKey: ['lead-type-assignments'] });
      toast({ title: 'Assignment updated' });
    },
    onError: e => toast({ variant: 'destructive', title: 'Update failed', description: e?.message || 'Could not update' }),
  });

  const deleteMutation = useMutation({
    mutationFn: id => base44.entities.LeadTypeAssignment.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['lead-type-assignments'] });
      toast({ title: 'Assignment removed' });
    },
    onError: e => toast({ variant: 'destructive', title: 'Delete failed', description: e?.message || 'Could not delete' }),
  });

  return (
    <Card className="p-4">
      <div className="mb-3">
        <h3 className="text-sm font-semibold flex items-center gap-2">
          <Tags className="w-4 h-4 text-primary" /> Lead Type → Rep Assignments
        </h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          Routes new leads of a specific renovation/lead type to a dedicated rep. Store routing takes precedence; this applies when a store isn't mapped or to override it for specialty lead types.
        </p>
      </div>

      {/* Add new */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end mb-4 p-3 rounded-lg bg-muted/40">
        <div>
          <Label className="text-[11px] text-muted-foreground">Lead Type</Label>
          <Select value={addType} onValueChange={setAddType}>
            <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Select lead type" /></SelectTrigger>
            <SelectContent>
              {leadTypes.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-[11px] text-muted-foreground">Assign to rep</Label>
          <Select value={addRep} onValueChange={setAddRep}>
            <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Select rep" /></SelectTrigger>
            <SelectContent>
              {reps.map(r => <SelectItem key={r.id} value={r.email}>{r.full_name || r.email}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <Button className="h-9 gap-1" onClick={() => addMutation.mutate()} disabled={addMutation.isPending || !addType || !addRep}>
          <Plus className="w-4 h-4" /> Add Assignment
        </Button>
      </div>

      {/* Search */}
      <div className="mb-2">
        <Input
          placeholder="Search by lead type or rep..."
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
              <th className="px-3 py-2 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Lead Type</th>
              <th className="px-3 py-2 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Assigned Rep</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr><td colSpan={3} className="px-3 py-6 text-center text-muted-foreground text-xs">No assignments match</td></tr>
            )}
            {filtered.map(a => {
              const isEditing = editingId === a.id;
              return (
                <tr key={a.id} className="border-b last:border-0 hover:bg-muted/30">
                  <td className="px-3 py-2 whitespace-nowrap font-medium text-xs text-foreground">{a.renovation_type}</td>
                  <td className="px-3 py-2">
                    {isEditing ? (
                      <div className="flex items-center gap-1">
                        <Select value={editRep || a.rep_email} onValueChange={setEditRep}>
                          <SelectTrigger className="h-7 text-xs w-44"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {reps.map(r => <SelectItem key={r.id} value={r.email}>{r.full_name || r.email}</SelectItem>)}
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
        {assignments.length} assignment{assignments.length !== 1 ? 's' : ''} · {leadTypes.length} lead types available
      </p>
    </Card>
  );
}