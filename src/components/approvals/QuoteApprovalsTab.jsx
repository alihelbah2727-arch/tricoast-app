import React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Check, X, ExternalLink, ClipboardList, RotateCcw } from 'lucide-react';
import { format } from 'date-fns';
import ApprovalPill from '@/components/ApprovalPill';
import CommentPopover from '@/components/approvals/CommentPopover';
import UnapproveConfirmDialog from '@/components/approvals/UnapproveConfirmDialog';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/lib/AuthContext';
import { useResolveUserName } from '@/lib/useResolveUserName';
import { formatPersonName } from '@/lib/displayName';

export default function QuoteApprovalsTab({ search = '', filter = 'All' }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const resolveName = useResolveUserName();
  const [rejectDialog, setRejectDialog] = React.useState(null);
  const [rejectNote, setRejectNote] = React.useState('');
  const [unapproveTarget, setUnapproveTarget] = React.useState(null);
  const { toast } = useToast();
  const isAdmin = user?.role?.toLowerCase() === 'admin';

  const { data: allQuotes = [], isLoading } = useQuery({
    queryKey: ['quotesForApproval', filter],
    queryFn: () => {
      // Pending quotes use 'pending_approval' enum; Approved/Rejected use lowercase enum.
      const arg = filter === 'All'
        ? {}
        : { approval_status: filter === 'Pending' ? 'pending_approval' : filter.toLowerCase() };
      return base44.entities.Quote.filter(arg, '-approval_requested_at', 500);
    },
  });

  // For sales managers: restrict to their managed_regions; admins see all
  const isSalesManager = user?.role === 'sales_manager';
  const managedRegions = user?.managed_regions || [];

  // Filter client-side for flexibility
  const filteredQuotes = allQuotes
    .filter(q => q.approval_status && q.approval_status !== 'not_required')
    .filter(q => {
      // Sales managers with managed_regions only see quotes in their regions
      if (isSalesManager && managedRegions.length > 0) {
        return managedRegions.includes(q.region);
      }
      return true;
    })
    .filter(q => filter === 'All' || q.approval_status === (filter === 'Pending' ? 'pending_approval' : filter.toLowerCase()))
    .filter(q => {
      if (!search) return true;
      const s = search.toLowerCase();
      return (
        q.customer_name?.toLowerCase().includes(s) ||
        q.sales_rep_name?.toLowerCase().includes(s) ||
        q.sales_rep_email?.toLowerCase().includes(s) ||
        q.quote_number?.toLowerCase().includes(s)
      );
    });

  const updateQuote = useMutation({
    mutationFn: ({ id, data }) => base44.entities.Quote.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['quotesForApproval'] });
      queryClient.invalidateQueries({ queryKey: ['pendingQuotesCount'] });
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      queryClient.invalidateQueries({ queryKey: ['allQuotes'] });
    },
  });

  const handleApprove = (quote) => {
    navigate(`/quote-preview/${quote.id}?approve=true`);
  };

  // Reverse an approval: the quote returns to the pending queue with no decision
  // recorded on it. Its content and pricing are untouched.
  const handleUnapproveConfirm = async (quote) => {
    if (!quote) return;
    const data = { approval_status: 'pending_approval', approved_by: '', approved_at: null };
    // Keep the original request date; stamp one only when the quote never had it,
    // so the row still lands in the pending queue in a sensible order.
    if (!quote.approval_requested_at) data.approval_requested_at = new Date().toISOString();
    try {
      await updateQuote.mutateAsync({ id: quote.id, data });
      toast({ title: 'Approval removed — quote is back in the pending queue' });
    } catch (e) {
      toast({ title: e?.message || 'Could not unapprove this quote', variant: 'destructive' });
    }
  };

  const handleRejectConfirm = () => {
    if (!rejectDialog) return;
    updateQuote.mutate({
      id: rejectDialog.id,
      data: {
        approval_status: 'rejected',
        approval_notes: rejectNote,
        approved_by: user?.full_name || user?.email || '',
        approved_at: new Date().toISOString(),
      },
    });
    if (rejectDialog?.sales_rep_email) {
      base44.functions.invoke('notifyApprovalDecision', {
        requester_email: rejectDialog.sales_rep_email,
        decision: 'rejected',
        item_type: 'Quote',
        item_label: rejectDialog.quote_number || '',
        customer_name: rejectDialog.customer_name,
        notes: rejectNote,
        reviewed_by: user?.full_name || user?.email,
        link_url: `${window.location.origin}/approvals`,
      }).catch(() => {});
    }
    setRejectDialog(null);
    setRejectNote('');
  };

  const statusLabel = (s) => {
    if (s === 'pending_approval') return 'pending_approval';
    return s;
  };

  return (
    <div>
      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filteredQuotes.length === 0 ? (
        <Card className="p-12 text-center">
          <ClipboardList className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">No quotes found</p>
        </Card>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden lg:block">
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full" style={{ minWidth: '700px' }}>
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Quote #</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Customer</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Requested By</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Renovation Type</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Requested At</th>
                      <th className="text-center text-xs font-semibold text-muted-foreground px-4 py-3">Status</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Approved By</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Comments</th>
                      <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3 sticky right-0 bg-muted-50 backdrop-blur z-10 border-l border-border/60">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredQuotes.map(q => (
                      <tr key={q.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-3">
                          <span className="text-sm font-mono font-semibold text-primary">{q.quote_number || '—'}</span>
                        </td>
                        <td className="px-4 py-3 text-sm">{q.customer_name || '—'}</td>
                        <td className="px-4 py-3">
                          <div className="text-sm font-medium">{formatPersonName(q.sales_rep_name) || '—'}</div>
                          <div className="text-xs text-muted-foreground">{q.sales_rep_email}</div>
                        </td>
                        <td className="px-4 py-3 text-sm text-muted-foreground">{q.renovation_type || '—'}</td>
                        <td className="px-4 py-3 text-sm text-muted-foreground">
                          {q.approval_requested_at ? format(new Date(q.approval_requested_at), 'MMM d, yyyy') : '—'}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <ApprovalPill status={statusLabel(q.approval_status)} />
                        </td>
                        <td className="px-4 py-3 text-sm">
                          {(q.approval_status === 'approved' || q.approval_status === 'rejected') ? (
                            <div>
                              <div className="text-xs font-medium truncate max-w-[140px]" title={q.approved_by}>{resolveName(q.approved_by) || '—'}</div>
                              {q.approved_at && <div className="text-xs text-muted-foreground">{format(new Date(q.approved_at), 'MMM d, yyyy')}</div>}
                            </div>
                          ) : '—'}
                        </td>
                        <td className="px-4 py-3 w-16">
                          <CommentPopover
                            comment={q.approval_notes}
                            onSave={async (val) => {
                              await updateQuote.mutateAsync({ id: q.id, data: { approval_notes: val } });
                            }}
                          />
                        </td>
                        <td className="px-4 py-3 text-right sticky right-0 bg-card z-10 border-l border-border/60">
                          <div className="flex gap-1.5 justify-end">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 w-7 p-0 text-muted-foreground"
                              title="View Quote Preview"
                              onClick={() => navigate(`/quote-preview/${q.id}`)}
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </Button>
                            {q.approval_status === 'pending_approval' && (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs gap-1 text-emerald-600 border-emerald-200 hover:bg-emerald-50"
                                  onClick={() => handleApprove(q)}
                                  disabled={updateQuote.isPending}
                                >
                                  <Check className="w-3 h-3" /> Approve
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs gap-1 text-red-600 border-red-200 hover:bg-red-50"
                                  onClick={() => { setRejectDialog(q); setRejectNote(''); }}
                                >
                                  <X className="w-3 h-3" /> Reject
                                </Button>
                              </>
                            )}
                            {isAdmin && q.approval_status === 'approved' && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs gap-1 text-amber-600 border-amber-200 hover:bg-amber-50 whitespace-nowrap"
                                title="Return this quote to the pending approval queue"
                                onClick={() => setUnapproveTarget(q)}
                                disabled={updateQuote.isPending}
                              >
                                <RotateCcw className="w-3 h-3" /> Unapprove
                              </Button>
                            )}

                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          {/* Mobile Card Layout */}
          <div className="lg:hidden space-y-3">
            {filteredQuotes.map(q => (
              <Card key={q.id} className="p-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono font-semibold text-primary text-sm">{q.quote_number}</div>
                      <div className="text-sm font-medium">{q.customer_name}</div>
                      <div className="text-xs text-muted-foreground">{q.renovation_type}</div>
                    </div>
                    <ApprovalPill status={statusLabel(q.approval_status)} />
                  </div>
                  <div className="text-xs">
                    <span className="text-muted-foreground">Requested by: </span>
                    <span className="font-medium">{formatPersonName(q.sales_rep_name)}</span>
                    {q.sales_rep_email && <span className="text-muted-foreground"> ({q.sales_rep_email})</span>}
                  </div>
                  {q.approval_requested_at && (
                    <div className="text-xs text-muted-foreground">
                      {format(new Date(q.approval_requested_at), 'MMM d, yyyy')}
                    </div>
                  )}
                  {(q.approval_status === 'approved' || q.approval_status === 'rejected') && (
                    <div className="text-xs">
                      <span className="text-muted-foreground">{q.approval_status === 'approved' ? 'Approved' : 'Rejected'} by: </span>
                      <span className="font-medium">{resolveName(q.approved_by) || '—'}</span>
                      {q.approved_at && <span className="text-muted-foreground"> · {format(new Date(q.approved_at), 'MMM d, yyyy')}</span>}
                    </div>
                  )}
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">Comments:</span>
                    <CommentPopover
                      comment={q.approval_notes}
                      onSave={async (val) => {
                        await updateQuote.mutateAsync({ id: q.id, data: { approval_notes: val } });
                      }}
                    />
                    {q.approval_notes && <span className="text-xs text-muted-foreground italic truncate max-w-[140px]">{q.approval_notes}</span>}
                  </div>
                  {q.approval_status === 'pending_approval' && (
                    <div className="flex gap-2 pt-2 border-t">
                      <Button size="sm" className="flex-1 h-8 text-xs gap-1 text-emerald-600 border-emerald-200 bg-emerald-50 border hover:bg-emerald-100" onClick={() => handleApprove(q)}>
                        <Check className="w-3 h-3" /> Approve
                      </Button>
                      <Button size="sm" className="flex-1 h-8 text-xs gap-1 text-red-600 border-red-200 bg-red-50 border hover:bg-red-100" onClick={() => { setRejectDialog(q); setRejectNote(''); }}>
                        <X className="w-3 h-3" /> Reject
                      </Button>
                      <Button size="sm" variant="ghost" className="h-8 px-2" onClick={() => navigate(`/quote-preview/${q.id}`)}>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  )}
                  {isAdmin && q.approval_status === 'approved' && (
                    <div className="flex gap-2 pt-2 border-t">
                      <Button size="sm" variant="outline" className="flex-1 h-8 text-xs gap-1 text-amber-600 border-amber-200 hover:bg-amber-50" onClick={() => setUnapproveTarget(q)}>
                        <RotateCcw className="w-3 h-3" /> Unapprove
                      </Button>
                      <Button size="sm" variant="ghost" className="h-8 px-2" onClick={() => navigate(`/quote-preview/${q.id}`)}>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </>
      )}

      {/* Reject Dialog */}
      <Dialog open={!!rejectDialog} onOpenChange={() => setRejectDialog(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reject Quote</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <p className="text-sm text-muted-foreground">
              Rejecting quote <span className="font-mono font-semibold text-foreground">{rejectDialog?.quote_number}</span> for <span className="font-medium text-foreground">{rejectDialog?.customer_name}</span>.
            </p>
            <div className="space-y-1.5">
              <Label>Reason / Notes (optional)</Label>
              <Textarea
                value={rejectNote}
                onChange={e => setRejectNote(e.target.value)}
                placeholder="Explain why this quote is being rejected..."
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectDialog(null)}>Cancel</Button>
            <Button variant="destructive" onClick={handleRejectConfirm} className="gap-1">
              <X className="w-4 h-4" /> Confirm Rejection
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <UnapproveConfirmDialog
        open={!!unapproveTarget}
        itemType="quote approval"
        itemLabel={unapproveTarget ? `${unapproveTarget.quote_number || 'This quote'}${unapproveTarget.customer_name ? ` · ${unapproveTarget.customer_name}` : ''}` : ''}
        onConfirm={() => handleUnapproveConfirm(unapproveTarget)}
        onCancel={() => setUnapproveTarget(null)}
      />
    </div>
  );
}