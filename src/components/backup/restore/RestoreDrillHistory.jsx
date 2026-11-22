import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

export const DRILL_QK = ['restore-drills'];

export default function RestoreDrillHistory() {
  const { data, isLoading } = useQuery({
    queryKey: DRILL_QK,
    queryFn: async () => (await base44.entities.RestoreDrill.filter({}, { sort: '-created_date', limit: 15 })).items || [],
  });

  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground mb-2">Past test restores</p>
      {isLoading ? (
        <p className="text-xs text-muted-foreground">Loading…</p>
      ) : !data?.length ? (
        <p className="text-xs text-muted-foreground">No test restores have been run yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-muted-foreground">
              <tr className="border-b">
                <th className="text-left font-medium py-1.5">Run</th>
                <th className="text-left font-medium py-1.5">Backup</th>
                <th className="text-left font-medium py-1.5">Result</th>
                <th className="text-right font-medium py-1.5">Records</th>
                <th className="text-right font-medium py-1.5">Prod. writes</th>
                <th className="text-left font-medium py-1.5 pl-3">By</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.id} className="border-b last:border-0">
                  <td className="py-1.5">{d.executed_at ? new Date(d.executed_at).toLocaleString('en-CA') : ''}</td>
                  <td className="py-1.5">{d.run_date || d.prefix} <span className="text-muted-foreground capitalize">({d.point_kind})</span></td>
                  <td className="py-1.5 capitalize">{d.status}</td>
                  <td className="py-1.5 text-right">{d.records_sampled}</td>
                  <td className="py-1.5 text-right">{d.production_writes ?? 0}</td>
                  <td className="py-1.5 pl-3 truncate max-w-[160px]">{d.executed_by_email}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}