import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle, Calendar, DollarSign, ExternalLink, RefreshCw, ChevronDown, ChevronUp } from 'lucide-react';
import { Link } from 'react-router-dom';

function fmt(n) {
  return `$${(n || 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-CA');
}

function IssueRow({ label, quoteNumber, customerName, quoteId, detail, severity }) {
  const colors = severity === 'high'
    ? { bg: 'bg-red-50', border: 'border-red-200', badge: 'bg-red-100 text-red-800', dot: 'bg-red-500' }
    : { bg: 'bg-amber-50', border: 'border-amber-200', badge: 'bg-amber-100 text-amber-800', dot: 'bg-amber-500' };

  return (
    <div className={`flex items-start gap-3 px-4 py-3 rounded-lg border ${colors.bg} ${colors.border}`}>
      <div className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${colors.dot}`} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-semibold text-foreground">{quoteNumber}</span>
          <span className="text-sm text-muted-foreground truncate">{customerName}</span>
          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${colors.badge}`}>{label}</span>
        </div>
        <p className="text-xs text-muted-foreground mt-0.5">{detail}</p>
      </div>
      {quoteId && (
        <Link to={`/quote/${quoteId}`} className="shrink-0 text-muted-foreground hover:text-primary transition-colors">
          <ExternalLink className="w-3.5 h-3.5" />
        </Link>
      )}
    </div>
  );
}

export default function POAuditReport() {
  const [expandedSection, setExpandedSection] = useState('late');

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['po-audit-report'],
    queryFn: async () => {
      // Fetch sold quotes with a job start date and material orders
      const [soldQuotes, soldPif, allOrders] = await Promise.all([
        base44.entities.Quote.filter({ status: 'Sold' }, '-job_start_date', 500),
        base44.entities.Quote.filter({ status: 'Sold Paid in Full' }, '-job_start_date', 300),
        base44.entities.MaterialOrder.list('-order_date', 500),
      ]);

      const quotes = [...soldQuotes, ...soldPif];
      const quoteMap = Object.fromEntries(quotes.map(q => [q.id, q]));

      const lateOrders = [];   // PO created after job start date
      const overBudget = [];   // PO total > quote material_total

      for (const order of allOrders) {
        if (!order.quote_id) continue;
        const quote = quoteMap[order.quote_id];
        if (!quote) continue;

        // (1) PO created after job start date
        if (quote.job_start_date && order.order_date) {
          const jobStart = new Date(quote.job_start_date);
          const orderDate = new Date(order.order_date);
          if (orderDate > jobStart) {
            const daysLate = Math.floor((orderDate - jobStart) / (1000 * 60 * 60 * 24));
            lateOrders.push({
              order,
              quote,
              daysLate,
              detail: `PO ${order.order_number} ordered on ${fmtDate(order.order_date)} — job started ${fmtDate(quote.job_start_date)} (${daysLate}d late). PO value: ${fmt(order.total_amount)}.`,
            });
          }
        }

        // (2) PO value exceeds approved material budget (quote.material_total)
        const budget = quote.material_total || 0;
        const poValue = order.total_amount || 0;
        if (budget > 0 && poValue > budget) {
          const overage = poValue - budget;
          const pct = ((overage / budget) * 100).toFixed(1);
          overBudget.push({
            order,
            quote,
            overage,
            pct,
            detail: `PO ${order.order_number} value ${fmt(poValue)} exceeds approved budget ${fmt(budget)} by ${fmt(overage)} (+${pct}%).`,
          });
        }
      }

      // Sort by severity
      lateOrders.sort((a, b) => b.daysLate - a.daysLate);
      overBudget.sort((a, b) => b.overage - a.overage);

      return { lateOrders, overBudget };
    },
    staleTime: 5 * 60 * 1000,
  });

  const lateOrders = data?.lateOrders || [];
  const overBudget = data?.overBudget || [];
  const totalIssues = lateOrders.length + overBudget.length;

  const SectionHeader = ({ id, icon: Icon, title, count, color, bgColor }) => (
    <button
      onClick={() => setExpandedSection(expandedSection === id ? null : id)}
      className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-muted/40 transition-colors rounded-t-lg"
    >
      <div className="flex items-center gap-2.5">
        <div className={`p-1.5 rounded-lg ${bgColor}`}>
          <Icon className={`w-4 h-4 ${color}`} />
        </div>
        <div>
          <p className="text-sm font-semibold">{title}</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${count > 0 ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>
          {count > 0 ? `${count} issue${count > 1 ? 's' : ''}` : 'All clear'}
        </span>
        {expandedSection === id ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </div>
    </button>
  );

  return (
    <Card className="overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b bg-muted/20">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-red-50">
            <AlertTriangle className="w-4 h-4 text-red-600" />
          </div>
          <div>
            <p className="text-sm font-bold text-foreground">PO Audit Report</p>
            <p className="text-xs text-muted-foreground">Late orders & budget overruns</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!isLoading && (
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${totalIssues > 0 ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>
              {totalIssues > 0 ? `${totalIssues} total issues` : 'No issues found'}
            </span>
          )}
          <button onClick={() => refetch()} className="p-1.5 rounded-lg hover:bg-muted transition-colors" title="Refresh">
            <RefreshCw className={`w-3.5 h-3.5 text-muted-foreground ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="py-12 text-center text-sm text-muted-foreground">
          <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-muted-foreground" />
          Analyzing purchase orders…
        </div>
      ) : (
        <div className="divide-y">
          {/* Section 1: Late POs */}
          <div>
            <SectionHeader
              id="late"
              icon={Calendar}
              title="POs Created After Job Start Date"
              count={lateOrders.length}
              color="text-red-600"
              bgColor="bg-red-50"
            />
            {expandedSection === 'late' && (
              <div className="px-4 pb-4 space-y-2">
                {lateOrders.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4 text-center">No late POs found — all orders were placed before job start dates.</p>
                ) : lateOrders.map((item, i) => (
                  <IssueRow
                    key={i}
                    label={`${item.daysLate}d late`}
                    quoteNumber={item.quote.quote_number || '—'}
                    customerName={item.quote.customer_name}
                    quoteId={item.quote.id}
                    detail={item.detail}
                    severity={item.daysLate >= 7 ? 'high' : 'medium'}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Section 2: Over Budget */}
          <div>
            <SectionHeader
              id="budget"
              icon={DollarSign}
              title="POs Exceeding Approved Material Budget"
              count={overBudget.length}
              color="text-amber-600"
              bgColor="bg-amber-50"
            />
            {expandedSection === 'budget' && (
              <div className="px-4 pb-4 space-y-2">
                {overBudget.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4 text-center">No over-budget POs found — all orders are within approved material budgets.</p>
                ) : overBudget.map((item, i) => (
                  <IssueRow
                    key={i}
                    label={`+${item.pct}% over`}
                    quoteNumber={item.quote.quote_number || '—'}
                    customerName={item.quote.customer_name}
                    quoteId={item.quote.id}
                    detail={item.detail}
                    severity={parseFloat(item.pct) >= 20 ? 'high' : 'medium'}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}