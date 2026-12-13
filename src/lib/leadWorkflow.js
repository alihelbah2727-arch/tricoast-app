// Lead workflow milestones and the next best action, derived from the Lead record,
// its activity history and its linked quotes. No separate workflow model exists —
// everything here is computed from data the dialog already loads.
import { format } from 'date-fns';
import { siteVisitDays } from '@/lib/siteVisitLog';

const CONTACT_TYPES = ['phone_call', 'text', 'email'];
const CLOSED_STATUSES = ['Lost', 'No Opportunity'];
const SOLD_STATUSES = ['Sold', 'Sold Paid in Full'];

const time = (v) => {
  if (!v) return 0;
  const d = new Date(v);
  return isNaN(d.getTime()) ? 0 : d.getTime();
};

const fmt = (v) => {
  if (!v) return null;
  try {
    const d = typeof v === 'string' && !v.includes('T') ? new Date(`${v.slice(0, 10)}T12:00:00`) : new Date(v);
    return isNaN(d.getTime()) ? null : format(d, 'MMM d');
  } catch {
    return null;
  }
};

export function deriveLeadWorkflow(lead, activities = [], quotes = []) {
  if (!lead) return null;
  const activityList = Array.isArray(activities) ? activities : [];
  const quoteList = Array.isArray(quotes) ? quotes : [];

  const firstContact = activityList
    .filter(a => CONTACT_TYPES.includes(a.type))
    .sort((a, b) => time(a.created_date) - time(b.created_date))[0];

  const contactedDate = firstContact?.created_date || lead.ai_last_contacted_at || null;
  const contacted = !!contactedDate || lead.status !== 'New';

  const qualifiedDate = lead.pre_qualifying_date || lead.ai_qualified_at || null;
  const qualified = !!qualifiedDate || !!lead.site_visit_date || quoteList.length > 0;

  const siteVisitDate = lead.site_visit_date || quoteList.find(q => q.site_visit_date)?.site_visit_date || null;
  const siteVisit = !!siteVisitDate;

  const firstQuote = [...quoteList].sort((a, b) => time(a.created_date) - time(b.created_date))[0];
  // New UI: the quote step is dated by the newest quote, so the bar reads in order
  const latestQuote = [...quoteList].sort((a, b) => time(b.created_date) - time(a.created_date))[0];
  // and the site visit step says when there has been more than one visit date
  const visitDays = siteVisitDays(lead, activityList, quoteList);
  const hasQuote = quoteList.length > 0;

  const soldQuote = quoteList.find(q => SOLD_STATUSES.includes(q.status));
  const closed = CLOSED_STATUSES.includes(lead.status);
  const sold = SOLD_STATUSES.includes(lead.status) || !!soldQuote;

  const outcomeDate = lead.sold_date || soldQuote?.sold_date || (closed ? lead.updated_date : null);

  const states = {
    contacted,
    qualified,
    site_visit: siteVisit,
    quote: hasQuote,
    outcome: closed || sold,
  };

  const dates = {
    contacted: fmt(contactedDate),
    qualified: fmt(qualifiedDate),
    site_visit: fmt(siteVisitDate),
    quote: fmt(latestQuote?.quote_date || latestQuote?.created_date),
    outcome: fmt(outcomeDate),
  };

  const labels = {
    contacted: 'Contacted',
    qualified: 'Qualified',
    site_visit: visitDays.length > 1 ? `Site Visit · ${visitDays.length}` : 'Site Visit',
    quote: hasQuote ? `Quote · ${quoteList.length}` : 'Quote',
    outcome: sold ? 'Sold' : closed ? 'Closed' : 'Outcome',
  };

  const keys = ['contacted', 'qualified', 'site_visit', 'quote', 'outcome'];
  const firstOpen = keys.find(k => !states[k]);
  // A sold or closed lead is finished, so the Outcome stage is the active one even
  // when an earlier step (e.g. a site visit) was skipped. Otherwise the active stage
  // is the first one still open.
  const currentKey = sold || closed ? 'outcome' : (firstOpen || 'outcome');
  const milestones = keys.map(key => ({
    key,
    label: labels[key],
    dateLabel: dates[key],
    done: states[key],
    current: key === currentKey,
  }));

  const sentQuote = quoteList.find(q => ['Sent', 'Sold', 'Sold Paid in Full'].includes(q.status));

  let next;
  if (sold) {
    next = { label: 'Quote sold', hint: 'Contract and job are moving through scheduling.' };
  } else if (closed) {
    next = {
      label: 'Lead closed',
      hint: lead.closing_reason_category ? `Reason recorded: ${lead.closing_reason_category}` : 'Record the closing reason on this tab.',
    };
  } else if (lead.status === 'On Hold') {
    next = { label: 'Lead on hold', hint: 'Revisit when the customer is ready to continue.' };
  } else if (!contacted) {
    next = { label: 'Make first contact', hint: 'Reach the customer and confirm the project interest.', cta: { label: 'Log a call', kind: 'log' } };
  } else if (!qualified) {
    next = { label: 'Pre-qualify the lead', hint: 'Confirm scope and budget, then record the pre-qualifying date.', cta: { label: 'Book appointment', kind: 'book' } };
  } else if (!siteVisit) {
    next = { label: 'Book the site visit', hint: 'Schedule the visit so the quote can be built.', cta: { label: 'Book appointment', kind: 'book' } };
  } else if (!hasQuote) {
    next = { label: 'Build the quote', hint: 'Create a quote pre-filled with this lead’s details.', cta: { label: 'Create quote', kind: 'quote' } };
  } else if (sentQuote && !sentQuote.customer_signature) {
    next = { label: 'Follow up on the quote', hint: `${sentQuote.quote_number} is with the customer.`, cta: { label: 'View engagement', kind: 'engagement' } };
  } else if (quoteList.some(q => q.status === 'New' || q.status === 'Pending')) {
    // New UI: quotes exist but none has gone to the customer yet.
    const waiting = quoteList.filter(q => q.status === 'New' || q.status === 'Pending').length;
    next = {
      label: waiting === 1 ? 'Finish the quote and send it' : `${waiting} quotes are written but not sent`,
      hint: 'Open a quote below, finish it and send it to the customer.',
      cta: { label: waiting === 1 ? 'See the quote' : 'See the quotes', kind: 'overview' },
    };
  } else {
    next = { label: 'Keep the lead moving', hint: 'Log the latest contact or send the customer an update.', cta: { label: 'Send email', kind: 'email' } };
  }

  return { milestones, next };
}