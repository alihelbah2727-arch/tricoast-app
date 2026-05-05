import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Clock, RotateCcw, Trash2 } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import { toast } from 'sonner';

export default function QuoteVersionHistory({ quoteId, onRestore }) {
  const queryClient = useQueryClient();
  const [confirmRestore, setConfirmRestore] = useState(null);
  const [restoring, setRestoring] = useState(false);

  const { data: versions = [], isLoading } = useQuery({
    queryKey: ['quoteVersions', quoteId],
    queryFn: () => base44.entities.QuoteVersion.filter({ quote_id: quoteId }),
    enabled: !!quoteId && quoteId !== 'new',
  });

  const sorted = [...versions].sort((a, b) => (b.version_number || 0) - (a.version_number || 0));

  const handleRestore = async (version) => {
    setRestoring(true);
    try {
      const quoteSnapshot = JSON.parse(version.quote_snapshot || '{}');
      const servicesSnapshot = JSON.parse(version.services_snapshot || '[]');
      const materialsSnapshot = JSON.parse(version.materials_snapshot || '[]');
      onRestore({ quoteSnapshot, servicesSnapshot, materialsSnapshot });
      toast.success(`Restored to Version ${version.version_number}${version.label ? ` — ${version.label}` : ''}`);
    } catch {
      toast.error('Failed to restore version');
    }
    setRestoring(false);
    setConfirmRestore(null);
  };

  const handleDelete = async (version) => {
    await base44.entities.QuoteVersion.delete(version.id);
    queryClient.invalidateQueries({ queryKey: ['quoteVersions', quoteId] });
    toast.success('Version deleted');
  };

  if (isLoading) return <div className="text-xs text-muted-foreground py-2">Loading versions...</div>;

  if (sorted.length === 0) {
    return (
      <div className="text-center py-6 text-sm text-muted-foreground">
        <Clock className="w-8 h-8 mx-auto mb-2 opacity-30" />
        No saved versions yet. Use "Save Version" to capture a snapshot before making changes.
      </div>
    );
  }

  return (
    <>
      <div className="space-y-2">
        {sorted.map((v) => (
          <div key={v.id} className="flex items-center justify-between gap-3 rounded-lg border border-border px-4 py-3 bg-muted/20 hover:bg-muted/40 transition-colors">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <span className="text-xs font-bold text-primary">v{v.version_number}</span>
              </div>
              <div className="min-w-0">
                <div className="text-sm font-medium truncate">
                  {v.label || `Version ${v.version_number}`}
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
                  <span>{v.saved_by_name || v.saved_by_email || 'Unknown'}</span>
                  <span>·</span>
                  <span>{v.created_date ? format(new Date(v.created_date), 'MMM d, yyyy h:mm a') : '—'}</span>
                  {v.total > 0 && (
                    <>
                      <span>·</span>
                      <span className="font-semibold text-foreground">{formatCurrency(v.total)}</span>
                    </>
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 text-xs h-8"
                onClick={() => setConfirmRestore(v)}
              >
                <RotateCcw className="w-3.5 h-3.5" /> Restore
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8 text-muted-foreground hover:text-destructive"
                onClick={() => handleDelete(v)}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        ))}
      </div>

      <Dialog open={!!confirmRestore} onOpenChange={() => setConfirmRestore(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Restore Version {confirmRestore?.version_number}?</DialogTitle>
            <DialogDescription>
              This will load the saved snapshot into the editor. Your current unsaved changes will be replaced. You'll need to save the quote to apply the restore.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmRestore(null)}>Cancel</Button>
            <Button onClick={() => handleRestore(confirmRestore)} disabled={restoring}>
              {restoring ? 'Restoring...' : 'Restore'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}