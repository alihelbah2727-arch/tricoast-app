import React, { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PackagePlus, Package, Loader2, Clock, CheckCircle2, XCircle } from 'lucide-react';
import { format } from 'date-fns';
import { formatLocalDate } from '@/lib/dateUtils';
import MaterialRequestDialog from '@/components/quote/MaterialRequestDialog';

export default function MaterialRequestsPanel({ quotes }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [showDialog, setShowDialog] = useState(false);

  const isAdmin = user?.role === 'admin';

  const { data: requests = [], isLoading } = useQuery({
    queryKey: ['pm-material-requests', user?.email, isAdmin],
    queryFn: () =>
      base44.entities.MaterialRequest.filter(
        isAdmin ? {} : { requested_by_email: user.email },
        '-created_date',
        100
      ),
    enabled: !!user,
  });

  // Jobs available for the request picker — active sold jobs the PM can request for.
  const pickerJobs = useMemo(() => {
    const sold = (quotes || []).filter(
      (q) => ['Sold', 'Sold Paid in Full'].includes(q.status) && q.is_active !== false
    );
    if (isAdmin) return sold;
    return sold.filter(
      (q) => (q.project_manager_email || '').toLowerCase() === (user?.email || '').toLowerCase()
    );
  }, [quotes, user, isAdmin]);

  const pending = requests.filter((r) => r.status === 'pending');
  const recent = requests.slice(0, 8);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['pm-material-requests', user?.email, isAdmin] });

  return (
    <Card className="p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-lg bg-orange-50 text-orange-600">
            <Package className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-semibold">Material Requests</p>
            <p className="text-xs text-muted-foreground">
              {pending.length} pending · {requests.length} total
            </p>
          </div>
        </div>
        <Button size="sm" className="gap-1.5" onClick={() => setShowDialog(true)}>
          <PackagePlus className="w-4 h-4" /> New Request
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-6">
          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
        </div>
      ) : recent.length === 0 ? (
        <p className="text-xs text-muted-foreground italic py-4 text-center">
          No material requests yet. Click “New Request” to ask purchasing for a material.
        </p>
      ) : (
        <div className="space-y-2">
          {recent.map((r) => (
            <div
              key={r.id}
              className="flex items-start justify-between gap-3 text-xs border rounded-lg px-3 py-2"
            >
              <div className="min-w-0">
                <p className="font-medium truncate">
                  {r.material_name}{' '}
                  <span className="text-muted-foreground">×{r.quantity} {r.qty_unit}</span>
                </p>
                <p className="text-muted-foreground truncate">
                  {r.customer_name} · {r.quote_number}
                </p>
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                {r.status === 'pending' && (
                  <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 font-medium flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Pending
                  </span>
                )}
                {r.status === 'fulfilled' && (
                  <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-medium flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Fulfilled
                  </span>
                )}
                {r.status === 'cancelled' && (
                  <span className="px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium flex items-center gap-1">
                    <XCircle className="w-3 h-3" /> Cancelled
                  </span>
                )}
                {r.needed_by_date && (
                  <span className="text-muted-foreground">
                    Need: {formatLocalDate(r.needed_by_date, 'MMM d')}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <MaterialRequestDialog
        open={showDialog}
        onClose={() => { setShowDialog(false); refresh(); }}
        jobs={pickerJobs}
        onSubmitted={refresh}
      />
    </Card>
  );
}