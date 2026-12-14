import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Mail, ChevronDown, FileText, Package, Calendar, CheckCircle, Clock, ExternalLink, Hammer, GitBranch, MapPin, Plus, Loader2, AlertTriangle } from 'lucide-react';
import { CancelQuoteDialog } from '@/components/quote/CancelQuoteDialog';
import { isAfsQuote } from '@/lib/jobAfsRollup';
import QuoteEmailChain from '@/components/quote/QuoteEmailChain';
import { format } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

const STATUS_COLORS = {
  New: 'bg-blue-50 text-blue-700 border-blue-200',
  Pending: 'bg-purple-50 text-purple-700 border-purple-200',
  Sent: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Sold: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Sold Paid in Full': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Merged: 'bg-slate-50 text-slate-700 border-slate-200',
  Cancelled: 'bg-red-50 text-red-700 border-red-200',
};



// What each status means for the consultant, in plain words.
const STAGE_TEXT = {
  New: 'Being written, not sent',
  Pending: 'Being written, not sent',
  Sent: 'Sent, waiting on the customer',
  Sold: 'Sold',
  'Sold Paid in Full': 'Sold and paid in full',
  Merged: 'Merged into another quote',
  Cancelled: 'Cancelled',
};

// One steady colour per kind of job, picked from its name (same rule as the Gantt chart).
const JOB_TYPE_HUES = [199, 265, 152, 28, 330, 48, 176, 292];
function jobTypeStyle(type) {
  let h = 0;
  for (const ch of String(type)) h = (h * 31 + ch.charCodeAt(0)) % 997;
  return { '--h': JOB_TYPE_HUES[h % JOB_TYPE_HUES.length] };
}
const oneLine = (text, max = 150) => {
  const t = String(text || '').replace(/[\s\u2022-]+/g, ' ').trim();
  return t.length > max ? t.slice(0, max).replace(/\s+\S*$/, '') + '…' : t;
};

// The status as the consultant should read it. "Pending" on a quote means it is still being
// written, which is not what "Pending" means on a lead, so it is shown as "Draft" here.
const STATUS_LABEL = { New: 'Draft · not sent', Pending: 'Draft · not sent' }; // New and Pending are both unsent drafts; they differ only in how the quote was started
const NOT_SENT_TAG = 'border-amber-400/70 bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/50';
const realNote = (t) => { const v = String(t || '').trim(); return v && v !== '(note removed)' ? v : ''; };
const isSold = (q) => q.status === 'Sold' || q.status === 'Sold Paid in Full';
// A change or add-on raised against a job that is already sold: it is not a competing quote.
const isChange = (q) => Boolean(q.parent_quote_id) || isAfsQuote(q);
const money = (n) => '$' + Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const daysSince = (d) => { const t = new Date(d).getTime(); return Number.isNaN(t) ? null : Math.max(0, Math.floor((Date.now() - t) / 86400000)); };

// Words a line should mention for each kind of job. Used only to hint that a quote's type may
// have been left as the lead's type although the work is something else.
const TYPE_WORDS = {
  '3PC Bathroom': /bath|shower|tub|vanity|toilet/i,
  '4 Piece Bathroom': /bath|shower|tub|vanity|toilet/i,
  'Powder Room': /powder|bath|vanity|toilet/i,
  'Basement Bath New Build': /bath|basement|shower|toilet/i,
  'Full Kitchen Renovation': /kitchen|cabinet|counter/i,
  'Tub to Shower Conversion': /tub|shower/i,
  'Tile Install': /tile/i,
};

