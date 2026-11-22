import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { RotateCcw, Trash2, Search, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { formatCurrency, getAddOnType } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

// Deleted Archive tab for the Quotes dashboard — lists soft-deleted (archived)
// quotes and restores them (with their add-on tree) back to active views.
export default function DeletedArchiveTab() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [restoreId, setRestoreId] = useState(null);

  const { data: deleted = [], isLoading } = useQuery({
    queryKey: ['deleted-quotes', user?.email],
    queryFn: () => base44.entities.Quote.filter({ is_deleted: true }, '-deleted_at', 500),
    enabled: !!user,
  });

  const restoreMutation = useMutation({
    mutationFn: (quoteId) => base44.functions.invoke('restoreQuote', { quote_id: quoteId }),
    onSuccess: (res) => {
      const data = res?.data || res;
      const count = data?.restored ?? 1;
      toast.success(`Restored ${count} quote${count !== 1 ? 's' : ''} from the archive`);
      queryClient.invalidateQueries({ queryKey: ['deleted-quotes'] });
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      setRestoreId(null);
    },
    onError: (e) => toast.error(e?.message || 'Failed to restore quote'),
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return deleted;
    return deleted.filter(r =>
      r.customer_name?.toLowerCase().includes(q) ||
      r.quote_number?.toLowerCase().includes(q) ||
      r.sales_rep_name?.toLowerCase().includes(q) ||
      r.quote_label?.toLowerCase().includes(q)
    );
  }, [deleted, search]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Trash2 className="w-4 h-4 text-muted-foreground" /> Deleted Quotes Archive
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Deleted quotes are kept here and can be restored. Restoring a quote brings back its add-ons too.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search archived quotes..."
            className="pl-9"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <Trash2 className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">
            {search ? `No archived quotes matching "${search}"` : 'No deleted quotes in the archive'}
          </p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px]">
              <thead>
                <tr className="border-b bg-muted/50 text-left">
                  <th className="text-xs font-semibold text-muted-foreground px-3 py-3 w-[120px]">Quote #</th>
                  <th className="text-xs font-semibold text-muted-foreground px-3 py-3 w-[180px]">Customer</th>
                  <th className="text-xs font-semibold text-muted-foreground px-3 py-3 w-[120px]">Type</th>
                  <th className="text-xs font-semibold text-muted-foreground px-3 py-3 w-[110px]">Status</th>
                  <th className="text-xs font-semibold text-muted-foreground px-3 py-3 text-right w-[100px]">Total</th>
                  <th className="text-xs font-semibold text-muted-foreground px-3 py-3 w-[140px]">Deleted</th>
                  <th className="text-xs font-semibold text-muted-foreground px-3 py-3 w-[120px] text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((q) => {
                  const addOnType = getAddOnType(q);
                  return (
                    <tr key={q.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1">
                          <div className="text-xs font-mono font-medium text-primary truncate">{q.quote_number}</div>
                          {addOnType && (
                            <span className="text-[9px] px-1 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 font-semibold shrink-0">
                              {addOnType === 'afs' ? 'AFS' : addOnType === 'credit' ? 'CR' : 'ADD'}
                            </span>
                          )}
                        </div>
                        {q.quote_label && <div className="text-xs text-muted-foreground truncate mt-0.5">{q.quote_label}</div>}
                      </td>
                      <td className="px-3 py-3">
                        <div className="text-xs font-medium truncate">{q.customer_name || '—'}</div>
                        {q.customer_address && <div className="text-xs text-muted-foreground truncate">{q.customer_address}</div>}
                      </td>
                      <td className="px-3 py-3 text-xs text-muted-foreground truncate">{q.renovation_type || '—'}</td>
                      <td className="px-3 py-3">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
                          {q.status || '—'}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-xs font-semibold text-right">{formatCurrency(q.total)}</td>
                      <td className="px-3 py-3 text-xs text-muted-foreground">
                        {q.deleted_at ? (
                          <div>
                            <div className="font-medium">{format(new Date(q.deleted_at), 'MMM d, yyyy')}</div>
                            {q.deleted_by && <div className="text-[10px] text-muted-foreground/60 truncate">by {q.deleted_by}</div>}
                          </div>
                        ) : '—'}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 px-2 gap-1 text-xs"
                            onClick={() => navigate(`/quote/${q.id}`)}
                            title="View archived quote"
                          >
                            <FileText className="w-3.5 h-3.5" /> View
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 px-2 gap-1 text-xs"
                            disabled={restoreMutation.isPending && restoreId === q.id}
                            onClick={() => setRestoreId(q.id)}
                            title="Restore quote to active views"
                          >
                            {restoreMutation.isPending && restoreId === q.id ? (
                              <span className="w-3.5 h-3.5 border-2 border-muted border-t-primary rounded-full animate-spin" />
                            ) : (
                              <RotateCcw className="w-3.5 h-3.5" />
                            )}
                            Restore
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="px-3 py-2.5 border-t bg-muted/20 text-xs text-muted-foreground">
            {filtered.length} archived quote{filtered.length !== 1 ? 's' : ''}
          </div>
        </Card>
      )}

      <AlertDialog open={!!restoreId} onOpenChange={(open) => { if (!open) setRestoreId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore this quote?</AlertDialogTitle>
            <AlertDialogDescription>
              The quote and any add-ons archived with it will return to the active Quotes list. All linked records (services, materials, reports) are restored with it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={restoreMutation.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={restoreMutation.isPending}
              onClick={() => restoreId && restoreMutation.mutate(restoreId)}
            >
              {restoreMutation.isPending ? 'Restoring…' : 'Restore Quote'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}