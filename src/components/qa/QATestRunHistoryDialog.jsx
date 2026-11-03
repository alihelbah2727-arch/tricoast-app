import React from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { History, Loader2, PlayCircle } from 'lucide-react';
import { EmptyState } from '@/components/qa/QAMetric';
import QAManualRunRow from '@/components/qa/QAManualRunRow';

const PAGE_SIZE = 20;

/** Every recorded run for one test case, with each tester's notes and evidence. */
export default function QATestRunHistoryDialog({ open, onOpenChange, testCase }) {
  const caseId = testCase?.id;

  const { data, isLoading, isFetchingNextPage, hasNextPage, fetchNextPage } = useInfiniteQuery({
    queryKey: ['qa-run-history', caseId],
    queryFn: ({ pageParam }) =>
      base44.entities.QATestRun.filter({ test_case_id: caseId }, {
        sort: '-created_date',
        limit: PAGE_SIZE,
        ...(pageParam ? { cursor: pageParam } : {}),
      }),
    initialPageParam: null,
    getNextPageParam: (lastPage) => (lastPage?.has_more ? lastPage.next_cursor : undefined),
    enabled: open && !!caseId,
  });

  const runs = (data?.pages || []).flatMap((page) => page?.items || []);

  if (!testCase) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <History className="w-4 h-4 text-muted-foreground" />
            <span className="font-mono text-sm text-muted-foreground">{testCase.test_id || 'TC'}</span>
            <span>Run history — {testCase.title}</span>
          </DialogTitle>
        </DialogHeader>

        {isLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          </div>
        ) : runs.length === 0 ? (
          <EmptyState
            icon={PlayCircle}
            title="No runs recorded yet"
            description="Run this test case and the notes you enter will appear here."
          />
        ) : (
          <div className="overflow-hidden rounded-xl border border-border">
            <div className="divide-y divide-border">
              {runs.map((run) => (
                <QAManualRunRow key={run.id} run={run} />
              ))}
            </div>
          </div>
        )}

        {hasNextPage && (
          <div className="flex justify-center">
            <Button variant="outline" onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>
              {isFetchingNextPage ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
              Load older runs
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}