import React, { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, Upload, PlayCircle, RefreshCw, TriangleAlert, CheckCircle2 } from 'lucide-react';
import { formatDuration, percent } from '@/lib/qaConfig';
import { MetricCard, ResultBadge, EmptyState, EnvironmentBadge } from '@/components/qa/QAMetric';
import SignedMedia from '@/components/qa/SignedMedia';

export default function QARegressionTab({ overview, environment, onChanged }) {
  const queryClient = useQueryClient();
  const fileRef = useRef(null);
  const [pasted, setPasted] = useState('');
  const [importing, setImporting] = useState(false);

  const regression = overview?.regression || {};
  const batchId = regression.batch_id;

  const { data: automated = [], isLoading: loadingAutomated } = useQuery({
    queryKey: ['qa-regression-batch', batchId],
    queryFn: async () => {
      const page = await base44.entities.QARegressionResult.filter({ batch_id: batchId }, { sort: 'spec_file', limit: 200 });
      return page?.items || [];
    },
    enabled: !!batchId,
  });

  const { data: manual = [] } = useQuery({
    queryKey: ['qa-manual-runs'],
    queryFn: async () => {
      const page = await base44.entities.QATestRun.filter({}, { sort: '-created_date', limit: 25 });
      return page?.items || [];
    },
  });

  const runImport = async (jsonText) => {
    if (!jsonText.trim()) {
      toast.error('Paste the Playwright JSON report or choose the report file.');
      return;
    }
    setImporting(true);
    try {
      const res = await base44.functions.invoke('importPlaywrightResults', {
        json_text: jsonText,
        release: environment?.release || '',
        environment: environment?.name || 'Staging',
        app_version: environment?.appVersion || '',
      });
      const data = res?.data || {};
      if (data.error) {
        toast.error(data.error);
      } else {
        toast.success(`${data.imported} results imported — ${data.passed} passed, ${data.failed} failed.`);
        setPasted('');
        await queryClient.invalidateQueries({ queryKey: ['qa-overview'] });
        await queryClient.invalidateQueries({ queryKey: ['qa-regression-batch'] });
        onChanged?.();
      }
    } catch (error) {
      toast.error('The import failed. Check that the file is a Playwright JSON report.');
    } finally {
      setImporting(false);
    }
  };

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await runImport(text);
    } catch (error) {
      toast.error('Could not read that file.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const automatedRate = percent(regression.passed || 0, regression.total || 0);
  const manualPassed = (overview?.manual || {}).passed || 0;
  const manualTotal = (overview?.manual || {}).total || 0;
  const manualRate = percent(manualPassed, manualTotal);

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Playwright run"
          value={regression.total ?? 0}
          hint={regression.run_at ? new Date(regression.run_at).toLocaleString() : 'Never imported'}
          icon={PlayCircle}
        />
        <MetricCard label="Automated passed" value={regression.passed ?? 0} tone="good" hint={`${automatedRate}% pass rate`} icon={CheckCircle2} />
        <MetricCard label="Automated failed" value={regression.failed ?? 0} tone={regression.failed ? 'bad' : 'default'} icon={TriangleAlert} />
        <MetricCard label="Manual passed" value={manualPassed} tone="info" hint={`${manualRate}% of ${manualTotal} runs`} icon={PlayCircle} />
      </div>

      <div className="rounded-xl border border-border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-foreground">Import a Playwright run</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Run <code className="rounded bg-muted px-1 py-0.5">npx playwright test --reporter=json &gt; report.json</code>, then upload or paste that file.
              Results land beside manual runs and are labelled {environment?.name || 'Staging'}.
            </p>
          </div>
          <div className="flex gap-2">
            <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={handleFile} />
            <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={importing}>
              <Upload className="w-4 h-4 mr-1.5" /> Choose report
            </Button>
          </div>
        </div>
        <Textarea
          className="mt-3 font-mono text-xs"
          rows={4}
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
          placeholder='{"config":{…},"suites":[…]}'
        />
        <div className="mt-2 flex justify-end">
          <Button onClick={() => runImport(pasted)} disabled={importing}>
            {importing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-2" />}
            Import results
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-border">
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <p className="text-sm font-semibold text-foreground">Automated — latest run</p>
            <span className="text-xs text-muted-foreground">{regression.total ? `${regression.total} tests` : ''}</span>
          </div>
          {loadingAutomated ? (
            <div className="flex justify-center py-8"><Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /></div>
          ) : automated.length === 0 ? (
            <div className="p-4"><EmptyState icon={PlayCircle} title="No automated results yet" description="Import a Playwright report to see it here." /></div>
          ) : (
            <div className="max-h-[420px] divide-y divide-border overflow-y-auto">
              {automated.map((row) => (
                <div key={row.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
                  <span className="min-w-0 flex-1 truncate text-sm text-foreground" title={row.test_name}>{row.test_name}</span>
                  <ResultBadge result={row.status} />
                  <span className="text-xs tabular-nums text-muted-foreground">{formatDuration(row.duration_ms)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-border">
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <p className="text-sm font-semibold text-foreground">Manual — recent runs</p>
            <span className="text-xs text-muted-foreground">{manualTotal ? `${manualTotal} recorded` : ''}</span>
          </div>
          {manual.length === 0 ? (
            <div className="p-4"><EmptyState icon={PlayCircle} title="No manual runs yet" description="Run a test case from the Test Manager." /></div>
          ) : (
            <div className="max-h-[420px] divide-y divide-border overflow-y-auto">
              {manual.map((run) => (
                <div key={run.id} className="space-y-2 px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-mono text-xs text-muted-foreground">{run.test_id || 'TC'}</span>
                    <span className="min-w-0 flex-1 truncate text-sm text-foreground" title={run.test_case_title}>{run.test_case_title}</span>
                    <ResultBadge result={run.result} />
                    <EnvironmentBadge environment={run.environment} />
                    <span className="text-xs text-muted-foreground">{run.executed_by_name || run.executed_by_email}</span>
                    <span className="text-xs text-muted-foreground">
                      {run.executed_at ? new Date(run.executed_at).toLocaleDateString() : ''}
                    </span>
                  </div>
                  {(run.attachments || []).length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {run.attachments.map((item) => (
                        <SignedMedia key={item.file_uri} fileUri={item.file_uri} name={item.name} className="h-14 w-14 rounded-md border border-border" />
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}