import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Check, X, ExternalLink, Search, ClipboardList } from 'lucide-react';
import { format } from 'date-fns';
import ApprovalPill from '@/components/ApprovalPill';

const STATUS_FILTERS = ['Pending', 'All', 'Approved', 'Rejected'];

export default function QuoteApprovalsTab() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('Pending');
  const [rejectDialog, setRejectDialog] = useState(null);
  const [rejectNote, setRejectNote] = useState('');

  const isSalesManager = user?.role === 'sales_manager';

  // For sales managers, fetch employees to find their assigned consultants
  const { data: employees = [] } = useQuery({
    queryKey: ['approvals-employees', user?.email],
    queryFn: () => base44.entities.Employee.filter({ manager_email: user?.email }),
    enabled: isSalesManager && !!user?.email,
  });

  const assignedRepEmails = useMemo(() => {
    if (!isSalesManager) return null; // null = no restriction (admin sees all)
    return new Set(employees.map(e => e.email).filter(Boolean));
  }, [isSalesManager, employees]);

  const { data: allQuotes = [], isLoading } = useQuery({
    queryKey: ['quotesForApproval'],
    queryFn: () => base44.entities.Quote.filter({}, '-approval_requested_at', 500),
  });

  // Filter client-side for flexibility
  const filteredQuotes = allQuotes
    .filter(q => q.approval_status && q.approval_status !== 'not_required')
    .filter(q => filter === 'All' || q.approval_status === (filter === 'Pending' ? 'pending_approval' : filter.toLowerCase()))
    // Sales manager: only show quotes from their assigned consultants
    .filter(q => {
      if (!assignedRepEmails) return true;
      return assignedRepEmails.has(q.sales_rep_email);
    })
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
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['quotesForApproval'] }),
  });

  const handleApprove = (quote) => {
    updateQuote.mutate({
      id: quote.id,
      data: { approval_status: 'approved' },
    });
  };

  const handleRejectConfirm = () => {
    if (!rejectDialog) return;
    updateQuote.mutate({
      id: rejectDialog.id,
      data: { approval_status: 'rejected', approval_notes: rejectNote },
    });
    setRejectDialog(null);
    setRejectNote('');
  };

  const statusLabel = (s) => {
    if (s === 'pending_approval') return 'pending_approval';
    return s;
  };

  return (
    <div>
      {/* Filter + Search */}
      <Card className="p-4 mb-6">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search by quote #, sales rep, or customer..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <div className="flex gap-1.5">
            {STATUS_FILTERS.map(f => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  filter === f
                    ? 'bg-secondary text-secondary-foreground'
                    : 'bg-muted text-muted-foreground hover:bg-muted/80'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>
      </Card>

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
                      <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Actions</th>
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
                          <div className="text-sm font-medium">{q.sales_rep_name || '—'}</div>
                          <div className="text-xs text-muted-foreground">{q.sales_rep_email}</div>
                        </td>
                        <td className="px-4 py-3 text-sm text-muted-foreground">{q.renovation_type || '—'}</td>
                        <td className="px-4 py-3 text-sm text-muted-foreground">
                          {q.approval_requested_at ? format(new Date(q.approval_requested_at), 'MMM d, yyyy') : '—'}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <ApprovalPill status={statusLabel(q.approval_status)} />
                        </td>
                        <td className="px-4 py-3 text-right">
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
                            {q.approval_notes && q.approval_status === 'rejected' && (
                              <span className="text-xs text-muted-foreground italic max-w-[160px] truncate" title={q.approval_notes}>
                                Note: {q.approval_notes}
                              </span>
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
                    <span className="font-medium">{q.sales_rep_name}</span>
                    {q.sales_rep_email && <span className="text-muted-foreground"> ({q.sales_rep_email})</span>}
                  </div>
                  {q.approval_requested_at && (
                    <div className="text-xs text-muted-foreground">
                      {format(new Date(q.approval_requested_at), 'MMM d, yyyy')}
                    </div>
                  )}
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
    </div>
  );
}