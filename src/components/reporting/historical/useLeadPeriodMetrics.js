import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

// One period of lead metrics for a single dataset (the imported history or the
// live leads). Totals and every breakdown are computed by the server, so a year
// of leads never has to be pulled into the browser just to be counted.

const GROUPS = ['status', 'source', 'region', 'assigned_to_name', 'lead_type'];

const rowsOf = (result) => {
  if (!result) return [];
  if (Array.isArray(result)) return result;
  return Array.isArray(result.rows) ? result.rows : [];
};

export default function useLeadPeriodMetrics({ entity, dateField, from, to, region, regions, enabled = true }) {
  const regionKey = region && region !== 'all' ? region : (regions || []).join('|') || 'all';
  return useQuery({
    queryKey: ['lead-period-metrics', entity, dateField, from, to, regionKey],
    enabled: enabled && Boolean(from) && Boolean(to) && Boolean(entity),
    queryFn: async () => {
      const range =
        dateField === 'created_date'
          ? { $gte: `${from}T00:00:00.000Z`, $lte: `${to}T23:59:59.999Z` }
          : { $gte: from, $lte: to };

      const query = { [dateField]: range };
      // A manager's report is limited to the regions they manage — the filter
      // being on "All Regions" never widens it to the whole company.
      if (region && region !== 'all') query.region = region;
      else if (regions?.length) query.region = { $in: regions };

      const api = base44.entities[entity];
      const [total, ...grouped] = await Promise.all([
        api.count(query),
        ...GROUPS.map((groupBy) => api.aggregate({ query, groupBy })),
      ]);

      const result = { total: Number(total) || 0 };
      GROUPS.forEach((group, index) => {
        result[group] = rowsOf(grouped[index]);
      });
      return result;
    },
  });
}