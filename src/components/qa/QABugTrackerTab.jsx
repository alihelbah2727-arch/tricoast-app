import React, { useEffect, useMemo, useState } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Bug, Plus, Search, Loader2 } from 'lucide-react';
import { BUG_SEVERITIES, BUG_STATUSES, ENVIRONMENTS, OPEN_BUG_STATUSES } from '@/lib/qaConfig';
import { BugStatusBadge, SeverityBadge, EnvironmentBadge, EmptyState } from '@/components/qa/QAMetric';
import QABugFormDialog from '@/components/qa/QABugFormDialog';
import QABugDetailDialog from '@/components/qa/QABugDetailDialog';
import { useQASettings } from '@/lib/useQASettings';

const PAGE_SIZE = 25;

function buildQuery(filters) {
  const query = { is_deleted: { $ne: true } };
  if (filters.status === 'open') query.status = { $in: OPEN_BUG_STATUSES };
  else if (filters.status !== 'all') query.status = filters.status;
  if (filters.severity !== 'all') query.severity = filters.severity;
  if (filters.module !== 'all') query.module = filters.module;
  if (filters.environment !== 'all') query.environment = filters.environment;
  if (filters.search.trim()) query.title = { $regex: filters.search.trim() };
  return query;
}

export default function QABugTrackerTab({ initialBugId, contextDefaults }) {
  const qa = useQASettings();
  const queryClient = useQueryClient();
  const [filters, setFilters] = useState({ status: 'open', severity: 'all', module: 'all', environment: 'all', search: '' });
  const [searchDraft, setSearchDraft] = useState('');
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState(null);

  const { data, isLoading, isFetchingNextPage, hasNextPage, fetchNextPage, refetch } = useInfiniteQuery({
    queryKey: ['qa-bugs', filters],
    queryFn: ({ pageParam }) =>
      base44.entities.QABug.filter(buildQuery(filters), {
        sort: '-created_date',
        limit: PAGE_SIZE,
        ...(pageParam ? { cursor: pageParam } : {}),
      }),
    initialPageParam: null,
    getNextPageParam: (lastPage) => (lastPage?.has_more ? lastPage.next_cursor : undefined),
  });

  const bugs = useMemo(() => (data?.pages || []).flatMap((page) => page?.items || []), [data]);

  // Deep link from a notification: open that bug straight away.
  useEffect(() => {
    if (!initialBugId) return;
    let cancelled = false;
    (async () => {
      try {
        const bug = await base44.entities.QABug.get(initialBugId);
        if (!cancelled && bug) setSelected(bug);
      } catch (error) {
        // the bug may have been archived — nothing to open
      }
    })();
    return () => { cancelled = true; };
  }, [initialBugId]);

  const refresh = async () => {
    await refetch();
    queryClient.invalidateQueries({ queryKey: ['qa-overview'] });
  };

  const applySearch = () => setFilters((prev) => ({ ...prev, search: searchDraft }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={filters.status} onValueChange={(v) => setFilters((p) => ({ ...p, status: v }))}>
          <SelectTrigger className="w-[170px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="open">Open bugs</SelectItem>
            <SelectItem value="all">All statuses</SelectItem>
            {BUG_STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={filters.severity} onValueChange={(v) => setFilters((p) => ({ ...p, severity: v }))}>
          <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All severities</SelectItem>
            {BUG_SEVERITIES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={filters.module} onValueChange={(v) => setFilters((p) => ({ ...p, module: v }))}>
          <SelectTrigger className="w-[170px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All modules</SelectItem>
            {qa.modules.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={filters.environment} onValueChange={(v) => setFilters((p) => ({ ...p, environment: v }))}>
          <SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All environments</SelectItem>
            {ENVIRONMENTS.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}
          </SelectContent>
        </Select>

        <div className="flex min-w-[200px] flex-1 items-center gap-2">
          <Input
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') applySearch(); }}
            placeholder="Search bug titles"
          />
          <Button variant="outline" size="icon" onClick={applySearch} aria-label="Search">
            <Search className="w-4 h-4" />
          </Button>
        </div>

        <Button onClick={() => setCreating(true)}>
          <Plus className="w-4 h-4 mr-1.5" /> Report bug
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>
      ) : bugs.length === 0 ? (
        <EmptyState icon={Bug} title="No bugs match these filters" description="Report a bug to start tracking defects." />
      ) : (
        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          {bugs.map((bug) => (
            <button
              key={bug.id}
              onClick={() => setSelected(bug)}
              className="flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-3 text-left transition-colors hover:bg-muted/40 sm:px-4"
            >
              <span className="font-mono text-xs text-muted-foreground">{bug.bug_id || 'BUG'}</span>
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{bug.title}</span>
              <SeverityBadge severity={bug.severity} />
              <BugStatusBadge status={bug.status} />
              <EnvironmentBadge environment={bug.environment} />
              <span className="hidden text-xs text-muted-foreground sm:inline">{bug.module}</span>
              <span className="hidden text-xs text-muted-foreground md:inline">
                {bug.assigned_developer_name || bug.assigned_developer_email || 'Unassigned'}
              </span>
              <span className="w-full text-xs text-muted-foreground sm:w-auto">
                {bug.created_date ? new Date(bug.created_date).toLocaleDateString() : ''}
                {bug.reported_by_name ? ` · ${bug.reported_by_name}` : ''}
              </span>
            </button>
          ))}
        </div>
      )}

      {hasNextPage && (
        <div className="flex justify-center">
          <Button variant="outline" onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>
            {isFetchingNextPage ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
            Load more
          </Button>
        </div>
      )}

      <QABugFormDialog
        open={creating}
        onOpenChange={setCreating}
        context={contextDefaults}
        onSaved={refresh}
      />

      <QABugDetailDialog
        bug={selected}
        open={!!selected}
        onOpenChange={(next) => { if (!next) setSelected(null); }}
        onChanged={async () => {
          await refresh();
          if (selected) {
            try {
              const fresh = await base44.entities.QABug.get(selected.id);
              setSelected(fresh);
            } catch (error) {
              setSelected(null);
            }
          }
        }}
      />
    </div>
  );
}