import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { mergeSeries } from '@/lib/historicalLeadMetrics';

// Revenue for one period on both sides of the report.
// Historical: the workbook's revenue column, attributed to the lead's date.
// Current: the total of quotes sold in the period (by sold date).
// Every figure and breakdown is summed by the server, so a year of rows is
// never pulled into the browser just to be added up.

const SOLD_STATUSES = ['Sold', 'Sold Paid in Full'];

const rowsOf = (result) => {
  if (!result) return [];
  if (Array.isArray(result)) return result;
  return Array.isArray(result.rows) ? result.rows : [];
};

const toSeries = (result, labelField, sumField) =>
  rowsOf(result)
    .map((row) => ({
      label: String(row[labelField] ?? '').trim() || 'Not set',
      count: Number(row[sumField]) || 0,
    }))
    .filter((row) => row.count);

const sumOf = (result, field) =>
  rowsOf(result).reduce((total, row) => total + (Number(row[field]) || 0), 0);

export default function useRevenueMetrics({ from, to, region, regions, enabled = true }) {
  const regionKey = region && region !== 'all' ? region : (regions || []).join('|') || 'all';
  return useQuery({
    queryKey: ['lead-revenue-metrics', from, to, regionKey],
    enabled: enabled && Boolean(from) && Boolean(to),
    queryFn: async () => {
      const historicalQuery = { lead_date: { $gte: from, $lte: to } };
      const quoteQuery = { status: { $in: SOLD_STATUSES }, sold_date: { $gte: from, $lte: to } };

      // A manager's report stays inside the regions they manage.
      if (region && region !== 'all') {
        historicalQuery.region = region;
        quoteQuery.region = region;
      } else if (regions?.length) {
        historicalQuery.region = { $in: regions };
        quoteQuery.region = { $in: regions };
      }

      const [historicalRegion, historicalRep, quoteRegion, quoteRep] = await Promise.all([
        base44.entities.HistoricalLead.aggregate({ query: historicalQuery, groupBy: 'region', sum: ['revenue'] }),
        base44.entities.HistoricalLead.aggregate({ query: historicalQuery, groupBy: 'assigned_to_name', sum: ['revenue'] }),
        base44.entities.Quote.aggregate({ query: quoteQuery, groupBy: 'region', sum: ['total'] }),
        base44.entities.Quote.aggregate({ query: quoteQuery, groupBy: 'sales_rep_name', sum: ['total'] }),
      ]);

      const historicalRegionSeries = toSeries(historicalRegion, 'region', 'sum_revenue');
      const currentRegionSeries = toSeries(quoteRegion, 'region', 'sum_total');

      return {
        historicalTotal: sumOf(historicalRegion, 'sum_revenue'),
        currentTotal: sumOf(quoteRegion, 'sum_total'),
        region: mergeSeries(historicalRegionSeries, currentRegionSeries),
        rep: mergeSeries(
          toSeries(historicalRep, 'assigned_to_name', 'sum_revenue'),
          toSeries(quoteRep, 'sales_rep_name', 'sum_total'),
        ),
      };
    },
  });
}