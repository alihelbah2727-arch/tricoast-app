import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { HardHat, Plus, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

const TRADES = ['Plumbing', 'Electrical', 'HVAC', 'General'];
const TRADE_COLORS = { Plumbing: 'text-blue-700 bg-blue-50', Electrical: 'text-yellow-700 bg-yellow-50', HVAC: 'text-emerald-700 bg-emerald-50', General: 'text-purple-700 bg-purple-50' };

const EMPTY = { name: '', trade: '', email: '', phone: '', region: '', notes: '' };

export default function ContractorsSettings() {
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const queryClient = useQueryClient();

  const { data: contractors = [], isLoading } = useQuery({
    queryKey: ['contractors'],
    queryFn: () => base44.entities.Contractor.list('trade', 100),
  });

  const createMutation = useMutation({
    mutationFn: (data) => base44.entities.Contractor.create(data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['contractors'] }); close(); toast.success('Contractor added'); },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.Contractor.update(id, data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['contractors'] }); close(); toast.success('Contractor updated'); },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.Contractor.delete(id),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['contractors'] }); toast.success('Contractor removed'); },
  });

  const open = (contractor = null) => {
    setEditing(contractor);
    setForm(contractor ? { name: contractor.name || '', trade: contractor.trade || '', email: contractor.email || '', phone: contractor.phone || '', region: contractor.region || '', notes: contractor.notes || '' } : EMPTY);
    setShowForm(true);
  };

  const close = () => { setShowForm(false); setEditing(null); };

  const handleSubmit = () => {
    if (!form.name.trim() || !form.trade) return;
    if (editing) {
      updateMutation.mutate({ id: editing.id, data: form });
    } else {
      createMutation.mutate(form);
    }
  };

  return (
    <Card className="p-6 mt-6">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Contractors</h2>
          <p className="text-xs text-muted-foreground mt-0.5">Assign one contractor per trade for scope documents.</p>
        </div>
        <Button size="sm" onClick={() => open()} className="gap-1.5">
          <Plus className="w-4 h-4" /> Add Contractor
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-6">
          <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : contractors.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground text-sm">
          <HardHat className="w-8 h-8 mx-auto mb-2 opacity-30" />
          No contractors yet
        </div>
      ) : (
        <div className="space-y-2">
          {contractors.map(c => (
            <div key={c.id} className="flex items-center gap-3 p-3 bg-muted/40 rounded-lg">
              <span className={`text-xs font-semibold px-2 py-0.5 rounded-full shrink-0 ${TRADE_COLORS[c.trade] || 'bg-muted text-muted-foreground'}`}>{c.trade}</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{c.name}</p>
                {c.email && <p className="text-xs text-muted-foreground truncate">{c.email}</p>}
              </div>
              {c.phone && <p className="text-xs text-muted-foreground hidden sm:block">{c.phone}</p>}
              <div className="flex gap-1 shrink-0">
                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => open(c)}>
                  <Pencil className="w-3 h-3" />
                </Button>
                <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => deleteMutation.mutate(c.id)}>
                  <Trash2 className="w-3 h-3" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Contractor' : 'Add Contractor'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <Label>Company / Contractor Name *</Label>
                <Input value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. GTA Plumbing Co." />
              </div>
              <div>
                <Label>Trade *</Label>
                <Select value={form.trade} onValueChange={v => setForm(p => ({ ...p, trade: v }))}>
                  <SelectTrigger><SelectValue placeholder="Select trade" /></SelectTrigger>
                  <SelectContent>
                    {TRADES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Region</Label>
                <Input value={form.region} onChange={e => setForm(p => ({ ...p, region: e.target.value }))} placeholder="e.g. GTA" />
              </div>
              <div>
                <Label>Email</Label>
                <Input value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} placeholder="contractor@email.com" />
              </div>
              <div>
                <Label>Phone</Label>
                <Input value={form.phone} onChange={e => setForm(p => ({ ...p, phone: e.target.value }))} placeholder="(416) 555-0000" />
              </div>
              <div className="col-span-2">
                <Label>Notes</Label>
                <Input value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} placeholder="Additional notes..." />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={close}>Cancel</Button>
            <Button onClick={handleSubmit} disabled={!form.name.trim() || !form.trade || createMutation.isPending || updateMutation.isPending}>
              {editing ? 'Save Changes' : 'Add Contractor'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}