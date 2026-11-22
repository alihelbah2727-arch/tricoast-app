import React from 'react';
import { CheckCircle2, Circle, Lock, Loader2, Mail, StickyNote, Send } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { format } from 'date-fns';

// Presentational stepper for the scheduling action sequence.
// All logic (gating, sends, dialogs) lives in SchedulingEmailActions; this only
// renders the computed `actions` array as a vertical progress stepper.
//
// Props:
//  - actions: [{ key, label, isCall, done, sent, lockedBy, disabled, tooltip, send }]
//  - sending: string | null (action key currently in flight)
//  - overrideMode, setOverrideMode, canOverride
//  - criticalGate: { gatesMet, reason }
//  - actionTimestamps: { [key]: { at, by } }
//  - scopeTrades: { expectedTrades, sentTrades, sentVersions, overrideActive, onTradeClick(trade, isSent) }
//  - notes: { count, onOpen }
//  - ism: { disabled, tooltip, onSend }  (auxiliary action rendered in footer)

const STEPS = [
  { key: 'call_customer', label: 'Call Customer' },
  { key: 'tentative', label: 'Tentative Start Date', subKey: 'tentative_email', subLabel: 'Send Tentative Email' },
  { key: 'send_scope', label: 'Send Scope to Contractors', isScope: true },
  { key: 'assign_pm', label: 'Assign Project Manager' },
  { key: 'confirmed', label: 'Confirmed Start Date', subKey: 'confirmation', subLabel: 'Send Confirmation Email' },
];

function StepIcon({ state }) {
  if (state === 'sending') return <Loader2 className="w-4 h-4 animate-spin text-primary" />;
  if (state === 'done') return <CheckCircle2 className="w-4 h-4 text-teal-600" />;
  if (state === 'locked') return <Lock className="w-3.5 h-3.5 text-amber-600" />;
  if (state === 'current') return <span className="block w-3.5 h-3.5 rounded-full border-2 border-primary bg-primary/20" />;
  return <Circle className="w-4 h-4 text-muted-foreground/40" />;
}

export default function SchedulingProgressStepper({
  actions, sending, overrideMode, setOverrideMode, canOverride, criticalGate,
  actionTimestamps, scopeTrades, notes, ism, readOnly = false,
}) {
  const byKey = Object.fromEntries(actions.map(a => [a.key, a]));
  const overrideActive = !readOnly && overrideMode && canOverride;

  // A step counts as complete when its action reports done (calls, scope,
  // project-manager assignment) or, for plain email steps, that it was sent.
  const isActionDone = (a) => !!a && (!!a.done || !!a.sent);

  const stepStates = STEPS.map((s, idx) => {
    const a = byKey[s.key];
    const isDone = isActionDone(a);
    const isLocked = !overrideActive && (!!a?.lockedBy || !criticalGate?.gatesMet);
    const prevDone = idx === 0 || STEPS.slice(0, idx).every((p) => isActionDone(byKey[p.key]));
    const isCurrent = !isDone && !isLocked && prevDone;
    const state = sending === s.key ? 'sending' : isDone ? 'done' : isLocked ? 'locked' : isCurrent ? 'current' : 'pending';
    return { ...s, action: a, isDone, isLocked, isCurrent, state };
  });

  const completedCount = stepStates.filter(s => s.isDone).length;
  const pct = Math.round((completedCount / STEPS.length) * 100);

  return (
    <div className="rounded-lg border bg-card">
      {/* Header with progress bar */}
      <div className="flex items-center gap-3 px-3 py-2.5 border-b">
        <div className="text-xs font-semibold">Scheduling Progress</div>
        <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
          <div className="h-full bg-teal-500 transition-all" style={{ width: `${pct}%` }} />
        </div>
        <div className="text-xs text-muted-foreground tabular-nums">{completedCount}/{STEPS.length}</div>
      </div>

      {/* Steps */}
      <ol className="px-3 py-2 space-y-0.5">
        {stepStates.map((s, idx) => (
          <li key={s.key}>
            <div className={`flex items-start gap-2.5 py-1.5 px-1.5 rounded-md ${s.isCurrent ? 'bg-primary/5' : ''}`}>
              <div className="pt-0.5 shrink-0"><StepIcon state={s.state} /></div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-sm ${s.isDone ? 'text-muted-foreground line-through' : s.isLocked ? 'text-muted-foreground' : 'font-medium'}`}>
                    <span className="text-muted-foreground/50 mr-1.5">{idx + 1}.</span>{s.label}
                  </span>
                  <StepRight step={s} sending={sending} overrideActive={overrideActive} readOnly={readOnly} />
                </div>

                {/* Done timestamp for call steps */}
                {s.action?.isCall && s.isDone && actionTimestamps?.[s.key]?.at && (
                  <p className="text-[10px] text-muted-foreground mt-0.5 ml-5">
                    {format(new Date(actionTimestamps[s.key].at), 'MMM d, h:mm a')}
                    {actionTimestamps[s.key].by ? ` · ${actionTimestamps[s.key].by.split('@')[0]}` : ''}
                  </p>
                )}

                {/* Lock reason */}
                {s.isLocked && (
                  <p className="text-[10px] text-amber-700 mt-0.5 ml-5">
                    {s.action?.lockedBy || criticalGate?.reason}
                  </p>
                )}

                {/* Sub-action email button */}
                {s.subKey && !s.isLocked && !readOnly && (() => {
                  const sub = byKey[s.subKey];
                  if (!sub) return null;
                  return (
                    <button
                      onClick={(e) => { e.stopPropagation(); sub.send?.(); }}
                      disabled={sub.disabled || sending === s.subKey}
                      className="mt-1.5 ml-5 inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md border border-border hover:bg-muted disabled:opacity-50"
                    >
                      {sending === s.subKey ? <Loader2 className="w-3 h-3 animate-spin" /> : <Mail className="w-3 h-3" />}
                      {sub.sent ? 'Resend ' : ''}{s.subLabel}
                      {sub.sent && <CheckCircle2 className="w-3 h-3 text-emerald-600" />}
                    </button>
                  );
                })()}

                {/* Scope trade chips */}
                {s.isScope && scopeTrades && (
                  <div className="mt-1.5 ml-5 flex flex-wrap gap-1">
                    {scopeTrades.expectedTrades.length === 0 ? (
                      <span className="text-[10px] text-muted-foreground">No trade scope items</span>
                    ) : scopeTrades.expectedTrades.map(t => {
                      const isSent = scopeTrades.sentTrades.includes(t);
                      return readOnly ? (
                        <span
                          key={t}
                          className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${isSent ? 'bg-emerald-100 text-emerald-700' : 'bg-muted text-muted-foreground'}`}
                          title={isSent ? `${t} scope sent` : `${t} scope not sent`}
                        >
                          {isSent ? '✓ ' : ''}{t}
                        </span>
                      ) : (
                        <button
                          key={t}
                          disabled={s.isLocked}
                          onClick={(e) => { e.stopPropagation(); scopeTrades.onTradeClick(t, isSent); }}
                          className={`text-[10px] px-1.5 py-0.5 rounded font-medium transition-colors disabled:opacity-50 ${isSent ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' : 'bg-muted text-muted-foreground hover:bg-muted/70'}`}
                          title={isSent ? `${t} scope sent` : `Send ${t} scope`}
                        >
                          {isSent ? '✓ ' : ''}{t}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </li>
        ))}
      </ol>

      {/* Footer: ISM, Notes, Override */}
      <div className="flex items-center gap-2 px-3 py-2 border-t bg-muted/20 flex-wrap">
        {ism && !readOnly && (
          <button
            onClick={ism.onSend}
            disabled={ism.disabled || sending === 'ism'}
            title={ism.tooltip}
            className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-md border border-border hover:bg-muted disabled:opacity-50"
          >
            {sending === 'ism' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
            Send to ISM
          </button>
        )}
        {notes && (
          <button
            onClick={notes.onOpen}
            className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-md border border-border hover:bg-muted"
          >
            <StickyNote className="w-3 h-3" /> Notes{notes.count > 0 ? ` (${notes.count})` : ''}
          </button>
        )}
        {canOverride && !readOnly && (
          <label className="ml-auto flex items-center gap-1.5 text-xs text-amber-800 cursor-pointer select-none">
            <Switch checked={overrideMode} onCheckedChange={setOverrideMode} className="scale-90" />
            Override Locks
          </label>
        )}
      </div>
    </div>
  );
}

