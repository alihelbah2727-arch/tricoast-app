import React, { useMemo } from 'react';
import { Card } from '@/components/ui/card';
import { Star, Clock, AlertCircle, CheckCircle2, XCircle } from 'lucide-react';

export default function VocPerformanceCard({ soldQuotes = [] }) {
  const stats = useMemo(() => {
    const vocQuotes = soldQuotes.filter(q => q.voc_review_status && q.voc_review_status !== 'none');

    const pending = soldQuotes.filter(q => q.voc_review_status === 'requested');
    const approved = vocQuotes.filter(q => q.voc_review_status === 'approved');
    const declined = vocQuotes.filter(q => q.voc_review_status === 'declined');

    // Avg response time in hours (for responded ones)
    const responded = vocQuotes.filter(q =>
      (q.voc_review_status === 'approved' || q.voc_review_status === 'declined') &&
      q.voc_review_requested_at && q.voc_review_responded_at
    );
    let avgResponseHours = null;
    if (responded.length > 0) {
      const totalMs = responded.reduce((sum, q) => {
        return sum + (new Date(q.voc_review_responded_at) - new Date(q.voc_review_requested_at));
      }, 0);
      avgResponseHours = Math.round(totalMs / responded.length / (1000 * 60 * 60));
    }

    // PM breakdown
    const pmMap = {};
    pending.forEach(q => {
      const pm = q.project_manager_name || q.project_manager_email || 'Unassigned';
      if (!pmMap[pm]) pmMap[pm] = { name: pm, pending: 0 };
      pmMap[pm].pending++;
    });

    return {
      pending: pending.length,
      approved: approved.length,
      declined: declined.length,
      total: vocQuotes.length,
      avgResponseHours,
      pmPending: Object.values(pmMap).sort((a, b) => b.pending - a.pending),
    };
  }, [soldQuotes]);

  const formatResponseTime = (hours) => {
    if (hours === null) return 'N/A';
    if (hours < 1) return '< 1h';
    if (hours < 24) return `${hours}h`;
    return `${Math.round(hours / 24)}d`;
  };

  return (
    <Card className="p-5">
      <div className="flex items-center gap-2 mb-4">
        <Star className="w-4 h-4 text-amber-500" />
        <h3 className="text-sm font-semibold">VOC Review Performance</h3>
      </div>

      {/* Summary row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
        <div className="bg-amber-50 rounded-lg p-3 text-center">
          <p className="text-xl font-bold text-amber-700">{stats.pending}</p>
          <p className="text-xs text-amber-600 mt-0.5">Awaiting PM</p>
        </div>
        <div className="bg-emerald-50 rounded-lg p-3 text-center">
          <p className="text-xl font-bold text-emerald-700">{stats.approved}</p>
          <p className="text-xs text-emerald-600 mt-0.5">Approved</p>
        </div>
        <div className="bg-red-50 rounded-lg p-3 text-center">
          <p className="text-xl font-bold text-red-700">{stats.declined}</p>
          <p className="text-xs text-red-600 mt-0.5">Declined</p>
        </div>
        <div className="bg-blue-50 rounded-lg p-3 text-center">
          <p className="text-xl font-bold text-blue-700">{formatResponseTime(stats.avgResponseHours)}</p>
          <p className="text-xs text-blue-600 mt-0.5">Avg Response</p>
        </div>
      </div>

      {/* PM breakdown */}
      {stats.pmPending.length > 0 ? (
        <div>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Pending by PM</p>
          <div className="space-y-1.5">
            {stats.pmPending.map(pm => (
              <div key={pm.name} className="flex items-center justify-between text-sm">
                <span className="text-foreground truncate">{pm.name}</span>
                <span className="flex items-center gap-1 text-amber-600 font-medium shrink-0">
                  <AlertCircle className="w-3 h-3" />
                  {pm.pending} pending
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground text-center py-2 flex items-center justify-center gap-1">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
          No pending VOC reviews
        </p>
      )}
    </Card>
  );
}