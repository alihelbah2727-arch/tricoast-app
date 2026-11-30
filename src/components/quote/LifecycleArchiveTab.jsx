import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Archive, Trash2, RotateCcw, Search, FileText, AlertCircle, Clock, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { formatCurrency, getAddOnType } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import ReactivationRequestDialog from '@/components/quote/ReactivationRequestDialog';
import { formatPersonName } from '@/lib/displayName';

// Archived / Trash view for the Quotes dashboard. Lists quotes the automatic
// lifecycle moved to `archived` (60 days unsold) or `trashed` (6 months unsold),
// loaded only when this tab is opened — never as part of the active list. The
// list is filtered, sorted and paged SERVER-SIDE so only the rows on screen are
// ever fetched; the total is one server-side count. Reactivate restores the
// quote to New (pricing review required) and restarts the lifecycle clock.
//
// Props: state = 'archived' | 'trashed'
const PAGE_SIZE = 25;

export default function LifecycleArchiveTab({ state }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [sortDir, setSortDir] = useState('-created_date');
  const [reactivateId, setReactivateId] = useState(null);
  const [requestQuote, setRequestQuote] = useState(null);
  const [restoreAllOpen, setRestoreAllOpen] = useState(false);
  // Admins and sales managers reactivate directly; everyone else (consultants)
  // asks an admin to review the reactivation on the Approvals page.
  const canReactivateDirectly = ['admin', 'sales_manager'].includes((user?.role || '').toLowerCase());

  const isTrash = state === 'trashed';
  const stampField = isTrash ? 'lifecycle_trashed_at' : 'lifecycle_archived_at';
  const byField = isTrash ? 'lifecycle_trashed_by' : 'lifecycle_archived_by';

  // Server-side filter: only this lifecycle state, debounced $regex search.
  const filterQuery = useMemo(() => {
    const f = { lifecycle_state: state };
    const q = search.trim();
    if (q) {
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = { $regex: escaped, $options: 'i' };
      f.$or = ['customer_name', 'quote_number', 'sales_rep_name', 'sales_rep_email', 'quote_label', 'renovation_type', 'region']
        .map((field) => ({ [field]: re }));
    }
    return f;
  }, [state, search]);

  const [cursor, setCursor] = useState(null);
  const [allRows, setAllRows] = useState([]);
  // A new search/sort starts a fresh first page.
  useEffect(() => { setCursor(null); setAllRows([]); }, [filterQuery, sortDir]);

  const { data: page, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['lifecycle-quotes', state, filterQuery, sortDir, cursor],
    queryFn: () => base44.entities.Quote.filter(filterQuery, { sort: sortDir, limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) }),
    enabled: !!user,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
  });

  // Accumulate pages as the user loads more.
  useEffect(() => {
    const items = page?.items || [];
    setAllRows((prev) => (cursor ? [...prev, ...items] : items));
  }, [page, cursor]);

  const rows = allRows;
  const hasMore = page?.has_more;

  const { data: matchCount = null } = useQuery({
    queryKey: ['lifecycle-quotes-count', state, filterQuery],
    queryFn: () => base44.entities.Quote.count(filterQuery),
    enabled: !!user,
    refetchOnWindowFocus: false,
  });

  // Reactivation requests for the quotes on screen, so each row shows whether a
  // request is already pending review (or was declined earlier).
  const quoteIds = useMemo(() => rows.map((r) => r.id), [rows]);
  const { data: requests = [], refetch: refetchRequests } = useQuery({
    queryKey: ['quote-reactivation-requests', quoteIds],
    queryFn: async () => {
      const p = await base44.entities.QuoteReactivationRequest.filter(
        { quote_id: { $in: quoteIds } },
        { sort: '-created_date', limit: 200 }
      );
      return Array.isArray(p) ? p : (p.items || []);
    },
    enabled: !!user && quoteIds.length > 0,
    refetchOnWindowFocus: false,
  });
  const requestByQuote = useMemo(() => {
    const map = new Map();
    requests.forEach((r) => { if (!map.has(r.quote_id)) map.set(r.quote_id, r); });
    return map;
  }, [requests]);

  const reactivateMutation = useMutation({
    mutationFn: (quoteId) => base44.functions.invoke('reactivateQuote', { quote_id: quoteId }),
    onSuccess: (res) => {
      const data = res?.data || res;
      toast.success(`Quote reactivated — restored to New. Pricing review is required before resending.`);
      queryClient.invalidateQueries({ queryKey: ['lifecycle-quotes'] });
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      setReactivateId(null);
    },
    onError: (e) => toast.error(e?.message || 'Failed to reactivate quote'),
  });

  // Bulk restore of auto-archived SOLD jobs. Guarded on the server: only sold /
  // sold-paid-in-full quotes in the automatic archive are returned to the active
  // list — status and all job data stay as they are, and unsold archived,
  // manually archived, deleted and trashed records are never touched.
  const restoreAllMutation = useMutation({
    mutationFn: () => base44.functions.invoke('restoreAutoArchivedSoldJobs', {}),
    onSuccess: (res) => {
      const data = res?.data || res || {};
      const n = data.restored || 0;
      toast.success(
        n > 0
          ? `${n} auto-archived sold job${n !== 1 ? 's' : ''} restored to the active Quotes list.`
          : 'No auto-archived sold jobs found — nothing was changed.'
      );
      queryClient.invalidateQueries({ queryKey: ['lifecycle-quotes'] });
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      setRestoreAllOpen(false);
    },
    onError: (e) => toast.error(e?.message || 'Failed to restore sold jobs'),
  });

  const Icon = isTrash ? Trash2 : Archive;
  const title = isTrash ? 'Trash (auto, 6 months unsold)' : 'Auto-Archived (60 days unsold)';
  const baseSubtitle = isTrash
    ? 'Unsold quotes moved here after 6 calendar months. They are recoverable — nothing is permanently deleted.'
    : 'Unsold quotes moved here after 60 days. They are recoverable and excluded from the active list.';
  const subtitle = canReactivateDirectly
    ? baseSubtitle
    : `${baseSubtitle} Reactivation is reviewed by an admin — send a request from any row.`;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Icon className="w-4 h-4 text-muted-foreground" /> {title}
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          {!isTrash && canReactivateDirectly && (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 shrink-0"
              onClick={() => setRestoreAllOpen(true)}
              disabled={restoreAllMutation.isPending}
              title="Move every auto-archived sold job back to the active Quotes list"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Restore sold jobs
            </Button>
          )}
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${isTrash ? 'trashed' : 'archived'} quotes...`}
              className="pl-9"
            />
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span>Sort</span>
        <select value={sortDir} onChange={(e) => setSortDir(e.target.value)} className="border rounded-md p-1.5 bg-background">
          <option value="-created_date">Newest created</option>
          <option value="created_date">Oldest created</option>
          <option value={`-${stampField}`}>Most recent {isTrash ? 'trashed' : 'archived'}</option>
        </select>
      </div>

      {isError ? (
        <Card className="p-8 text-center">
          <AlertCircle className="w-10 h-10 text-destructive/50 mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">This list could not be loaded. Nothing was changed.</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => refetch()} disabled={isFetching}>Try again</Button>
        </Card>
      ) : isLoading ? (
        <div className="flex justify-center py-16">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : rows.length === 0 ? (
        <Card className="p-12 text-center">
          <Icon className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">
            {search ? `No ${isTrash ? 'trashed' : 'archived'} quotes matching "${search}"` : `No ${isTrash ? 'trashed' : 'archived'} quotes`}
          </p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px]">
              <thead>
                <tr className="border-b bg-muted/50 text-left">
                  <th className="text-xs font-semibold text-muted-foreground px-3 py-3 w-[120px]">Quote #</th>
                  <th className="text-xs font-semibold text-muted-foreground px-3 py-3 w-[180px]">Customer</th>
                  <th className="text-xs font-semibold text-muted-foreground px-3 py-3 w-[120px]">Type</th>
                  <th className="text-xs font-semibold text-muted-foreground px-3 py-3 w-[110px]">Status</th>
                  <th className="text-xs font-semibold text-muted-foreground px-3 py-3 text-right w-[100px]">Total</th>
                  <th className="text-xs font-semibold text-muted-foreground px-3 py-3 w-[110px]">Created</th>
                  <th className="text-xs font-semibold text-muted-foreground px-3 py-3 w-[140px]">{isTrash ? 'Trashed' : 'Archived'}</th>
                  <th className="text-xs font-semibold text-muted-foreground px-3 py-3 w-[120px] text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((q) => {
                  const addOnType = getAddOnType(q);
                  const request = requestByQuote.get(q.id);
                  const pendingRequest = request?.status === 'Pending';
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
                        {q.sales_rep_name && <div className="text-[10px] text-muted-foreground truncate">{formatPersonName(q.sales_rep_name)}</div>}
                      </td>
                      <td className="px-3 py-3 text-xs text-muted-foreground truncate">{q.renovation_type || '—'}</td>
                      <td className="px-3 py-3">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
                          {q.status || '—'}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-xs font-semibold text-right">{formatCurrency(q.total)}</td>
                      <td className="px-3 py-3 text-xs text-muted-foreground">
                        {q.created_date ? format(new Date(q.created_date), 'MMM d, yyyy') : '—'}
                      </td>
                      <td className="px-3 py-3 text-xs text-muted-foreground">
                        {q[stampField] ? (
                          <div>
                            <div className="font-medium">{format(new Date(q[stampField]), 'MMM d, yyyy')}</div>
                            {q[byField] && <div className="text-[10px] text-muted-foreground/60 truncate">by {q[byField]}</div>}
                          </div>
                        ) : '—'}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button variant="ghost" size="sm" className="h-8 px-2 gap-1 text-xs" onClick={() => navigate(`/quote/${q.id}`)} title="View quote">
                            <FileText className="w-3.5 h-3.5" /> View
                          </Button>
                          {canReactivateDirectly ? (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 px-2 gap-1 text-xs"
                              disabled={reactivateMutation.isPending && reactivateId === q.id}
                              onClick={() => setReactivateId(q.id)}
                              title="Reactivate quote to active views"
                            >
                              {reactivateMutation.isPending && reactivateId === q.id ? (
                                <span className="w-3.5 h-3.5 border-2 border-muted border-t-primary rounded-full animate-spin" />
                              ) : (
                                <RotateCcw className="w-3.5 h-3.5" />
                              )}
                              Reactivate
                            </Button>
                          ) : pendingRequest ? (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-amber-200 bg-amber-50 text-[11px] font-medium text-amber-700"
                              title={`Requested${request?.created_date ? ` ${format(new Date(request.created_date), 'MMM d, yyyy')}` : ''} — awaiting admin review`}
                            >
                              <Clock className="w-3 h-3" /> Request pending
                            </span>
                          ) : (
                            <>
                              {request?.status === 'Closed' && (
                                <span className="text-[10px] text-muted-foreground" title="The previous request was declined by an admin">Declined</span>
                              )}
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-8 px-2 gap-1 text-xs"
                                onClick={() => setRequestQuote(q)}
                                title="Ask an admin to reactivate this quote"
                              >
                                <Send className="w-3.5 h-3.5" /> Request Reactivation
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="px-3 py-2.5 border-t bg-muted/20 flex items-center justify-between text-xs text-muted-foreground">
            <span>{typeof matchCount === 'number' ? `${matchCount} ${isTrash ? 'trashed' : 'archived'} quote${matchCount !== 1 ? 's' : ''}` : `${rows.length} loaded`}</span>
            {hasMore && (
              <Button
                variant="link"
                size="sm"
                className="text-xs h-auto p-0"
                disabled={isFetching}
                onClick={() => setCursor(page?.next_cursor || null)}
              >
                {isFetching ? 'Loading…' : 'Load more'}
              </Button>
            )}
          </div>
        </Card>
      )}

      <AlertDialog open={!!reactivateId} onOpenChange={(open) => { if (!open) setReactivateId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reactivate this quote?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogDescription>
            The quote returns to the active Quotes list as <strong>New</strong>. Current pricing must be reviewed before it can be resent (approval will be requested automatically). The lifecycle clock restarts: it auto-archives after another 60 days and moves to Trash after another 6 months. The original creation date is unchanged.
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={reactivateMutation.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={reactivateMutation.isPending}
              onClick={() => reactivateId && reactivateMutation.mutate(reactivateId)}
            >
              {reactivateMutation.isPending ? 'Reactivating…' : 'Reactivate Quote'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={restoreAllOpen} onOpenChange={(open) => { if (!open) setRestoreAllOpen(false); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore all auto-archived sold jobs?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogDescription>
            Every sold job sitting in Auto-Archived (including <strong>Sold Paid in Full</strong>) returns to the active Quotes list. Their status, pricing and all other job data stay exactly as they are. Unsold archived quotes, manually archived jobs, deleted and trashed records are not touched. Safe to run again — a second run restores nothing.
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={restoreAllMutation.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={restoreAllMutation.isPending}
              onClick={(e) => { e.preventDefault(); restoreAllMutation.mutate(); }}
            >
              {restoreAllMutation.isPending ? 'Restoring…' : 'Restore Sold Jobs'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ReactivationRequestDialog
        quote={requestQuote}
        open={!!requestQuote}
        onOpenChange={(open) => { if (!open) setRequestQuote(null); }}
        onSubmitted={() => refetchRequests()}
      />
    </div>
  );
}