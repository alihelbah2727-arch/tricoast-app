import React, { useEffect, useState } from 'react';
import { Phone, Loader2, PhoneCall } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { base44 } from '@/api/base44Client';

const STORAGE_KEY = 'tricoast_rep_callback_phone';

export default function CallClientDialog({
  open,
  onClose,
  lead,
}) {
  const { toast } = useToast();
  const [repPhone, setRepPhone] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setRepPhone(localStorage.getItem(STORAGE_KEY) || '');
    }
  }, [open]);

  const persistRep = (val) => {
    setRepPhone(val);
    localStorage.setItem(STORAGE_KEY, val);
  };

  const handleCall = async () => {
    if (!lead?.id) return;
    if (!repPhone.trim()) {
      toast({ title: 'Enter your phone number', variant: 'destructive' });
      return;
    }
    setLoading(true);
    try {
      const res = await base44.functions.invoke('connectCallWithTwilio', {
        lead_id: lead.id,
        rep_phone: repPhone,
      });
      const data = res?.data || res;
      if (data?.error) throw new Error(data.error);
      persistRep(repPhone);
      toast({
        title: 'Connecting your call',
        description: `Ringing ${repPhone} — you'll be connected to ${lead.customer_name} when you answer.`,
      });
      onClose();
    } catch (err) {
      toast({ title: 'Call failed', description: err?.message || 'Could not initiate call', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PhoneCall className="w-4 h-4 text-green-500" /> Call {lead?.customer_name}
          </DialogTitle>
          <DialogDescription>
            Tri Coast will call you first, then connect you to the client at <span className="font-medium text-foreground">{lead?.phone}</span>.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          <div className="flex items-center gap-2 text-sm">
            <Phone className="w-4 h-4 text-slate-400" />
            <span className="text-slate-600">Client:</span>
            <span className="font-medium">{lead?.phone}</span>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-500 mb-1 block">Your phone number (to connect)</label>
            <Input
              value={repPhone}
              onChange={(e) => setRepPhone(e.target.value)}
              onBlur={(e) => persistRep(e.target.value)}
              placeholder="e.g. 416-555-1234"
              inputMode="tel"
            />
            <p className="text-[11px] text-slate-400 mt-1">We'll remember this number for your next call.</p>
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button>
          <Button onClick={handleCall} disabled={loading || !repPhone.trim()}>
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <PhoneCall className="w-4 h-4" />}
            {loading ? 'Connecting…' : 'Connect call'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}