// Consultant approvals tracker on the Quotes page: everything this user has sent
// for approval — custom line items and whole-quote requests — with the reviewer's
// current decision, so a consultant can follow up without opening every quote.
import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import ApprovalPill from '@/components/ApprovalPill';
import { ClipboardList, RefreshCw, ArrowUpRight } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import { useLanguage } from '@/lib/LanguageContext';

// Quote-level approval statuses are stored in a different shape than the line
// item statuses, so both are normalised to the pill labels.
const QUOTE_STATUS_LABEL = { pending_approval: 'Pending', approved: 'Approved', rejected: 'Rejected' };
const FILTERS = ['All', 'Pending', 'Approved', 'Rejected'];
const LINE_STATUSES = ['Pending', 'Approved', 'Rejected'];
const QUOTE_FIELDS = ['id', 'quote_number', 'customer_name', 'total', 'approval_status', 'approval_requested_at', 'approved_at', 'approved_by'];
const LINE_FIELDS = ['id', 'quote_id', 'line_item_name', 'unit_price', 'quantity', 'approval_status', 'created_date', 'approved_at', 'approved_by'];

// The SDK returns a list, or { items } when options are passed.
const asList = (p) => (Array.isArray(p) ? p : (p?.items || []));

// New UI: a long id list in one request is slow on Base44 (a 198-id read took 20 s);
// batches of 25 in parallel are fast.
async function linesForQuotes(quoteIds) {
  const batches = [];
  for (let i = 0; i < quoteIds.length; i += 25) batches.push(quoteIds.slice(i, i + 25));
  const parts = await Promise.all(batches.map((ids) => base44.entities.ServiceLineItem.filter(
    { quote_id: { $in: ids }, is_custom: true, approval_status: { $in: LINE_STATUSES } },
    { limit: 500, fields: LINE_FIELDS },
  )));
  return parts.map(asList).flat();
}

const fmtDate = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : format(d, 'MMM d, yyyy');
};

