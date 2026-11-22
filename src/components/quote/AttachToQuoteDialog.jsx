import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/lib/AuthContext';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Combobox } from '@/components/ui/combobox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Paperclip } from 'lucide-react';
import { toast } from 'sonner';

const ROOM_TYPES = ['Bathroom', 'Kitchen', 'Basement', 'Living Room', 'Bedroom', 'Hallway', 'Other'];
const STAGES = ['Before', 'During', 'After', 'General'];

export default function AttachToQuoteDialog({ open, onClose, result }) {
  const { user } = useAuth();
  const [selectedQuoteId, setSelectedQuoteId] = useState('');
  const [roomType, setRoomType] = useState('Bathroom');
  const [stage, setStage] = useState('General');
  const [saving, setSaving] = useState(false);

  const { data: quotes = [] } = useQuery({
    queryKey: ['quotes-for-attach', user?.email],
    queryFn: () => {
      if (user?.role === 'admin' || user?.role === 'sales_manager') {
        return base44.entities.Quote.filter({ is_active: true }, '-created_date', 300);
      }
      return base44.entities.Quote.filter({ sales_rep_email: user.email, is_active: true }, '-created_date', 300);
    },
    enabled: !!open && !!user,
  });

  const quoteOptions = quotes.map(q => ({
    value: q.id,
    label: `${q.quote_number || 'Draft'} — ${q.customer_name}${q.renovation_type ? ` (${q.renovation_type})` : ''}`,
  }));

  const handleAttach = async () => {
    if (!selectedQuoteId) { toast.error('Please select a quote'); return; }
    setSaving(true);
    try {
      await base44.entities.QuoteAttachment.create({
        quote_id: selectedQuoteId,
        attachment_type: 'Photo',
        room_type: roomType,
        stage: stage,
        file_url: result.imageUrl,
        file_name: `visualizer-${result.surface || 'result'}-${result.material || ''}.png`,
        file_type: 'image/png',
      });
      toast.success('Attached to quote successfully!');
      onClose();
      setSelectedQuoteId('');
    } catch {
      toast.error('Failed to attach to quote');
    }
    setSaving(false);
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Paperclip className="w-4 h-4 text-primary" /> Attach to Quote
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {result && (
            <img src={result.imageUrl} alt="Preview" className="w-full max-h-40 object-contain rounded-lg border" />
          )}

          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Select Quote</Label>
            <Combobox
              options={quoteOptions}
              value={selectedQuoteId}
              onValueChange={setSelectedQuoteId}
              placeholder="Search quotes..."
              searchPlaceholder="Search by customer or quote number..."
              emptyText="No quotes found."
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Room Type</Label>
              <Select value={roomType} onValueChange={setRoomType}>
                <SelectTrigger className="h-9 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROOM_TYPES.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Stage</Label>
              <Select value={stage} onValueChange={setStage}>
                <SelectTrigger className="h-9 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STAGES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleAttach} disabled={saving || !selectedQuoteId} className="gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
            {saving ? 'Attaching...' : 'Attach to Quote'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}