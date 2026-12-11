import React, { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Check, Loader2 } from 'lucide-react';
import { collectAllPages } from '@/lib/kpiPaging';
import { toast } from 'sonner';

// ContractorPhoto entity is used to link a photo URL to a contractor
// We store it on the QuoteAttachment's existing note or we create a new lightweight entity.
// Since we store contractor_report_photos as an array on the Contractor entity,
// we'll just update the Contractor record directly.

export default function AttachPhotosDialog({ open, onOpenChange, selectedPhotos }) {
  const [contractorId, setContractorId] = useState('');
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();

  // The contractor picker lists every contractor, so the read is walked page by
  // page with the cursor instead of stopping at the first page.
  const { data: contractors = [] } = useQuery({
    queryKey: ['contractors-db'],
    queryFn: () => collectAllPages((cursor, pageSize) => base44.entities.Contractor.list({
      limit: pageSize,
      ...(cursor ? { cursor } : {}),
    })).then((result) => result.items),
  });

  const handleAttach = async () => {
    if (!contractorId) return;
    setSaving(true);
    const contractor = contractors.find(c => c.id === contractorId);
    const existing = contractor?.report_photos || [];
    const newUrls = selectedPhotos.map(p => ({ url: p.url, name: p.name, customer: p.customer, quote_number: p.quote_number || null, stage: p.stage || null, room_type: p.room_type || null }));
    // Deduplicate by url
    const merged = [...existing];
    newUrls.forEach(np => { if (!merged.some(e => e.url === np.url)) merged.push(np); });
    await base44.entities.Contractor.update(contractorId, { report_photos: merged });
    queryClient.invalidateQueries({ queryKey: ['contractors-db'] });
    setSaving(false);
    toast.success(`${newUrls.length} photo(s) attached to ${contractor.name}`);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Attach {selectedPhotos.length} Photo{selectedPhotos.length !== 1 ? 's' : ''} to Contractor Report</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          {/* Preview strip */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            {selectedPhotos.slice(0, 8).map(p => (
              <img key={p.id} src={p.url} alt={p.name} className="w-14 h-14 rounded-lg object-cover shrink-0 border border-border" />
            ))}
            {selectedPhotos.length > 8 && (
              <div className="w-14 h-14 rounded-lg bg-muted flex items-center justify-center shrink-0 text-xs text-muted-foreground font-semibold">+{selectedPhotos.length - 8}</div>
            )}
          </div>

          <div>
            <p className="text-sm text-muted-foreground mb-2">Select a contractor to attach these photos to their report:</p>
            <Select value={contractorId} onValueChange={setContractorId}>
              <SelectTrigger><SelectValue placeholder="Choose contractor..." /></SelectTrigger>
              <SelectContent>
                {contractors.map(c => (
                  <SelectItem key={c.id} value={c.id}>{c.name} — {c.trade}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleAttach} disabled={!contractorId || saving} className="gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            Attach Photos
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}