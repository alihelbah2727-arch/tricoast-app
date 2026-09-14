import React, { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, Clock, CheckCircle2, XCircle, PackagePlus, Search, ExternalLink } from 'lucide-react';
import { format } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

const STATUS_STYLES = {
  pending: { bg: 'bg-amber-100', text: 'text-amber-700', icon: Clock, label: 'Pending' },
  fulfilled: { bg: 'bg-emerald-100', text: 'text-emerald-700', icon: CheckCircle2, label: 'Fulfilled' },
  cancelled: { bg: 'bg-slate-100', text: 'text-slate-600', icon: XCircle, label: 'Cancelled' },
};

export default function PurchasingMaterialRequests() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState('pending');
  const [search, setSearch] = useState('');
  const [updatingId, setUpdatingId] = useState(null);

  const { data: requests = [], isLoading } = useQuery({
    queryKey: ['purchasing-material-requests'],
    queryFn: () => base44.entities.MaterialRequest.list('-created_date', 500),
  });

  const counts = useMemo(() => {
    const c = { pending: 0, fulfilled: 0, cancelled: 0 };
    requests.forEach((r) => { if (c[r.status] !== undefined) c[r.status]++; });
    return c;
  }, [requests]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (r.material_name || '').toLowerCase().includes(q) ||
        (r.customer_name || '').toLowerCase().includes(q) ||
        (r.quote_number || '').toLowerCase().includes(q) ||
        (r.requested_by_name || '').toLowerCase().includes(q)
      );
    });
  }, [requests, statusFilter, search]);

  const updateStatus = async (req, status) => {
    setUpdatingId(req.id);
    try {
      await base44.entities.MaterialRequest.update(req.id, {
        status,
        fulfilled_by_email: status === 'fulfilled' ? undefined : null,
        fulfilled_at: status === 'fulfilled' ? new Date().toISOString() : null,
      });
      toast.success(status === 'fulfilled' ? 'Marked as fulfilled' : 'Request cancelled');
      queryClient.invalidateQueries({ queryKey: ['purchasing-material-requests'] });
    } catch (e) {
      toast.error(e?.response?.data?.error || 'Failed to update request');
    } finally {
      setUpdatingId(null);
    }
  };

  const FILTERS = [
    { id: 'pending', label: 'Pending', count: counts.pending },
    { id: 'fulfilled', label: 'Fulfilled', count: counts.fulfilled },
    { id: 'cancelled', label: 'Cancelled', count: counts.cancelled },
    { id: 'all', label: 'All', count: requests.length },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-lg bg-orange-50 text-orange-600">
            <PackagePlus className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">Material Requests from PMs</h2>
            <p className="text-xs text-muted-foreground">
              Project manager-submitted material requests. Each auto-created a line item on the job's material order.
            </p>
          </div>
        </div>
      </div>

      {/* Filter pills + search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 flex-wrap">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => setStatusFilter(f.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                statusFilter === f.id
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground hover:bg-muted/70'
              }`}
            >
              {f.label} ({f.count})
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search material, job, PM..."
            className="pl-8 h-9"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          No material requests match this filter.
        </Card>
      ) : (
        <div className="grid gap-2">
          {filtered.map((r) => {
            const st = STATUS_STYLES[r.status] || STATUS_STYLES.pending;
            const StatusIcon = st.icon;
            return (
              <Card key={r.id} className="p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-medium text-sm">
                        {r.material_name}
                        <span className="text-muted-foreground font-normal"> ×{r.quantity} {r.qty_unit}</span>
                      </p>
                      <span className={`px-1.5 py-0.5 rounded-full ${st.bg} ${st.text} font-medium text-xs flex items-center gap-1`}>
                        <StatusIcon className="w-3 h-3" /> {st.label}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      {r.customer_name} · {r.quote_number}
                      {r.renovation_type && ` · ${r.renovation_type}`}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Requested by {r.requested_by_name || r.requested_by_email}
                      {r.created_date && ` · ${format(new Date(r.created_date), 'MMM d, yyyy')}`}
                      {r.needed_by_date && ` · Need by ${format(new Date(r.needed_by_date), 'MMM d')}`}
                    </p>
                    {r.notes && (
                      <p className="text-xs text-muted-foreground mt-1.5 italic bg-muted/40 rounded px-2 py-1">
                        "{r.notes}"
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {r.status === 'pending' && (
                      <>
                        <Button
                          size="sm"
                          className="h-8 gap-1.5"
                          disabled={updatingId === r.id}
                          onClick={() => updateStatus(r, 'fulfilled')}
                        >
                          {updatingId === r.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                          Mark Fulfilled
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8"
                          disabled={updatingId === r.id}
                          onClick={() => updateStatus(r, 'cancelled')}
                        >
                          Cancel
                        </Button>
                      </>
                    )}
                    {r.material_order_id && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 gap-1.5"
                        onClick={() => navigate(`/material-order-edit/${r.material_order_id}`)}
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Order
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}