import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Loader2, ArrowUpRight, Mail, NotebookPen } from 'lucide-react';

// Recognize action tokens emitted by the assistant:
//   [Label](action:log_followup_note?lead_id=abc)
//   [Label](action:send_followup_email?quote_id=abc&quote_number=Q-123&customer_email=jane@x.com&customer_name=Jane)
const ACTION_RE = /\[([^\]]+)\]\(action:([a-z_]+)(?:\?([^)\s]*))?\)/g;

function parseParams(qs) {
  const obj = {};
  if (!qs) return obj;
  try {
    new URLSearchParams(qs).forEach((v, k) => { obj[k] = v; });
  } catch {}
  return obj;
}

function extractActions(content) {
  const actions = [];
  const text = (content || '').replace(ACTION_RE, (_m, label, type, qs) => {
    actions.push({ label, type, params: parseParams(qs) });
    return '';
  });
  return { text: text.replace(/\n{3,}/g, '\n\n').trim(), actions };
}

// Internal routes (start with "/") use client-side navigation; external links open in a new tab.
function MarkdownLink({ href, children }) {
  const navigate = useNavigate();
  if (!href) return <a>{children}</a>;
  if (href.startsWith('/')) {
    return (
      <button
        type="button"
        onClick={() => navigate(href)}
        className="text-primary font-medium underline-offset-2 hover:underline inline-flex items-center gap-0.5 align-baseline"
      >
        {children}
        <ArrowUpRight className="w-3 h-3" />
      </button>
    );
  }
  return <a href={href} target="_blank" rel="noreferrer">{children}</a>;
}

function LogFollowupNoteButton({ params }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  const save = async () => {
    if (!note.trim()) return;
    if (!params.lead_id) {
      toast({ variant: 'destructive', title: 'Missing lead id', description: 'Cannot log an activity without a lead.' });
      return;
    }
    setSaving(true);
    try {
      await base44.entities.LeadActivity.create({
        lead_id: params.lead_id,
        type: 'note',
        title: 'Follow-up note logged from Assistant',
        notes: note.trim(),
      });
      toast({ title: 'Activity logged', description: 'The follow-up note has been saved on the lead.' });
      setOpen(false);
      setNote('');
    } catch (e) {
      toast({ variant: 'destructive', title: 'Could not save note', description: e?.message || 'Please try again.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)} className="gap-1.5">
        <NotebookPen className="w-3.5 h-3.5" /> Log follow-up activity
      </Button>
      <Dialog open={open} onOpenChange={(o) => setOpen(o)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><NotebookPen className="w-4 h-4 text-primary" /> Log follow-up activity</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="fu-note">Note</Label>
            <Textarea
              id="fu-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={4}
              placeholder="What happened on this follow-up?"
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={save} disabled={saving || !note.trim()}>
              {saving && <Loader2 className="w-4 h-4 animate-spin mr-1.5" />}
              Save activity
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function SendFollowupEmailButton({ params, label }) {
  const { toast } = useToast();
  const [sending, setSending] = useState(false);
  const { quote_id, quote_number, customer_email, customer_name } = params;

  const send = async () => {
    if (!quote_id || !customer_email) {
      toast({ variant: 'destructive', title: 'Cannot send email', description: 'Quote id and customer email are both required.' });
      return;
    }
    setSending(true);
    try {
      const subject = `Following up on your Tri Coast quote${quote_number ? ` (${quote_number})` : ''}`;
      const body = `<p>Hi ${customer_name || 'there'},</p>
<p>Just following up on the renovation quote we shared with you. Reply here if you have any questions or would like to move forward.</p>
<p>Thanks,<br/>Tri Coast Renovations</p>`;
      const res = await base44.functions.invoke('sendQuoteEmail', {
        recipients: [customer_email],
        subject,
        body,
        quote_id,
        quote_number: quote_number || '',
        customer_name: customer_name || '',
      });
      if (!res?.data?.success) throw new Error(res?.data?.error || 'Email send failed');
      if (res?.data?.scheduled_email_id) {
        toast({ title: 'Follow-up email queued', description: `Sending to ${customer_email} in ${res.data.delay_seconds || 45} seconds — cancel it from Email Logs if needed.` });
      } else {
        toast({ title: 'Follow-up email sent', description: `Delivered to ${customer_email}` });
      }
    } catch (e) {
      toast({ variant: 'destructive', title: 'Email failed', description: e?.message || 'Please try again.' });
    } finally {
      setSending(false);
    }
  };

  return (
    <Button size="sm" onClick={send} disabled={sending} className="gap-1.5">
      {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
      {label || 'Send follow-up email'}
    </Button>
  );
}

function ActionButton({ action }) {
  if (action.type === 'log_followup_note') return <LogFollowupNoteButton params={action.params} />;
  if (action.type === 'send_followup_email') return <SendFollowupEmailButton params={action.params} label={action.label} />;
  return null;
}

export default function AssistantMarkdown({ content }) {
  const { text, actions } = extractActions(content);
  return (
    <div className="prose prose-sm max-w-none text-sm [&_p]:mb-1 [&_ul]:mt-1 [&_li]:text-sm [&_strong]:font-semibold">
      <ReactMarkdown components={{ a: MarkdownLink }}>{text || ''}</ReactMarkdown>
      {actions.length > 0 && (
        <div className="not-prose mt-2 flex flex-wrap gap-1.5">
          {actions.map((act, i) => (
            <ActionButton key={`${act.type}-${i}`} action={act} />
          ))}
        </div>
      )}
    </div>
  );
}