import React, { useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ArrowLeft, FileText, User } from 'lucide-react';
import StatusPill from '@/components/StatusPill';
import { formatCurrency } from '@/lib/quoteUtils';
import { format } from 'date-fns';

export default function SalesRepProfile() {
  const { email } = useParams();
  const navigate = useNavigate();
  const decodedEmail = decodeURIComponent(email);

  const { data: users = [] } = useQuery({
    queryKey: ['user-by-email', decodedEmail],
    queryFn: () => base44.entities.User.filter({ email: decodedEmail }),
  });
  const repUser = users[0] || null;

  const { data: quotes = [], isLoading } = useQuery({
    queryKey: ['quotes-by-rep', decodedEmail],
    queryFn: () => base44.entities.Quote.filter({ sales_rep_email: decodedEmail }, '-created_date', 500),
  });

  const stats = useMemo(() => {
    const sold = quotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full');
    const totalRevenue = sold.reduce((s, q) => s + (q.total || 0), 0);
    const totalCommission = quotes.reduce((s, q) => s + (q.commission_amount || 0), 0);
    return { total: quotes.length, sold: sold.length, totalRevenue, totalCommission };
  }, [quotes]);

  return (
    <div>
      {/* Back button */}
      <button
        onClick={() => navigate(-1)}
        className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        Back
      </button>

      {/* Header */}
      <div className="flex items-center gap-3 mb-8">
        <div className="p-2.5 rounded-xl bg-primary/10">
          <User className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">{repUser?.full_name || decodedEmail}</h1>
          <p className="text-sm text-muted-foreground">{decodedEmail} · {repUser?.region || 'No region'}</p>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        {[
          { label: 'Total Quotes', value: stats.total },
          { label: 'Sold', value: stats.sold },
          { label: 'Total Revenue', value: formatCurrency(stats.totalRevenue) },
          { label: 'Total Commission', value: formatCurrency(stats.totalCommission) },
        ].map(({ label, value }) => (
          <Card key={label} className="p-4">
            <p className="text-xs text-muted-foreground mb-1">{label}</p>
            <p className="text-xl font-bold">{value}</p>
          </Card>
        ))}
      </div>

      {/* Quotes Table */}
      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : quotes.length === 0 ? (
        <Card className="p-12 text-center">
          <FileText className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">No quotes found for this rep</p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full responsive-card-table">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Quote #</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Customer</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Renovation Type</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Status</th>
                  <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Total</th>
                  <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Commission</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Date</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {quotes.map(q => (
                  <tr
                    key={q.id}
                    className="border-b last:border-0 hover:bg-muted/30 transition-colors cursor-pointer"
                    onClick={() => navigate(`/quote/${q.id}`)}
                  >
                    <td data-label="Quote #" className="px-4 py-3 text-sm font-mono font-medium text-primary">{q.quote_number}</td>
                    <td data-label="Customer" className="px-4 py-3 text-sm font-medium">{q.customer_name}</td>
                    <td data-label="Type" className="px-4 py-3 text-sm text-muted-foreground">{q.renovation_type || '—'}</td>
                    <td data-label="Status" className="px-4 py-3"><StatusPill status={q.status} /></td>
                    <td data-label="Total" className="px-4 py-3 text-sm font-semibold text-right">{formatCurrency(q.total)}</td>
                    <td data-label="Commission" className="px-4 py-3 text-sm text-right">{formatCurrency(q.commission_amount)}</td>
                    <td data-label="Date" className="px-4 py-3 text-sm text-muted-foreground">
                      {q.quote_date ? format(new Date(q.quote_date), 'MMM d, yyyy') : '—'}
                    </td>
                    <td className="px-4 py-3 text-right hidden lg:table-cell">
                      <Button variant="ghost" size="sm" onClick={e => { e.stopPropagation(); navigate(`/quote/${q.id}`); }}>
                        Open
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