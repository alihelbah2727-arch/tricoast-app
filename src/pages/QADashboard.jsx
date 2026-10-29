import React, { useCallback, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, RefreshCw, Settings, FlaskConical, MonitorPlay, ShieldCheck } from 'lucide-react';
import { ENVIRONMENTS } from '@/lib/qaConfig';
import { useQASettings } from '@/lib/useQASettings';
import { useAuth } from '@/lib/AuthContext';
import QAOverviewTab from '@/components/qa/QAOverviewTab';
import QATestManagerTab from '@/components/qa/QATestManagerTab';
import QABugTrackerTab from '@/components/qa/QABugTrackerTab';
import QARegressionTab from '@/components/qa/QARegressionTab';
import QAReportingTab from '@/components/qa/QAReportingTab';
import QAReleasesTab from '@/components/qa/QAReleasesTab';
import QASettingsDialog from '@/components/qa/QASettingsDialog';
import QABugDetailDialog from '@/components/qa/QABugDetailDialog';

export default function QADashboard() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const qa = useQASettings();

  const urlParams = new URLSearchParams(window.location.search);
  const initialBugId = urlParams.get('bug');

  const [tab, setTab] = useState(initialBugId ? 'bugs' : 'overview');
  const [environmentOverride, setEnvironmentOverride] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [focusedBug, setFocusedBug] = useState(null);

  const environment = environmentOverride || qa.defaultEnvironment;
  const isProduction = environment === 'Production';
  const canManageSettings = user?.role === 'admin' || user?.role === 'data_admin';

  const { data: overview, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['qa-overview'],
    queryFn: async () => {
      const res = await base44.functions.invoke('getQAOverview', {});
      return res?.data || {};
    },
    staleTime: 30000,
    refetchInterval: 60000,
  });

  // Live updates: any change to a QA record refreshes the dashboard without a reload.
  useEffect(() => {
    const invalidate = () => {
      queryClient.invalidateQueries({ queryKey: ['qa-overview'] });
      queryClient.invalidateQueries({ queryKey: ['qa-bugs'] });
      queryClient.invalidateQueries({ queryKey: ['qa-cases'] });
      queryClient.invalidateQueries({ queryKey: ['qa-manual-runs'] });
    };
    const subscriptions = [];
    try {
      subscriptions.push(base44.entities.QABug.subscribe(invalidate));
      subscriptions.push(base44.entities.QATestCase.subscribe(invalidate));
      subscriptions.push(base44.entities.QATestRun.subscribe(invalidate));
    } catch (error) {
      // realtime is a bonus — the 60s refresh keeps the figures current anyway
    }
    return () => {
      subscriptions.forEach((unsubscribe) => {
        if (typeof unsubscribe === 'function') unsubscribe();
      });
    };
  }, [queryClient]);

  const openBugById = useCallback(async (bugId) => {
    try {
      const bug = await base44.entities.QABug.get(bugId);
      setFocusedBug(bug);
    } catch (error) {
      // archived between render and click
    }
  }, []);

  const handleChanged = () => {
    queryClient.invalidateQueries({ queryKey: ['qa-overview'] });
    queryClient.invalidateQueries({ queryKey: ['qa-manual-runs'] });
  };

  const handleRefresh = () => {
    refetch();
    queryClient.invalidateQueries({ queryKey: ['qa-manual-runs'] });
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-primary/10 p-2.5 ring-1 ring-primary/20">
            <FlaskConical className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">QA Dashboard</h1>
            <p className="text-sm text-muted-foreground">
              Test cases, bug tracking and regression monitoring for Tri Coast OS.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={environment} onValueChange={setEnvironmentOverride}>
            <SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              {ENVIRONMENTS.map((env) => <SelectItem key={env} value={env}>{env}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant="outline" size="icon" onClick={handleRefresh} aria-label="Refresh">
            {isFetching ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          </Button>
          {canManageSettings && (
            <Button variant="outline" onClick={() => setSettingsOpen(true)}>
              <Settings className="w-4 h-4 mr-1.5" /> Settings
            </Button>
          )}
        </div>
      </div>

      <div
        className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-4 py-3 text-sm ${
          isProduction ? 'border-purple-200 bg-purple-50 text-purple-900' : 'border-sky-200 bg-sky-50 text-sky-900'
        }`}
      >
        <MonitorPlay className="w-4 h-4 shrink-0" />
        <span className="font-semibold">Testing {environment}</span>
        <span className="opacity-70">· Release {qa.release}</span>
        <span className="opacity-70">· App v{qa.appVersion}</span>
        <span className="flex w-full items-center gap-1.5 text-xs sm:w-auto">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          {isProduction
            ? 'Production QA is read-only — report what you see, never change live business data.'
            : 'Staging is a non-production copy — testing here never touches live business data.'}
        </span>
      </div>

      <Tabs value={tab} onValueChange={setTab} className="w-full">
        <TabsList className="flex w-full flex-wrap justify-start gap-1 h-auto">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="tests">Test Manager</TabsTrigger>
          <TabsTrigger value="bugs">Bug Tracker</TabsTrigger>
          <TabsTrigger value="regression">Regression</TabsTrigger>
          <TabsTrigger value="reporting">Reporting</TabsTrigger>
          <TabsTrigger value="releases">Release Gate</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-4">
          <QAOverviewTab overview={overview} loading={isLoading} onOpenBug={openBugById} />
        </TabsContent>

        <TabsContent value="tests" className="mt-4">
          <QATestManagerTab />
        </TabsContent>

        <TabsContent value="bugs" className="mt-4">
          <QABugTrackerTab
            initialBugId={initialBugId}
            contextDefaults={{
              page_path: '/qa',
              page_label: 'QA Dashboard',
              module: 'QA Dashboard',
              user_role: user?.role || '',
              app_version: qa.appVersion,
              environment,
              release: qa.release,
            }}
          />
        </TabsContent>

        <TabsContent value="regression" className="mt-4">
          <QARegressionTab
            overview={overview}
            environment={{ name: environment, release: qa.release, appVersion: qa.appVersion }}
            onChanged={handleChanged}
          />
        </TabsContent>

        <TabsContent value="reporting" className="mt-4">
          <QAReportingTab overview={overview} loading={isLoading} />
        </TabsContent>

        <TabsContent value="releases" className="mt-4">
          <QAReleasesTab />
        </TabsContent>
      </Tabs>

      <QASettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        settings={{ ...qa.settings, release: qa.release, app_version: qa.appVersion }}
        record={qa.record}
        onSaved={handleChanged}
      />

      <QABugDetailDialog
        bug={focusedBug}
        open={!!focusedBug}
        onOpenChange={(next) => { if (!next) setFocusedBug(null); }}
        onChanged={async () => {
          handleChanged();
          if (focusedBug) {
            try {
              setFocusedBug(await base44.entities.QABug.get(focusedBug.id));
            } catch (error) {
              setFocusedBug(null);
            }
          }
        }}
      />
    </div>
  );
}