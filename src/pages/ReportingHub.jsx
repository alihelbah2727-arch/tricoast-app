import React, { useMemo, useState } from 'react';
import DateRangeFilter, { getDateBounds } from '@/components/shared/DateRangeFilter';
import KpiScopeBar from '@/components/kpi/KpiScopeBar';
import ReportingHubHeader from '@/components/reporting/hub/ReportingHubHeader';
import ReportingKpiStrip from '@/components/reporting/hub/ReportingKpiStrip';
import ReportingCategorySection from '@/components/reporting/hub/ReportingCategorySection';
import { categoriesForRole } from '@/lib/reportingCatalog';
import { useAuth } from '@/lib/AuthContext';

/**
 * Reports — the one place to find company-wide reporting.
 *
 * Live KPIs come from the shared sold-job dataset under the shared scope filter,
 * and every category links to the existing screen that owns that report, so the
 * hub never becomes a second source of truth.
 */
export default function ReportingHub() {
  const { user } = useAuth();
  const [dateRange, setDateRange] = useState('ytd');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const bounds = useMemo(
    () => getDateBounds(dateRange, startDate, endDate),
    [dateRange, startDate, endDate],
  );
  const scope = useMemo(() => ({ start: bounds.start, end: bounds.end }), [bounds]);

  const role = user?.role || 'user';
  const categories = useMemo(() => categoriesForRole(role), [role]);
  const reportCount = useMemo(
    () => categories.reduce((sum, c) => sum + c.entries.length, 0),
    [categories],
  );

  return (
    <div className="space-y-6">
      <ReportingHubHeader
        reportCount={reportCount}
        categoryCount={categories.length}
        actions={
          <DateRangeFilter
            dateRange={dateRange}
            setDateRange={setDateRange}
            startDate={startDate}
            setStartDate={setStartDate}
            endDate={endDate}
            setEndDate={setEndDate}
          />
        }
      />

      <div className="space-y-3">
        <KpiScopeBar dateRange={dateRange} startDate={startDate} endDate={endDate} />
        <ReportingKpiStrip scope={scope} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-5 items-start">
        {categories.map(category => (
          <ReportingCategorySection key={category.key} category={category} />
        ))}
      </div>
    </div>
  );
}