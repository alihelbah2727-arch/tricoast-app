import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { formatCurrency } from '@/lib/quoteUtils';
import { Ban, XCircle, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useState } from 'react';

const CATEGORY_LABELS = {
  'Customer Request': 'Customer Request',
  'Budget / Financing': 'Budget / Financing',
  'Duplicate Quote': 'Duplicate Quote',
  'Job Already Done': 'Job Already Done',
  'No Response': 'No Response',
  'Scheduling Conflict': 'Scheduling Conflict',
  'Scope Change': 'Scope Change',
  'Other': 'Other',
};

export default function CancelledJobsList({ quotes, reportMap }) {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');

  const rows = quotes.map(q => {
    const r = reportMap[q.id] || {};
    const p1 = r.payment_1_amount || 0;
    const p2 = r.payment_2_amount || 0;
    const p3 = r.payment_3_amount || 0;
    const collected = (r.payment_1_date ? p1 : 0) + (r.payment_2_date ? p2 : 0) + (r.payment_3_date ? p3 : 0);
    return {
      id: q.id,
      quoteNumber: q.quote_number,
      customerName: q.customer_name,
      salesRepName: q.sales_rep_name || '—',
      renovationType: q.renovation_type || '—',
      total: q.total || 0,
      collected,
      reason: q.cancellation_reason || '',
      reasonCategory: q.cancellation_reason_category || '',
      cancelledAt: q.cancelled_at || null,
      cancelledBy: q.cancelled_by || '',
      soldDate: q.sold_date || (q.updated_date ? q.updated_date.slice(0, 10) : q.quote_date) || null,
    };
  });

  const filtered = rows.filter(r => {
    if (!search) return true;
    const s = search.toLowerCase();
    return r.customerName?.toLowerCase().includes(s) || r.quoteNumber?.toLowerCase().includes(s) || r.salesRepName?.toLowerCase().includes(s);
  }).sort((a, b) => {
    if (!a.cancelledAt && !b.cancelledAt) return 0;
    if (!a.cancelledAt) return 1;
    if (!b.cancelledAt) return -1;
    return new Date(b.cancelledAt) - new Date(a.cancelledAt);
  });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Cancelled Jobs</p>
          <p className="text-xl font-bold text-red-600">{filtered.length}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Project Value Lost</p>
          <p className="text-xl font-bold">{formatCurrency(filtered.reduce((s, r) => s + r.total, 0))}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Collected Before Cancel</p>
          <p className="text-xl font-bold text-emerald-600">{formatCurrency(filtered.reduce((s, r) => s + r.collected, 0))}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">With Refund Due</p>
          <p className="text-xl font-bold text-amber-600">{filtered.filter(r => r.collected > 0).length}</p>
        </Card>
      </div>

      <Card className="p-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Search cancelled jobs by customer, quote #, or rep..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card className="p-16 text-center">
          <Ban className="w-12 h-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground">No cancelled jobs.</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map(row => (
            <Card key={row.id} className="overflow-hidden hover:shadow-md transition-shadow">
              <div
                className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 cursor-pointer hover:bg-muted/20 border-b"
                onClick={() => navigate(`/quote-preview/${row.id}`)}
              >
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">
                  <XCircle className="w-3 h-3" />
                  Cancelled
                </span>
                <span className="font-mono font-semibold text-primary text-sm">{row.quoteNumber}</span>
                <span className="font-semibold text-sm">{row.customerName}</span>
                <span className="text-xs text-muted-foreground">{row.salesRepName}</span>
                <span className="text-xs text-muted-foreground">{row.renovationType}</span>
                {row.soldDate && (
                  <span className="text-xs text-muted-foreground">Sold: {new Date(row.soldDate + 'T00:00:00').toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' })}</span>
                )}
                {row.cancelledAt && (
                  <span className="text-xs text-red-600">Cancelled: {new Date(row.cancelledAt).toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' })}</span>
                )}
                <div className="ml-auto flex items-center gap-3 flex-wrap">
                  <div className="text-right">
                    <div className="text-xs text-muted-foreground">Total</div>
                    <div className="text-sm font-bold">{formatCurrency(row.total)}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-muted-foreground">Collected</div>
                    <div className="text-sm font-semibold text-emerald-600">{formatCurrency(row.collected)}</div>
                  </div>
                </div>
              </div>
              {(row.reason || row.reasonCategory || row.cancelledBy) && (
                <div className="px-4 py-3 bg-red-50/30 space-y-1.5">
                  {row.reasonCategory && (
                    <div className="flex items-start gap-2 text-xs">
                      <span className="font-semibold text-muted-foreground shrink-0">Category:</span>
                      <span className="text-foreground">{CATEGORY_LABELS[row.reasonCategory] || row.reasonCategory}</span>
                    </div>
                  )}
                  {row.reason && (
                    <div className="flex items-start gap-2 text-xs">
                      <span className="font-semibold text-muted-foreground shrink-0">Reason:</span>
                      <span className="text-foreground whitespace-pre-wrap">{row.reason}</span>
                    </div>
                  )}
                  {row.cancelledBy && (
                    <div className="flex items-start gap-2 text-xs">
                      <span className="font-semibold text-muted-foreground shrink-0">Cancelled by:</span>
                      <span className="text-muted-foreground">{row.cancelledBy}</span>
                    </div>
                  )}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}