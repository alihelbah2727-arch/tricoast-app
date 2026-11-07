import React from 'react';
import { Link } from 'react-router-dom';
import { formatCurrency } from '@/lib/quoteUtils';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ExternalLink } from 'lucide-react';

const fmtDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value).slice(0, 10)
    : date.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' });
};

function FilterSelect({ label, value, onChange, options, placeholder }) {
  return (
    <div className="space-y-1">
      <Label className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="h-9 text-sm">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{placeholder}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/**
 * The inline Open Pipeline drill-down: the filters that narrow the opportunity
 * list (sales rep, quote creation date, store, renovation type) and the list of
 * contributing quotes themselves.
 */
export default function OpenPipelineDrilldown({ quotes = [], filters, onChange, options = {}, loading }) {
  const set = (key) => (value) => onChange({ ...filters, [key]: value });
  const salesReps = options.sales_reps || [];
  const stores = options.stores || [];
  const renovTypes = options.renovation_types || [];

  return (
    <div className="mt-4 border-t pt-4 space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="space-y-1">
          <Label className="text-[11px] uppercase tracking-wide text-muted-foreground">Created from</Label>
          <Input type="date" className="h-9 text-sm" value={filters.dateFrom} onChange={(e) => onChange({ ...filters, dateFrom: e.target.value })} />
        </div>
        <div className="space-y-1">
          <Label className="text-[11px] uppercase tracking-wide text-muted-foreground">Created to</Label>
          <Input type="date" className="h-9 text-sm" value={filters.dateTo} onChange={(e) => onChange({ ...filters, dateTo: e.target.value })} />
        </div>
        <FilterSelect label="Sales rep" value={filters.salesRep} onChange={set('salesRep')} options={salesReps} placeholder="All reps" />
        <FilterSelect label="Store" value={filters.store} onChange={set('store')} options={stores} placeholder="All stores" />
        <FilterSelect label="Renovation type" value={filters.renovationType} onChange={set('renovationType')} options={renovTypes} placeholder="All types" />
      </div>

      <div className="rounded-lg border overflow-hidden">
        <div className="hidden md:grid grid-cols-[1.1fr_1.6fr_1.1fr_0.9fr_0.9fr_0.8fr] gap-3 px-3 py-2 bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          <span>Quote</span>
          <span>Customer</span>
          <span>Sales rep</span>
          <span>Created</span>
          <span>Renovation</span>
          <span className="text-right">Value</span>
        </div>
        <div className="divide-y max-h-[420px] overflow-y-auto">
          {loading && <p className="px-3 py-8 text-center text-sm text-muted-foreground">Loading opportunities…</p>}
          {!loading && quotes.length === 0 && (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">No open opportunities match these filters.</p>
          )}
          {!loading && quotes.map((quote) => (
            <Link
              key={quote.id}
              to={`/quote/${quote.id}`}
              className="grid grid-cols-1 md:grid-cols-[1.1fr_1.6fr_1.1fr_0.9fr_0.9fr_0.8fr] gap-1 md:gap-3 px-3 py-2.5 text-sm hover:bg-muted/40 transition-colors"
            >
              <span className="font-medium flex items-center gap-1.5 min-w-0">
                <span className="truncate">{quote.quote_number || 'Untitled'}</span>
                <ExternalLink className="w-3 h-3 text-muted-foreground shrink-0" />
              </span>
              <span className="truncate text-muted-foreground">{quote.customer_name || '—'}</span>
              <span className="truncate text-muted-foreground">{quote.sales_rep_name || '—'}</span>
              <span className="text-muted-foreground tabular-nums">{fmtDate(quote.created_date)}</span>
              <span className="truncate text-muted-foreground">{quote.renovation_type || '—'}</span>
              <span className="md:text-right font-semibold tabular-nums">{formatCurrency(quote.pipeline_value || 0)}</span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}