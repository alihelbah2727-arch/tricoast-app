import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Loader2, Plus, RefreshCw, ShieldCheck } from 'lucide-react';
import { EmptyState } from '@/components/qa/QAMetric';
import QAReleaseCard from '@/components/qa/QAReleaseCard';
import QAReleaseDialog from '@/components/qa/QAReleaseDialog';
import { useQASettings } from '@/lib/useQASettings';
import { useAuth } from '@/lib/AuthContext';
import { canApproveRelease, canManageRelease } from '@/lib/releaseGate';

/**
 * The Release Gate tab. Opening it evaluates every release against the real QA
 * results and the linked GitHub commit — the evaluation itself is recorded on
 * each release, so the verdict is never a client-side guess.
 */
export default function QAReleasesTab() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const qa = useQASettings();
  const [creating, setCreating] = useState(false);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['qa-releases'],
    queryFn: async () => {
      const res = await base44.functions.invoke('evaluateReleaseGate', {});
      return res?.data || {};
    },
    staleTime: 15000,
  });

  const releases = data?.releases || [];
  const errors = data?.errors || [];
  const canApprove = canApproveRelease(user, qa.itManagerEmails);
  const canManage = canManageRelease(user, qa.itManagerEmails);

  const applyUpdated = (updated) => {
    if (updated) {
      queryClient.setQueryData(['qa-releases'], (prev) => Object.assign({}, prev || {}, {
        releases: (prev?.releases || []).map((row) => (row.id === updated.id ? updated : row)),
      }));
    } else {
      queryClient.invalidateQueries({ queryKey: ['qa-releases'] });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-foreground">Release Gate</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Each release is judged from its own QA results, the required Playwright run and the commit it is built from. Approval records
            the QA sign-off only — it never deploys or publishes the application.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            {isFetching ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1.5 h-3.5 w-3.5" />}
            Re-evaluate all
          </Button>
          {canManage ? (
            <Button size="sm" onClick={() => setCreating(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Open a release
            </Button>
          ) : null}
        </div>
      </div>

      {errors.length > 0 ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
          {errors.map((row) => <p key={row.id}>{row.version || row.id}: {row.error}</p>)}
        </div>
      ) : null}

      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : releases.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="No release is being gated"
          description="Open a release to evaluate the gating criteria against your QA results."
        />
      ) : (
        <div className="space-y-4">
          {releases.map((release) => (
            <QAReleaseCard
              key={release.id}
              release={release}
              canApprove={canApprove}
              canManage={canManage}
              onChanged={applyUpdated}
            />
          ))}
        </div>
      )}

      <QAReleaseDialog open={creating} onOpenChange={setCreating} onSaved={() => queryClient.invalidateQueries({ queryKey: ['qa-releases'] })} />
    </div>
  );
}