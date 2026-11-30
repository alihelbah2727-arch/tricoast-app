import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Loader2, Send, CornerUpLeft } from 'lucide-react';
import { toast } from 'sonner';
import { formatDistanceToNow } from 'date-fns';
import { parseServerTimestamp } from '@/lib/dateUtils';
import MentionTextarea from '@/components/quote/MentionTextarea';
import { useAllUsers } from '@/lib/useAllUsers';
import { formatPersonName } from '@/lib/displayName';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isRealEmail = (e) => !!e && EMAIL_RE.test(e) && !/^(system|unknown|n\/a)$/i.test(e);

// Quick canned replies for the activity log. Placeholders:
//   {{name}}  -> the person being replied to
//   {{customer}} -> the lead's customer name
const CANNED_REPLIES = [
  { label: 'Got it', body: "Got it — thanks {{name}}. 👍" },
  { label: 'Will follow up', body: "Thanks {{name}}, I'll reach out to {{customer}} shortly and update the lead." },
  { label: 'Contacted customer', body: "I've contacted the customer and confirmed the details. Will keep this lead moving." },
  { label: 'Need more info', body: "Hi {{name}}, could you share a bit more about {{customer}}'s situation so I can prioritise correctly?" },
  { label: 'On it', body: "On it — I'll take this over from here and post back once there's progress." },
  { label: 'Looks good', body: "Looks good to me. Proceeding with the next step." },
  { label: 'Escalating', body: "Flagging this for management review given the timing — please hold off until we confirm next steps." },
];

function fillTemplate(tpl, vars) {
  return tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] || '');
}

/**
 * Per-entry reply composer for the Lead Activity Log.
 * On send it logs a new `note` LeadActivity that references the original
 * activity (reply_to_activity_id) and the original creator
 * (mentioned_actor_email), then emails that creator a notification.
 */
export default function ActivityReplyComposer({ activity, lead, currentUser, onReplied, onClose }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [extraMentions, setExtraMentions] = useState([]);
  const { data: users = [] } = useAllUsers();
  const mentionUsers = users.map((u) => ({ email: u.email, full_name: u.full_name }));

  const mentionedEmail = activity?.actor_email;
  const mentionedName = formatPersonName(activity?.actor_name) || activity?.actor_email || 'System';
  const canEmail = isRealEmail(mentionedEmail) && mentionedEmail !== currentUser?.email;

  const handleSend = async () => {
    const body = text.trim();
    if (!body) return;
    setSending(true);
    try {
      const payload = {
        lead_id: lead.id,
        type: 'note',
        title: `Reply to ${mentionedName}`,
        notes: body,
        actor_email: currentUser?.email || '',
        actor_name: currentUser?.full_name || '',
        reply_to_activity_id: activity.id,
        mentioned_actor_email: isRealEmail(mentionedEmail) ? mentionedEmail : '',
      };
      await base44.entities.LeadActivity.create(payload);

      // Fold the original activity creator in with any @mentioned teammates and
      // let notifyLeadActivity handle the email + in-app notification for everyone
      // (it excludes the actor / self automatically).
      const recipientEmails = Array.from(new Set([
        ...(canEmail ? [mentionedEmail] : []),
        ...extraMentions,
      ].filter((e) => isRealEmail(e) && e !== currentUser?.email)));

      try {
        if (recipientEmails.length) {
          await base44.functions.invoke('notifyLeadActivity', {
            lead_id: lead.id,
            actor_email: currentUser?.email || '',
            actor_name: currentUser?.full_name || '',
            activity_type: 'note',
            title: payload.title,
            notes: body,
            mentioned_emails: recipientEmails,
            is_reply: true,
            reply_to_name: mentionedName,
          });
        }
      } catch (notifyErr) {
        console.warn('notifyLeadActivity failed:', notifyErr?.message || notifyErr);
        toast.warning('Reply saved — notification could not be sent.');
      }

      toast.success('Reply added');
      setText('');
      setExtraMentions([]);
      onReplied?.();
      onClose?.();
    } catch (err) {
      toast.error('Could not add reply: ' + (err?.message || err));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mt-2 border border-border rounded-lg bg-background p-2.5 space-y-2">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <CornerUpLeft className="w-3.5 h-3.5" />
        <span>
          Replying to <span className="font-medium text-foreground">{mentionedName}</span>
          {activity?.created_date && (
            <span className="text-muted-foreground/70"> · {formatDistanceToNow(parseServerTimestamp(activity.created_date), { addSuffix: true })}</span>
          )}
        </span>
      </div>
      <MentionTextarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onMentionsChange={setExtraMentions}
        users={mentionUsers}
        placeholder={`Reply to ${mentionedName} — use @ to mention a teammate...`}
        className="text-xs min-h-[64px] resize-none"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleSend();
        }}
      />
      <div className="flex flex-wrap gap-1 items-center">
        <span className="text-[10px] text-muted-foreground mr-0.5">Quick replies:</span>
        {CANNED_REPLIES.map((tpl) => (
          <button
            key={tpl.label}
            type="button"
            onClick={() => setText(fillTemplate(tpl.body, { name: mentionedName, customer: lead?.customer_name || 'the customer' }))}
            className="text-[11px] px-2 py-0.5 rounded-full border border-border bg-muted/40 hover:bg-primary/10 hover:border-primary/40 hover:text-primary transition-colors"
          >
            {tpl.label}
          </button>
        ))}
      </div>
      <div className="flex items-center justify-between">
        <span className="text-[10px] text-muted-foreground">
          {canEmail ? `${mentionedEmail} will get a notification.` : mentionedName === 'System' ? 'No creator to notify — saves as a note.' : 'Saves as a note.'}
        </span>
        <div className="flex gap-1.5">
          <Button size="sm" variant="ghost" onClick={onClose} disabled={sending} className="h-7 text-xs">
            Cancel
          </Button>
          <Button size="sm" onClick={handleSend} disabled={sending || !text.trim()} className="h-7 text-xs gap-1.5">
            {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            Send Reply
          </Button>
        </div>
      </div>
    </div>
  );
}