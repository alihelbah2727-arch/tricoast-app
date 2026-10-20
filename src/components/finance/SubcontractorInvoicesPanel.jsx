import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/components/ui/use-toast';
import { formatCurrency } from '@/lib/quoteUtils';
import {
  HardHat, Search, ExternalLink, CheckCircle2, XCircle, Loader2,
  FileText, Clock,
} from 'lucide-react';

const STATUS_STYLES = {
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200',
};

function safeFormatDate(raw) {
  if (!raw) return '—';
  try {
    const d = new Date(typeof raw === 'string' && !raw.includes('T') ? raw + 'T12:00:00' : raw);
    if (isNaN(d.getTime())) return String(raw);
    return d.toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return String(raw);
  }
}

function InvoiceRow({ invoice, onReview }) {
  const [acting, setActing] = useState(false);

  const handle = async (status) => {
    setActing(true);
    try {
      await onReview(invoice, status);
    } finally {
      setActing(false);
    }
  };

  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-3 border-t first:border-t-0 hover:bg-muted/30 transition-colors">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-sm font-medium truncate">{invoice.contractor_name || invoice.contractor_email}</p>
          <Badge variant="outline" className={`text-xs ${STATUS_STYLES[invoice.status] || ''}`}>
            {invoice.status}
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground mt-0.5">
          {invoice.invoice_number ? `#${invoice.invoice_number} · ` : ''}
          {invoice.customer_name ? `${invoice.customer_name} · ` : ''}
          {invoice.quote_number || ''}
          {invoice.invoice_date ? ` · ${safeFormatDate(invoice.invoice_date)}` : ''}
        </p>
        {invoice.description && (
          <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{invoice.description}</p>
        )}
      </div>
      <div className="flex items-center gap-3 shrink-0">
        <div className="text-right">
          <p className="text-sm font-semibold">{formatCurrency(invoice.total_amount || 0)}</p>
          {invoice.file_url && (
            <a href={invoice.file_url} target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline inline-flex items-center gap-1">
              <ExternalLink className="w-3 h-3" /> View file
            </a>
          )}
        </div>
        {invoice.status === 'pending' ? (
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5 text-emerald-700 border-emerald-300 hover:bg-emerald-50" disabled={acting} onClick={() => handle('approved')}>
              {acting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              Approve
            </Button>
            <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5 text-rose-700 border-rose-300 hover:bg-rose-50" disabled={acting} onClick={() => handle('rejected')}>
              <XCircle className="w-3.5 h-3.5" />
              Reject
            </Button>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">
            {invoice.reviewed_by ? `by ${invoice.reviewed_by}` : ''}
          </span>
        )}
      </div>
    </div>
  );
}

export default function SubcontractorInvoicesPanel() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [contractor, setContractor] = useState('all');

  const { data: invoices = [], isLoading } = useQuery({
    queryKey: ['subcontractor-invoices-finance'],
    queryFn: () => base44.entities.ContractorInvoice.list('-created_date', 500),
  });

  const contractors = useMemo(() => {
    const map = new Map();
    invoices.forEach(i => {
      const key = i.contractor_email || i.contractor_name;
      if (key && !map.has(key)) map.set(key, i.contractor_name || i.contractor_email);
    });
    return Array.from(map.entries()).map(([email, name]) => ({ email, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [invoices]);

  const filtered = useMemo(() => {
    let list = invoices;
    if (status !== 'all') list = list.filter(i => i.status === status);
    if (contractor !== 'all') list = list.filter(i => (i.contractor_email || '') === contractor);
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(i =>
        (i.contractor_name || '').toLowerCase().includes(q) ||
        (i.contractor_email || '').toLowerCase().includes(q) ||
        (i.customer_name || '').toLowerCase().includes(q) ||
        (i.invoice_number || '').toLowerCase().includes(q) ||
        (i.quote_number || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [invoices, status, contractor, search]);

  const pendingCount = useMemo(() => invoices.filter(i => i.status === 'pending').length, [invoices]);
  const totalAmount = useMemo(() => invoices.filter(i => i.status === 'approved').reduce((s, i) => s + (i.total_amount || 0), 0), [invoices]);

  const handleReview = async (invoice, newStatus) => {
    try {
      const me = user;
      await base44.entities.ContractorInvoice.update(invoice.id, {
        status: newStatus,
        reviewed_by: me?.email || me?.full_name || 'finance',
        reviewed_at: new Date().toISOString(),
      });
      toast({ title: `Invoice ${newStatus}`, description: `${invoice.invoice_number || invoice.contractor_name || 'Invoice'} marked as ${newStatus}.` });
      queryClient.invalidateQueries({ queryKey: ['subcontractor-invoices-finance'] });
    } catch (e) {
      toast({ variant: 'destructive', title: 'Could not update invoice', description: e.message });
    }
  };

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-center gap-2">
        <div className="p-2 rounded-lg bg-amber-100">
          <HardHat className="w-4 h-4 text-amber-700" />
        </div>
        <div>
          <h2 className="font-semibold text-base">Subcontractor Invoices</h2>
          <p className="text-xs text-muted-foreground">Review invoices uploaded by subcontractors</p>
        </div>
        {pendingCount > 0 && (
          <span className="ml-auto text-xs font-medium px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
            {pendingCount} pending
          </span>
        )}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="h-9 text-sm w-full sm:w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="approved">Approved</SelectItem>
            <SelectItem value="rejected">Rejected</SelectItem>
          </SelectContent>
        </Select>
        <Select value={contractor} onValueChange={setContractor}>
          <SelectTrigger className="h-9 text-sm w-full sm:w-56">
            <SelectValue placeholder="All subcontractors" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All subcontractors</SelectItem>
            {contractors.map(c => (
              <SelectItem key={c.email} value={c.email}>{c.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="relative flex-1 sm:w-64">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Search invoices..." value={search} onChange={e => setSearch(e.target.value)} className="pl-8 h-9 text-sm" />
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-8 text-sm text-muted-foreground">
          {invoices.length === 0 ? 'No subcontractor invoices uploaded yet.' : 'No invoices match the current filters.'}
        </div>
      ) : (
        <div className="rounded-lg border divide-y">
          {filtered.map(inv => (
            <InvoiceRow key={inv.id} invoice={inv} onReview={handleReview} />
          ))}
        </div>
      )}

      {invoices.length > 0 && (
        <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
          <span className="inline-flex items-center gap-1.5"><FileText className="w-3.5 h-3.5" /> {invoices.length} total · {filtered.length} shown</span>
          <span>Approved total: <span className="font-medium text-foreground">{formatCurrency(totalAmount)}</span></span>
        </div>
      )}
    </Card>
  );
}