function QuoteRow({ quote, materialOrders, onOpenQuote, lines, label, notChosen, canCancel, onCancel, emails = [] }) {
  const [showEmails, setShowEmails] = useState(false);
  // Emails sent and received about this quote (the old "Email Thread" tab, now on the card)
  const mine_emails = emails.filter(e => e.quote_id === quote.id);
  const lastEmail = mine_emails[0];
  const quoteOrder = materialOrders.find(o => o.quote_id === quote.id);
  // What the quote covers, from its own lines: the largest line says most about the job.
  const mine = (lines || []).filter(l => l.quote_id === quote.id);
  const biggest = [...mine].sort((x, y) => (y.total_price || 0) - (x.total_price || 0))[0];
  const coversText = biggest ? (biggest.line_item_name || biggest.description || biggest.scope_description) : '';
  const covers = oneLine(coversText, 520); // up to three lines on the card
  // Hint only when the main line was typed by hand and its opening words do not fit the type.
  const words = TYPE_WORDS[quote.renovation_type];
  const typeDoubt = Boolean(words && biggest && biggest.is_custom && !words.test(String(coversText || '').slice(0, 220)));

  // The site visit, read as a calendar day (not shifted by the time zone), with how long ago or how soon.
  const visit = (() => {
    if (!quote.site_visit_date) return null;
    const d = new Date(`${String(quote.site_visit_date).slice(0, 10)}T12:00:00`);
    if (Number.isNaN(d.getTime())) return null;
    const today = new Date(); today.setHours(12, 0, 0, 0);
    const days = Math.round((d.getTime() - today.getTime()) / 86400000);
    const when = days === 0 ? 'today' : days === 1 ? 'tomorrow' : days === -1 ? 'yesterday' : days > 0 ? `in ${days} days` : `${-days} days ago`;
    return { date: format(d, 'EEE, MMM d, yyyy'), when, upcoming: days >= 0 };
  })();

  // What happens next with this quote, in plain words.
  let next;
  if (notChosen) next = { tone: 'text-muted-foreground', text: 'Not chosen: another quote on this lead was sold' };
  else if (isSold(quote)) next = { tone: 'text-emerald-600 dark:text-emerald-400', text: quote.status === 'Sold Paid in Full' ? 'Sold and paid in full' : `Sold${quote.sold_date ? ' ' + format(new Date(quote.sold_date), 'MMM d, yyyy') : ''}` };
  else if (quote.status === 'Sent') {
    const d = quote.last_sent_at ? daysSince(quote.last_sent_at) : null;
    next = { tone: d !== null && d >= 5 ? 'text-amber-600 dark:text-amber-400' : 'text-foreground/80', text: `Next: follow up with the customer${d === null ? '' : d === 0 ? ' · sent today' : ` · sent ${d} day${d === 1 ? '' : 's'} ago`}` };
  } else if (quote.status === 'Cancelled' || quote.status === 'Merged') next = { tone: 'text-muted-foreground', text: STAGE_TEXT[quote.status] };
  else if (isChange(quote)) next = { tone: 'text-foreground/80', text: 'A change to a sold job, still being written' };
  else next = { tone: 'text-foreground/80', text: mine.length ? 'Next: finish it and send it to the customer' : 'Next: add the work and prices, then send it' };

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 p-4 bg-muted/30 rounded-lg hover:bg-muted/50 cursor-pointer transition-colors border ${notChosen ? 'opacity-70' : ''}`}
      onClick={() => onOpenQuote(quote)}
      data-testid="lead-quote-row"
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 mb-1">
          {label && <span className="rounded bg-foreground/10 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-foreground">{label}</span>}
          <span className="text-sm font-mono font-medium text-primary">
            {isSold(quote) ? 'Job' : 'Quote'} {quote.quote_number}
          </span>
          {quote.renovation_type ? (
            <span className="job-type inline-flex max-w-full items-center truncate rounded px-1.5 py-0.5 text-[11px] font-bold" style={jobTypeStyle(quote.renovation_type)} title={`Kind of job on this quote: ${quote.renovation_type}`}>{quote.renovation_type}</span>
          ) : (
            <span className="rounded border border-dashed border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">Type not set</span>
          )}
          {typeDoubt && (
            <span
              className="inline-flex items-center gap-1 rounded border border-amber-400/60 bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
              title={`The main line of this quote does not mention ${quote.renovation_type.toLowerCase()} work. The type may have been copied from the lead. Open the quote to correct it, because reports group revenue by type.`}
              data-testid="quote-type-check"
            >
              <AlertTriangle className="h-3 w-3" /> Check type
            </span>
          )}
          {quote.sold_review_status === 'needs_review' && (
            <span className="inline-flex items-center gap-1 rounded border border-amber-400/60 bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300" title="The customer did not sign online. A contract signed on paper was uploaded, and an admin or sales manager has to review the sale." data-testid="quote-sold-review">
              <AlertTriangle className="h-3 w-3" /> Sold by upload · needs review
            </span>
          )}
          {quote.sold_review_status === 'rejected' && (
            <span className="inline-flex items-center gap-1 rounded border border-red-400/60 bg-red-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-red-700 dark:text-red-300" title={quote.sold_review_note || 'The uploaded contract was reviewed and flagged as not valid.'} data-testid="quote-sold-review">
              <AlertTriangle className="h-3 w-3" /> Sale flagged as not valid
            </span>
          )}
          <Badge variant="outline" data-testid="quote-status" className={`text-xs ${(quote.status === 'New' || quote.status === 'Pending') ? NOT_SENT_TAG : (STATUS_COLORS[quote.status] || 'bg-slate-50 text-slate-700')}`}>
            {STATUS_LABEL[quote.status] || quote.status}
          </Badge>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className={`font-medium ${next.tone}`} data-testid="quote-next">{next.text}</span>
          {/* New UI: the one-click "Cancel this quote" that was here is removed. The app's cancel function
              also sets the whole lead to "No Opportunity", which is wrong when another quote on the lead is sold.
              See docs/new-ui/backend-changes.md, B10. */}
          {quote.customer_signature_date && isSold(quote) && (
            <span className="flex items-center gap-1"><CheckCircle className="w-3 h-3 text-emerald-600" /> Signed {format(new Date(quote.customer_signature_date), 'MMM d, yyyy')}</span>
          )}
          {quoteOrder && (
            <span className="flex items-center gap-1">
              <Package className="w-3 h-3" />
              Materials: {quoteOrder.status || 'Draft'}
            </span>
          )}
        </div>
        {covers && (
          <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-muted-foreground" data-testid="quote-covers">
            <span className="font-medium text-foreground/80">Covers:</span> {covers}
            {mine.length > 1 && <span className="text-muted-foreground/70"> · {mine.length} lines in all</span>}
          </p>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2 self-start text-xs text-muted-foreground">
        {visit ? (
          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-foreground ${visit.upcoming ? 'border-primary/60 bg-primary/10' : 'border-border'}`}
            title="The day the consultant visits the home for this quote"
            data-testid="quote-site-visit"
          >
            <Calendar className="h-3.5 w-3.5 text-primary" />
            <span className="text-muted-foreground">Site visit</span>
            <span className="font-semibold">{visit.date}</span>
            <span className="text-muted-foreground">· {visit.when}</span>
          </span>
        ) : (
          !isSold(quote) && <span className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-border px-2 py-0.5"><Calendar className="h-3.5 w-3.5" /> No site visit date</span>
        )}
        <div className="flex items-center gap-3">
          <p className="text-base font-semibold text-foreground">{money(quote.total)}</p>
          <ExternalLink className="w-3.5 h-3.5 text-muted-foreground" />
        </div>
      </div>
      {(realNote(quote.notes) || realNote(quote.after_sold_notes)) && (
        <div className="mt-1 w-full space-y-1 border-t border-border/50 pt-2">
          {realNote(quote.notes) && (
            <p className="text-xs text-muted-foreground line-clamp-2"><span className="font-medium text-foreground">Notes:</span> {quote.notes}</p>
          )}
          {realNote(quote.after_sold_notes) && (
            <p className="text-xs text-muted-foreground line-clamp-2"><span className="font-medium text-foreground">After Sold:</span> {quote.after_sold_notes}</p>
          )}
        </div>
      )}
      <div className="w-full border-t border-border/50 pt-2" onClick={(e) => e.stopPropagation()} data-testid="quote-emails">
        <button
          type="button"
          onClick={() => setShowEmails(v => !v)}
          aria-expanded={showEmails}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <Mail className="h-3.5 w-3.5" />
          {mine_emails.length
            ? <span><span className="font-semibold text-foreground">{mine_emails.length} email{mine_emails.length === 1 ? '' : 's'}</span>{lastEmail ? ` · last: ${lastEmail.direction === 'inbound' || lastEmail.type === 'inbound' ? 'from the customer' : 'sent'} ${format(new Date(lastEmail.sent_at || lastEmail.created_date), 'MMM d')}${lastEmail.subject ? `, "${String(lastEmail.subject).slice(0, 60)}"` : ''}` : ''}</span>
            : 'No emails on this quote yet'}
          {mine_emails.length > 0 && <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showEmails ? 'rotate-180' : ''}`} />}
        </button>
        {showEmails && mine_emails.length > 0 && (
          <div className="mt-2 cursor-default">
            <QuoteEmailChain quoteId={quote.id} quoteNumber={quote.quote_number} />
          </div>
        )}
      </div>
    </div>
  );
}

export default function LeadProjectSummary({ emailLogs = [], currentUser, lead, linkedCustomer, customerQuotes = [], childLeads = [], isParentLead = false, onClose, onOpenQuote }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [creatingQuote, setCreatingQuote] = useState(false);
  const [cancelling, setCancelling] = useState(null); // the quote in the cancel pop-up
  // How this lead's quotes relate: alternatives the customer picks from, or stages that all go ahead.
  const relation = ''; // the Options / Phases switch was removed; quotes are shown as a plain list
  // Quotes open in the compact inline panel; fall back to the full editor if
  // no handler is supplied.
  const openQuote = onOpenQuote || ((quote) => navigate(`/quote/${quote.id}`));

  const handleAddQuote = async () => {
    setCreatingQuote(true);
    try {
      const res = await base44.functions.invoke('createQuoteFromLead', { lead_id: lead.id, force: true });
      const quoteId = res?.data?.quote_id || res?.data?.quoteId;
      if (quoteId) {
        queryClient.invalidateQueries({ queryKey: ['customerQuotes'] });
        toast.success('New quote created!');
        if (onClose) onClose();
        navigate(`/quote/${quoteId}`);
      } else {
        toast.error('Failed to create quote.');
      }
    } catch (err) {
      const backendErr = err?.response?.data?.error || err?.data?.error || err?.message;
      const isRateLimit = /rate limit|limit exceeded|traffic volume|429/i.test(String(backendErr));
      toast.error(isRateLimit
        ? 'The system is busy right now — please wait a few seconds and try again.'
        : 'Error creating quote: ' + backendErr);
    } finally {
      setCreatingQuote(false);
    }
  };

  const { data: materialOrders = [] } = useQuery({
    queryKey: ['leadMaterialOrders', customerQuotes.map(q => q.id).join(',')],
    queryFn: async () => {
      if (!customerQuotes || customerQuotes.length === 0) return [];
      // One read for every quote's material orders instead of one read per quote.
      return base44.entities.MaterialOrder.filter({ quote_id: { $in: customerQuotes.map(q => q.id) } });
    },
    enabled: customerQuotes && customerQuotes.length > 0,
  });

  // The quotes' own service lines, read once, so each row can say what it covers.
  const { data: quoteLines = [] } = useQuery({
    queryKey: ['leadQuoteLines', customerQuotes.map(q => q.id).join(',')],
    queryFn: () => base44.entities.ServiceLineItem.filter({ quote_id: { $in: customerQuotes.map(q => q.id) } }, '-total_price', 500),
    enabled: customerQuotes && customerQuotes.length > 0,
    staleTime: 60000,
  });

  const allQuotes = customerQuotes || [];
  const activeQuotes = allQuotes.filter(q => !['Cancelled', 'Merged'].includes(q.status));
  // New UI: one plain line instead of four number cards, and a name that says what the list is.
  const soldQuotes = allQuotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full');
  const heading = soldQuotes.length === 0 ? 'Quotes for this customer'
    : soldQuotes.length === activeQuotes.length ? 'Jobs for this customer' : 'Jobs and quotes for this customer';
  // Numbered in the order they were written: Option 1, Option 2 … or Phase 1, Phase 2 …
  const ordered = [...activeQuotes].sort((x, y) => String(x.created_date || '').localeCompare(String(y.created_date || '')));
  const labelOf = (q) => (relation && activeQuotes.length > 1 ? `${relation === 'phases' ? 'Phase' : 'Option'} ${ordered.findIndex(o => o.id === q.id) + 1}` : '');
  // Once one is sold, the open ones were not chosen, unless they are phases of the same project.
  const notChosen = (q) => soldQuotes.length > 0 && relation !== 'phases' && !isSold(q) && !isChange(q);
  const rowProps = (q) => ({ emails: emailLogs, label: labelOf(q), notChosen: notChosen(q) });

  const loadingQuotes = false;
  const loadingCustomerQuotes = false;

  if (loadingQuotes || loadingCustomerQuotes) {
    return (
      <div className="flex justify-center py-12">
        <Clock className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (allQuotes.length === 0) {
    return (
      <div className="text-center py-6 sm:py-12 text-muted-foreground">
        <FileText className="w-9 h-9 sm:w-12 sm:h-12 mx-auto mb-2 sm:mb-3 opacity-30" />
        <p className="text-sm">No quotes or projects associated with this lead yet.</p>
        <p className="text-xs mt-1 mb-3 sm:mb-4">Create a quote whenever you're ready — it will be filled in with this lead's details.</p>
        <Button onClick={handleAddQuote} disabled={creatingQuote} className="gap-2 h-11 sm:h-9">
          {creatingQuote ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          {creatingQuote ? 'Creating...' : 'Create Quote'}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Active Projects — grouped by lead if parent */}
      <div>
        <div className="mb-3 mt-4 flex items-center justify-between">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Hammer className="w-4 h-4 text-primary" /> {heading}
            {isParentLead && (
              <span className="flex items-center gap-1 text-xs font-normal text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                <GitBranch className="w-3 h-3" /> Parent Lead — {childLeads.length} related project{childLeads.length !== 1 ? 's' : ''}
              </span>
            )}
          </h3>
          <Button size="sm" variant="outline" onClick={handleAddQuote} disabled={creatingQuote} className="gap-1.5 h-7 text-xs">
            {creatingQuote ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            Add Quote
          </Button>
        </div>

        {isParentLead ? (
          <div className="space-y-4">
            {/* This lead's own quotes */}
            {(() => {
              const ownQuotes = activeQuotes.filter(q => q.lead_id === lead.id || (!childLeads.some(cl => cl.id === q.lead_id)));
              return ownQuotes.length > 0 ? (
                <div>
                  <p className="text-xs font-semibold text-muted-foreground mb-2 flex items-center gap-1">
                    <MapPin className="w-3 h-3" /> {lead.address || 'This Project'}
                    <span className="font-normal text-muted-foreground/60">(main lead)</span>
                  </p>
                  <div className="space-y-2">
                    {ownQuotes.map(quote => <QuoteRow key={quote.id} quote={quote} materialOrders={materialOrders} onOpenQuote={openQuote} lines={quoteLines} {...rowProps(quote)} />)}
                  </div>
                </div>
              ) : null;
            })()}

            {/* Child leads' quotes */}
            {childLeads.map(childLead => {
              const childQuotes = activeQuotes.filter(q => q.lead_id === childLead.id);
              if (!childQuotes.length) return null;
              return (
                <div key={childLead.id}>
                  <p className="text-xs font-semibold text-muted-foreground mb-2 flex items-center gap-1">
                    <GitBranch className="w-3 h-3 text-primary/60" />
                    <MapPin className="w-3 h-3" /> {childLead.address || childLead.customer_name}
                    {childLead.renovation_type && <span className="font-normal text-muted-foreground/60">· {childLead.renovation_type}</span>}
                  </p>
                  <div className="space-y-2 pl-3 border-l-2 border-primary/20">
                    {childQuotes.map(quote => <QuoteRow key={quote.id} quote={quote} materialOrders={materialOrders} onOpenQuote={openQuote} lines={quoteLines} {...rowProps(quote)} />)}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-2">
            {activeQuotes.map(quote => <QuoteRow key={quote.id} quote={quote} materialOrders={materialOrders} onOpenQuote={openQuote} lines={quoteLines} {...rowProps(quote)} />)}
          </div>
        )}
      </div>

      {/* Material Orders Status */}
      {materialOrders.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
            <Package className="w-4 h-4 text-primary" /> Material Orders
          </h3>
          <div className="space-y-2">
            {materialOrders.map(order => (
              <div
                key={order.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3 bg-muted/30 rounded-lg border"
                onClick={() => navigate(`/material-order/${order.id}`)}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-sm font-medium">{order.order_number || 'Draft Order'}</span>
                    <Badge className="text-xs bg-slate-50 text-slate-700">
                      {order.status || 'Draft'}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>Quote: {allQuotes.find(q => q.id === order.quote_id)?.quote_number || order.quote_id}</span>
                    {order.created_date && (
                      <span>Created: {format(new Date(order.created_date), 'MMM d, yyyy')}</span>
                    )}
                  </div>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-muted-foreground" />
              </div>
            ))}
          </div>
        </div>
      )}
      <CancelQuoteDialog
        open={Boolean(cancelling)}
        onOpenChange={(o) => { if (!o) setCancelling(null); }}
        quoteId={cancelling?.id}
        quoteNumber={cancelling?.quote_number}
        onCancellationComplete={() => { setCancelling(null); queryClient.invalidateQueries({ queryKey: ['customerQuotes'] }); }}
      />
    </div>
  );
}