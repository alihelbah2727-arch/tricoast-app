// New UI: the Activity section of a lead.
// A bar of quick actions at the top (record a call, a text, send an email, plan a follow-up,
// leave a note for the team), one short confirm step, and the history underneath.
// The rules for what counts as contact are in src/lib/leadContact.js.
import React, { useEffect, useMemo, useState } from 'react';
import { PhoneCall, MessageSquareText, Mail, CalendarClock, CalendarCheck, Users, History, Loader2, Check, ArrowRight, MessageSquare, ChevronDown, X, MoreHorizontal } from 'lucide-react';
import { format, addDays, formatDistanceToNowStrict } from 'date-fns';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import MentionTextarea from '@/components/quote/MentionTextarea';
import ExpandableNote from '@/components/leads/ExpandableNote';
import { useAllUsers } from '@/lib/useAllUsers';
import { markCallPreQualified } from '@/lib/leadPreQualification';
import { formatPersonName } from '@/lib/displayName';
import ActivityLogComposer from '@/components/leads/ActivityLogComposer';
import { CALL_OUTCOMES, activityLabel, activityTime, callOutcome, followUpState, isContact, lastContact } from '@/lib/leadContact';

const ACTIONS = [
  { key: 'phone_call', label: 'Called', icon: PhoneCall, hint: 'Record a phone call and how it went' },
  { key: 'text', label: 'Texted', icon: MessageSquareText, hint: 'Record a text you sent the customer' },
  { key: 'email', label: 'Send email', icon: Mail, hint: 'Write and send an email to the customer. It is logged here automatically.' },
  { key: 'follow_up', label: 'Follow up on…', icon: CalendarClock, hint: 'Set a date to contact the customer again' },
  { key: 'team_note', label: 'Team note', icon: Users, hint: 'A message for the office or a manager. It does not count as contact with the customer.' },
];
// Saved messages for an email to the customer. The sender's signature is added when it is sent.
const firstName = (lead) => { const w = String(lead?.customer_name || '').trim().split(/\s+/)[0] || ''; return w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : 'there'; };
const SAVED_MESSAGES = [
  { key: 'quote', label: 'Follow up on the quote', subject: 'Following up on your quote', body: (lead) => `Hi ${firstName(lead)},\n\nI wanted to follow up on the quote I sent${lead?.renovation_type ? ` for your ${lead.renovation_type.toLowerCase()}` : ''}. Do you have any questions, or is there anything you would like changed?\n\nThank you,` },
  { key: 'photos', label: 'Ask for photos', subject: 'Photos of the space', body: (lead) => `Hi ${firstName(lead)},\n\nCould you send me a few photos of the space and a short description of the work you would like done? It helps me prepare before the visit.\n\nThank you,` },
  { key: 'financing', label: 'Financing options', subject: 'Financing options for your project', body: (lead) => `Hi ${firstName(lead)},\n\nFinancing may be available for your project. Would you like me to send you the current offers?\n\nThank you,` },
  { key: 'visit', label: 'Confirm the site visit', subject: 'Confirming your site visit', body: (lead) => `Hi ${firstName(lead)},\n\nI am writing to confirm our site visit${lead?.site_visit_date ? ` on ${format(new Date(`${String(lead.site_visit_date).slice(0, 10)}T12:00:00`), 'EEEE, MMMM d')}` : ''}. Please let me know if that still works for you.\n\nThank you,` },
];

const ICON = { phone_call: PhoneCall, text: MessageSquareText, email: Mail, follow_up: CalendarClock, team_note: Users, site_visit: CalendarCheck, note: MessageSquare, status_change: ArrowRight };
const QUIET = new Set(['status_change', 'reassignment']); // written by the app, not contact
const iso = (d) => format(d, 'yyyy-MM-dd');
const when = (a) => { const t = activityTime(a); return t ? format(new Date(t), 'MMM d, h:mm a') : ''; };
const dayLabel = (v) => { const d = new Date(`${String(v).slice(0, 10)}T12:00:00`); return Number.isNaN(d.getTime()) ? String(v) : format(d, 'MMM d'); };

