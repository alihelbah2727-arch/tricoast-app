import React from 'react';
import { CheckCircle2, Circle, XCircle, AlertCircle } from 'lucide-react';

/**
 * "Ready to schedule?" checklist on a quote.
 *
 * New UI: the same checks as before, shown as an ordered list of steps instead of a grid
 * of coloured chips. Each step says whether it is done and, if not, what to do. The rules
 * are unchanged: a job can be scheduled when the quote is sold, its hand-typed lines are
 * approved, and it has at least one drawing or photo. The two signatures are what make a
 * quote sold, so they are shown as steps on the way there.
 */
function Step({ n, state, title, text }) {
  // state: 'done' | 'todo' | 'blocked'
  const Icon = state === 'done' ? CheckCircle2 : state === 'blocked' ? XCircle : Circle;
  const tone = state === 'done' ? 'text-emerald-600 dark:text-emerald-400' : state === 'blocked' ? 'text-red-600 dark:text-red-400' : 'text-muted-foreground';
  return (
    <li className="flex items-start gap-3 py-2.5" data-state={state}>
      <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${tone}`} />
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-medium ${state === 'done' ? 'text-muted-foreground' : 'text-foreground'}`}>
          <span className="mr-1.5 text-muted-foreground">{n}.</span>{title}
        </p>
        <p className={`text-xs ${state === 'blocked' ? 'text-red-600 dark:text-red-400' : 'text-muted-foreground'}`}>{text}</p>
      </div>
      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${state === 'done' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : state === 'blocked' ? 'bg-red-500/15 text-red-700 dark:text-red-300' : 'bg-muted text-muted-foreground'}`}>
        {state === 'done' ? 'Done' : state === 'blocked' ? 'Needs fixing' : 'To do'}
      </span>
    </li>
  );
}

export default function ApprovalsPanel({ quote, serviceItems, existingAttachments, isAdmin }) {
  const customItems = serviceItems.filter(s => s.is_custom);
  const pendingCustom = customItems.filter(s => s.approval_status === 'Pending');
  const rejectedCustom = customItems.filter(s => s.approval_status === 'Rejected');

  const hasDrawing = existingAttachments.some(a => a.attachment_type === 'Drawing');
  const hasPhoto = existingAttachments.some(a => a.attachment_type === 'Photo');
  const hasRepSig = !!quote.rep_signature;
  const hasCustomerSig = !!quote.customer_signature || !!quote.customer_printed_name || !!quote.signed_contract_url;
  const isSold = ['Sold', 'Sold Paid in Full'].includes(quote.status);
  const docsOk = hasDrawing || hasPhoto;
  const names = (list) => { const t = list.map(s => String(s.line_item_name || '').replace(/\s+/g, ' ').trim().slice(0, 60)).filter(Boolean); return t.length ? `: ${t.slice(0, 3).join('; ')}${t.length > 3 ? '…' : ''}` : ''; };

  const steps = [
    {
      title: 'Hand-typed lines approved',
      state: rejectedCustom.length ? 'blocked' : pendingCustom.length ? 'todo' : 'done',
      text: customItems.length === 0
        ? 'Nothing to approve: every line is from the catalogue.'
        : rejectedCustom.length
          ? `${rejectedCustom.length} line${rejectedCustom.length === 1 ? ' was' : 's were'} rejected and must be changed or removed${names(rejectedCustom)}`
          : pendingCustom.length
            ? `${pendingCustom.length} line${pendingCustom.length === 1 ? ' is' : 's are'} waiting for a manager to approve${names(pendingCustom)}. The quote cannot be sent until then.`
            : `${customItems.length} hand-typed line${customItems.length === 1 ? '' : 's'} on this quote, none waiting for approval.`,
    },
    {
      title: 'A drawing or a photo attached',
      state: docsOk ? 'done' : 'todo',
      text: docsOk
        ? [hasDrawing ? 'Drawing on file' : null, hasPhoto ? 'Photo on file' : null].filter(Boolean).join(' · ') + (hasDrawing && hasPhoto ? '.' : `. ${hasDrawing ? 'No photo yet.' : 'No drawing yet.'}`)
        : 'Upload at least one under Attachments. Commission is not paid without it.',
    },
    {
      title: 'Signed by the consultant',
      state: hasRepSig ? 'done' : 'todo',
      text: hasRepSig ? `Signed${quote.rep_signature_date ? ` ${quote.rep_signature_date}` : ''}.` : 'The consultant signs the contract before it goes to the customer.',
    },
    {
      title: 'Signed by the customer',
      state: hasCustomerSig ? 'done' : 'todo',
      text: hasCustomerSig
        ? (quote.signed_contract_url ? 'A signed contract was uploaded.' : quote.customer_printed_name ? `Signed by ${quote.customer_printed_name}.` : 'Signed.')
        : 'The customer signs through the contract link. Their signature is what marks the quote as sold.',
    },
    {
      title: 'Sold',
      state: isSold ? 'done' : 'todo',
      text: isSold ? `Status: ${quote.status}.` : `Status is ${quote.status === 'Pending' || quote.status === 'New' ? 'draft, not sent' : quote.status}. A job is scheduled only after it is sold.`,
    },
  ];
  const done = steps.filter(s => s.state === 'done').length;
  const ready = isSold && !pendingCustom.length && !rejectedCustom.length && docsOk;
  const blocked = steps.some(s => s.state === 'blocked');

  return (
    <div data-testid="ready-to-schedule">
      <div className={`flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 ${ready ? 'border-emerald-500/40 bg-emerald-500/10' : blocked ? 'border-red-500/40 bg-red-500/10' : 'border-border bg-muted/30'}`}>
        {ready ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" /> : <AlertCircle className={`h-5 w-5 shrink-0 ${blocked ? 'text-red-600 dark:text-red-400' : 'text-muted-foreground'}`} />}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-foreground">
            {ready ? 'Ready to schedule' : isSold ? 'Sold, but not ready to schedule yet' : 'Not ready to schedule: this quote is not sold yet'}
          </p>
          <p className="text-xs text-muted-foreground">{done} of {steps.length} steps done. This list is what the scheduler needs before booking trades.</p>
        </div>
        <div className="h-2 w-40 shrink-0 overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <div className={`h-full ${ready ? 'bg-emerald-500' : 'bg-primary'}`} style={{ width: `${(done / steps.length) * 100}%` }} />
        </div>
      </div>

      <ol className="mt-1 divide-y">
        {steps.map((s, i) => <Step key={s.title} n={i + 1} {...s} />)}
      </ol>

      {isAdmin && quote.commission_override_by_finance && (
        <p className="mt-2 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span><span className="font-semibold">Commission override active.</span> {quote.documentation_notes || 'An admin override was applied.'}</span>
        </p>
      )}
    </div>
  );
}
