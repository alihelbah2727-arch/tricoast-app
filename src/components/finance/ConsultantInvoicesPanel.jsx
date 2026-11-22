import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/components/ui/use-toast';
import { formatCurrency } from '@/lib/quoteUtils';
import { computeMilestones, computePaidStatus } from '@/lib/commissionPaidStatus';
import { isAddOnQuote, resolveAddOnCommission } from '@/lib/commissionRollup';
import {
  FileText, Search, ExternalLink, CheckCircle2,
  Upload, Link2, Loader2, DollarSign,
} from 'lucide-react';
import { exportToExcel } from '@/lib/exportExcel';
import ExcelExportButton from '@/components/reporting/ExcelExportButton';

const PAYMENT_LABELS = {
  1: 'Payment 1 (40% deposit)',
  2: 'Payment 2 (40% at start)',
  3: 'Payment 3 (20% final)',
};

function safeFormatDate(raw, fmt = 'MMM d, yyyy') {
  if (!raw) return '—';
  try {
    const d = new Date(typeof raw === 'string' && !raw.includes('T') ? raw + 'T12:00:00' : raw);
    if (isNaN(d.getTime())) return String(raw);
    return d.toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return String(raw);
  }
}

function InvoiceRow({ invoice, onMarkPaid, paying }) {
  const { quote, report, num, amount, billedDate, invoiceUrl, isPaid } = invoice;
  const qc = useQueryClient();
  const navigate = (path) => { window.location.href = path; };

  return (
    <div className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-muted/40 transition-colors border border-transparent hover:border-border">
      <div className={`p-2 rounded-lg shrink-0 ${invoiceUrl ? 'bg-indigo-50' : 'bg-muted'}`}>
        {invoiceUrl ? <Upload className="w-4 h-4 text-indigo-600" /> : <FileText className="w-4 h-4 text-muted-foreground" />}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-sm font-medium text-foreground truncate">{quote?.customer_name || 'Unknown customer'}</p>
          <Badge variant="outline" className="text-xs px-1.5 py-0">{PAYMENT_LABELS[num]}</Badge>
          {invoiceUrl ? (
            <span className="text-xs bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded-full font-medium flex items-center gap-0.5">
              <Upload className="w-2.5 h-2.5" /> Uploaded
            </span>
          ) : (
            <span className="text-xs bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-full font-medium flex items-center gap-0.5">
              <Link2 className="w-2.5 h-2.5" /> System
            </span>
          )}
          {isPaid && (
            <span className="text-xs bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded-full font-medium flex items-center gap-0.5">
              <CheckCircle2 className="w-2.5 h-2.5" /> Paid
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground mt-0.5">
          {quote?.quote_number || '—'} · {quote?.renovation_type || ''}
          {quote?.sales_rep_name ? ` · ${quote.sales_rep_name}` : ''}
          {billedDate ? ` · billed ${safeFormatDate(billedDate)}` : ''}
        </p>
      </div>
      <div className="text-right shrink-0">
        <p className="text-sm font-semibold">{formatCurrency(amount)}</p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {invoiceUrl ? (
          <a href={invoiceUrl} target="_blank" rel="noopener noreferrer">
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1">
              <ExternalLink className="w-3 h-3" /> View
            </Button>
          </a>
        ) : (
          <span className="text-xs text-muted-foreground italic pr-2">No file</span>
        )}
        <Button
          size="sm"
          variant={isPaid ? "ghost" : "default"}
          className="h-7 text-xs gap-1"
          disabled={isPaid || paying}
          onClick={() => onMarkPaid(invoice)}
        >
          {paying ? <Loader2 className="w-3 h-3 animate-spin" /> : isPaid ? <CheckCircle2 className="w-3 h-3" /> : <DollarSign className="w-3 h-3" />}
          {isPaid ? 'Paid' : 'Mark Paid'}
        </Button>
      </div>
    </div>
  );
}

export default function ConsultantInvoicesPanel() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all'); // all | uploaded | system | unpaid
  const [consultant, setConsultant] = useState('all'); // 'all' or sales_rep_email
  const [payingId, setPayingId] = useState(null);

  const { data: reports = [], isLoading } = useQuery({
    queryKey: ['finance-consultant-invoices-reports'],
    queryFn: () => base44.entities.QuoteReport.filter({}, '-updated_date', 1000),
    staleTime: 30000,
  });

  const { data: quotes = [] } = useQuery({
    queryKey: ['finance-consultant-invoices-quotes'],
    queryFn: async () => {
      const [sold, soldPif] = await Promise.all([
        base44.entities.Quote.filter({ status: 'Sold' }, '-created_date', 1000),
        base44.entities.Quote.filter({ status: 'Sold Paid in Full' }, '-created_date', 500),
      ]);
      return [...sold, ...soldPif];
    },
    staleTime: 30000,
  });

  const quoteMap = useMemo(() => {
    const m = {};
    quotes.forEach(q => { m[q.id] = q; });
    return m;
  }, [quotes]);

  // An AFS / add-on contract is paid on its own row, so it is invoiced against
  // its own commission rather than the main contract's.
  const commissionFor = (quote) => isAddOnQuote(quote)
    ? resolveAddOnCommission(quote, quoteMap[quote.parent_quote_id])
    : (quote.commission_amount || 0);

  // Build a flat list of billed commission invoices (one row per billed payment milestone)
  const invoices = useMemo(() => {
    const rows = [];
    reports.forEach(r => {
      if (!r.quote_id) return;
      const quote = quoteMap[r.quote_id];
      // Only show invoices for sold quotes
      if (!quote) return;
      const milestones = computeMilestones(r, commissionFor(quote));
      [1, 2, 3].forEach(num => {
        const billed = r[`commission_billed_${num}`];
        if (!billed) return;
        const invoiceUrl = r[`commission_invoice_url_${num}`] || '';
        const ml = milestones.find(m => m.num === num) || {};
        const commissionPaid = ml.commissionPaid || 0;
        const expectedShare = ml.commissionShare || 0;
        const billedDate = r[`commission_billed_${num}_date`];
        const isPaid = expectedShare > 0 && commissionPaid >= expectedShare - 0.005;
        rows.push({
          id: `${r.id}:${num}`,
          report: r,
          quote,
          num,
          // The row shows the commission owed for this billed milestone (the
          // invoice value), not the amount paid out — which is 0 until finance
          // marks it paid and would otherwise make every unpaid invoice read $0.
          amount: expectedShare,
          billedDate,
          invoiceUrl,
          isPaid,
          expectedShare,
          commissionPaid,
        });
      });
    });
    // newest billed first
    rows.sort((a, b) => new Date(b.billedDate || 0) - new Date(a.billedDate || 0));
    return rows;
  }, [reports, quoteMap]);

  const consultants = useMemo(() => {
    const map = new Map();
    invoices.forEach(i => {
      const email = i.quote?.sales_rep_email || '';
      const name = i.quote?.sales_rep_name || 'Unknown';
      if (email && !map.has(email)) map.set(email, name);
    });
    return Array.from(map.entries()).map(([email, name]) => ({ email, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [invoices]);

  const filtered = useMemo(() => {
    let list = invoices;
    if (filter === 'uploaded') list = list.filter(i => i.invoiceUrl);
    else if (filter === 'system') list = list.filter(i => !i.invoiceUrl);
    else if (filter === 'unpaid') list = list.filter(i => !i.isPaid);
    if (consultant !== 'all') list = list.filter(i => (i.quote?.sales_rep_email || '') === consultant);
    if (search) {
      const s = search.toLowerCase();
      list = list.filter(i =>
        i.quote?.customer_name?.toLowerCase().includes(s) ||
        i.quote?.quote_number?.toLowerCase().includes(s) ||
        i.quote?.sales_rep_name?.toLowerCase().includes(s) ||
        i.quote?.renovation_type?.toLowerCase().includes(s)
      );
    }
    return list;
  }, [invoices, filter, search]);

  const stats = useMemo(() => ({
    total: invoices.length,
    uploaded: invoices.filter(i => i.invoiceUrl).length,
    unpaid: invoices.filter(i => !i.isPaid).length,
    totalAmount: invoices.reduce((s, i) => s + (i.amount || 0), 0),
  }), [invoices]);

  const handleMarkPaid = async (invoice) => {
    setPayingId(invoice.id);
    try {
      const { report, quote, num, expectedShare } = invoice;
      const field = `commission_paid_${num}`;
      const paid = Math.round((expectedShare || 0) * 100) / 100;
      if (report?.id) {
        await base44.entities.QuoteReport.update(report.id, { [field]: paid });
      } else {
        await base44.entities.QuoteReport.create({ quote_id: quote.id, [field]: paid });
      }

      // Sync the job-level consultant_paid flag from the new per-installment totals.
      const synthReport = { ...report, [field]: paid };
      const { fullyPaid } = computePaidStatus(computeMilestones(synthReport, commissionFor(quote)));
      if (fullyPaid !== !!quote.consultant_paid) {
        await base44.entities.Quote.update(quote.id, {
          consultant_paid: fullyPaid,
          consultant_paid_date: fullyPaid ? new Date().toISOString().slice(0, 10) : null,
          consultant_paid_by: fullyPaid ? 'finance' : null,
        });
      }

      toast({ title: 'Marked as paid', description: `${quote.customer_name} — ${PAYMENT_LABELS[num]}` });
      qc.invalidateQueries({ queryKey: ['finance-consultant-invoices-reports'] });
      qc.invalidateQueries({ queryKey: ['finance-consultant-invoices-quotes'] });
    } catch (err) {
      toast({ variant: 'destructive', title: 'Failed to mark paid', description: err.message });
    } finally {
      setPayingId(null);
    }
  };

  const exportInvoiceReport = () => {
    const headers = ['Customer', 'Quote #', 'Consultant', 'Renovation Type', 'Milestone', 'Amount', 'Billed Date', 'Source', 'Paid'];
    const rows = filtered.map(i => [
      i.quote?.customer_name || '',
      i.quote?.quote_number || '',
      i.quote?.sales_rep_name || '',
      i.quote?.renovation_type || '',
      PAYMENT_LABELS[i.num] || '',
      i.amount,
      i.billedDate ? safeFormatDate(i.billedDate) : '',
      i.invoiceUrl ? 'Uploaded' : 'System',
      i.isPaid ? 'Yes' : 'No',
    ]);
    exportToExcel('consultant-invoices', [{ name: 'Consultant Invoices', headers, rows }]);
  };

  const filterTabs = [
    { key: 'all', label: `All (${stats.total})` },
    { key: 'uploaded', label: `Uploaded (${stats.uploaded})` },
    { key: 'system', label: `System (${stats.total - stats.uploaded})` },
    { key: 'unpaid', label: `Unpaid (${stats.unpaid})` },
  ];

  return (
    <Card className="overflow-hidden">
      <div className="p-5 border-b">
        <div className="flex items-center gap-3 mb-1">
          <div className="w-9 h-9 rounded-lg bg-indigo-50 flex items-center justify-center">
            <FileText className="w-5 h-5 text-indigo-600" />
          </div>
          <div className="flex-1">
            <h3 className="font-semibold text-foreground">Consultant Commission Invoices</h3>
            <p className="text-xs text-muted-foreground">Review consultant-uploaded and system-generated commission invoices</p>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right">
              <p className="text-lg font-bold">{formatCurrency(stats.totalAmount)}</p>
              <p className="text-xs text-muted-foreground">{stats.total} invoices</p>
            </div>
            <ExcelExportButton onClick={exportInvoiceReport} label="Generate Report" count={filtered.length} className="h-9 text-xs" />
          </div>
        </div>
      </div>

      <div className="p-4 border-b flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
        <div className="flex gap-1.5 flex-wrap">
          {filterTabs.map(t => (
            <button
              key={t.key}
              onClick={() => setFilter(t.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${filter === t.key ? 'bg-primary text-primary-foreground shadow-sm' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Select value={consultant} onValueChange={setConsultant}>
            <SelectTrigger className="h-9 text-sm w-full sm:w-56">
              <SelectValue placeholder="All consultants" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All consultants</SelectItem>
              {consultants.map(c => (
                <SelectItem key={c.email} value={c.email}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="relative flex-1 sm:w-64">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Search invoices..." value={search} onChange={e => setSearch(e.target.value)} className="pl-8 h-9 text-sm" />
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-12 text-center">
          <FileText className="w-8 h-8 text-muted-foreground/30 mx-auto mb-2" />
          <p className="text-sm text-muted-foreground">
            {invoices.length === 0 ? 'No consultant commission invoices billed yet.' : 'No invoices match this filter.'}
          </p>
        </div>
      ) : (
        <div className="p-2 space-y-1 max-h-[480px] overflow-y-auto">
          {filtered.map(invoice => (
            <InvoiceRow
              key={invoice.id}
              invoice={invoice}
              paying={payingId === invoice.id}
              onMarkPaid={handleMarkPaid}
            />
          ))}
        </div>
      )}
    </Card>
  );
}