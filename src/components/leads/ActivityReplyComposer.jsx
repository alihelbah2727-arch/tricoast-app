import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, Send, CornerUpLeft } from 'lucide-react';
import { toast } from 'sonner';
import { formatDistanceToNow } from 'date-fns';
import { parseServerTimestamp } from '@/lib/dateUtils';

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

  const mentionedEmail = activity?.actor_email;
  const mentionedName = activity?.actor_name || activity?.actor_email || 'System';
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

      if (canEmail) {
        const subject = `New reply on lead — ${lead.customer_name || ''}`.trim();
        const leadUrl = `${window.location.origin}/leads`;
        const sender = currentUser?.full_name || currentUser?.email || 'A teammate';
        const esc = (s) => (s || '').replace(/&/g, '&').replace(/</g, '<').replace(/>/g, '>').replace(/\n/g, '<br/>');
        const contextBlock = activity.notes
          ? `<p style="margin:8px 0 0;font-size:13px;color:#64748b;border-left:3px solid #e2e8f0;padding:8px 12px;background:#f8fafc;border-radius:6px;"><strong style="color:#475569;">${esc(activity.title || 'Original activity')}</strong><br/>${esc(activity.notes)}</p>`
          : '';
        const emailBody =
          `<div style="font-family:Inter,Arial,sans-serif;color:#0f172a;font-size:14px;line-height:1.6;">` +
          `<p style="margin:0 0 12px;">Hi ${esc(mentionedName)},</p>` +
          `<p style="margin:0 0 12px;"><strong>${esc(sender)}</strong> replied to your activity on the lead for <strong>${esc(lead.customer_name || 'a customer')}</strong>:</p>` +
          contextBlock +
          `<p style="margin:16px 0 8px;font-size:13px;color:#64748b;letter-spacing:.04em;text-transform:uppercase;">Reply</p>` +
          `<p style="margin:0 0 16px;padding:12px 14px;background:#fff7ed;border-left:3px solid #f97316;border-radius:6px;">${esc(body)}</p>` +
          `<p style="margin:0;"><a href="${esc(leadUrl)}" style="color:#f97316;font-weight:600;text-decoration:none;">View the lead →</a></p>` +
          `</div>`;
        try {
          await base44.functions.invoke('sendEmail', {
            to: [mentionedEmail],
            subject,
            body: emailBody,
            from_name: currentUser?.full_name || currentUser?.email || 'Tri Coast OS',
            sent_by_email: currentUser?.email || '',
            cc: currentUser?.email ? [currentUser.email] : [],
          });
        } catch (emailErr) {
          // Non-fatal: the note still saved; surface a soft warning.
          console.warn('Activity reply email failed:', emailErr?.message || emailErr);
          toast.warning('Reply saved — email notification could not be sent.');
        }
      }

      toast.success('Reply added');
      setText('');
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
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={`Write a note to ${mentionedName}...`}
        rows={2}
        className="text-xs resize-none"
        autoFocus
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