import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Phone, ListPlus, Loader2, PhoneCall } from 'lucide-react';
import { toast } from 'sonner';

/**
 * Compact "Call with AI" + "Add to AI Call Queue" actions for a lead.
 * Shown on the Lead detail dialog. Reuses the server-side functions so no
 * credentials touch the client.
 */
export default function AICallActions({ lead }) {
  const [busy, setBusy] = useState('');
  if (!lead) return null;
  if (!lead.phone) return null;

  const enqueue = async () => {
    setBusy('queue');
    try {
      const res = await base44.functions.invoke('enqueueLeadForAICall', {
        lead_id: lead.id, source: 'manual_queue',
      });
      const d = res?.data || res;
      if (d?.ok) toast.success('Lead added to the AI call queue');
      else toast.message(d?.reason ? `Could not enqueue: ${d.reason}` : 'Lead not eligible for AI calling');
    } catch (e) {
      toast.error('Failed: ' + (e.message || 'unknown error'));
    } finally {
      setBusy('');
    }
  };

  const callNow = async () => {
    setBusy('call');
    try {
      const res = await base44.functions.invoke('startLeadQualificationCall', {
        lead_id: lead.id, source: 'manual_call_now',
      });
      const d = res?.data || res;
      if (d?.ok) toast.success('AI call started');
      else toast.message(d?.reason ? `Could not call: ${d.reason}` : 'Lead not eligible right now');
    } catch (e) {
      toast.error('Failed: ' + (e.message || 'unknown error'));
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="flex items-center gap-2 mt-3">
      <Button size="sm" variant="default" className="h-7 px-2 text-xs gap-1.5" onClick={callNow} disabled={!!busy}>
        {busy === 'call' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PhoneCall className="w-3.5 h-3.5" />}
        Call with AI
      </Button>
      <Button size="sm" variant="outline" className="h-7 px-2 text-xs gap-1.5" onClick={enqueue} disabled={!!busy}>
        {busy === 'queue' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ListPlus className="w-3.5 h-3.5" />}
        Add to AI Call Queue
      </Button>
    </div>
  );
}