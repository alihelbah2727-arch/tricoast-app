import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, PhoneCall, CalendarClock, MessageSquare, MessageSquareText, Mail, Plus, X, ChevronDown, ShoppingCart } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import MentionTextarea from '@/components/quote/MentionTextarea';
import { useAllUsers } from '@/lib/useAllUsers';
import { markCallPreQualified } from '@/lib/leadPreQualification';

const EMPTY_ACTION = { type: 'phone_call', title: '', notes: '', follow_up_date: '' };

const ACTIVITY_LABELS = {
  phone_call: 'Phone Call',
  text: 'Text Message',
  follow_up: 'Follow-up Scheduled',
  email: 'Email Sent',
  status_change: 'Status Changed',
  note: 'Note',
  material_shopping: 'Shopping for Materials with Customer',
};

const TYPE_OPTIONS = [
  { type: 'phone_call', label: 'Phone Call', icon: <PhoneCall className="w-4 h-4" /> },
  { type: 'text', label: 'Text', icon: <MessageSquareText className="w-4 h-4" /> },
  { type: 'email', label: 'Email', icon: <Mail className="w-4 h-4" /> },
  { type: 'follow_up', label: 'Schedule Follow-up', icon: <CalendarClock className="w-4 h-4" /> },
  { type: 'note', label: 'Add Note', icon: <MessageSquare className="w-4 h-4" /> },
  { type: 'material_shopping', label: 'Materials Shopping', icon: <ShoppingCart className="w-4 h-4" /> },
];

export default function ActivityLogComposer({ lead, currentUser, onLogged, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  const [actionForm, setActionForm] = useState(EMPTY_ACTION);
  const [logging, setLogging] = useState(false);
  const [mentions, setMentions] = useState([]);
  const { data: users = [] } = useAllUsers();
  const mentionUsers = users.map((u) => ({ email: u.email, full_name: u.full_name }));

  const handleLog = async () => {
    if (!actionForm.type) return;
    setLogging(true);
    try {
      await base44.entities.LeadActivity.create({
        ...actionForm,
        lead_id: lead.id,
        title: actionForm.title || ACTIVITY_LABELS[actionForm.type],
        actor_email: currentUser?.email || '',
        actor_name: currentUser?.full_name || '',
      });

      if (actionForm.type === 'phone_call') {
        await markCallPreQualified(lead);
      }

      // Notify the assigned rep + any @mentioned teammates (skips the actor).
      try {
        await base44.functions.invoke('notifyLeadActivity', {
          lead_id: lead.id,
          actor_email: currentUser?.email || '',
          actor_name: currentUser?.full_name || '',
          activity_type: actionForm.type,
          title: actionForm.title || ACTIVITY_LABELS[actionForm.type],
          notes: actionForm.notes,
          mentioned_emails: mentions,
          is_reply: false,
        });
      } catch (notifyErr) {
        console.warn('notifyLeadActivity failed:', notifyErr?.message || notifyErr);
      }

      setActionForm(EMPTY_ACTION);
      setMentions([]);
      setOpen(false);
      toast.success('Activity logged');
      onLogged?.();
    } catch (err) {
      toast.error('Could not log activity: ' + (err?.message || err));
    } finally {
      setLogging(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full min-h-[44px] flex items-center justify-center gap-2 border-2 border-dashed rounded-lg p-2.5 text-xs font-medium text-primary hover:bg-primary/5 transition-colors"
      >
        <Plus className="w-4 h-4" /> Log new activity
      </button>
    );
  }

  return (
    <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-primary flex items-center gap-1.5">
          <ChevronDown className="w-3.5 h-3.5" /> Log new activity
        </p>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
          title="Close"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div>
        <Label className="text-xs text-muted-foreground mb-1.5 block">Interaction Type</Label>
        <div className="grid grid-cols-3 gap-2">
          {TYPE_OPTIONS.map(opt => (
            <button
              key={opt.type}
              type="button"
              onClick={() => setActionForm(p => ({ ...p, type: opt.type }))}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-1.5 p-2.5 rounded-lg border-2 text-xs font-medium transition-all ${
                actionForm.type === opt.type
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-border text-muted-foreground hover:border-muted-foreground'
              }`}
            >
              {opt.icon}
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <Label className="text-xs text-muted-foreground mb-1.5 block">Notes</Label>
        <MentionTextarea
          value={actionForm.notes}
          onChange={(e) => setActionForm(p => ({ ...p, notes: e.target.value }))}
          onMentionsChange={setMentions}
          users={mentionUsers}
          placeholder="What was discussed? Use @ to mention a teammate..."
          className="text-base sm:text-xs min-h-[72px]"
        />
      </div>

      {actionForm.type === 'follow_up' && (
        <div>
          <Label className="text-xs text-muted-foreground mb-1.5 block">Follow-up Date</Label>
          <Input
            type="date"
            value={actionForm.follow_up_date}
            onChange={e => setActionForm(p => ({ ...p, follow_up_date: e.target.value }))}
            className="text-base sm:text-xs"
          />
        </div>
      )}

      <Button onClick={handleLog} disabled={logging} className="h-11 w-full gap-2 sm:h-9">
        {logging ? <Loader2 className="w-4 h-4 animate-spin" /> : <PhoneCall className="w-4 h-4" />}
        {logging ? 'Logging...' : 'Log Activity'}
      </Button>
    </div>
  );
}