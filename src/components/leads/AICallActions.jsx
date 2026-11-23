import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Phone, ListPlus, Loader2, PhoneCall } from 'lucide-react';
import { toast } from 'sonner';

const REASON_LABELS = {
  do_not_call: 'This lead is marked Do Not Call',
  'Lead marked Do Not Call': 'This lead is marked Do Not Call',
  automatic_calling_disabled: 'Automatic calling is turned off',
  routing_exception: 'No consultant could be routed — check routing rules',
  already_calling: 'A call is already in progress for this lead',
  max_attempts_reached: 'Maximum call attempts reached',
  enqueue_failed: 'Could not enqueue this lead',
  vapi_error: 'Vapi call failed to start',
};
const friendlyReason = (r) => REASON_LABELS[r] || r || 'Lead not eligible right now';

/**
 * Compact "Call with AI" + "Add to AI Call Queue" actions for a lead.
 * Shown on the Lead detail dialog. These are explicit manual admin actions, so
 * they bypass the automatic eligibility gates (status, already-qualified,
 * calling-hours) via `force: true`; the Do-Not-Call hard block still applies.
 */
export default function AICallActions({ lead, showQueue = true }) {
  const [busy, setBusy] = useState('');
  if (!lead) return null;
  if (!lead.phone) return null;

  const enqueue = async () => {
    setBusy('queue');
    try {
      const res = await base44.functions.invoke('enqueueLeadForAICall', {
        lead_id: lead.id, source: 'manual_queue', force: true,
      });
      const d = res?.data || res;
      if (d?.ok) toast.success('Lead added to the AI call queue');
      else toast.error(friendlyReason(d?.reason));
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
        lead_id: lead.id, source: 'manual_call_now', force: true,
      });
      const d = res?.data || res;
      if (d?.ok) toast.success('AI call started');
      else toast.error(friendlyReason(d?.reason));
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
      {showQueue && (
        <Button size="sm" variant="outline" className="h-7 px-2 text-xs gap-1.5" onClick={enqueue} disabled={!!busy}>
          {busy === 'queue' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ListPlus className="w-3.5 h-3.5" />}
          Add to AI Call Queue
        </Button>
      )}
    </div>
  );
}