import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, XCircle, Clock, ShieldCheck, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { toast } from 'sonner';

const APPROVAL_THRESHOLD = 5000;

/**
 * Shows approval workflow banner.
 * alwaysRequire=true: requires approval regardless of amount (standalone POs)
 * Otherwise triggers at >= $5,000.
 */
export default function POApprovalBanner({ po, totalAmount, onUpdate, alwaysRequire = false }) {
  const { user } = useAuth();
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [showNotes, setShowNotes] = useState(false);

  const isAdminOrFinance = user?.role === 'admin' || user?.role === 'finance' || user?.role === 'contract_admin';
  const approvalStatus = po?.approval_status || 'not_required';
  const effectiveTotal = totalAmount ?? po?.total_amount ?? 0;
  const needsApproval = alwaysRequire || effectiveTotal >= APPROVAL_THRESHOLD;

  if (!needsApproval) return null;

  const submitForApproval = async () => {
    setSaving(true);
    const updates = {
      approval_status: 'pending_approval',
      approval_requested_by: user?.email || user?.full_name || 'Unknown',
      approval_requested_at: new Date().toISOString(),
    };
    await base44.entities.MaterialOrder.update(po.id, updates);
    onUpdate?.(updates);
    toast.success('PO submitted for approval');
    base44.functions.invoke('notifyPOApprovalRequest', {
      po_id: po.id,
      order_number: po.order_number,
      customer_name: po.customer_name,
      total_amount: effectiveTotal,
      submitter_email: user?.email,
      submitter_name: user?.full_name,
    }).catch(() => {});
    setSaving(false);
  };

  const approveOrReject = async (action) => {
    setSaving(true);
    const updates = {
      approval_status: action === 'approve' ? 'approved' : 'rejected',
      approved_by: user?.email || user?.full_name || 'Unknown',
      approved_at: new Date().toISOString(),
      approval_notes: notes.trim() || null,
    };
    await base44.entities.MaterialOrder.update(po.id, updates);
    onUpdate?.(updates);
    toast.success(action === 'approve' ? 'PO approved' : 'PO rejected');
    setSaving(false);
    setShowNotes(false);
    setNotes('');
  };

  const fmt = (n) => `$${(n || 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  // Colour + icon per status
  const configs = {
    not_required: {
      bg: 'bg-amber-50 border-amber-200',
      icon: <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />,
      title: alwaysRequire
        ? 'Approval Required — Standalone Purchase Order'
        : `Approval Required — PO value ${fmt(effectiveTotal)} exceeds $5,000`,
      subtitle: alwaysRequire
        ? 'All standalone purchase orders must be approved by Finance or Admin before they can be submitted.'
        : 'This purchase order must be approved by Finance or Admin before materials can be ordered.',
    },
    pending_approval: {
      bg: 'bg-blue-50 border-blue-200',
      icon: <Clock className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />,
      title: 'Pending Approval',
      subtitle: `Submitted by ${po.approval_requested_by || 'unknown'} — awaiting Finance / Admin review.`,
    },
    approved: {
      bg: 'bg-emerald-50 border-emerald-200',
      icon: <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />,
      title: 'Approved',
      subtitle: `Approved by ${po.approved_by || 'Finance'}.${po.approval_notes ? ` Note: ${po.approval_notes}` : ''}`,
    },
    rejected: {
      bg: 'bg-red-50 border-red-200',
      icon: <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />,
      title: 'Rejected',
      subtitle: `Rejected by ${po.approved_by || 'Finance'}.${po.approval_notes ? ` Reason: ${po.approval_notes}` : ''} Please revise and resubmit.`,
    },
  };

  const cfg = configs[approvalStatus] || configs.not_required;

  return (
    <div className={`rounded-xl border p-4 ${cfg.bg} mb-4`}>
      <div className="flex items-start gap-3">
        {cfg.icon}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <ShieldCheck className="w-3.5 h-3.5 text-muted-foreground" />
            <p className="text-sm font-semibold text-foreground">{cfg.title}</p>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">{cfg.subtitle}</p>

          {/* Actions */}
          <div className="mt-3 flex flex-wrap gap-2">
            {approvalStatus === 'not_required' && !isAdminOrFinance && (
              <Button size="sm" onClick={submitForApproval} disabled={saving} className="gap-1.5">
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Clock className="w-3.5 h-3.5" />}
                Submit for Approval
              </Button>
            )}
            {approvalStatus === 'not_required' && isAdminOrFinance && (
              <>
                <Button size="sm" onClick={() => approveOrReject('approve')} disabled={saving} className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white">
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  Approve
                </Button>
                <Button size="sm" variant="destructive" onClick={() => setShowNotes(v => !v)} disabled={saving} className="gap-1.5">
                  <XCircle className="w-3.5 h-3.5" /> Reject
                </Button>
              </>
            )}
            {approvalStatus === 'pending_approval' && isAdminOrFinance && (
              <>
                <Button size="sm" onClick={() => approveOrReject('approve')} disabled={saving} className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white">
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  Approve
                </Button>
                <Button size="sm" variant="destructive" onClick={() => setShowNotes(v => !v)} disabled={saving} className="gap-1.5">
                  <XCircle className="w-3.5 h-3.5" /> Reject
                </Button>
              </>
            )}
            {approvalStatus === 'rejected' && (
              <Button size="sm" onClick={submitForApproval} disabled={saving} variant="outline" className="gap-1.5">
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Clock className="w-3.5 h-3.5" />}
                Resubmit for Approval
              </Button>
            )}
          </div>

          {showNotes && (
            <div className="mt-3 space-y-2">
              <Textarea
                placeholder="Reason for rejection (optional)..."
                value={notes}
                onChange={e => setNotes(e.target.value)}
                className="text-sm min-h-[60px] resize-none"
              />
              <div className="flex gap-2">
                <Button size="sm" variant="destructive" onClick={() => approveOrReject('reject')} disabled={saving} className="gap-1.5">
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <XCircle className="w-3.5 h-3.5" />}
                  Confirm Rejection
                </Button>
                <Button size="sm" variant="ghost" onClick={() => { setShowNotes(false); setNotes(''); }}>Cancel</Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}