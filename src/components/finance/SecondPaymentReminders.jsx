import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useNavigate } from 'react-router-dom';
import { CreditCard, Calendar, AlertTriangle, CheckCircle2, Clock, FileSignature } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { format, differenceInDays, parseISO } from 'date-fns';

function getUrgencyBadge(daysUntil) {
  if (daysUntil < 0) return { label: `${Math.abs(daysUntil)}d overdue`, className: 'bg-red-100 text-red-700' };
  if (daysUntil === 0) return { label: 'Today', className: 'bg-orange-100 text-orange-700' };
  if (daysUntil <= 3) return { label: `In ${daysUntil}d`, className: 'bg-amber-100 text-amber-700' };
  if (daysUntil <= 7) return { label: `In ${daysUntil}d`, className: 'bg-blue-100 text-blue-700' };
  return { label: `In ${daysUntil}d`, className: 'bg-slate-100 text-slate-600' };
}

export default function SecondPaymentReminders() {
  const navigate = useNavigate();
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['soldQuotesForFinance'],
    queryFn: () => base44.entities.Quote.list('-created_date', 500),
  });

  const { data: reports = [], isLoading: loadingReports } = useQuery({
    queryKey: ['quoteReportsForFinance'],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 500),
  });

  const isLoading = loadingQuotes || loadingReports;

  // Build report map
  const reportMap = {};
  reports.forEach(r => { reportMap[r.quote_id] = r; });

  const soldStatuses = ['Sold', 'Sold Paid in Full', 'Ready for Scheduling'];

  // Build reminders for both 1st and 2nd payments
  const reminders = quotes
    .filter(q => soldStatuses.includes(q.status))
    .flatMap(q => {
      const report = reportMap[q.id];
      const results = [];

      // 1st Payment reminder - triggered when contract is signed
      const payment1Verified = report?.payment_1_verified || false;
      const payment1Amount = report?.payment_1_amount || (q.total || 0) * 0.40;
      const signatureDate = q.customer_signature_date;

      if (!payment1Verified && signatureDate) {
        const daysSinceSignature = differenceInDays(today, parseISO(signatureDate));
        if (daysSinceSignature >= 0) {
          results.push({
            quote: q,
            paymentType: '1st',
            dueDate: signatureDate,
            daysUntil: -daysSinceSignature,
            amount: payment1Amount,
            verified: false,
            triggerLabel: 'Signed',
          });
        }
      }

      // 2nd Payment reminder - triggered by labour start date
      const payment2Verified = report?.payment_2_verified || false;
      // A quote with no second installment (single-payment jobs such as Tile
      // Install) stores 0 here, which must not fall back to a 40% split.
      const payment2Amount = report?.payment_2_amount ?? (q.total || 0) * 0.40;

      if (!payment2Verified && payment2Amount > 0 && q.trade_start_dates && Object.keys(q.trade_start_dates).length > 0) {
        const tradeDates = Object.entries(q.trade_start_dates)
          .map(([trade, val]) => ({ trade, date: typeof val === 'object' ? val.date : val }))
          .filter(t => t.date)
          .sort((a, b) => a.date.localeCompare(b.date));

        if (tradeDates.length > 0) {
          const earliestDate = tradeDates[0].date;
          const daysUntil = differenceInDays(parseISO(earliestDate), today);

          results.push({
            quote: q,
            paymentType: '2nd',
            dueDate: earliestDate,
            daysUntil,
            amount: payment2Amount,
            verified: false,
            triggerLabel: 'Labour Start',
            tradeDates: tradeDates.map(t => t.trade).join(', '),
          });
        }
      }

      return results;
    })
    .filter(r => !r.verified)
    .sort((a, b) => a.daysUntil - b.daysUntil);

  const overdue = reminders.filter(r => r.daysUntil < 0);
  const upcoming = reminders.filter(r => r.daysUntil >= 0);

  return (
    <div className="mt-8">
      <div className="flex items-center gap-2 mb-4">
        <CreditCard className="w-5 h-5 text-emerald-600" />
        <h2 className="text-lg font-semibold text-foreground">Payment Reminders</h2>
        {reminders.length > 0 && (
          <span className="ml-1 bg-amber-100 text-amber-700 text-xs font-semibold px-2 py-0.5 rounded-full">
            {reminders.length} pending
          </span>
        )}
      </div>

      {isLoading && (
        <div className="flex items-center justify-center py-10 text-muted-foreground text-sm">
          <div className="w-5 h-5 border-2 border-muted border-t-primary rounded-full animate-spin mr-2" />
          Loading...
        </div>
      )}

      {!isLoading && reminders.length === 0 && (
        <Card className="p-6 flex items-center gap-3 text-emerald-700 bg-emerald-50 border-emerald-200">
          <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
          <span className="text-sm font-medium">All payments are verified — no pending reminders.</span>
        </Card>
      )}

      {!isLoading && reminders.length > 0 && (
        <div className="space-y-3">
          {overdue.length > 0 && (
            <div className="flex items-center gap-2 text-red-600 text-sm font-semibold mb-1">
              <AlertTriangle className="w-4 h-4" /> {overdue.length} overdue
            </div>
          )}

          {reminders.map(({ quote, paymentType, dueDate, daysUntil, amount, triggerLabel, tradeDates }) => {
            const badge = getUrgencyBadge(daysUntil);
            return (
              <Card
                key={`${quote.id}-${paymentType}`}
                className="p-4 cursor-pointer hover:shadow-md transition-shadow border-l-4 border-l-amber-400"
                onClick={() => navigate(`/quote/${quote.id}`)}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-sm font-semibold text-primary">{quote.quote_number}</span>
                      <span className="text-sm font-medium text-foreground truncate">{quote.customer_name}</span>
                      <Badge variant="outline" className="text-xs font-semibold">
                        {paymentType === '1st' ? <FileSignature className="w-3 h-3 mr-1" /> : <Calendar className="w-3 h-3 mr-1" />}
                        {paymentType} Payment
                      </Badge>
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${badge.className}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        {triggerLabel}: {format(parseISO(dueDate), 'MMM d, yyyy')}
                      </span>
                      {tradeDates && (
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          Trades: {tradeDates}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <div className="text-base font-bold text-foreground">
                      ${amount.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                    <div className="text-xs text-muted-foreground">{paymentType === '1st' ? '1st payment (40%)' : '2nd payment (40%)'}</div>
                    <div className="text-xs text-amber-600 font-medium mt-1">Unverified</div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}