export default function MyApprovalsPanel({ user }) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [filter, setFilter] = useState('All');

  const { data: rows = [], isLoading, isFetching, refetch } = useQuery({
    queryKey: ['myApprovalSubmissions', user?.email],
    enabled: !!user?.email,
    queryFn: async () => {
      // New UI fix (2026-12-14, Test Lab QA02 and QA04): the old search put the email inside the
      // status condition, so it found no quote requests, and it read only the newest 500 custom
      // lines of the whole company and kept the ones this user created. Most custom lines are
      // created by the system account when the quote is saved, so they never matched. Now: this
      // consultant's quotes, then the custom lines on them.
      const myQuotes = asList(await base44.entities.Quote.filter(
        { sales_rep_email: user.email },
        { sort: '-created_date', limit: 2000, fields: QUOTE_FIELDS },
      ));
      const quoteMap = new Map((myQuotes || []).map(q => [q.id, q]));
      const mine = await linesForQuotes([...quoteMap.keys()]);
      const quoteRequests = (myQuotes || []).filter(q => QUOTE_STATUS_LABEL[q.approval_status]);

      const itemRows = mine
        .filter(i => quoteMap.has(i.quote_id))
        .map(i => {
          const q = quoteMap.get(i.quote_id);
          return {
            key: `item:${i.id}`,
            kind: 'Line item',
            name: i.line_item_name || 'Line item',
            quoteId: q.id,
            quoteNumber: q.quote_number || '—',
            customer: q.customer_name || '',
            amount: (Number(i.unit_price) || 0) * (Number(i.quantity) || 1),
            status: i.approval_status,
            submittedDate: i.created_date,
            decidedDate: i.approved_at,
            reviewer: i.approved_by || '',
          };
        });

      const quoteRows = (quoteRequests || []).map(q => ({
        key: `quote:${q.id}`,
        kind: 'Whole quote',
        name: `${q.quote_number || 'Quote'} — full quote approval`,
        quoteId: q.id,
        quoteNumber: q.quote_number || '—',
        customer: q.customer_name || '',
        amount: Number(q.total) || 0,
        status: QUOTE_STATUS_LABEL[q.approval_status] || q.approval_status,
        submittedDate: q.approval_requested_at,
        decidedDate: q.approved_at,
        reviewer: q.approved_by || '',
      }));

      return [...itemRows, ...quoteRows].sort(
        (a, b) => new Date(b.submittedDate || 0) - new Date(a.submittedDate || 0)
      );
    },
  });

  const counts = useMemo(() => ({
    Pending: rows.filter(r => r.status === 'Pending').length,
    Approved: rows.filter(r => r.status === 'Approved').length,
    Rejected: rows.filter(r => r.status === 'Rejected').length,
  }), [rows]);

  const visible = filter === 'All' ? rows : rows.filter(r => r.status === filter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-primary" /> {t('quotes.myApprovals')}
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            Everything you sent for approval, with the reviewer's decision.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching} className="gap-1.5">
          <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {[
          { label: 'Pending', tone: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/40 dark:border-amber-800' },
          { label: 'Approved', tone: 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/40 dark:border-emerald-800' },
          { label: 'Rejected', tone: 'text-red-700 bg-red-50 border-red-200 dark:text-red-300 dark:bg-red-950/40 dark:border-red-800' },
        ].map(tile => (
          <div key={tile.label} className={`rounded-lg border px-3 py-2 ${tile.tone}`}>
            <p className="text-[10px] font-semibold uppercase tracking-wide opacity-80">{tile.label}</p>
            <p className="text-xl font-bold leading-tight">{counts[tile.label]}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {FILTERS.map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
              filter === f
                ? 'bg-primary text-primary-foreground border-primary'
                : 'bg-background text-muted-foreground border-border hover:text-foreground'
            }`}
          >
            {f}{f !== 'All' ? ` (${counts[f]})` : ` (${rows.length})`}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : visible.length === 0 ? (
        <Card className="p-12 text-center">
          <ClipboardList className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">
            {filter === 'All'
              ? 'You have not sent anything for approval yet.'
              : `No ${filter.toLowerCase()} submissions.`}
          </p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full" style={{ minWidth: '820px' }}>
              <thead>
                <tr className="border-b bg-muted/50 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <th className="px-3 py-2.5">Item</th>
                  <th className="px-3 py-2.5">Quote</th>
                  <th className="px-3 py-2.5">Customer</th>
                  <th className="px-3 py-2.5 text-right">Amount</th>
                  <th className="px-3 py-2.5">Submitted</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Reviewed by</th>
                  <th className="px-3 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {visible.map(row => (
                  <tr key={row.key} className="hover:bg-muted/30 align-top">
                    <td className="px-3 py-2.5">
                      <p className="text-xs font-medium">{row.name}</p>
                      <p className="text-[10px] text-muted-foreground">{row.kind}</p>
                    </td>
                    <td className="px-3 py-2.5 text-xs font-mono text-primary">{row.quoteNumber}</td>
                    <td className="px-3 py-2.5 text-xs">{row.customer || '—'}</td>
                    <td className="px-3 py-2.5 text-xs font-semibold text-right whitespace-nowrap">
                      {formatCurrency(row.amount)}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-muted-foreground whitespace-nowrap">
                      {fmtDate(row.submittedDate)}
                    </td>
                    <td className="px-3 py-2.5">
                      <ApprovalPill status={row.status} />
                      {row.status !== 'Pending' && row.decidedDate && (
                        <p className="text-[10px] text-muted-foreground mt-1">{fmtDate(row.decidedDate)}</p>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-muted-foreground">{row.reviewer || '—'}</td>
                    <td className="px-3 py-2.5 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="gap-1 text-xs h-7"
                        onClick={() => navigate(`/quote/${row.quoteId}`)}
                      >
                        Open <ArrowUpRight className="w-3 h-3" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}