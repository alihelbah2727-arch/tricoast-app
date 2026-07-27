import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { AlertTriangle, RotateCcw, Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { toast } from 'sonner';

export default function MaterialsNotReceivedDialog({ open, onClose, po, materials = [], onSuccess }) {
  const { user } = useAuth();
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [claimNotes, setClaimNotes] = useState('');
  const [creditAmount, setCreditAmount] = useState('');
  const [saving, setSaving] = useState(false);

  const toggleItem = (id) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const selectedTotal = materials
    .filter(m => selectedIds.has(m.id || m._key))
    .reduce((sum, m) => sum + (m.total_allowance || 0), 0);

  const handleSubmit = async () => {
    if (selectedIds.size === 0 && !claimNotes.trim()) {
      toast.error('Please select items not received or add a description');
      return;
    }

    setSaving(true);
    try {
      const notReceivedItems = materials
        .filter(m => selectedIds.has(m.id || m._key))
        .map(m => m.material)
        .join(', ');

      const claimEntry = {
        text: `📦 Materials Not Received — Credit Claim Initiated\n${notReceivedItems ? `Items: ${notReceivedItems}\n` : ''}${creditAmount ? `Claimed Amount: $${parseFloat(creditAmount).toFixed(2)}\n` : ''}${claimNotes ? `Notes: ${claimNotes}` : ''}`.trim(),
        author: user?.full_name || user?.email || 'System',
        author_email: user?.email || '',
        timestamp: new Date().toISOString(),
      };

      const existingComments = po.comments || [];
      await base44.entities.MaterialOrder.update(po.id, {
        credit_claim_status: 'Pending',
        credit_claim_initiated_by: user?.email || '',
        credit_claim_initiated_at: new Date().toISOString(),
        credit_claim_amount: creditAmount ? parseFloat(creditAmount) : null,
        credit_claim_notes: claimNotes,
        comments: [...existingComments, claimEntry],
      });

      toast.success('Credit claim initiated — Finance will be notified');
      onSuccess?.();
      onClose();
    } catch (e) {
      toast.error('Failed to submit credit claim');
      console.error(e);
    } finally {
      setSaving(false);
    }
  };

  const handleClose = () => {
    setSelectedIds(new Set());
    setClaimNotes('');
    setCreditAmount('');
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) handleClose(); }}>
      <DialogContent className="max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-amber-700">
            <AlertTriangle className="w-5 h-5" />
            Materials Not Received — Credit Claim
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-5 overflow-y-auto flex-1 pr-1">
          <p className="text-sm text-muted-foreground">
            Flag materials that were not received to initiate a credit process back to Tri Coast. Select the affected items below.
          </p>

          {/* Item selection */}
          {materials.length > 0 && (
            <div>
              <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
                Select Items Not Received
              </Label>
              <div className="border rounded-lg divide-y max-h-52 overflow-y-auto">
                {materials.map((m, idx) => {
                  const key = m.id || m._key || idx;
                  return (
                    <label
                      key={key}
                      className="flex items-center gap-3 px-3 py-2.5 hover:bg-muted/40 cursor-pointer"
                    >
                      <Checkbox
                        checked={selectedIds.has(key)}
                        onCheckedChange={() => toggleItem(key)}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{m.material}</p>
                        {m.sku && <p className="text-xs text-muted-foreground font-mono">{m.sku}</p>}
                      </div>
                      <span className="text-sm font-semibold shrink-0">
                        ${(m.total_allowance || 0).toFixed(2)}
                      </span>
                    </label>
                  );
                })}
              </div>
              {selectedIds.size > 0 && (
                <p className="text-xs text-amber-700 font-semibold mt-2">
                  {selectedIds.size} item{selectedIds.size !== 1 ? 's' : ''} selected — Estimated credit: ${selectedTotal.toFixed(2)}
                </p>
              )}
            </div>
          )}

          {/* Credit amount override */}
          <div>
            <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 block">
              Credit Amount Requested (optional override)
            </Label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
              <Input
                type="number"
                min="0"
                step="0.01"
                placeholder={selectedTotal > 0 ? selectedTotal.toFixed(2) : '0.00'}
                value={creditAmount}
                onChange={e => setCreditAmount(e.target.value)}
                className="pl-7"
              />
            </div>
          </div>

          {/* Notes */}
          <div>
            <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 block">
              Description / Reason *
            </Label>
            <Textarea
              placeholder="Describe what was missing, damaged, or incorrect..."
              value={claimNotes}
              onChange={e => setClaimNotes(e.target.value)}
              rows={3}
            />
          </div>

          {/* Summary */}
          <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-sm text-amber-800">
            <p className="font-semibold flex items-center gap-1.5 mb-1">
              <RotateCcw className="w-4 h-4" /> What happens next
            </p>
            <ul className="text-xs space-y-1 text-amber-700 list-disc list-inside">
              <li>This PO will be flagged as <strong>Credit Claim Pending</strong></li>
              <li>A comment will be added to the PO with claim details</li>
              <li>Finance can review and process the credit back to Tri Coast</li>
            </ul>
          </div>
        </div>

        <DialogFooter className="pt-4 border-t mt-2 shrink-0">
          <Button variant="outline" onClick={handleClose} disabled={saving}>Cancel</Button>
          <Button
            onClick={handleSubmit}
            disabled={saving || (selectedIds.size === 0 && !claimNotes.trim())}
            className="gap-2 bg-amber-600 hover:bg-amber-700 text-white"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <AlertTriangle className="w-4 h-4" />}
            {saving ? 'Submitting...' : 'Submit Credit Claim'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}