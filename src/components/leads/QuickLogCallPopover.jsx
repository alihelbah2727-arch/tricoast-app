import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from '@/components/ui/tooltip';
import { PhoneCall, Check, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { markCallPreQualified } from '@/lib/leadPreQualification';

// Quick "Log Call" action that creates a phone_call LeadActivity in place —
// the same mechanism used by the Action Items & Activities section. Mirrors
// UpcomingActivities.handleLogCall so lead activity logs stay consistent
// regardless of where the rep triggers them from.
export default function QuickLogCallPopover({ lead, onAfterLog, className = '' }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      const actor = { email: user?.email || '', name: user?.full_name || '' };
      await base44.entities.LeadActivity.create({
        lead_id: lead.id,
        type: 'phone_call',
        title: 'Phone call logged',
        notes: notes.trim() || undefined,
        actor_email: actor.email,
        actor_name: actor.name,
      });
      await markCallPreQualified(lead);
      setNotes('');
      setOpen(false);
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['leadActivities', lead.id] });
      queryClient.invalidateQueries({ queryKey: ['upcomingActivities'] });
      queryClient.invalidateQueries({ queryKey: ['lead-activities-for-flag'] });
      toast.success('Call logged', { description: `Logged for ${lead.customer_name}` });
      onAfterLog?.(lead);
    } catch (e) {
      toast.error('Failed to log call');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <TooltipProvider delayDuration={150}>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={`h-6 w-6 ${className}`}
                aria-label="Log Call"
                disabled={saving}
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PhoneCall className="w-3.5 h-3.5" />}
              </Button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent side="top">Log Call</TooltipContent>
        </Tooltip>
      </TooltipProvider>
      <PopoverContent className="w-72 p-3" align="start" onClick={e => e.stopPropagation()}>
        <p className="text-xs font-semibold mb-2">Log call — {lead.customer_name}</p>
        <Textarea
          placeholder="Notes (optional)..."
          className="text-xs min-h-[64px] resize-none mb-2"
          value={notes}
          onChange={e => setNotes(e.target.value)}
          autoFocus
        />
        <Button size="sm" className="w-full h-7 text-xs gap-1" disabled={saving} onClick={handleSave}>
          <Check className="w-3 h-3" />
          {saving ? 'Saving...' : 'Save Call'}
        </Button>
      </PopoverContent>
    </Popover>
  );
}