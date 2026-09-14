import React from 'react';
import { Button } from '@/components/ui/button';
import { ListPlus, Loader2, PhoneCall } from 'lucide-react';
import { useAICallActions } from '@/components/leads/useAICallActions';

/**
 * Compact "Call with AI" + "Add to AI Call Queue" actions for a lead.
 * Shown on the Lead detail dialog. Uses the shared useAICallActions hook so
 * the lead-list cards and the dialog stay in sync.
 */
export default function AICallActions({ lead }) {
  const { busy, enqueue, callNow } = useAICallActions();
  if (!lead) return null;
  if (!lead.phone) return null;

  return (
    <div className="flex items-center gap-2 mt-3">
      <Button size="sm" variant="default" className="h-7 px-2 text-xs gap-1.5" onClick={() => callNow(lead)} disabled={!!busy}>
        {busy === 'call' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PhoneCall className="w-3.5 h-3.5" />}
        Call with AI
      </Button>
      <Button size="sm" variant="outline" className="h-7 px-2 text-xs gap-1.5" onClick={() => enqueue(lead)} disabled={!!busy}>
        {busy === 'queue' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ListPlus className="w-3.5 h-3.5" />}
        Add to AI Call Queue
      </Button>
    </div>
  );
}