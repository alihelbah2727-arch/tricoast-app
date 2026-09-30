import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Bookmark, BookmarkPlus, Trash2, Loader2, Check } from 'lucide-react';
import { toast } from 'sonner';

/**
 * SavedViewsBar — per-user persistent saved views for a tree hub.
 *
 * Props:
 *  - scope: 'scheduling' | 'purchasing' | 'pm'
 *  - snapshot: { filters, search, activeQuickView, activeMetric, extra }
 *  - onLoad: (view) => void  // apply the view's saved state to the hub
 *  - activeName?: string     // name of the currently-applied view (for highlight)
 */
export default function SavedViewsBar({ scope, snapshot, onLoad, activeName }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newName, setNewName] = useState('');

  const queryKey = ['saved-views', scope];

  const { data: views = [], isLoading } = useQuery({
    queryKey,
    queryFn: () => base44.entities.SavedView.filter({ scope }, '-updated_date', 100),
    staleTime: 30000,
  });

  const handleSave = async () => {
    const name = newName.trim();
    if (!name) { toast.error('Enter a name for the view'); return; }
    setSaving(true);
    try {
      await base44.entities.SavedView.create({
        name,
        scope,
        filters: snapshot.filters || {},
        search: snapshot.search || '',
        active_quick_view: snapshot.activeQuickView || '',
        active_metric: snapshot.activeMetric || '',
        extra: snapshot.extra || {},
      });
      toast.success(`Saved view “${name}”`);
      setNewName('');
      setOpen(false);
      queryClient.invalidateQueries({ queryKey });
    } catch (e) {
      toast.error('Could not save view');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id, name) => {
    try {
      await base44.entities.SavedView.delete(id);
      toast.success(`Deleted “${name}”`);
      queryClient.invalidateQueries({ queryKey });
    } catch (e) {
      toast.error('Could not delete view');
    }
  };

  return (
    <div className="relative">
      <div className="flex items-center gap-1.5 flex-wrap">
        <button
          onClick={() => setOpen(o => !o)}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground transition-all"
          title="Saved views"
        >
          <Bookmark className="w-3.5 h-3.5" />
          Saved views
          {views.length > 0 && <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-semibold">{views.length}</span>}
        </button>

        {views.slice(0, 6).map(v => (
          <button
            key={v.id}
            onClick={() => onLoad(v)}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-all ${
              activeName === v.name
                ? 'bg-primary/10 text-primary border-primary/30'
                : 'bg-card border-border text-muted-foreground hover:border-primary/40 hover:text-foreground'
            }`}
            title={v.name}
          >
            {activeName === v.name && <Check className="w-3 h-3" />}
            {v.name}
          </button>
        ))}
      </div>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute z-40 mt-1 w-72 bg-card border border-border rounded-lg shadow-lg overflow-hidden">
            <div className="p-2.5 border-b bg-muted/30">
              <div className="flex items-center gap-1.5">
                <input
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') handleSave(); }}
                  placeholder="Name this view…"
                  className="flex-1 h-8 px-2 rounded-md border border-border bg-background text-xs outline-none focus:border-primary"
                  autoFocus
                />
                <button
                  onClick={handleSave}
                  disabled={saving || !newName.trim()}
                  className="flex items-center gap-1 h-8 px-2.5 rounded-md bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 disabled:opacity-50"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                  Save
                </button>
              </div>
              <p className="text-[10px] text-muted-foreground mt-1.5">Saves the current filters, search, and quick view.</p>
            </div>
            <div className="max-h-64 overflow-y-auto">
              {isLoading ? (
                <div className="p-3 flex justify-center"><Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /></div>
              ) : views.length === 0 ? (
                <div className="p-4 text-center text-xs text-muted-foreground">No saved views yet. Set filters and save above.</div>
              ) : (
                <div className="divide-y">
                  {views.map(v => (
                    <div key={v.id} className="flex items-center gap-2 px-2.5 py-2 hover:bg-muted/40 group">
                      <button
                        onClick={() => { onLoad(v); setOpen(false); }}
                        className="flex-1 min-w-0 text-left"
                      >
                        <div className="text-xs font-medium truncate">{v.name}</div>
                        <div className="text-[10px] text-muted-foreground truncate">
                          {v.search ? `“${v.search}”` : 'no search'}
                          {v.active_quick_view ? ` · ${v.active_quick_view}` : ''}
                          {v.active_metric ? ` · ${v.active_metric}` : ''}
                        </div>
                      </button>
                      <button
                        onClick={() => handleDelete(v.id, v.name)}
                        className="opacity-0 group-hover:opacity-100 p-1 rounded text-muted-foreground hover:text-destructive transition-all"
                        title="Delete view"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}