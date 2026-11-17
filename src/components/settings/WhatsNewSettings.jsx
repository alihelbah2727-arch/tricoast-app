import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Plus, Pencil, Trash2, Sparkles, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';

const ROLE_OPTIONS = [
  'admin', 'sales_manager', 'scheduling', 'po_orderer', 'finance',
  'data_admin', 'project_manager', 'senior_project_manager',
  'contract_admin', 'contractor', 'subcontractor', 'user',
];

const emptyForm = {
  title: '',
  description: '',
  link_route: '',
  published_at: new Date().toISOString().slice(0, 16),
  is_active: true,
  visible_roles: [],
};

export default function WhatsNewSettings() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);

  const { data: features = [], isLoading } = useQuery({
    queryKey: ['whats-new-features-admin'],
    queryFn: () => base44.entities.WhatsNewFeature.list('-published_at', 200),
  });

  const saveMutation = useMutation({
    mutationFn: async (data) => {
      const payload = {
        title: data.title.trim(),
        description: data.description.trim(),
        link_route: data.link_route.trim() || null,
        published_at: new Date(data.published_at).toISOString(),
        is_active: data.is_active,
        visible_roles: Array.isArray(data.visible_roles) ? data.visible_roles : [],
      };
      if (editing) {
        return base44.entities.WhatsNewFeature.update(editing.id, payload);
      }
      const me = user;
      return base44.entities.WhatsNewFeature.create({ ...payload, created_by_email: me?.email || '' });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['whats-new-features-admin'] });
      queryClient.invalidateQueries({ queryKey: ['whats-new-features'] });
      toast.success(editing ? 'Feature updated' : 'Feature published');
      setDialogOpen(false);
    },
    onError: (e) => toast.error('Failed: ' + (e?.message || 'unknown')),
  });

  // Pulls the newest software update announcements into the feed on demand.
  const syncMutation = useMutation({
    mutationFn: () => base44.functions.invoke('syncWhatsNewFromUpdates', {}),
    onSuccess: (res) => {
      const created = res?.data?.created ?? 0;
      queryClient.invalidateQueries({ queryKey: ['whats-new-features-admin'] });
      queryClient.invalidateQueries({ queryKey: ['whats-new-features'] });
      toast.success(created ? `Published ${created} update${created === 1 ? '' : 's'}` : 'Already up to date');
    },
    onError: () => toast.error('Could not sync the latest updates'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.WhatsNewFeature.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['whats-new-features-admin'] });
      queryClient.invalidateQueries({ queryKey: ['whats-new-features'] });
      toast.success('Feature deleted');
    },
  });

  const toggleActive = async (f) => {
    await base44.entities.WhatsNewFeature.update(f.id, { is_active: !f.is_active });
    queryClient.invalidateQueries({ queryKey: ['whats-new-features-admin'] });
    queryClient.invalidateQueries({ queryKey: ['whats-new-features'] });
  };

  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm);
    setDialogOpen(true);
  };

  const openEdit = (f) => {
    setEditing(f);
    setForm({
      title: f.title || '',
      description: f.description || '',
      link_route: f.link_route || '',
      published_at: f.published_at ? new Date(f.published_at).toISOString().slice(0, 16) : new Date().toISOString().slice(0, 16),
      is_active: f.is_active !== false,
      visible_roles: Array.isArray(f.visible_roles) ? f.visible_roles : [],
    });
    setDialogOpen(true);
  };

  return (
    <Card className="p-6">
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10">
            <Sparkles className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">What's New</h2>
            <p className="text-sm text-muted-foreground">Every software update is published here automatically. You can also add your own.</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => syncMutation.mutate()} disabled={syncMutation.isPending} className="gap-1.5">
            <RefreshCw className={`w-4 h-4 ${syncMutation.isPending ? 'animate-spin' : ''}`} /> Sync now
          </Button>
          <Button onClick={openAdd} className="gap-1.5"><Plus className="w-4 h-4" /> Add Feature</Button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8"><div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
      ) : features.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-8">No features yet. Add one to announce it to users.</p>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="text-left px-4 py-2.5 font-medium">Title</th>
                  <th className="text-left px-4 py-2.5 font-medium">Description</th>
                  <th className="text-left px-4 py-2.5 font-medium">Link</th>
                  <th className="text-left px-4 py-2.5 font-medium">Published</th>
                  <th className="text-left px-4 py-2.5 font-medium">Roles</th>
                  <th className="text-left px-4 py-2.5 font-medium">Active</th>
                  <th className="px-4 py-2.5"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {features.map(f => (
                  <tr key={f.id}>
                    <td className="px-4 py-3 font-medium">
                      <div className="flex items-center gap-2">
                        <span>{f.title}</span>
                        {f.source === 'update_log' && (
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-primary bg-primary/10 px-1.5 py-0.5 rounded">Auto</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground max-w-xs truncate">{f.description}</td>
                    <td className="px-4 py-3 text-muted-foreground">{f.link_route || '—'}</td>
                    <td className="px-4 py-3 text-muted-foreground">{f.published_at ? format(new Date(f.published_at), 'MMM d, yyyy') : '—'}</td>
                    <td className="px-4 py-3 text-muted-foreground text-xs">{(!f.visible_roles || f.visible_roles.length === 0) ? 'All roles' : f.visible_roles.join(', ')}</td>
                    <td className="px-4 py-3"><Switch checked={f.is_active !== false} onCheckedChange={() => toggleActive(f)} /></td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1">
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(f)}><Pencil className="w-3.5 h-3.5" /></Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => deleteMutation.mutate(f.id)}><Trash2 className="w-3.5 h-3.5" /></Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden space-y-3">
            {features.map(f => (
              <div key={f.id} className="p-4 rounded-lg border border-border bg-muted/30">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <p className="font-semibold text-sm">{f.title}</p>
                    {f.source === 'update_log' && (
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-primary bg-primary/10 px-1.5 py-0.5 rounded shrink-0">Auto</span>
                    )}
                  </div>
                  <Switch checked={f.is_active !== false} onCheckedChange={() => toggleActive(f)} />
                </div>
                {f.description && <p className="text-xs text-muted-foreground mt-1">{f.description}</p>}
                <div className="flex items-center justify-between mt-3">
                  <span className="text-xs text-muted-foreground">{f.published_at ? format(new Date(f.published_at), 'MMM d, yyyy') : '—'}{f.link_route ? ` · ${f.link_route}` : ''} · {(!f.visible_roles || f.visible_roles.length === 0) ? 'All roles' : `${f.visible_roles.length} role(s)`}</span>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(f)}><Pencil className="w-3.5 h-3.5" /></Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => deleteMutation.mutate(f.id)}><Trash2 className="w-3.5 h-3.5" /></Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Feature' : 'New Feature Announcement'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <label className="text-sm font-medium">Title</label>
              <Input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="e.g. New Quote Builder" className="mt-1" />
            </div>
            <div>
              <label className="text-sm font-medium">Description</label>
              <Textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="Short summary shown in the popover" rows={3} className="mt-1" />
            </div>
            <div>
              <label className="text-sm font-medium">Link Route (optional)</label>
              <Input value={form.link_route} onChange={e => setForm({ ...form, link_route: e.target.value })} placeholder="/quotes" className="mt-1" />
            </div>
            <div>
              <label className="text-sm font-medium">Publish Date</label>
              <Input type="datetime-local" value={form.published_at} onChange={e => setForm({ ...form, published_at: e.target.value })} className="mt-1" />
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={form.is_active} onCheckedChange={v => setForm({ ...form, is_active: v })} />
              <span className="text-sm">Active (visible to users)</span>
            </div>
            <div>
              <label className="text-sm font-medium">Visible to roles</label>
              <p className="text-xs text-muted-foreground mb-2">Leave empty to show to all roles</p>
              <div className="grid grid-cols-2 gap-2 mt-1">
                {ROLE_OPTIONS.map(r => {
                  const checked = form.visible_roles.includes(r);
                  return (
                    <label key={r} className="flex items-center gap-2 text-sm cursor-pointer rounded-md border border-border px-2.5 py-1.5 hover:bg-muted/50">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => setForm({ ...form, visible_roles: checked ? form.visible_roles.filter(x => x !== r) : [...form.visible_roles, r] })}
                        className="rounded border-input"
                      />
                      <span className="capitalize">{r.replace(/_/g, ' ')}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={() => saveMutation.mutate(form)} disabled={!form.title.trim() || saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : (editing ? 'Save' : 'Publish')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}