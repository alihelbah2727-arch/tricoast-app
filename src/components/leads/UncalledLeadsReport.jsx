import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PhoneCall, RefreshCw, AlertTriangle, PhoneOff, Ban, Store, UserX, Clock, Zap, Search } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { formatPersonName } from '@/lib/displayName';

const REASON_META = {
  no_phone: { label: 'Missing Phone', Icon: PhoneOff, tone: 'red' },
  do_not_call: { label: 'Do Not Call', Icon: Ban, tone: 'red' },
  store_not_enabled: { label: 'Store Not Enabled', Icon: Store, tone: 'orange' },
  no_consultant: { label: 'No Consultant', Icon: UserX, tone: 'orange' },
  routing_exception: { label: 'Routing Exception', Icon: AlertTriangle, tone: 'orange' },
  enqueue_failed: { label: 'Enqueue Failed', Icon: Zap, tone: 'red' },
  call_attempts_failed: { label: 'Call Attempts Failed', Icon: PhoneOff, tone: 'orange' },
  queued_waiting: { label: 'Queued, Waiting', Icon: Clock, tone: 'blue' },
};

const TONE_STYLES = {
  red: { badge: 'bg-red-50 text-red-700 border-red-200', card: 'border-red-200 bg-red-50/50' },
  orange: { badge: 'bg-orange-50 text-orange-700 border-orange-200', card: 'border-orange-200 bg-orange-50/50' },
  blue: { badge: 'bg-blue-50 text-blue-700 border-blue-200', card: 'border-blue-200 bg-blue-50/50' },
  gray: { badge: 'bg-gray-50 text-gray-700 border-gray-200', card: 'border-gray-200 bg-gray-50/50' },
};