function StepRight({ step, sending, overrideActive, readOnly = false }) {
  const a = step.action;
  if (step.isDone) {
    if (a?.key === 'assign_pm') return <span className="text-[10px] px-1.5 py-0.5 rounded text-teal-700 bg-teal-100">Assigned ✓</span>;
    if (step.isScope || a?.isCall) return <span className="text-[10px] px-1.5 py-0.5 rounded text-teal-700 bg-teal-100">Done ✓</span>;
    return <span className="text-[10px] px-1.5 py-0.5 rounded text-emerald-700 bg-emerald-100">Sent ✓</span>;
  }
  if (step.isLocked) return <span className="text-[10px] px-1.5 py-0.5 rounded text-amber-700 bg-amber-100">Locked</span>;
  // Read-only: no action buttons — status badges above still show.
  if (readOnly) {
    if (step.isScope) return <span className="text-[10px] px-1.5 py-0.5 rounded text-muted-foreground bg-muted">Not sent</span>;
    if (a?.isCall) return <span className="text-[10px] px-1.5 py-0.5 rounded text-muted-foreground bg-muted">Pending</span>;
    if (a?.key === 'assign_pm') return <span className="text-[10px] px-1.5 py-0.5 rounded text-muted-foreground bg-muted">Unassigned</span>;
    return null;
  }
  if (step.isScope) {
    return (
      <button
        onClick={(e) => { e.stopPropagation(); a?.send?.(); }}
        disabled={sending === step.key}
        className="text-[11px] px-2 py-0.5 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 inline-flex items-center gap-1"
      >
        {sending === step.key && <Loader2 className="w-3 h-3 animate-spin" />}
        {overrideActive ? 'Mark All Sent' : 'Send Scope'}
      </button>
    );
  }
  if (a?.isCall) {
    return (
      <button
        onClick={(e) => { e.stopPropagation(); a?.send?.(); }}
        disabled={sending === step.key}
        className="text-[11px] px-2 py-0.5 rounded-md border border-border hover:bg-muted disabled:opacity-50"
      >
        {sending === step.key ? '…' : 'Mark Done'}
      </button>
    );
  }
  if (a?.key === 'assign_pm') {
    return (
      <button
        onClick={(e) => { e.stopPropagation(); a?.send?.(); }}
        className="text-[11px] px-2 py-0.5 rounded-md border border-border hover:bg-muted"
      >
        Assign
      </button>
    );
  }
  return null;
}