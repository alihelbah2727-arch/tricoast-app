import React from 'react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { FileText, Eye, Package, User, MapPin, Mail, Phone, Calendar, DollarSign, ClipboardList, ExternalLink } from 'lucide-react';
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetFooter,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { formatCurrency, getAddOnType } from '@/lib/quoteUtils';

const STATUS_COLORS = {
  'New':              'bg-blue-50 text-blue-700 border-blue-200',
  'Pending':          'bg-amber-50 text-amber-700 border-amber-200',
  'Sent':             'bg-purple-50 text-purple-700 border-purple-200',
  'Sold':             'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Sold Paid in Full':'bg-emerald-100 text-emerald-800 border-emerald-300',
  'Merged':           'bg-slate-100 text-slate-600 border-slate-200',
  'Cancelled':        'bg-red-50 text-red-600 border-red-200',
};

function Field({ label, value }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">{label}</div>
      <div className="text-sm text-foreground break-words">{value || '—'}</div>
    </div>
  );
}

function MoneyRow({ label, value, strong }) {
  return (
    <div className="flex items-center justify-between py-1.5 border-b last:border-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className={`text-sm ${strong ? 'font-bold text-foreground' : 'text-foreground'}`}>{formatCurrency(value || 0)}</span>
    </div>
  );
}

/**
 * Inline quote inspector — opens as a right-side slide-over so a sales rep can
 * review a quote's details without leaving the Sales Dashboard. The full
 * Quote Builder is still one tap away via "Open in builder".
 */
export default function QuoteInlinePanel({ quote, open, onOpenChange }) {
  const navigate = useNavigate();
  if (!quote) return null;

  const isAfs = getAddOnType(quote) === 'afs';
  const builderUrl = `/quote/${quote.id}${isAfs ? '?afs=1' : ''}`;

  const statusCls = STATUS_COLORS[quote.status] || 'bg-muted text-foreground border-input';
  const fmtDate = (d) => {
    if (!d) return null;
    try { return format(new Date(d.length === 10 ? d + 'T12:00:00' : d), 'MMM d, yyyy'); } catch { return d; }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-xl flex flex-col p-0">
        <SheetHeader className="px-6 pt-6 pb-3 border-b">
          <div className="flex items-center gap-2 flex-wrap">
            <SheetTitle className="text-base font-mono">{quote.quote_number}</SheetTitle>
            <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${statusCls}`}>{quote.status}</span>
            {quote.pinned && <span className="text-xs text-amber-600 font-semibold">★ Pinned</span>}
          </div>
          <SheetDescription className="sr-only">Quote details for {quote.customer_name}</SheetDescription>
          {quote.quote_label && (
            <div className="text-xs font-medium text-primary bg-primary/10 px-2 py-0.5 rounded-full inline-block w-fit">{quote.quote_label}</div>
          )}
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Customer */}
          <section>
            <h3 className="text-xs uppercase tracking-wide text-muted-foreground font-semibold mb-2 flex items-center gap-1.5"><User className="w-3.5 h-3.5" /> Customer</h3>
            <div className="grid grid-cols-1 gap-2.5">
              <Field label="Name" value={quote.customer_name} />
              {quote.customer_address && <div className="flex items-start gap-2"><MapPin className="w-3.5 h-3.5 text-muted-foreground mt-0.5 shrink-0" /><Field label="Address" value={quote.customer_address} /></div>}
              {quote.customer_email && <div className="flex items-start gap-2"><Mail className="w-3.5 h-3.5 text-muted-foreground mt-0.5 shrink-0" /><Field label="Email" value={quote.customer_email} /></div>}
              {quote.customer_phone && <div className="flex items-start gap-2"><Phone className="w-3.5 h-3.5 text-muted-foreground mt-0.5 shrink-0" /><Field label="Phone" value={quote.customer_phone} /></div>}
            </div>
          </section>

          {/* Project */}
          <section>
            <h3 className="text-xs uppercase tracking-wide text-muted-foreground font-semibold mb-2 flex items-center gap-1.5"><ClipboardList className="w-3.5 h-3.5" /> Project</h3>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Renovation type" value={quote.renovation_type} />
              <Field label="Project type" value={quote.project_type} />
              <Field label="Sales rep" value={quote.sales_rep_name} />
              <Field label="Region" value={quote.region} />
              <Field label="Store" value={quote.store_number ? `${quote.store_number}${quote.store_name ? ` — ${quote.store_name}` : ''}` : null} />
              <Field label="Lead #" value={quote.lead_id} />
              <Field label="Quote date" value={fmtDate(quote.quote_date)} />
              <Field label="Site visit" value={fmtDate(quote.site_visit_date)} />
            </div>
          </section>

          {/* Money */}
          <section>
            <h3 className="text-xs uppercase tracking-wide text-muted-foreground font-semibold mb-2 flex items-center gap-1.5"><DollarSign className="w-3.5 h-3.5" /> Totals</h3>
            <div className="bg-muted/30 rounded-lg px-3">
              <MoneyRow label="Service" value={quote.service_total} />
              <MoneyRow label="Materials" value={quote.material_total} />
              <MoneyRow label="Management fee" value={quote.management_fee} />
              <MoneyRow label="Subtotal" value={quote.subtotal} />
              <MoneyRow label="Tax" value={(quote.total || 0) - (quote.subtotal || 0) - (quote.management_fee || 0) - (quote.service_total || 0) - (quote.material_total || 0) > 0 ? (quote.total - quote.subtotal) : 0} />
              <MoneyRow label="Total" value={quote.total} strong />
              {quote.monthly_loan_estimate > 0 && <MoneyRow label="Monthly loan est." value={quote.monthly_loan_estimate} />}
              {(quote.status === 'Sold' || quote.status === 'Sold Paid in Full') && quote.commission_amount > 0 && (
                <MoneyRow label="Commission" value={quote.commission_amount} />
              )}
            </div>
          </section>

          {/* Dates */}
          {((quote.status === 'Sold' || quote.status === 'Sold Paid in Full') || quote.last_sent_at) && (
            <section>
              <h3 className="text-xs uppercase tracking-wide text-muted-foreground font-semibold mb-2 flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5" /> Milestones</h3>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Sold date" value={fmtDate(quote.sold_date)} />
                <Field label="Last sent" value={quote.last_sent_at ? fmtDate(quote.last_sent_at) : null} />
              </div>
            </section>
          )}

          {/* Notes */}
          {quote.notes && (
            <section>
              <h3 className="text-xs uppercase tracking-wide text-muted-foreground font-semibold mb-2">Notes</h3>
              <p className="text-sm text-foreground whitespace-pre-wrap bg-muted/30 rounded-lg p-3">{quote.notes}</p>
            </section>
          )}
        </div>

        <SheetFooter className="px-6 py-4 border-t flex-row gap-2">
          <Button className="gap-2 flex-1" onClick={() => { onOpenChange(false); navigate(builderUrl); }}>
            <ExternalLink className="w-4 h-4" /> Open in builder
          </Button>
          <Button variant="outline" className="gap-2" onClick={() => { onOpenChange(false); navigate(`/quote-preview/${quote.id}`); }}>
            <Eye className="w-4 h-4" /> Preview
          </Button>
          <Button variant="outline" className="gap-2" onClick={() => { onOpenChange(false); navigate(`/material-order/${quote.id}`); }}>
            <Package className="w-4 h-4" /> Materials
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}