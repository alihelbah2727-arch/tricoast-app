import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { AlertTriangle, AlertCircle, Clock, ArrowRight, Package, CalendarClock } from 'lucide-react';

export default function ActionRequiredPanel() {
  const navigate = useNavigate();

  const { data: counts, isLoading } = useQuery({
    queryKey: ['operations-action-required'],
    queryFn: async () => {
      const [materialOrders, quotes, escalations] = await Promise.all([
        base44.entities.MaterialOrder.list(),
        base44.entities.Quote.list(),
        base44.entities.Escalation.list(),
      ]);

      // Pending PO Approvals: Material orders with status "Incomplete" or awaiting attention
      const pendingPOs = materialOrders.filter(
        mo => mo.status === 'Incomplete' || mo.status === 'Pending'
      ).length;

      // Scheduling Bottlenecks: Sold quotes that are not scheduling_ready
      const schedulingBottlenecks = quotes.filter(
        q => q.status === 'Sold' && !q.scheduling_ready
      ).length;

      // Escalation Alerts: Open escalations with High/Critical priority
      const criticalEscalations = escalations.filter(
        e => e.status === 'Open' && ['High', 'Critical'].includes(e.priority)
      ).length;

      const openEscalations = escalations.filter(e => e.status === 'Open').length;

      return {
        pendingPOs,
        schedulingBottlenecks,
        criticalEscalations,
        openEscalations,
      };
    },
    refetchInterval: 300000, // Refetch every 5 minutes
  });

  if (isLoading) {
    return (
      <Card className="p-6 bg-gradient-to-r from-red-50 to-orange-50 border-red-200">
        <div className="text-center text-muted-foreground">Loading action items...</div>
      </Card>
    );
  }

  const hasActionItems = counts && (counts.pendingPOs > 0 || counts.schedulingBottlenecks > 0 || counts.criticalEscalations > 0);

  if (!hasActionItems) {
    return (
      <Card className="p-6 bg-gradient-to-r from-emerald-50 to-green-50 border-emerald-200">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-emerald-100">
            <AlertCircle className="w-5 h-5 text-emerald-600" />
          </div>
          <div>
            <h3 className="font-semibold text-emerald-900">All Caught Up!</h3>
            <p className="text-sm text-emerald-700">No urgent action items requiring attention.</p>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-6 bg-gradient-to-r from-red-50 to-orange-50 border-red-200">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-red-100">
            <AlertTriangle className="w-6 h-6 text-red-600" />
          </div>
          <div>
            <h3 className="font-semibold text-red-900 text-lg">Action Required</h3>
            <p className="text-sm text-red-700">Items needing your immediate attention</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Pending PO Approvals */}
        {counts?.pendingPOs > 0 && (
          <div
            className="p-4 bg-white rounded-xl border border-red-100 cursor-pointer hover:shadow-md transition-shadow"
            onClick={() => navigate('/material-orders')}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Package className="w-5 h-5 text-red-600" />
                <span className="text-sm font-medium text-red-700">Pending POs</span>
              </div>
              <ArrowRight className="w-4 h-4 text-red-400 opacity-0 hover:opacity-100 transition-opacity" />
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-3xl font-bold text-red-900">{counts.pendingPOs}</span>
              <span className="text-xs text-red-600">incomplete orders</span>
            </div>
          </div>
        )}

        {/* Scheduling Bottlenecks */}
        {counts?.schedulingBottlenecks > 0 && (
          <div
            className="p-4 bg-white rounded-xl border border-orange-100 cursor-pointer hover:shadow-md transition-shadow"
            onClick={() => navigate('/scheduling')}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-5 h-5 text-orange-600" />
                <span className="text-sm font-medium text-orange-700">Not Ready</span>
              </div>
              <ArrowRight className="w-4 h-4 text-orange-400 opacity-0 hover:opacity-100 transition-opacity" />
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-3xl font-bold text-orange-900">{counts.schedulingBottlenecks}</span>
              <span className="text-xs text-orange-600">projects blocked</span>
            </div>
          </div>
        )}

        {/* Critical Escalations */}
        {counts?.criticalEscalations > 0 && (
          <div
            className="p-4 bg-white rounded-xl border border-red-100 cursor-pointer hover:shadow-md transition-shadow"
            onClick={() => navigate('/escalations')}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-red-600" />
                <span className="text-sm font-medium text-red-700">Critical</span>
              </div>
              <ArrowRight className="w-4 h-4 text-red-400 opacity-0 hover:opacity-100 transition-opacity" />
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-3xl font-bold text-red-900">{counts.criticalEscalations}</span>
              <span className="text-xs text-red-600">high priority</span>
            </div>
          </div>
        )}
      </div>

      {/* Footer Summary */}
      <div className="mt-4 pt-4 border-t border-red-100 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs text-red-700">
          <Clock className="w-3.5 h-3.5" />
          <span>Updated 5 minutes ago</span>
        </div>
        {counts?.openEscalations > 0 && (
          <button
            onClick={() => navigate('/escalations')}
            className="text-xs font-medium text-red-700 hover:text-red-900 hover:underline"
          >
            View all {counts.openEscalations} open escalations →
          </button>
        )}
      </div>
    </Card>
  );
}