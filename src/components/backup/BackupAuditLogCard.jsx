import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

const SEVERITY_CLASS = {
  info: 'bg-muted text-muted-foreground',
  warning: 'bg-amber-100 text-amber-800',
  error: 'bg-red-100 text-red-800',
};

export default function BackupAuditLogCard() {
  const { data: entries = [], isLoading } = useQuery({
    queryKey: ['backupAuditLog'],
    queryFn: async () => {
      const page = await base44.entities.BackupAuditLog.filter({}, { sort: '-created_date', limit: 20 });
      return page.items || [];
    },
    refetchInterval: 60000,
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Backup activity log</CardTitle>
        <p className="text-sm text-muted-foreground">
          Scheduled starts, resumes, verifications, retention changes and administrator alerts.
        </p>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading activity…</p>
        ) : !entries.length ? (
          <p className="text-sm text-muted-foreground">No backup activity recorded yet.</p>
        ) : (
          <div className="space-y-2">
            {entries.map((entry) => (
              <div key={entry.id} className="flex items-start gap-3 rounded-lg border p-3">
                <Badge className={cn(SEVERITY_CLASS[entry.severity] || SEVERITY_CLASS.info)}>{entry.event}</Badge>
                <div className="flex-1">
                  <p className="text-sm">{entry.message}</p>
                  <p className="text-xs text-muted-foreground">
                    {entry.at ? new Date(entry.at).toLocaleString() : ''}
                    {entry.month_key ? ' · ' + entry.month_key : ''}
                    {entry.actor_email ? ' · ' + entry.actor_email : ''}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}