import React, { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Search, CheckCircle2, Circle, ChevronDown, ChevronRight, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { isContractSigned } from '@/lib/schedulingGates';

const CHECKLIST_STEPS = [
  { key: 'p1_verified',         label: 'P1 Payment Verified',              description: 'Finance has verified the first payment' },
  { key: 'contract_signed',     label: 'Contract Signed by Customer',      description: 'Customer has signed the contract' },
  { key: 'pm_assigned',         label: 'Project Manager Assigned',         description: 'PM assigned to oversee the job' },
  { key: 'called_tentative',    label: 'Tentative Start Call Made',        description: 'Customer contacted with tentative start date' },
  { key: 'scope_sent',          label: 'Scope Sent to Trades',             description: 'Scope of work distributed to all assigned trades' },
  { key: 'materials_ordered',   label: 'Materials Ordered',                description: 'PO sent or online order placed' },
  { key: 'materials_arrived',   label: 'Materials Arrived On-Site',        description: 'All materials confirmed received on-site' },
  { key: 'called_confirmed',    label: 'Confirmed Start Call Made',        description: 'Customer contacted with confirmed start date' },
  { key: 'job_started',         label: 'Job Start Date Set',               description: 'Trade start date(s) assigned in the system' },
];

function StepBadge({ done }) {
  return done
    ? <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
    : <Circle className="w-5 h-5 text-muted-foreground/40 shrink-0" />;
}

function QuoteChecklistRow({ quote, report, materialOrder, materialLineItems }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  const steps = useMemo(() => {
    const hasTradeStart = quote.trade_start_dates && Object.values(quote.trade_start_dates).some(Boolean);
    const hasScopeSent = materialLineItems.some(m => m.quote_id === quote.id && m.po_sent_date);
    // fall back to any scope-sent indicator on quote itself
    const materialItems = materialLineItems.filter(m => m.quote_id === quote.id);
    const allArrived = materialItems.length > 0 && materialItems.every(m => m.received_on_site);
    const anyOrdered = !!materialOrder?.po_email_sent_date || !!materialOrder?.finished_vendor_order_date || !!materialOrder?.rough_vendor_order_date;

    return {
      p1_verified:       !!report?.payment_1_verified,
      contract_signed:   isContractSigned(quote),
      pm_assigned:       !!quote.project_manager_name,
      called_tentative:  !!quote.called_tentative_start,
      scope_sent:        !!hasScopeSent,
      materials_ordered: anyOrdered,
      materials_arrived: !!materialOrder?.materials_arrived_date || allArrived,
      called_confirmed:  !!quote.called_confirmed_start,
      job_started:       !!hasTradeStart,
    };
  }, [quote, report, materialOrder, materialLineItems]);

  const completedCount = Object.values(steps).filter(Boolean).length;
  const pct = Math.round((completedCount / CHECKLIST_STEPS.length) * 100);
  const allDone = completedCount === CHECKLIST_STEPS.length;

  return (
    <Card className={`overflow-hidden ${allDone ? 'border-emerald-200' : ''}`}>
      <button
        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/30 transition-colors text-left"
        onClick={() => setOpen(o => !o)}
      >
        {/* Progress circle */}
        <div className="relative w-10 h-10 shrink-0">
          <svg className="w-10 h-10 -rotate-90" viewBox="0 0 36 36">
            <circle cx="18" cy="18" r="15" fill="none" stroke="hsl(var(--muted))" strokeWidth="3" />
            <circle
              cx="18" cy="18" r="15" fill="none"
              stroke={allDone ? '#10b981' : 'hsl(var(--primary))'}
              strokeWidth="3"
              strokeDasharray={`${pct * 0.942} 94.2`}
            />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-[9px] font-bold text-foreground">{pct}%</span>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-sm truncate">{quote.customer_name}</span>
            <span className="text-xs font-mono text-muted-foreground shrink-0">{quote.quote_number}</span>
          </div>
          <div className="text-xs text-muted-foreground truncate">{quote.renovation_type}{quote.customer_address ? ` · ${quote.customer_address}` : ''}</div>
        </div>

        {/* Mini step dots */}
        <div className="hidden sm:flex items-center gap-1 shrink-0">
          {CHECKLIST_STEPS.map(s => (
            <div
              key={s.key}
              className={`w-2 h-2 rounded-full ${steps[s.key] ? 'bg-emerald-500' : 'bg-muted-foreground/20'}`}
              title={s.label}
            />
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
            allDone ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
            completedCount >= 4 ? 'bg-blue-50 text-blue-700 border border-blue-200' :
            'bg-amber-50 text-amber-700 border border-amber-200'
          }`}>
            {completedCount}/{CHECKLIST_STEPS.length}
          </span>
          {open ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
        </div>
      </button>

      {open && (
        <div className="border-t px-4 py-3 space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            {CHECKLIST_STEPS.map(s => (
              <div key={s.key} className="flex items-start gap-2.5">
                <StepBadge done={steps[s.key]} />
                <div>
                  <p className={`text-xs font-medium leading-snug ${steps[s.key] ? 'text-foreground' : 'text-muted-foreground'}`}>{s.label}</p>
                  <p className="text-[11px] text-muted-foreground leading-snug">{s.description}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="pt-2 flex justify-end">
            <button
              onClick={() => navigate(`/quote/${quote.id}`)}
              className="flex items-center gap-1.5 text-xs text-primary hover:underline"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Open Quote
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}

export default function SchedulingChecklist() {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('in_progress'); // all | in_progress | complete

  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['checklist-quotes'],
    queryFn: () => base44.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full'] } }, '-updated_date', 2000),
    enabled: !!user,
    staleTime: 30000,
  });

  const { data: reports = [] } = useQuery({
    queryKey: ['checklist-reports'],
    queryFn: () => base44.entities.QuoteReport.list(null, 2000),
    enabled: !!user,
    staleTime: 30000,
  });

  const { data: materialOrders = [] } = useQuery({
    queryKey: ['checklist-material-orders'],
    queryFn: () => base44.entities.MaterialOrder.list(null, 2000),
    enabled: !!user,
    staleTime: 30000,
  });

  const { data: materialLineItems = [] } = useQuery({
    queryKey: ['checklist-material-line-items'],
    queryFn: () => base44.entities.MaterialLineItem.list(null, 5000),
    enabled: quotes.length > 0,
    staleTime: 30000,
  });

  const reportMap = useMemo(() => {
    const m = {};
    // Keep the latest report for display fields, but OR-merge the verification
    // flags across ALL reports for the quote — a quote can carry multiple
    // QuoteReport records and the verified flag may live on a non-last one.
    reports.forEach(r => {
      if (!r.quote_id) return;
      const existing = m[r.quote_id];
      if (!existing) {
        m[r.quote_id] = { ...r };
      } else {
        m[r.quote_id] = {
          ...r,
          payment_1_verified: !!(r.payment_1_verified || existing.payment_1_verified),
          payment_2_verified: !!(r.payment_2_verified || existing.payment_2_verified),
          payment_3_verified: !!(r.payment_3_verified || existing.payment_3_verified),
          addon_payment_verified: !!(r.addon_payment_verified || existing.addon_payment_verified),
        };
      }
    });
    return m;
  }, [reports]);

  const materialOrderMap = useMemo(() => {
    const m = {};
    materialOrders.forEach(o => { if (o.quote_id) m[o.quote_id] = o; });
    return m;
  }, [materialOrders]);

  // Only show P1-verified quotes in the checklist (they're ready for scheduling work)
  const p1Quotes = useMemo(() => quotes.filter(q => reportMap[q.id]?.payment_1_verified), [quotes, reportMap]);

  const getCompletedCount = (q) => {
    const report = reportMap[q.id];
    const materialOrder = materialOrderMap[q.id];
    const items = materialLineItems.filter(m => m.quote_id === q.id);
    const allArrived = items.length > 0 && items.every(m => m.received_on_site);
    const anyOrdered = !!materialOrder?.po_email_sent_date || !!materialOrder?.finished_vendor_order_date || !!materialOrder?.rough_vendor_order_date;
    const hasScopeSent = items.some(m => m.po_sent_date);
    const hasTradeStart = q.trade_start_dates && Object.values(q.trade_start_dates).some(Boolean);
    const checks = [
      !!report?.payment_1_verified,
      isContractSigned(q),
      !!q.project_manager_name,
      !!q.called_tentative_start,
      hasScopeSent,
      anyOrdered,
      !!materialOrder?.materials_arrived_date || allArrived,
      !!q.called_confirmed_start,
      hasTradeStart,
    ];
    return checks.filter(Boolean).length;
  };

  const filtered = useMemo(() => {
    let result = p1Quotes;
    if (filterStatus === 'in_progress') result = result.filter(q => getCompletedCount(q) < CHECKLIST_STEPS.length);
    else if (filterStatus === 'complete') result = result.filter(q => getCompletedCount(q) === CHECKLIST_STEPS.length);
    if (search) {
      const s = search.toLowerCase();
      result = result.filter(q =>
        q.customer_name?.toLowerCase().includes(s) ||
        q.quote_number?.toLowerCase().includes(s) ||
        q.renovation_type?.toLowerCase().includes(s) ||
        q.customer_address?.toLowerCase().includes(s)
      );
    }
    return result.sort((a, b) => getCompletedCount(b) - getCompletedCount(a));
  }, [p1Quotes, filterStatus, search, reports, materialOrders, materialLineItems]);

  const completeCount = useMemo(() => p1Quotes.filter(q => getCompletedCount(q) === CHECKLIST_STEPS.length).length, [p1Quotes, reports, materialOrders, materialLineItems]);
  const inProgressCount = p1Quotes.length - completeCount;

  if (loadingQuotes) {
    return <div className="flex justify-center py-20"><div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>;
  }

  return (
    <div className="space-y-5">
      {/* Summary */}
      <div className="flex flex-wrap gap-3">
        <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-2 text-sm">
          <span className="font-semibold text-blue-800">{p1Quotes.length}</span>
          <span className="text-blue-600 ml-1">P1 Verified Jobs</span>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-2 text-sm">
          <span className="font-semibold text-amber-800">{inProgressCount}</span>
          <span className="text-amber-600 ml-1">In Progress</span>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2 text-sm">
          <span className="font-semibold text-emerald-800">{completeCount}</span>
          <span className="text-emerald-600 ml-1">All Steps Complete</span>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search customer, quote #, type…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex gap-1.5">
          {[
            { id: 'in_progress', label: 'In Progress' },
            { id: 'complete',    label: 'Complete' },
            { id: 'all',         label: 'All' },
          ].map(f => (
            <button
              key={f.id}
              onClick={() => setFilterStatus(f.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                filterStatus === f.id
                  ? 'bg-secondary text-secondary-foreground shadow-sm'
                  : 'bg-muted text-muted-foreground hover:bg-muted/80'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Step Legend */}
      <div className="hidden sm:flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground bg-muted/40 rounded-lg px-3 py-2">
        {CHECKLIST_STEPS.map((s, i) => (
          <span key={s.key}><span className="font-semibold text-foreground">{i + 1}.</span> {s.label}</span>
        ))}
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <CheckCircle2 className="w-12 h-12 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-muted-foreground">No jobs match this filter.</p>
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map(q => (
            <QuoteChecklistRow
              key={q.id}
              quote={q}
              report={reportMap[q.id]}
              materialOrder={materialOrderMap[q.id]}
              materialLineItems={materialLineItems}
            />
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground">Showing {filtered.length} of {p1Quotes.length} P1-verified jobs</p>
    </div>
  );
}