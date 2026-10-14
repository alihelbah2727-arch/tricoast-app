import React, { useMemo, useState } from 'react';
import { format, differenceInCalendarDays } from 'date-fns';
import { Package, Send, Search, Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import useTrackerData from './useTrackerData';

const fmt = (d) => (d ? format(new Date(`${String(d).slice(0, 10)}T12:00:00`), 'MMM d, yyyy') : '—');

function EtaBadge({ eta, delivered }) {
  if (delivered) return <span className="text-xs px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">Delivered</span>;
  if (!eta) return <span className="text-xs px-1.5 py-0.5 rounded bg-red-50 text-red-700">No ETA</span>;
  const days = differenceInCalendarDays(new Date(`${String(eta).slice(0, 10)}T12:00:00`), new Date());
  if (days < 0) return <span className="text-xs px-1.5 py-0.5 rounded bg-red-50 text-red-700">{Math.abs(days)}d overdue</span>;
  if (days <= 3) return <span className="text-xs px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">{days === 0 ? 'Today' : `in ${days}d`}</span>;
  return <span className="text-xs px-1.5 py-0.5 rounded bg-blue-50 text-blue-700">in {days}d</span>;
}

function FilterChips({ value, onChange, options }) {
  return (
    <div className="flex items-center gap-1 p-1 rounded-lg bg-muted/40 border border-border">
      {options.map(o => (
        <button
          key={o.key}
          onClick={() => onChange(o.key)}
          className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all ${value === o.key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-muted'}`}
        >{o.label}</button>
      ))}
    </div>
  );
}

export default function MaterialsPOTracker({ onOpenJob }) {
  const [tab, setTab] = useState('eta');
  const [etaFilter, setEtaFilter] = useState('open');
  const [poFilter, setPoFilter] = useState('all');
  const [search, setSearch] = useState('');
  const { data, isLoading } = useTrackerData();

  const quoteById = useMemo(() => {
    const m = new Map();
    (data?.quotes || []).forEach(q => m.set(q.id, q));
    return m;
  }, [data]);

  // Online materials on any live job (not cancelled / merged / archived-deleted).
  const etaRows = useMemo(() => (data?.onlineLines || [])
    .map(m => ({ ...m, quote: quoteById.get(m.quote_id) || null, delivered: m.online_order_status === 'Delivered' || m.received_on_site }))
    .filter(m => m.quote && !['Cancelled', 'Merged'].includes(m.quote.status) && !m.quote.is_deleted)
    .sort((a, b) => (a.eta || '9999').localeCompare(b.eta || '9999')), [data, quoteById]);

  // POs on live jobs, plus standalone POs (no job) that have been sent,
  // so every PO that went out shows up here.
  const poRows = useMemo(() => (data?.orders || [])
    .map(o => ({
      ...o,
      quote: o.quote_id ? quoteById.get(o.quote_id) || null : null,
      sentDate: o.po_email_sent_date || o.final_order_sent_date || null,
    }))
    .filter(o => (o.quote_id ? (!!o.quote && !['Cancelled', 'Merged'].includes(o.quote.status) && !o.quote.is_deleted) : !!o.sentDate))
    .sort((a, b) => (b.sentDate || '').localeCompare(a.sentDate || '')), [data, quoteById]);

  const q = search.trim().toLowerCase();
  const matchesQuote = (quote) => !q || [quote?.quote_number, quote?.customer_name, quote?.customer_address].some(v => (v || '').toLowerCase().includes(q));
  const matchesPo = (r) => !q || matchesQuote(r.quote) || [r.order_number, r.vendor_name, r.customer_name].some(v => (v || '').toLowerCase().includes(q));

  const etaShown = etaRows.filter(r => {
    if (!matchesQuote(r.quote)) return false;
    if (etaFilter === 'open') return !r.delivered;
    if (etaFilter === 'missing') return !r.eta && !r.delivered;
    if (etaFilter === 'delivered') return r.delivered;
    return true;
  });
  const poShown = poRows.filter(r => {
    if (!matchesPo(r)) return false;
    if (poFilter === 'sent') return !!r.sentDate;
    if (poFilter === 'not_sent') return !r.sentDate;
    return true;
  });

  const missingCount = etaRows.filter(r => !r.eta && !r.delivered).length;
  const openCount = etaRows.filter(r => !r.delivered).length;
  const sentCount = poRows.filter(r => r.sentDate).length;

  if (isLoading) {
    return <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>;
  }

  return (
    <div className="mt-3 border border-border rounded-lg bg-card overflow-hidden">
      <div className="px-3 py-2 border-b bg-muted/30 flex flex-wrap items-center gap-2 justify-between">
        <div className="flex items-center gap-2 flex-wrap">
          <FilterChips
            value={tab}
            onChange={setTab}
            options={[
              { key: 'eta', label: `Material ETAs (${openCount})` },
              { key: 'po', label: `POs Sent (${sentCount}/${poRows.length})` },
            ]}
          />
          {tab === 'eta' ? (
            <FilterChips
              value={etaFilter}
              onChange={setEtaFilter}
              options={[
                { key: 'open', label: 'Not delivered' },
                { key: 'missing', label: `Missing ETA (${missingCount})` },
                { key: 'delivered', label: 'Delivered' },
                { key: 'all', label: 'All' },
              ]}
            />
          ) : (
            <FilterChips
              value={poFilter}
              onChange={setPoFilter}
              options={[
                { key: 'all', label: 'All' },
                { key: 'sent', label: 'Sent' },
                { key: 'not_sent', label: 'Not sent' },
              ]}
            />
          )}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search job, customer, address" className="h-8 text-xs pl-7" />
        </div>
      </div>

      <div className="overflow-x-auto">
        {tab === 'eta' ? (
          <table className="w-full text-xs">
            <thead className="bg-muted/20 text-muted-foreground">
              <tr>
                <th className="text-left font-medium px-3 py-2">Job</th>
                <th className="text-left font-medium px-3 py-2">Material</th>
                <th className="text-left font-medium px-3 py-2">SKU</th>
                <th className="text-left font-medium px-3 py-2">Vendor</th>
                <th className="text-left font-medium px-3 py-2">Ordered</th>
                <th className="text-left font-medium px-3 py-2">ETA</th>
                <th className="text-left font-medium px-3 py-2">Status</th>
                <th className="text-left font-medium px-3 py-2">Job Start</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {etaShown.map(r => (
                <tr key={r.id} className="hover:bg-muted/30">
                  <td className="px-3 py-2">
                    <button onClick={() => onOpenJob(r.quote)} className="text-primary hover:underline font-medium">{r.quote.quote_number}</button>
                    <div className="text-muted-foreground">{r.quote.customer_name}</div>
                    {!['Sold', 'Sold Paid in Full'].includes(r.quote.status) && (
                      <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-muted text-muted-foreground">{r.quote.status}</span>
                    )}
                  </td>
                  <td className="px-3 py-2">{r.material}<span className="text-muted-foreground"> · {r.quantity ?? 1} {r.qty_unit || 'Each'}</span></td>
                  <td className="px-3 py-2 font-mono text-muted-foreground">{r.sku || '—'}</td>
                  <td className="px-3 py-2">{r.vendor_name || '—'}</td>
                  <td className="px-3 py-2">{fmt(r.online_order_date)}</td>
                  <td className="px-3 py-2 font-medium">{fmt(r.eta)}</td>
                  <td className="px-3 py-2"><EtaBadge eta={r.eta} delivered={r.delivered} /></td>
                  <td className="px-3 py-2">{fmt(r.quote.job_start_date)}</td>
                </tr>
              ))}
              {etaShown.length === 0 && (
                <tr><td colSpan={8} className="px-3 py-8 text-center text-muted-foreground"><Package className="w-5 h-5 mx-auto mb-1 opacity-50" />No online materials match.</td></tr>
              )}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-muted/20 text-muted-foreground">
              <tr>
                <th className="text-left font-medium px-3 py-2">Job</th>
                <th className="text-left font-medium px-3 py-2">PO #</th>
                <th className="text-left font-medium px-3 py-2">Vendor / Store</th>
                <th className="text-left font-medium px-3 py-2">PO Sent</th>
                <th className="text-left font-medium px-3 py-2">Vendor Order Placed</th>
                <th className="text-left font-medium px-3 py-2">Confirmation</th>
                <th className="text-left font-medium px-3 py-2">Status</th>
                <th className="text-left font-medium px-3 py-2">Job Start</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {poShown.map(r => (
                <tr key={r.id} className="hover:bg-muted/30">
                  <td className="px-3 py-2">
                    {r.quote ? (
                      <>
                        <button onClick={() => onOpenJob(r.quote)} className="text-primary hover:underline font-medium">{r.quote.quote_number}</button>
                        <div className="text-muted-foreground">{r.quote.customer_name}</div>
                      </>
                    ) : (
                      <>
                        <span className="px-1.5 py-0.5 rounded bg-muted text-muted-foreground">Standalone</span>
                        {r.customer_name && <div className="text-muted-foreground mt-0.5">{r.customer_name}</div>}
                      </>
                    )}
                  </td>
                  <td className="px-3 py-2 font-mono">{r.order_number || '—'}</td>
                  <td className="px-3 py-2">{r.vendor_name || r.target_store_name || '—'}</td>
                  <td className="px-3 py-2">
                    {r.sentDate
                      ? <span className="inline-flex items-center gap-1 text-emerald-700 font-medium"><Send className="w-3 h-3" />{fmt(r.sentDate)}</span>
                      : <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">Not sent</span>}
                  </td>
                  <td className="px-3 py-2">{fmt(r.finished_vendor_order_date || r.rough_vendor_order_date)}</td>
                  <td className="px-3 py-2">{fmt(r.order_confirmation_received_date)}</td>
                  <td className="px-3 py-2">{r.po_status || 'Pending'}</td>
                  <td className="px-3 py-2">{fmt(r.quote?.job_start_date)}</td>
                </tr>
              ))}
              {poShown.length === 0 && (
                <tr><td colSpan={8} className="px-3 py-8 text-center text-muted-foreground"><Send className="w-5 h-5 mx-auto mb-1 opacity-50" />No purchase orders match.</td></tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}