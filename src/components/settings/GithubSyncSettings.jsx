import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { GitBranch, RefreshCw, ExternalLink, CheckCircle2, AlertCircle, GitCommit } from 'lucide-react';
import GithubSyncTargetSettings from '@/components/settings/GithubSyncTargetSettings';

export default function GithubSyncSettings() {
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['githubCommitActivity'],
    queryFn: async () => {
      const res = await base44.functions.invoke('getGithubCommitActivity', {});
      return res.data;
    },
    staleTime: 30000,
    refetchOnWindowFocus: false
  });

  const commits = data?.commits || [];
  const nativeActive = data?.native_sync_active;
  const hasError = !!data?.error;

  return (
    <div className="space-y-5">
      <GithubSyncTargetSettings onSaved={() => refetch()} />

      <Card className="p-6">
        <div className="flex items-center justify-between mb-5 gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-primary/10">
              <GitBranch className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h2 className="text-lg font-semibold">GitHub Sync Activity</h2>
              <p className="text-sm text-muted-foreground">
                Recent commits pushed to {data?.repo || 'tritech647/Tricoast-Os'} on {data?.branch || 'main'}
              </p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching} className="gap-1.5">
            <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>

        {/* Connection status */}
        {hasError ? (
          <div className="flex items-start gap-2 p-3 rounded-lg mb-5 text-sm bg-destructive/10 text-destructive">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{data.error}</span>
          </div>
        ) : (
          <div
            className={`flex items-start gap-2 p-3 rounded-lg mb-5 text-sm ${
              nativeActive ? 'bg-emerald-500/10 text-emerald-700' : 'bg-amber-500/10 text-amber-700'
            }`}
          >
            {nativeActive ? <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> : <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />}
            <span>
              {nativeActive
                ? 'Native auto-sync webhook detected — saves should push to GitHub automatically.'
                : 'No Base44 webhook detected on the repo. Connect it from the Integrations page in the app dashboard to enable auto-sync on every save.'}
            </span>
          </div>
        )}

        {isLoading ? (
          <div className="flex justify-center py-10">
            <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
          </div>
        ) : !hasError && commits.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center">No commits found on this branch.</p>
        ) : (
          <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1">
            {commits.map((c) => (
              <div
                key={c.sha}
                className="flex items-start gap-3 p-3 bg-muted/40 rounded-lg hover:bg-muted/70 transition-colors"
              >
                {c.author_avatar ? (
                  <img src={c.author_avatar} alt={c.author} className="w-7 h-7 rounded-full mt-0.5" />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-primary/15 flex items-center justify-center mt-0.5">
                    <GitCommit className="w-4 h-4 text-primary" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{c.message}</p>
                  <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground flex-wrap">
                    <span className="font-mono">{c.sha}</span>
                    <span>·</span>
                    <span>{c.author_login || c.author}</span>
                    <span>·</span>
                    <span>{new Date(c.date).toLocaleString()}</span>
                    {c.verified && <span className="text-emerald-600">· verified</span>}
                  </div>
                </div>
                <a href={c.html_url} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground mt-0.5">
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}