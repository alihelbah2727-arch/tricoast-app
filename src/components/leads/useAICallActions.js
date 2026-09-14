import { useState } from 'react';
import { base44 } from '@/api/base44Client';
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
 * Shared AI-call trigger logic for lead cards. Both the lead detail dialog and
 * the Leads-list card use this so manual admin actions bypass the automatic
 * eligibility gates (status, already-qualified, calling-hours) via `force`,
 * while the Do-Not-Call hard block still applies server-side.
 */
export function useAICallActions() {
  const [busy, setBusy] = useState('');

  const enqueue = async (lead) => {
    if (!lead?.id) return;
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

  const callNow = async (lead) => {
    if (!lead?.id) return;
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

  return { busy, enqueue, callNow };
}