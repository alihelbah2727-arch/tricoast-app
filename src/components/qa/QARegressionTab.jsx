import React, { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, Upload, PlayCircle, RefreshCw, CheckCircle2, FlaskRound } from 'lucide-react';
import { percent } from '@/lib/qaConfig';
import { MetricCard, ResultBadge, EmptyState, EnvironmentBadge } from '@/components/qa/QAMetric';
import SignedMedia from '@/components/qa/SignedMedia';
import QARegressionResultList from '@/components/qa/QARegressionResultList';

export default function QARegressionTab({ overview, environment, onChanged }) {
  const queryClient = useQueryClient();
  const fileRef = useRef(null);
  const [pasted, setPasted] = useState('');
  const [importing, setImporting] = useState(false);

  const regression = overview?.regression || {};
  const pw = regression.playwright || {};
  const vt = regression.vitest || {};
  const pwBatch = pw.batch_id;
  const vtBatch = vt.batch_id;

  const { data: playwrightRows = [], isLoading: loadingPw } = useQuery({
    queryKey: ['qa-regression-batch', pwBatch],
    queryFn: async () => {
      const page = await base44.entities.QARegressionResult.filter({ batch_id: pwBatch }, { sort: 'spec_file', limit: 300 });
      return page?.items || [];
    },
    enabled: !!pwBatch,
  });

  const { data: vitestRows = [], isLoading: loadingVt } = useQuery({
    queryKey: ['qa-regression-batch', vtBatch],
    queryFn: async () => {
      const page = await base44.entities.QARegressionResult.filter({ batch_id: vtBatch }, { sort: 'spec_file', limit: 300 });
      return page?.items || [];
    },
    enabled: !!vtBatch,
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

  const pwRate = percent(pw.passed || 0, pw.total || 0);
  const vtRate = percent(vt.passed || 0, vt.total || 0);
  const manualPassed = (overview?.manual || {}).passed || 0;
  const manualTotal = (overview?.manual || {}).total || 0;
  const manualRate = percent(manualPassed, manualTotal);
  const commitHint = (r) => (r.commit_short ? `commit ${r.commit_short}` : '');
  const runHint = (r) => (r.run_at ? `${new Date(r.run_at).toLocaleString()} · ${commitHint(r)}` : 'Never imported');

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="Playwright run" value={pw.total ?? 0} hint={runHint(pw)} icon={PlayCircle} />
        <MetricCard
          label="Playwright passed"
          value={pw.passed ?? 0}
          tone={pw.total && pwRate >= 100 ? 'good' : pw.total ? 'warn' : 'default'}
          hint={`${pwRate}% pass rate`}
          icon={CheckCircle2}
        />
        <MetricCard label="Vitest run" value={vt.total ?? 0} hint={runHint(vt)} icon={FlaskRound} />
        <MetricCard
          label="Vitest passed"
          value={vt.passed ?? 0}
          tone={vt.total && vtRate >= 100 ? 'good' : vt.total ? 'warn' : 'default'}
          hint={`${vtRate}% pass rate`}
          icon={CheckCircle2}
        />
      </div>

      <div className="rounded-xl border border-border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-foreground">Automated import</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              GitHub Actions posts Playwright and Vitest results automatically after each regression run. You can also paste a
              Playwright JSON report by hand as a fallback.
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
          rows={3}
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
        <QARegressionResultList
          title="Playwright — latest run"
          rows={playwrightRows}
          loading={loadingPw}
          total={pw.total ?? 0}
          emptyDescription="No Playwright run imported yet."
        />
        <QARegressionResultList
          title="Vitest — latest run"
          rows={vitestRows}
          loading={loadingVt}
          total={vt.total ?? 0}
          emptyDescription="No Vitest run imported yet."
        />
      </div>

      <div className="rounded-xl border border-border">
        <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
          <p className="text-sm font-semibold text-foreground">Manual — recent runs</p>
          <span className="text-xs text-muted-foreground">{manualTotal ? `${manualTotal} recorded · ${manualRate}% passed` : ''}</span>
        </div>
        {manual.length === 0 ? (
          <div className="p-4">
            <EmptyState icon={PlayCircle} title="No manual runs yet" description="Run a test case from the Test Manager." />
          </div>
        ) : (
          <div className="max-h-[420px] divide-y divide-border overflow-y-auto">
            {manual.map((run) => (
              <div key={run.id} className="space-y-2 px-4 py-2.5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-mono text-xs text-muted-foreground">{run.test_id || 'TC'}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-foreground" title={run.test_case_title}>
                    {run.test_case_title}
                  </span>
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
                      <SignedMedia
                        key={item.file_uri}
                        fileUri={item.file_uri}
                        name={item.name}
                        className="h-14 w-14 rounded-md border border-border"
                      />
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}