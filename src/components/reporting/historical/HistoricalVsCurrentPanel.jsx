import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Upload, Loader2, Database } from 'lucide-react';
import useLeadPeriodMetrics from './useLeadPeriodMetrics';
import useRevenueMetrics from './useRevenueMetrics';
import ComparisonKpis from './ComparisonKpis';
import BreakdownCompareCard from './BreakdownCompareCard';
import HistoricalImportPanel from './HistoricalImportPanel';
import HistoricalImportHistory from './HistoricalImportHistory';
import DateCoverageBar from './DateCoverageBar';
import { toSeries, mergeSeries, soldFromStatus } from '@/lib/historicalLeadMetrics';

export default function HistoricalVsCurrentPanel({
  filterDateFrom,
  filterDateTo,
  filterRegion = 'all',
  allowedRegions = null,
  canImport = false,
}) {
  const [showImport, setShowImport] = useState(false);
  const queryClient = useQueryClient();

  const historicalMetrics = useLeadPeriodMetrics({
    entity: 'HistoricalLead',
    dateField: 'lead_date',
    from: filterDateFrom,
    to: filterDateTo,
    region: filterRegion,
    regions: allowedRegions,
  });
  const currentMetrics = useLeadPeriodMetrics({
    entity: 'Lead',
    dateField: 'created_date',
    from: filterDateFrom,
    to: filterDateTo,
    region: filterRegion,
    regions: allowedRegions,
  });

  const revenueMetrics = useRevenueMetrics({
    from: filterDateFrom,
    to: filterDateTo,
    region: filterRegion,
    regions: allowedRegions,
  });

  const { data: imports = [] } = useQuery({
    queryKey: ['historical-lead-imports'],
    queryFn: async () => {
      const result = await base44.entities.HistoricalLeadImport.list('-created_date', 50);
      return Array.isArray(result) ? result : result?.items || [];
    },
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['historical-lead-imports'] });
    queryClient.invalidateQueries({ queryKey: ['lead-period-metrics'] });
  };

  const historical = {
    total: historicalMetrics.data?.total || 0,
    sold: soldFromStatus(historicalMetrics.data?.status),
    revenue: revenueMetrics.data?.historicalTotal || 0,
  };
  const current = {
    total: currentMetrics.data?.total || 0,
    sold: soldFromStatus(currentMetrics.data?.status),
    revenue: revenueMetrics.data?.currentTotal || 0,
  };
  const revenueRows = revenueMetrics.data?.region || [];
  const revenueByRep = revenueMetrics.data?.rep || [];
  const missingRevenueColumn = historical.total > 0 && !historical.revenue;

  const series = useMemo(() => {
    const build = (key) =>
      mergeSeries(
        toSeries(historicalMetrics.data?.[key], key),
        toSeries(currentMetrics.data?.[key], key),
      );
    return {
      source: build('source'),
      status: build('status'),
      region: build('region'),
      rep: build('assigned_to_name'),
      leadType: build('lead_type'),
    };
  }, [historicalMetrics.data, currentMetrics.data]);

  const latest = imports[0];
  const hasHistory = imports.length > 0 || historical.total > 0;

  return (
    <div className="space-y-4">
      <DateCoverageBar imports={imports} from={filterDateFrom} to={filterDateTo} />

      <Card className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">Historical vs Current leads</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Historical rows use the date column in your workbook; current leads use the date they
            entered Tri Coast OS.
            {filterRegion !== 'all' ? ` Region: ${filterRegion}.` : ''}
          </p>
        </div>
        {canImport ? (
          <Button
            size="sm"
            className="gap-2 shrink-0"
            onClick={() => setShowImport((v) => !v)}
          >
            <Upload className="w-4 h-4" />
            {showImport ? 'Hide import' : 'Import historical data'}
          </Button>
        ) : null}
      </Card>

      {showImport && canImport ? (
        <HistoricalImportPanel onDone={refresh} onClose={() => setShowImport(false)} />
      ) : null}

      {historicalMetrics.isLoading || currentMetrics.isLoading || revenueMetrics.isLoading ? (
        <Card className="p-6 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading comparison…
        </Card>
      ) : !hasHistory ? (
        <Card className="p-8 text-center">
          <Database className="w-6 h-6 mx-auto mb-2 text-muted-foreground" />
          <p className="text-sm font-medium">No historical data yet</p>
          <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
            Import your lead workbook to compare past performance with the leads in the system today.
            Live leads stay exactly as they are.
          </p>
        </Card>
      ) : (
        <>
          <ComparisonKpis historical={historical} current={current} />

          {latest ? (
            <Card className="px-4 py-3 text-xs text-muted-foreground">
              Latest import <span className="font-medium text-foreground">{latest.label}</span> —{' '}
              {(latest.imported_rows || 0).toLocaleString()} rows,{' '}
              {(latest.matched_rows || 0).toLocaleString()} matched to live leads by lead number,{' '}
              {(latest.unmatched_rows || 0).toLocaleString()} history only.
            </Card>
          ) : null}

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <BreakdownCompareCard title="Source" rows={series.source} showChart />
            <BreakdownCompareCard title="Status" rows={series.status} showChart />
            <BreakdownCompareCard title="Region" rows={series.region} />
            <BreakdownCompareCard title="Rep" rows={series.rep} />
            <BreakdownCompareCard title="Lead type" rows={series.leadType} />
          </div>

          {missingRevenueColumn ? (
            <Card className="px-4 py-3 text-xs text-muted-foreground">
              No revenue column was found in the imported history. Re-import the workbook with its
              revenue column to compare revenue.
            </Card>
          ) : null}

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <BreakdownCompareCard
              title="Revenue by region"
              description="Historical: workbook revenue on leads dated in this period. Current: sold contract totals with a sold date in this period."
              rows={revenueRows}
              showChart
              format="currency"
            />
            <BreakdownCompareCard
              title="Revenue by rep"
              rows={revenueByRep}
              showChart
              format="currency"
            />
          </div>

          <HistoricalImportHistory
            imports={imports}
            canManage={canImport}
            onChanged={refresh}
            region={filterRegion}
            regions={allowedRegions}
          />
        </>
      )}
    </div>
  );
}