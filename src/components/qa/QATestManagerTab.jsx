import React, { useMemo, useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ClipboardCheck, Plus, Play, Pencil, Search, Loader2, History, ShieldCheck, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/lib/AuthContext';
import ConfirmDeleteDialog from '@/components/ui/ConfirmDeleteDialog';
import { ENVIRONMENTS, TEST_PRIORITIES, TEST_STATUSES, TEST_TYPES } from '@/lib/qaConfig';
import { PriorityBadge, TestStatusBadge, EnvironmentBadge, EmptyState, Tag } from '@/components/qa/QAMetric';
import QATestCaseDialog from '@/components/qa/QATestCaseDialog';
import QAExecuteDialog from '@/components/qa/QAExecuteDialog';
import QATestRunHistoryDialog from '@/components/qa/QATestRunHistoryDialog';
import QASignoffDialog from '@/components/qa/QASignoffDialog';
import QASignoffPill from '@/components/qa/QASignoffPill';
import QASignoffNudgeButton from '@/components/qa/QASignoffNudgeButton';
import { useQASettings } from '@/lib/useQASettings';

const PAGE_SIZE = 25;

function buildQuery(filters) {
  const query = { archived: { $ne: true } };
  if (filters.status !== 'all') query.status = filters.status;
  if (filters.module !== 'all') query.module = filters.module;
  if (filters.priority !== 'all') query.priority = filters.priority;
  if (filters.environment !== 'all') query.environment = filters.environment;
  if (filters.testType !== 'all') query.test_type = filters.testType;
  if (filters.search.trim()) query.title = { $regex: filters.search.trim() };
  return query;
}

export default function QATestManagerTab() {
  const qa = useQASettings();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  // Only an admin or data admin may remove a test case, matching the entity's own rules.
  const canDelete = user?.role === 'admin' || user?.role === 'data_admin';
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [filters, setFilters] = useState({ status: 'all', module: 'all', priority: 'all', environment: 'all', testType: 'all', search: '' });
  const [searchDraft, setSearchDraft] = useState('');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(null);
  const [executing, setExecuting] = useState(null);
  const [viewingHistory, setViewingHistory] = useState(null);
  const [signoffTarget, setSignoffTarget] = useState(null);

  const { data, isLoading, isFetchingNextPage, hasNextPage, fetchNextPage, refetch } = useInfiniteQuery({
    queryKey: ['qa-cases', filters],
    queryFn: ({ pageParam }) =>
      base44.entities.QATestCase.filter(buildQuery(filters), {
        sort: '-created_date',
        limit: PAGE_SIZE,
        ...(pageParam ? { cursor: pageParam } : {}),
      }),
    initialPageParam: null,
    getNextPageParam: (lastPage) => (lastPage?.has_more ? lastPage.next_cursor : undefined),
  });

  const cases = useMemo(() => (data?.pages || []).flatMap((page) => page?.items || []), [data]);
  const caseIds = useMemo(() => cases.map((row) => row.id).filter(Boolean), [cases]);

  // Latest sign-off request per test, so each row shows where it stands with the admin.
  const { data: signoffs = [], refetch: refetchSignoffs } = useQuery({
    queryKey: ['qa-signoffs', caseIds],
    queryFn: async () => {
      if (!caseIds.length) return [];
      const page = await base44.entities.QATestSignoff.filter(
        { test_case_id: { $in: caseIds } },
        { sort: '-requested_at', limit: 500 }
      );
      return Array.isArray(page) ? page : page?.items || [];
    },
    enabled: caseIds.length > 0,
  });

  const latestSignoff = useMemo(() => {
    // Pick each case's newest request by its own timestamp, so the row (and the
    // Nudge button) always acts on the request it actually displays.
    const stamp = (row) => {
      const time = new Date(row?.requested_at || row?.created_date || 0).getTime();
      return Number.isNaN(time) ? 0 : time;
    };
    const map = {};
    for (const signoff of signoffs) {
      if (!signoff.test_case_id) continue;
      const current = map[signoff.test_case_id];
      if (!current || stamp(signoff) > stamp(current)) map[signoff.test_case_id] = signoff;
    }
    return map;
  }, [signoffs]);

  const refresh = async () => {
    await refetch();
    await refetchSignoffs();
    queryClient.invalidateQueries({ queryKey: ['qa-signoffs'] });
    queryClient.invalidateQueries({ queryKey: ['qa-overview'] });
    // A recorded run lands in the Regression tab's recent-runs list, so refresh it too.
    queryClient.invalidateQueries({ queryKey: ['qa-manual-runs'] });
    queryClient.invalidateQueries({ queryKey: ['qa-run-history'] });
  };

  // Removing a test also clears its pending sign-off requests so no approval is
  // left waiting on a test that no longer exists.
  const deleteTestCase = async (testCase) => {
    setDeleteTarget(null);
    try {
      await base44.entities.QATestCase.delete(testCase.id);
      try {
        await base44.entities.QATestSignoff.deleteMany({ test_case_id: testCase.id, status: 'Pending' });
      } catch (error) {
        // the test itself is gone; a stale sign-off request is not worth failing the delete
      }
      if (editing?.id === testCase.id) setEditing(null);
      await refresh();
      toast.success(`${testCase.test_id || 'Test case'} deleted.`);
    } catch (error) {
      toast.error('Could not delete the test case.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={filters.status} onValueChange={(v) => setFilters((p) => ({ ...p, status: v }))}>
          <SelectTrigger className="w-[160px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {TEST_STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={filters.module} onValueChange={(v) => setFilters((p) => ({ ...p, module: v }))}>
          <SelectTrigger className="w-[170px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All modules</SelectItem>
            {qa.modules.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={filters.priority} onValueChange={(v) => setFilters((p) => ({ ...p, priority: v }))}>
          <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All priorities</SelectItem>
            {TEST_PRIORITIES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={filters.environment} onValueChange={(v) => setFilters((p) => ({ ...p, environment: v }))}>
          <SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All environments</SelectItem>
            {ENVIRONMENTS.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={filters.testType} onValueChange={(v) => setFilters((p) => ({ ...p, testType: v }))}>
          <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Manual + auto</SelectItem>
            {TEST_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>

        <div className="flex min-w-[190px] flex-1 items-center gap-2">
          <Input
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') setFilters((p) => ({ ...p, search: searchDraft })); }}
            placeholder="Search test titles"
          />
          <Button variant="outline" size="icon" onClick={() => setFilters((p) => ({ ...p, search: searchDraft }))} aria-label="Search">
            <Search className="w-4 h-4" />
          </Button>
        </div>

        <Button onClick={() => setCreating(true)}>
          <Plus className="w-4 h-4 mr-1.5" /> New test case
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>
      ) : cases.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title="No test cases yet" description="Create the first case to start building your suite." />
      ) : (
        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          {cases.map((testCase) => (
            <div key={testCase.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-3 sm:px-4">
              <span className="font-mono text-xs text-muted-foreground">{testCase.test_id || 'TC'}</span>
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{testCase.title}</span>
              <TestStatusBadge status={testCase.status} />
              <PriorityBadge priority={testCase.priority} />
              <EnvironmentBadge environment={testCase.environment} />
              <QASignoffPill signoff={latestSignoff[testCase.id]} />
              <Tag label={testCase.test_type || 'Manual'} className="bg-slate-100 text-slate-600" />
              <span className="hidden text-xs text-muted-foreground lg:inline">{testCase.module}</span>
              <span className="hidden text-xs text-muted-foreground lg:inline">
                {testCase.tester_name || testCase.tester_email || 'Unassigned'}
              </span>
              <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                <Button size="sm" variant="outline" onClick={() => setViewingHistory(testCase)}>
                  <History className="w-3.5 h-3.5 mr-1" /> History
                </Button>
                <Button size="sm" variant="outline" onClick={() => setExecuting(testCase)}>
                  <Play className="w-3.5 h-3.5 mr-1" /> Run
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setSignoffTarget(testCase)}
                  disabled={latestSignoff[testCase.id]?.status === 'Pending'}
                  title={latestSignoff[testCase.id]?.status === 'Pending' ? 'Already awaiting sign-off' : 'Send this test to an admin for sign-off'}
                >
                  <ShieldCheck className="w-3.5 h-3.5 mr-1" /> Sign-off
                </Button>
                <QASignoffNudgeButton signoff={latestSignoff[testCase.id]} onSent={refresh} />
                <Button size="sm" variant="ghost" onClick={() => setEditing(testCase)} aria-label="Edit test case">
                  <Pencil className="w-3.5 h-3.5" />
                </Button>
                {canDelete && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => setDeleteTarget(testCase)}
                    aria-label="Delete test case"
                    title="Delete this test case"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                )}
              </div>
            </div>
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

      <ConfirmDeleteDialog
        open={!!deleteTarget}
        onConfirm={() => deleteTestCase(deleteTarget)}
        onCancel={() => setDeleteTarget(null)}
        title="Delete this test case?"
        description={`${deleteTarget?.test_id || 'This test case'} will be permanently deleted. Its past runs stay in the run history. This action cannot be undone.`}
      />

      <QATestCaseDialog open={creating} onOpenChange={setCreating} onSaved={refresh} />
      <QATestCaseDialog
        open={!!editing}
        onOpenChange={(next) => { if (!next) setEditing(null); }}
        testCase={editing}
        onSaved={refresh}
      />
      <QAExecuteDialog
        open={!!executing}
        onOpenChange={(next) => { if (!next) setExecuting(null); }}
        testCase={executing}
        onSaved={refresh}
      />
      <QATestRunHistoryDialog
        open={!!viewingHistory}
        onOpenChange={(next) => { if (!next) setViewingHistory(null); }}
        testCase={viewingHistory}
      />
      <QASignoffDialog
        open={!!signoffTarget}
        onOpenChange={(next) => { if (!next) setSignoffTarget(null); }}
        testCase={signoffTarget}
        onSaved={refresh}
      />
    </div>
  );
}