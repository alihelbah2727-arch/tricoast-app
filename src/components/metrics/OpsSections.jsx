// New UI: the Metrics page sections for what needs attention: late leads, jobs (start dates,
// delays, finishes), quotes, payments and commission. Figures and rules: lib/opsMetrics.js.
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatCurrency } from '@/lib/quoteUtils';
import { formatPersonName } from '@/lib/displayName';
import { LATE_LEAD_DAYS, QUOTE_WAITING_DAYS } from '@/lib/opsMetrics';

const LABEL = 'text-[11px] font-semibold uppercase tracking-wide text-[#5b6577]';
const PANEL = 'rounded-md border border-[#e7dfd1] bg-[#fbf9f4] p-4';

// `count`: a number shown right beside the title (red when above zero)
function Section({ id, title, note, count, children }) {
  return (
    <section id={id} className="scroll-mt-28">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-3">
        <h2 className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-wide text-[#17243a]"><span className="block h-3 w-1 rounded bg-[#d95c2b]" />{title}
          {count !== undefined && <span className={`rounded-full px-2 py-0.5 text-[13px] tabular-nums ${count > 0 ? 'bg-red-600 text-white' : 'bg-[#e7dfd1] text-[#17243a]'}`}>{count}</span>}
        </h2>
        {note && <p className="text-[12px] text-[#5b6577]">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function Figure({ label, value, sub, tone }) {
  const colour = tone === 'bad' ? 'text-red-700' : tone === 'warn' ? 'text-amber-700' : tone === 'ok' ? 'text-emerald-700' : 'text-[#17243a]';
  return (
    <div className="rounded-md border border-[#e7dfd1] bg-[#fbf9f4] px-4 py-3">
      <p className={LABEL}>{label}</p>
      <p className={`text-[22px] font-bold leading-tight tabular-nums ${colour}`}>{value}</p>
      {sub && <p className="text-[12px] text-[#5b6577]">{sub}</p>}
    </div>
  );
}

/** A plain table that shows the first rows and a "show all" link. */
function List({ rows, cols, empty, first = 8 }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return <p className="text-[13px] text-[#5b6577]">{empty}</p>;
  const shown = all ? rows : rows.slice(0, first);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[12.5px]">
        <thead><tr className="text-left text-[#5b6577]">{cols.map((c) => <th key={c.label} className={`py-1 pr-3 font-semibold ${c.right ? 'text-right' : ''}`}>{c.label}</th>)}</tr></thead>
        <tbody>
          {shown.map((r, i) => (
            <tr key={(r.id || '') + i} className="border-t border-[#e7dfd1] text-[#17243a]">
              {cols.map((c) => <td key={c.label} className={`py-1 pr-3 ${c.right ? 'text-right tabular-nums' : ''}`}>{c.render(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > first && <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 text-[12.5px] font-semibold text-[#b8481d] hover:underline">{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}
    </div>
  );
}

const job = { label: 'Job', render: (r) => <Link to={`/quote/${r.id}`} className="font-semibold hover:underline">{r.number || 'Open job'}</Link> };
const customer = { label: 'Customer', render: (r) => r.name || '—' };
const rep = { label: 'Consultant', render: (r) => (r.rep ? formatPersonName(r.rep) : '—') };
const days = (label, word) => ({ label, right: true, render: (r) => `${Math.abs(r.days)} ${word}` });

// `only`: show just that section (late-leads, jobs, finishes, quotes, payments, commission)
export default function OpsSections({ metrics, only }) {
  const m = metrics;
  if (!m?.any) return null;
  const show = (id) => !only || only === id;
  return (
    <>
      {m.leads && show('late-leads') && (
        <Section id="late-leads" title="Late leads" count={m.leads.count} note={`Still "New" more than ${LATE_LEAD_DAYS} days after coming in, with no activity logged on them.`}>
          {/* highlighted: these are the leads someone has to pick up */}
          <div className={`rounded-md border p-4 ${m.leads.count ? 'border-red-500/60 bg-red-500/10' : 'border-[#e7dfd1] bg-[#fbf9f4]'}`}>
            <List rows={m.leads.rows} empty="No late leads." cols={[
              { label: 'Lead', render: (r) => <Link to={`/leads?leadId=${r.id}`} className="font-semibold hover:underline">{r.number || 'Open lead'}</Link> },
              customer, { label: 'Type', render: (r) => r.type || '—' }, { label: 'Assigned to', render: (r) => (r.rep ? formatPersonName(r.rep) : 'nobody') },
              { label: 'Came in', render: (r) => r.since },
              { label: 'Waiting', right: true, render: (r) => <b className="text-red-700">{r.days} days</b> },
            ]} />
          </div>
        </Section>
      )}

      {m.jobs && show('jobs') && (
        <Section id="jobs" title="Jobs: start dates and delays" note="Sold jobs. Past start = start date before today and no task In progress or Completed. Delayed = a task marked Delayed, or not completed after its planned end.">
          <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Figure label="Past start date" value={m.jobs.pastStart.length} tone={m.jobs.pastStart.length ? 'bad' : 'ok'} sub={`of ${m.jobs.scheduledJobs} jobs with a start date`} />
            <Figure label="Delayed jobs" value={m.jobs.delayed.length} tone={m.jobs.delayed.length ? 'bad' : 'ok'} sub="a task delayed or overrunning" />
            <Figure label="Reschedules · 30 days" value={m.jobs.reschedules} sub={`${m.jobs.daysMoved} days moved in total`} />
            <Figure label="Open job issues" value={m.jobs.openIssues} tone={m.jobs.highIssues ? 'warn' : undefined} sub={`${m.jobs.highIssues} high priority`} />
          </div>
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <div className={PANEL}><p className={`${LABEL} mb-2`}>Past their start date</p>
              <List rows={m.jobs.pastStart} empty="No job is past its start date." cols={[job, customer, { label: 'Start date', render: (r) => r.start }, days('Overdue', 'days')]} />
            </div>
            <div className={PANEL}><p className={`${LABEL} mb-2`}>Delayed</p>
              <List rows={m.jobs.delayed} empty="No delayed jobs." cols={[job, customer, { label: 'Tasks', render: (r) => r.tasks }, { label: 'Why', render: (r) => r.why }, days('Behind', 'days')]} />
            </div>
          </div>
        </Section>
      )}

      {m.jobs && show('finishes') && (
        <Section id="finishes" title="Early and late finishes" note="Jobs with every task Completed: the last planned end date against the day the last task was marked Completed. The app keeps no finished-on date, so that day is approximate.">
          <div className="mb-3 grid grid-cols-3 gap-3 lg:grid-cols-4">
            <Figure label="Finished early" value={m.jobs.early} tone={m.jobs.early ? 'ok' : undefined} />
            <Figure label="On time" value={m.jobs.onTime} />
            <Figure label="Finished late" value={m.jobs.late} tone={m.jobs.late ? 'warn' : undefined} />
          </div>
          <div className={PANEL}>
            <List rows={m.jobs.finishes} empty="No finished jobs yet." cols={[job, customer, { label: 'Planned end', render: (r) => r.planned }, { label: 'Marked completed', render: (r) => r.done },
              { label: 'Result', right: true, render: (r) => (r.days === 0 ? 'on time' : `${Math.abs(r.days)} days ${r.days > 0 ? 'late' : 'early'}`) }]} />
          </div>
        </Section>
      )}

      {m.quotes && show('quotes') && (
        <Section id="quotes" title="Quotes" note={`Open quotes (New, Pending, Sent). "No answer" = sent to the customer more than ${QUOTE_WAITING_DAYS} days ago and still not sold.`}>
          <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Figure label="Open quotes" value={m.quotes.open} sub={formatCurrency(m.quotes.openValue)} />
            {m.quotes.statuses.map((s) => <Figure key={s.name} label={s.name} value={s.count} sub={formatCurrency(s.value)} />)}
            <Figure label="Waiting for approval" value={m.quotes.needApproval} tone={m.quotes.needApproval ? 'warn' : undefined} />
          </div>
          <div className={PANEL}><p className={`${LABEL} mb-2`}>Sent, no answer for more than {QUOTE_WAITING_DAYS} days · {formatCurrency(m.quotes.waitingValue)}</p>
            <List rows={m.quotes.waiting} empty="No quote has waited that long." cols={[job, customer, rep, { label: 'Sent', render: (r) => r.sent }, { label: 'Amount', right: true, render: (r) => formatCurrency(r.total) }, days('Waiting', 'days')]} />
          </div>
        </Section>
      )}

      {m.money && show('payments') && (
        <Section id="payments" title="Payments made" note="The three payments of every sold job. Verified = checked by finance. To verify = a received date is entered but it is not verified yet.">
          <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Figure label="Verified" value={formatCurrency(m.money.pay.verified)} tone="ok" sub={`${m.money.pay.verifiedCount} payments`} />
            <Figure label="Received, to verify" value={formatCurrency(m.money.pay.toVerify)} tone={m.money.pay.toVerifyCount ? 'warn' : undefined} sub={`${m.money.pay.toVerifyCount} payments`} />
            <Figure label="Not received yet" value={formatCurrency(m.money.pay.notReceived)} sub="on the payment schedules" />
            <Figure label="Declined" value={m.money.pay.declined} tone={m.money.pay.declined ? 'bad' : undefined} sub="payments to reprocess" />
          </div>
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <div className={PANEL}><p className={`${LABEL} mb-2`}>By payment</p>
              <List rows={m.money.pay.byStage} empty="" cols={[{ label: 'Payment', render: (r) => `Payment ${r.n}` }, { label: 'Verified', right: true, render: (r) => formatCurrency(r.verified) }, { label: 'To verify', right: true, render: (r) => formatCurrency(r.toVerify) }, { label: 'Not received', right: true, render: (r) => formatCurrency(r.notReceived) }]} />
            </div>
            <div className={PANEL}><p className={`${LABEL} mb-2`}>Received, waiting to be verified</p>
              <List rows={m.money.pay.toVerifyRows} empty="Nothing is waiting to be verified." cols={[job, customer, { label: 'Payment', render: (r) => r.stage }, { label: 'Received', render: (r) => r.received }, { label: 'Amount', right: true, render: (r) => formatCurrency(r.amount) }]} />
            </div>
          </div>
        </Section>
      )}

      {m.money && show('commission') && (
        <Section id="commission" title="Commission" note="Commission on sold jobs against what has been paid to the consultant on the three payments.">
          <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Figure label="Commission on sold jobs" value={formatCurrency(m.money.com.total)} />
            <Figure label="Paid" value={formatCurrency(m.money.com.paid)} tone="ok" />
            <Figure label="Still owing" value={formatCurrency(m.money.com.unpaid)} tone={m.money.com.jobsUnpaid ? 'warn' : undefined} sub={`${m.money.com.jobsUnpaid} jobs`} />
            <Figure label="Billed, not paid" value={m.money.com.billedNotPaidCount} tone={m.money.com.billedNotPaidCount ? 'warn' : undefined} sub="invoices from consultants" />
          </div>
          <div className={PANEL}><p className={`${LABEL} mb-2`}>Jobs with commission still owing</p>
            <List rows={m.money.com.rows} empty="No commission is owing." cols={[job, customer, rep, { label: 'Commission', right: true, render: (r) => formatCurrency(r.commission) }, { label: 'Paid', right: true, render: (r) => formatCurrency(r.paid) }, { label: 'Owing', right: true, render: (r) => formatCurrency(r.owing) }]} />
          </div>
        </Section>
      )}
    </>
  );
}
