import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { ShieldCheck, CheckCircle2, XCircle, Clock, Loader2, ExternalLink } from 'lucide-react';
import CommentPopover from '@/components/approvals/CommentPopover';
import { toast } from 'sonner';
import POReviewDialog from '@/components/finance/POReviewDialog';
import { useResolveUserName } from '@/lib/useResolveUserName';

function fmt(n) {
  return `$${(n || 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-CA');
}

export default function POPendingApprovals({ filter = 'All', allowBulk = false }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const resolveName = useResolveUserName();
  const [reviewPO, setReviewPO] = useState(null);
  const [actionState, setActionState] = useState({}); // { [poId]: { saving, showNotes, notes } }
  const [selected, setSelected] = useState([]); // po ids queued for a bulk approval
  const [bulkSaving, setBulkSaving] = useState(false);
  const isAdminOrFinance = user?.role === 'admin' || user?.role === 'finance' || user?.role === 'contract_admin';
  // Bulk approval is opt-in (the Finance Hub enables it) so the other hosts of
  // this panel keep their one-at-a-time behaviour.
  const canBulkApprove = allowBulk && isAdminOrFinance;

  const { data: pendingPOs = [], isLoading } = useQuery({
    queryKey: ['po-pending-approvals', filter],
    queryFn: () => {
      if (filter === 'Pending') {
        return base44.entities.MaterialOrder.filter({ approval_status: 'pending_approval' }, '-approval_requested_at', 200);
      }
      if (filter === 'Approved') {
        return base44.entities.MaterialOrder.filter({ approval_status: 'approved' }, '-approved_at', 200);
      }
      if (filter === 'Rejected') {
        return base44.entities.MaterialOrder.filter({ approval_status: 'rejected' }, '-approved_at', 200);
      }
      // All: fetch everything, exclude not_required client-side
      return base44.entities.MaterialOrder.list('-created_date', 500);
    },
    staleTime: 60000,
  });

  // When "All", drop POs that never entered the approval workflow
  const visiblePOs = filter === 'All'
    ? pendingPOs.filter(po => po.approval_status && po.approval_status !== 'not_required')
    : pendingPOs;

  const getState = (id) => actionState[id] || { saving: false, showNotes: false, notes: '' };
  const setState = (id, patch) => setActionState(prev => ({ ...prev, [id]: { ...getState(id), ...patch } }));

  const handleAction = async (po, action) => {
    setState(po.id, { saving: true });
    const updates = {
      approval_status: action === 'approve' ? 'approved' : 'rejected',
      approved_by: user?.email || user?.full_name || 'Unknown',
      approved_at: new Date().toISOString(),
      approval_notes: getState(po.id).notes?.trim() || null,
    };
    await base44.entities.MaterialOrder.update(po.id, updates);
    queryClient.invalidateQueries({ queryKey: ['po-pending-approvals'] });
    toast.success(action === 'approve' ? `PO ${po.order_number} approved` : `PO ${po.order_number} rejected`);
    if (po.approval_requested_by) {
      base44.functions.invoke('notifyApprovalDecision', {
        requester_email: po.approval_requested_by,
        decision: action === 'approve' ? 'approved' : 'rejected',
        item_type: 'Purchase Order',
        item_label: po.order_number || '',
        customer_name: po.customer_name,
        notes: updates.approval_notes,
        reviewed_by: user?.full_name || user?.email,
        link_url: `${window.location.origin}/material-order/${po.id}`,
      }).catch(() => {});
    }
    setState(po.id, { saving: false, showNotes: false, notes: '' });
    setSelected(prev => prev.filter(x => x !== po.id));
  };

  // Bulk approval reuses handleAction per PO, so every approval still records
  // the same audit fields and notifies the requester exactly once.
  const pendingVisible = visiblePOs.filter(po => po.approval_status === 'pending_approval');
  const toggleSelected = (id) => setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  const toggleSelectAll = () => setSelected(prev => prev.length === pendingVisible.length ? [] : pendingVisible.map(po => po.id));

  const handleBulkApprove = async () => {
    const targets = pendingVisible.filter(po => selected.includes(po.id));
    if (targets.length === 0) return;
    setBulkSaving(true);
    for (const po of targets) {
      await handleAction(po, 'approve');
    }
    setSelected([]);
    setBulkSaving(false);
    toast.success(`${targets.length} purchase order${targets.length !== 1 ? 's' : ''} approved`);
  };

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between px-5 py-4 border-b bg-muted/20">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-blue-50">
            <ShieldCheck className="w-4 h-4 text-blue-600" />
          </div>
          <div>
            <p className="text-sm font-bold text-foreground">PO Approvals</p>
            <p className="text-xs text-muted-foreground">Purchase orders awaiting Finance / Admin sign-off</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {!isLoading && canBulkApprove && pendingVisible.length > 0 && (
            <>
              <button
                onClick={toggleSelectAll}
                className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap"
              >
                {selected.length === pendingVisible.length ? 'Clear selection' : `Select all ${pendingVisible.length}`}
              </button>
              {selected.length > 0 && (
                <Button
                  size="sm"
                  onClick={handleBulkApprove}
                  disabled={bulkSaving}
                  className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  {bulkSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  Approve {selected.length} selected
                </Button>
              )}
            </>
          )}
          {!isLoading && (
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${visiblePOs.length > 0 ? 'bg-blue-100 text-blue-700' : 'bg-emerald-100 text-emerald-700'}`}>
              {visiblePOs.length > 0 ? `${visiblePOs.length} item${visiblePOs.length !== 1 ? 's' : ''}` : 'All clear'}
            </span>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="py-10 text-center text-sm text-muted-foreground">
          <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-muted-foreground" />
          Loading…
        </div>
      ) : visiblePOs.length === 0 ? (
        <div className="py-10 text-center">
          <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
          <p className="text-sm text-muted-foreground">No POs to show.</p>
        </div>
      ) : (
        <div className="divide-y">
          {visiblePOs.map(po => {
            const s = getState(po.id);
            return (
              <div key={po.id} className="px-5 py-4">
                <div className="flex items-start gap-3">
                  {canBulkApprove && po.approval_status === 'pending_approval' && (
                    <input
                      type="checkbox"
                      checked={selected.includes(po.id)}
                      onChange={() => toggleSelected(po.id)}
                      title="Select for bulk approval"
                      className="mt-1.5 w-4 h-4 accent-emerald-600 cursor-pointer shrink-0"
                    />
                  )}
                  <div className="p-1.5 rounded-lg bg-blue-50 shrink-0">
                    <Clock className="w-4 h-4 text-blue-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold">{po.order_number}</span>
                      <span className="text-sm text-muted-foreground">{po.customer_name}</span>
                      <span className="text-sm font-bold text-foreground">{fmt(po.total_amount)}</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Submitted by {po.approval_requested_by || '—'} · {fmtDate(po.approval_requested_at)}
                    </p>
                    {(po.approval_status === 'approved' || po.approval_status === 'rejected') && (
                      <p className="text-xs mt-0.5">
                        <span className={`font-medium ${po.approval_status === 'approved' ? 'text-emerald-700' : 'text-red-700'}`}>
                          {po.approval_status === 'approved' ? 'Approved' : 'Rejected'}
                        </span>
                        <span className="text-muted-foreground"> by {resolveName(po.approved_by) || '—'} · {fmtDate(po.approved_at)}</span>
                      </p>
                    )}
                    <div className="flex items-center gap-1.5 mt-1">
                      <span className="text-xs text-muted-foreground">Comments:</span>
                      <CommentPopover
                        comment={po.approval_notes}
                        onSave={async (val) => {
                          await base44.entities.MaterialOrder.update(po.id, { approval_notes: val });
                          queryClient.invalidateQueries({ queryKey: ['po-pending-approvals'] });
                        }}
                      />
                      {po.approval_notes && <span className="text-xs text-muted-foreground italic truncate max-w-[200px]">{po.approval_notes}</span>}
                    </div>

                    {isAdminOrFinance && po.approval_status === 'pending_approval' && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          onClick={() => handleAction(po, 'approve')}
                          disabled={s.saving}
                          className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          {s.saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => setState(po.id, { showNotes: !s.showNotes })}
                          disabled={s.saving}
                          className="gap-1.5"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Reject
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="gap-1.5 text-xs"
                          onClick={() => setReviewPO(po)}
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> View PO
                        </Button>
                      </div>
                    )}

                    {!isAdminOrFinance && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="mt-2 gap-1.5 text-xs"
                        onClick={() => setReviewPO(po)}
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> View PO
                      </Button>
                    )}

                    {s.showNotes && (
                      <div className="mt-3 space-y-2">
                        <Textarea
                          placeholder="Reason for rejection (optional)..."
                          value={s.notes || ''}
                          onChange={e => setState(po.id, { notes: e.target.value })}
                          className="text-sm min-h-[60px] resize-none"
                        />
                        <div className="flex gap-2">
                          <Button size="sm" variant="destructive" onClick={() => handleAction(po, 'reject')} disabled={s.saving} className="gap-1.5">
                            {s.saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <XCircle className="w-3.5 h-3.5" />}
                            Confirm Rejection
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setState(po.id, { showNotes: false, notes: '' })}>Cancel</Button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <POReviewDialog po={reviewPO} onClose={() => setReviewPO(null)} />
    </Card>
  );
}