export default function UncalledLeadsReport() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [reasonFilter, setReasonFilter] = useState('');
  const [busyId, setBusyId] = useState('');

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['uncalledLeadsReport'],
    queryFn: async () => {
      const res = await base44.functions.invoke('getUncalledLeadsReport', { days: 14 });
      return res?.data || res;
    },
  });

  const report = data?.report || [];
  const summary = data?.summary || {};
  const settings = data?.settings || {};

  const filtered = report.filter((r) => {
    if (reasonFilter && r.reason_category !== reasonFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        (r.customer_name || '').toLowerCase().includes(q) ||
        (r.booking_id || '').toLowerCase().includes(q) ||
        (r.store_number || '').toLowerCase().includes(q) ||
        (r.assigned_to_email || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const enqueue = async (lead) => {
    setBusyId(lead.lead_id);
    try {
      const res = await base44.functions.invoke('enqueueLeadForAICall', {
        lead_id: lead.lead_id,
        source: 'manual_queue',
      });
      const d = res?.data || res;
      if (d?.ok) {
        toast.success(`${lead.customer_name} enqueued for AI call`);
        qc.invalidateQueries({ queryKey: ['uncalledLeadsReport'] });
      } else {
        toast.error(`Enqueue failed: ${d?.reason || d?.error || 'unknown'}`);
      }
    } catch (e) {
      toast.error(`Enqueue failed: ${e.message || 'error'}`);
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="space-y-5">
      {/* Settings banner */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2.5 rounded-lg border border-border bg-muted/30 text-xs text-muted-foreground sm:px-4">
        <span className={`inline-flex items-center gap-1.5 font-semibold ${settings.automatic_calling_enabled ? 'text-green-600' : 'text-red-600'}`}>
          <span className={`w-2 h-2 rounded-full ${settings.automatic_calling_enabled ? 'bg-green-500' : 'bg-red-500'}`} />
          AI Calling {settings.automatic_calling_enabled ? 'Enabled' : 'Disabled'}
        </span>
        <span className="text-border">|</span>
        <span>Store filter: {settings.store_filter_enabled ? 'On' : 'Off'}</span>
        {settings.store_filter_enabled && (
          <span className="text-muted-foreground/70">({(settings.allowed_store_numbers || []).length} stores allowed)</span>
        )}
      </div>

      {/* Summary cards by reason */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {Object.entries(REASON_META).map(([key, meta]) => {
          const count = summary[key] || 0;
          const tone = TONE_STYLES[meta.tone];
          return (
            <button
              key={key}
              type="button"
              onClick={() => setReasonFilter(reasonFilter === key ? '' : key)}
              className={`text-left p-3 rounded-xl border transition-all ${tone.card} ${reasonFilter === key ? 'ring-2 ring-primary' : 'hover:shadow-sm'}`}
            >
              <div className="flex items-center justify-between">
                <meta.Icon className={`w-4 h-4 ${meta.tone === 'red' ? 'text-red-500' : meta.tone === 'orange' ? 'text-orange-500' : 'text-blue-500'}`} />
                <span className="text-2xl font-bold text-foreground">{count}</span>
              </div>
              <p className="mt-1.5 text-xs font-medium text-muted-foreground">{meta.label}</p>
            </button>
          );
        })}
      </div>

      {/* Search + refresh */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search name, lead #, store, rep..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        {reasonFilter && (
          <Button variant="outline" size="sm" onClick={() => setReasonFilter('')}>
            Clear filter: {REASON_META[reasonFilter]?.label}
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isLoading}>
          <RefreshCw className={`w-4 h-4 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      {/* Report table */}
      <div className="overflow-hidden border border-border rounded-xl bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-muted/50 text-muted-foreground text-left font-semibold">
                <th className="px-3 py-2.5">Received</th>
                <th className="px-3 py-2.5">Lead #</th>
                <th className="px-3 py-2.5">Customer</th>
                <th className="px-3 py-2.5">Store</th>
                <th className="px-3 py-2.5">Type</th>
                <th className="px-3 py-2.5">Assigned To</th>
                <th className="px-3 py-2.5">Reason Not Called</th>
                <th className="px-3 py-2.5">Attempts</th>
                <th className="px-3 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((r) => {
                const meta = REASON_META[r.reason_category] || { label: r.reason, tone: 'gray' };
                const tone = TONE_STYLES[meta.tone] || TONE_STYLES.gray;
                return (
                  <tr key={r.lead_id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                      {r.created_date ? format(new Date(r.created_date), 'MMM d, HH:mm') : '—'}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-medium">{r.booking_id || r.lead_number || '—'}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-foreground">{r.customer_name || '—'}</div>
                      {r.phone && <div className="text-muted-foreground text-[10px]">{r.phone}</div>}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">{r.store_number || '—'}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">{r.lead_type || r.renovation_type || '—'}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">{formatPersonName(r.assigned_to_name) || r.assigned_to_email || '—'}</td>
                    <td className="px-3 py-2.5">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${tone.badge}`}>
                        <meta.Icon className="w-3 h-3" />
                        {r.reason}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">{r.call_attempts || 0}</td>
                    <td className="px-3 py-2.5 text-right">
                      {r.can_enqueue ? (
                        <Button
                          size="sm"
                          variant="default"
                          disabled={busyId === r.lead_id}
                          onClick={() => enqueue(r)}
                          className="h-7 text-[11px] gap-1"
                        >
                          {busyId === r.lead_id ? (
                            <RefreshCw className="w-3 h-3 animate-spin" />
                          ) : (
                            <PhoneCall className="w-3 h-3" />
                          )}
                          Enqueue
                        </Button>
                      ) : r.queue_status ? (
                        <span className="text-[10px] text-muted-foreground">In queue: {r.queue_status}</span>
                      ) : (
                        <span className="text-[10px] text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!isLoading && filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-3 py-10 text-center text-muted-foreground">
                    {report.length === 0 ? 'All recent leads have been called by the AI agent.' : 'No leads match the current filter.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {filtered.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Showing {filtered.length} of {report.length} uncalled lead{report.length !== 1 ? 's' : ''} (last 14 days, New/Pending status).
        </p>
      )}
    </div>
  );
}