import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Lightbulb, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

export default function SuggestLineItemDialog({ open, onOpenChange, renovationType, region, quoteId, quoteNumber }) {
  const queryClient = useQueryClient();
  const [lineItem, setLineItem] = useState('');
  const [description, setDescription] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const reset = () => {
    setLineItem('');
    setDescription('');
    setNote('');
  };

  const handleSubmit = async () => {
    if (!lineItem.trim()) {
      toast.error('Please enter a line item name.');
      return;
    }
    setSubmitting(true);
    try {
      let currentUser = null;
      try {
        currentUser = await base44.auth.me();
      } catch {
        // ignore — submitted_by fields will be blank but record still saves
      }
      const created = await base44.entities.ServiceCatalogSuggestion.create({
        line_item: lineItem.trim(),
        description: description.trim(),
        note: note.trim(),
        renovation_type: renovationType || '',
        region: region || '',
        quote_id: quoteId || '',
        quote_number: quoteNumber || '',
        submitted_by_email: currentUser?.email || '',
        submitted_by_name: currentUser?.full_name || '',
        status: 'pending',
      });
      // Notify admins/finance/contract_admin of the new suggestion (best-effort)
      try {
        await base44.functions.invoke('notifyAdminServiceCatalogSuggestion', {
          suggestion_id: created.id,
        });
      } catch (notifyErr) {
        console.error('SuggestLineItemDialog: admin notify failed:', notifyErr);
      }
      toast.success('Suggestion sent — an admin will review it shortly.');
      queryClient.invalidateQueries({ queryKey: ['serviceCatalogSuggestions'] });
      reset();
      onOpenChange(false);
    } catch (err) {
      console.error('SuggestLineItemDialog submit error:', err);
      toast.error(err?.message || 'Failed to submit suggestion.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!submitting) { onOpenChange(o); } }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-primary" /> Suggest a Line Item
          </DialogTitle>
          <DialogDescription>
            Can't find what you need? Suggest a new line item for the Service Catalog. An admin will review it and add it if approved.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <Label htmlFor="suggest-line-item">Line item name *</Label>
            <Input
              id="suggest-line-item"
              autoFocus
              value={lineItem}
              onChange={e => setLineItem(e.target.value)}
              placeholder="e.g. Heated Towel Rack"
              onKeyDown={e => { if (e.key === 'Enter' && !submitting) handleSubmit(); }}
            />
          </div>
          <div>
            <Label htmlFor="suggest-desc">Short description</Label>
            <Textarea
              id="suggest-desc"
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="What does this item cover?"
              rows={3}
            />
          </div>
          <div>
            <Label htmlFor="suggest-note">Note to admin (optional)</Label>
            <Textarea
              id="suggest-note"
              value={note}
              onChange={e => setNote(e.target.value)}
              placeholder="Any context for the reviewer..."
              rows={2}
            />
          </div>
          {(renovationType || region) && (
            <p className="text-xs text-muted-foreground pt-1">
              Context: {renovationType || '—'} · {region || '—'}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={submitting || !lineItem.trim()} className="gap-2">
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lightbulb className="w-4 h-4" />}
            {submitting ? 'Sending...' : 'Send Suggestion'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}