// `part`: 'bar' = the actions (shown above the quotes), 'list' = the history (shown under them).
// Without it, both are drawn together.
export default function LeadActivityPanel({ part, lead, currentUser, activities = [], onLogged, onSendEmail, onEmailConsultant, onReachedCustomer, openAction }) {
  const [action, setAction] = useState(null);
  // "More…": the original activity form, for what the quick bar does not cover (a plain note,
  // an email sent outside the app, Materials shopping with its calendar booking).
  const [showOther, setShowOther] = useState(false);
  const [outcome, setOutcome] = useState('spoke');
  const [note, setNote] = useState('');
  const [mentions, setMentions] = useState([]);
  const [followDate, setFollowDate] = useState(iso(addDays(new Date(), 1)));
  const [subject, setSubject] = useState('');
  const [saving, setSaving] = useState(false);
  const [alsoEmail, setAlsoEmail] = useState(false);
  const [showQuiet, setShowQuiet] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const { data: users = [] } = useAllUsers();
  const mentionUsers = users.map((u) => ({ email: u.email, full_name: u.full_name }));

  const sorted = useMemo(() => [...activities].sort((a, b) => activityTime(b) - activityTime(a)), [activities]);
  const main = sorted.filter((a) => !QUIET.has(a.type));
  const quiet = sorted.filter((a) => QUIET.has(a.type));
  const last = lastContact(activities);
  const shown = showAll ? main : main.slice(0, 6);

  const reset = () => { setAction(null); setOutcome('spoke'); setNote(''); setMentions([]); setSubject(''); setAlsoEmail(false); setFollowDate(iso(addDays(new Date(), 1))); };
  const pick = (key) => { setShowOther(false); if (action === key) reset(); else { reset(); setAction(key); } };

  // Another part of the lead screen can ask for an action to be opened (for example "Send email").
  useEffect(() => { if (openAction?.key) { setAction(openAction.key); document.querySelector('[data-testid="lead-activity-panel"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, [openAction?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  const actor = { actor_email: currentUser?.email || '', actor_name: currentUser?.full_name || '' };
  const tell = async (type, title, notes) => {
    // The app's own notice to the assigned consultant and anyone mentioned.
    try { await base44.functions.invoke('notifyLeadActivity', { lead_id: lead.id, ...actor, activity_type: type, title, notes, mentioned_emails: mentions, is_reply: false }); }
    catch (err) { console.warn('notifyLeadActivity failed:', err?.message || err); }
  };

  const save = async () => {
    if (!action || saving) return;
    setSaving(true);
    try {
      if (action === 'email') {
        if (!subject.trim() || !note.trim()) { toast.error('An email needs a subject and a message.'); return; }
        const ok = await onSendEmail?.({ subject: subject.trim(), body: note }); // sends, then logs itself
        if (!ok) return;
      } else {
        const base = { lead_id: lead.id, ...actor, notes: note.trim() };
        if (action === 'phone_call') {
          const label = CALL_OUTCOMES.find((o) => o.key === outcome)?.label || '';
          await base44.entities.LeadActivity.create({ ...base, type: 'phone_call', call_outcome: outcome, title: `Phone call: ${label.toLowerCase()}` });
          // Only a call that reached the customer counts as the first call.
          if (outcome === 'spoke' && await markCallPreQualified(lead)) onReachedCustomer?.();
          await tell('phone_call', `Phone call: ${label.toLowerCase()}`, base.notes);
        } else if (action === 'text') {
          await base44.entities.LeadActivity.create({ ...base, type: 'text', title: 'Text Message' });
          await tell('text', 'Text Message', base.notes);
        } else if (action === 'follow_up') {
          if (!followDate) { toast.error('Pick a date for the follow-up.'); return; }
          await base44.entities.LeadActivity.create({ ...base, type: 'follow_up', follow_up_date: followDate, title: 'Follow-up Scheduled' });
          await tell('follow_up', 'Follow-up Scheduled', base.notes);
        } else if (action === 'team_note') {
          if (!base.notes) { toast.error('Write the note first.'); return; }
          // A real email to the assigned consultant as well, when asked for.
          const emailed = alsoEmail && lead.assigned_to_email ? await onEmailConsultant?.({ subject: `Note on your lead: ${lead.customer_name || ''}`.trim(), body: base.notes }) : false;
          await base44.entities.LeadActivity.create({ ...base, type: 'team_note', title: emailed ? 'Team note · emailed to the consultant' : 'Team note' });
          await tell('team_note', 'Team note', base.notes);
        }
        toast.success('Saved');
      }
      reset();
      onLogged?.();
    } catch (err) {
      toast.error('Could not save: ' + (err?.message || err));
    } finally {
      setSaving(false);
    }
  };

  const markDone = async (a) => {
    try {
      await base44.entities.LeadActivity.update(a.id, { completed_at: new Date().toISOString(), completed_by: currentUser?.email || '' });
      onLogged?.();
    } catch (err) { toast.error('Could not mark it done: ' + (err?.message || err)); }
  };

  const lastLine = last
    ? `${activityLabel(last).toLowerCase()}, ${formatDistanceToNowStrict(new Date(activityTime(last)))} ago`
    : 'none recorded';

  return (
    <div className="rounded-lg border bg-card p-4" data-testid={part === 'list' ? 'lead-activity-history' : 'lead-activity-panel'}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <History className="h-4 w-4 text-primary" /> {part === 'list' ? 'Activity history' : part === 'bar' ? 'Record activity' : 'Activity'}
          {part === 'list' && main.length > 0 && <span className="text-xs font-normal text-muted-foreground">{main.length} entr{main.length === 1 ? 'y' : 'ies'}</span>}
        </p>
        {part !== 'list' && (
          <p className={`text-xs ${last ? 'text-muted-foreground' : 'text-amber-600 dark:text-amber-400'}`} data-testid="lead-last-contact">
          Last contact with the customer: <span className="font-semibold text-foreground">{lastLine}</span>
        </p>
        )}
      </div>

      {part !== 'list' && (<>
      {/* The bar */}
      <div className="flex flex-wrap gap-2" data-testid="lead-activity-bar">
        {ACTIONS.map(({ key, label, icon: Icon, hint }) => (
          <button
            key={key}
            type="button"
            title={hint}
            aria-pressed={action === key}
            onClick={() => pick(key)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-sm font-medium transition-colors ${action === key ? 'border-primary bg-primary text-primary-foreground' : 'bg-background text-foreground hover:bg-muted'}`}
          >
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
        <button
          type="button"
          title="Other things to record: a plain note, an email you sent outside the app, or materials shopping with the customer (booked on the calendar)"
          aria-pressed={showOther}
          onClick={() => { reset(); setShowOther((v) => !v); }}
          className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-sm font-medium transition-colors ${showOther ? 'border-primary bg-primary text-primary-foreground' : 'bg-background text-foreground hover:bg-muted'}`}
          data-testid="lead-activity-more"
        >
          <MoreHorizontal className="h-4 w-4" /> More…
        </button>
      </div>

      {showOther && (
        <div className="mt-3" data-testid="lead-activity-other">
          <ActivityLogComposer lead={lead} currentUser={currentUser} defaultOpen onLogged={(...a) => { setShowOther(false); onLogged?.(...a); }} />
        </div>
      )}

      {/* The confirm step for the chosen action */}
      {action && (
        <div className="mt-3 space-y-3 rounded-lg border border-primary/40 bg-primary/5 p-3" data-testid="lead-activity-confirm">
          {action === 'phone_call' && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">How did it go?</span>
              {CALL_OUTCOMES.map((o) => (
                <button
                  key={o.key}
                  type="button"
                  aria-pressed={outcome === o.key}
                  onClick={() => setOutcome(o.key)}
                  className={`rounded-full border px-3 py-1 text-sm font-medium ${outcome === o.key ? 'border-primary bg-primary/15 text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          )}
          {action === 'follow_up' && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">Contact them again</span>
              {[['Tomorrow', 1], ['In 3 days', 3], ['Next week', 7]].map(([text, n]) => {
                const v = iso(addDays(new Date(), n));
                return (
                  <button key={text} type="button" aria-pressed={followDate === v} onClick={() => setFollowDate(v)} className={`rounded-full border px-3 py-1 text-sm font-medium ${followDate === v ? 'border-primary bg-primary/15 text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
                    {text}
                  </button>
                );
              })}
              <input type="date" value={followDate} onChange={(e) => setFollowDate(e.target.value)} className="rounded-md border bg-background text-foreground px-2 py-1 text-sm" />
            </div>
          )}
          {action === 'email' && (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">To the customer{lead.email ? `: ${lead.email}` : ' (no email address on this lead)'}. You get a copy. The email is saved here with its full text.</p>
              <div className="flex flex-wrap items-center gap-2" data-testid="lead-saved-messages">
                <span className="text-xs text-muted-foreground">Start from</span>
                {SAVED_MESSAGES.map((m) => (
                  <button key={m.key} type="button" onClick={() => { setSubject(m.subject); setNote(m.body(lead)); }} className="rounded-full border px-2.5 py-0.5 text-xs font-medium text-muted-foreground hover:text-foreground">
                    {m.label}
                  </button>
                ))}
              </div>
              <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" className="w-full rounded-md border bg-background text-foreground px-3 py-2 text-sm" />
            </div>
          )}
          <MentionTextarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onMentionsChange={setMentions}
            users={mentionUsers}
            placeholder={action === 'email' ? 'Your message to the customer' : action === 'team_note' ? 'Message for the team. Use @ to mention someone.' : 'Add a note (optional)'}
            className={`text-sm ${action === 'email' ? 'min-h-[140px]' : 'min-h-[56px]'}`}
          />
          {action === 'team_note' && (
            <label className={`flex items-center gap-2 text-sm ${lead.assigned_to_email ? 'cursor-pointer text-foreground' : 'text-muted-foreground'}`} data-testid="lead-also-email">
              <input type="checkbox" checked={alsoEmail} disabled={!lead.assigned_to_email} onChange={(e) => setAlsoEmail(e.target.checked)} className="h-4 w-4" />
              Also email it to the assigned consultant{lead.assigned_to_name ? ` (${formatPersonName(lead.assigned_to_name)})` : lead.assigned_to_email ? '' : ': nobody is assigned'}
            </label>
          )}
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={reset} className="inline-flex items-center gap-1 rounded-md px-3 py-2 text-sm text-muted-foreground hover:text-foreground">
              <X className="h-3.5 w-3.5" /> Cancel
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving || (action === 'email' && !lead.email)}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
              data-testid="lead-activity-save"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {action === 'email' ? 'Send email' : 'Save'}
            </button>
          </div>
        </div>
      )}

      </>)}

      {part !== 'bar' && (<>
      {/* The history */}
      <div className={`${part === 'list' ? '' : 'mt-4 '}divide-y`} data-testid="lead-activity-list">
        {main.length === 0 && <p className="py-2 text-sm text-muted-foreground">Nothing has been recorded on this lead yet.</p>}
        {shown.map((a) => {
          const Icon = ICON[a.type] || MessageSquare;
          const o = callOutcome(a);
          const fu = followUpState(a, activities);
          const tone = a.type === 'phone_call' && o && (o.key === 'message' || o.key === 'no_answer') ? 'text-muted-foreground' : 'text-foreground';
          return (
            <div key={a.id} className="flex items-start gap-3 py-2.5">
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${isContact(a) ? 'text-primary' : 'text-muted-foreground'}`} />
              <div className="min-w-0 flex-1">
                <p className={`text-sm font-medium ${tone}`}>
                  {activityLabel(a)}
                  {o?.guessed && <span className="ml-1 text-xs font-normal text-muted-foreground" title="Read from the note: this call was logged before outcomes were recorded">(from the note)</span>}
                  {a.type === 'email' && a.title && <span className="font-normal text-muted-foreground"> · {String(a.title).replace(/^Email sent to [^:]*:\s*/i, '')}</span>}
                  {a.type === 'follow_up' && a.follow_up_date && (
                    <span className={`font-normal ${fu === 'overdue' ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground'}`}>
                      {" "}· {fu === 'done' ? `done ${a.completed_at ? format(new Date(a.completed_at), 'MMM d') : ''}` : fu === 'closed' ? `was due ${dayLabel(a.follow_up_date)}, customer contacted since` : fu === 'overdue' ? `was due ${dayLabel(a.follow_up_date)}, overdue` : `due ${dayLabel(a.follow_up_date)}`}
                    </span>
                  )}
                </p>
                {a.notes && <ExpandableNote text={a.notes} className="text-sm text-muted-foreground" />}
                <p className="mt-0.5 text-xs text-muted-foreground/80">{formatPersonName(a.actor_name) || a.actor_email || 'Unknown'} · {when(a)}</p>
              </div>
              {a.type === 'follow_up' && (fu === 'overdue' || fu === 'due') && (
                <button type="button" onClick={() => markDone(a)} className="shrink-0 rounded-md border px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-muted">
                  Mark done
                </button>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-4">
        {main.length > 6 && (
          <button type="button" onClick={() => setShowAll((v) => !v)} className="text-xs font-semibold text-primary hover:underline">
            {showAll ? 'Show fewer' : `Show all ${main.length}`}
          </button>
        )}
        {quiet.length > 0 && (
          <button type="button" onClick={() => setShowQuiet((v) => !v)} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showQuiet ? 'rotate-180' : ''}`} />
            {quiet.length} status change{quiet.length === 1 ? '' : 's'}
          </button>
        )}
      </div>
      {showQuiet && (
        <div className="mt-1 space-y-1 border-l-2 border-border pl-3">
          {quiet.map((a) => (
            <p key={a.id} className="text-xs text-muted-foreground">{a.title || activityLabel(a)} · {formatPersonName(a.actor_name) || 'the app'} · {when(a)}</p>
          ))}
        </div>
      )}
      </>)}
    </div>
  );
}
