import React, { useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from '@/components/ui/select';
import { Sparkles, Loader2, Clock, Car, MapPin, CheckCircle2, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { formatPersonName } from '@/lib/displayName';

const RULE_LABEL = {
  existing_assignment: 'Assigned rep',
  store: 'Store match',
  lead_type: 'Lead-type match',
  capacity_region: 'Region match',
  fallback: 'Any available rep',
};

export default function FindBestAppointmentDialog({ open, leads, onClose, onBooked }) {
  const [leadId, setLeadId] = useState('');
  const [loading, setLoading] = useState(false);
  const [booking, setBooking] = useState(null);
  const [options, setOptions] = useState([]);
  const [leadCoords, setLeadCoords] = useState(null);

  const candidates = useMemo(
    () => (leads || []).filter((l) => l.address && ['New', 'Pending', 'In Progress'].includes(l.status) && !l.site_visit_date),
    [leads],
  );

  const find = async () => {
    if (!leadId) { toast.error('Pick a lead first'); return; }
    setLoading(true);
    setOptions([]);
    try {
      const res = await base44.functions.invoke('findBestAppointment', { lead_id: leadId, days_ahead: 7 });
      setLeadCoords(res.data?.lead_coords || null);
      const opts = res.data?.options || [];
      setOptions(opts);
      if (!opts.length) toast.info('No route-aware slots found in the next 7 working days.');
    } catch (e) {
      toast.error('Could not compute best appointment');
    } finally {
      setLoading(false);
    }
  };

  const book = async (opt) => {
    setBooking(opt.rank);
    try {
      await base44.functions.invoke('bookAICallAppointment', {
        lead_id: leadId,
        date: opt.date,
        start_time: opt.start,
      });
      toast.success(`Site visit booked — ${opt.date} at ${opt.start} (${opt.consultant_name})`);
      onBooked?.();
      reset();
    } catch (e) {
      toast.error('Booking failed — try another slot');
    } finally {
      setBooking(null);
    }
  };

  const reset = () => { setOptions([]); setLeadId(''); setLeadCoords(null); };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { reset(); onClose?.(); } }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-primary" /> Find Best Appointment
          </DialogTitle>
          <DialogDescription>
            Route-aware: ranks the best site-visit slots across all eligible consultants by drive time and assignment rules.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col sm:flex-row gap-2">
          <Select value={leadId} onValueChange={setLeadId}>
            <SelectTrigger className="h-9 flex-1"><SelectValue placeholder="Select a lead needing a site visit…" /></SelectTrigger>
            <SelectContent>
              {candidates.length === 0 && <SelectItem value="__none" disabled>No leads needing a site visit</SelectItem>}
              {candidates.map((l) => (
                <SelectItem key={l.id} value={l.id}>
                  {l.customer_name || 'Lead'} — {l.address}{l.city ? `, ${l.city}` : ''}{l.assigned_to_name ? ` · ${formatPersonName(l.assigned_to_name)}` : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button onClick={find} disabled={loading || !leadId} className="h-9 gap-1.5">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {loading ? 'Computing…' : 'Find best slot'}
          </Button>
        </div>

        {leadCoords && (
          <p className="text-xs text-muted-foreground flex items-center gap-1">
            <MapPin className="w-3 h-3" /> Lead geocoded to {leadCoords.lat.toFixed(4)}, {leadCoords.lng.toFixed(4)}
          </p>
        )}

        {options.length > 0 && (
          <div className="space-y-2 max-h-[46vh] overflow-y-auto pr-1">
            {options.map((opt) => (
              <div key={opt.rank} className={`rounded-lg border p-3 ${opt.rank === 1 ? 'border-primary bg-primary/5' : 'border-border'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${opt.rank === 1 ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>#{opt.rank}</span>
                      <span className="font-medium text-sm">{opt.consultant_name || opt.consultant_email}</span>
                      <span className="text-[10px] text-muted-foreground px-1.5 py-0.5 rounded-full bg-muted">{RULE_LABEL[opt.rule] || opt.rule}</span>
                      {opt.inefficient && (
                        <span className="text-[10px] text-amber-700 inline-flex items-center gap-0.5"><AlertTriangle className="w-3 h-3" />long drive</span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" />{opt.date} · {opt.start}–{opt.end}</span>
                      <span className="inline-flex items-center gap-1"><Car className="w-3 h-3" />+{opt.total_drive_min} min drive</span>
                      {opt.has_existing_appts && <span>fits around existing appts</span>}
                    </div>
                  </div>
                  <Button size="sm" disabled={booking === opt.rank} onClick={() => book(opt)} className="shrink-0 gap-1.5">
                    {booking === opt.rank ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    Book
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => { reset(); onClose?.(); }}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}