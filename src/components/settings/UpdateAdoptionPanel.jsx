import React, { useCallback, useEffect, useState } from 'react';
import moment from 'moment';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { AlertTriangle, CheckCircle2, RefreshCw, RotateCw, Users } from 'lucide-react';

function Stat({ label, value, tone }) {
  return (
    <div className="rounded-lg border bg-muted/40 px-3 py-2">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`text-lg font-semibold leading-tight ${tone || ''}`}>{value}</p>
    </div>
  );
}

export default function UpdateAdoptionPanel() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await base44.functions.invoke('getUpdateAdoption', {});
      if (res.data?.error) setError(res.data.error);
      else setData(res.data);
    } catch (e) {
      setError('Could not check which users are on the latest version.');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const counts = data?.counts || { total: 0, upToDate: 0, pending: 0, never: 0 };
  const pending = data?.pending || [];

  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10">
            <RotateCw className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">Update Adoption</h2>
            <p className="text-sm text-muted-foreground">
              Who has not refreshed onto the latest published version
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading} className="gap-2">
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Checking…' : 'Re-check'}
        </Button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {loading && !data && (
        <div className="space-y-2">
          <div className="h-16 rounded-lg bg-muted animate-pulse" />
          <div className="h-24 rounded-lg bg-muted/60 animate-pulse" />
        </div>
      )}

      {data && !loading && !data.publishedVersion && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Could not read the live published version right now, so adoption can’t be compared. Try re-checking.
        </div>
      )}

      {data && data.publishedVersion && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Stat label="Users" value={counts.total} />
            <Stat label="Up to date" value={counts.upToDate} tone="text-emerald-600" />
            <Stat label="Not refreshed" value={counts.pending} tone={counts.pending ? 'text-amber-600' : ''} />
            <Stat label="Never seen" value={counts.never} tone="text-muted-foreground" />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="outline" className="font-mono text-[10px]">{data.publishedVersion}</Badge>
            <span>is the live version · checked {moment(data.checkedAt).fromNow()}</span>
          </div>

          {pending.length === 0 ? (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              Everyone has loaded the latest version.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    <th className="px-3 py-2 text-left font-medium">User</th>
                    <th className="px-3 py-2 text-left font-medium">Role</th>
                    <th className="px-3 py-2 text-left font-medium">Running</th>
                    <th className="px-3 py-2 text-left font-medium">Last seen</th>
                    <th className="px-3 py-2 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {pending.map((row) => (
                    <tr key={row.email}>
                      <td className="px-3 py-2">
                        <p className="font-medium leading-tight">{row.name}</p>
                        <p className="text-xs text-muted-foreground">{row.email}</p>
                      </td>
                      <td className="px-3 py-2 text-xs capitalize text-muted-foreground">
                        {String(row.role || '').replace(/_/g, ' ')}
                      </td>
                      <td className="px-3 py-2">
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {row.lastSeenVersion || '—'}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">
                        {row.lastSeenAt ? moment(row.lastSeenAt).fromNow() : 'Never'}
                      </td>
                      <td className="px-3 py-2">
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${row.state === 'behind'
                            ? 'border-amber-200 bg-amber-50 text-amber-700'
                            : 'border-slate-200 bg-slate-50 text-slate-600'}`}
                        >
                          {row.state === 'behind' ? 'Needs refresh' : 'No session yet'}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Users className="w-3.5 h-3.5" />
            A user drops off this list the next time they open or refresh the live app.
          </p>
        </div>
      )}
    </Card>
  );
}