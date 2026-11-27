import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { backupStatusMeta, formatBytes, formatDuration } from '@/lib/backupFormat';
import BackupRunProgress from '@/components/backup/BackupRunProgress';

export default function BackupHistoryTable({ runs, selectedRunId, onSelect }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Backup history</CardTitle>
        <p className="text-sm text-muted-foreground">Select a run to see its entity report.</p>
      </CardHeader>
      <CardContent>
        {!runs.length ? (
          <p className="text-sm text-muted-foreground">No backups yet.</p>
        ) : (
          <div className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Started</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Progress</TableHead>
                  <TableHead className="text-right">Entities</TableHead>
                  <TableHead className="text-right">Records</TableHead>
                  <TableHead className="text-right">Files</TableHead>
                  <TableHead className="text-right">Attachments</TableHead>
                  <TableHead className="text-right">Size</TableHead>
                  <TableHead className="text-right">Duration</TableHead>
                  <TableHead>Verified</TableHead>
                  <TableHead>Run by</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {runs.map((run) => {
                  const meta = backupStatusMeta(run.status);
                  return (
                    <TableRow
                      key={run.id}
                      onClick={() => onSelect(run.id)}
                      className={cn('cursor-pointer', selectedRunId === run.id && 'bg-muted/60')}
                    >
                      <TableCell>{run.started_at ? new Date(run.started_at).toLocaleString() : '—'}</TableCell>
                      <TableCell>
                        <Badge className={meta.className}>{meta.label}</Badge>
                      </TableCell>
                      <TableCell>
                        <BackupRunProgress run={run} />
                      </TableCell>
                      <TableCell className="text-right">
                        {(run.entities_completed || 0).toLocaleString()} / {(run.entity_total || 0).toLocaleString()}
                        {run.entities_failed ? (
                          <span className="text-amber-700"> ({run.entities_failed} failed)</span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right">{(run.exported_records || 0).toLocaleString()}</TableCell>
                      <TableCell className="text-right">{(run.file_count || 0).toLocaleString()}</TableCell>
                      <TableCell className="text-right">
                        {run.file_archive?.refs_found
                          ? (run.archived_file_count || 0).toLocaleString() +
                            ' / ' +
                            run.file_archive.refs_found.toLocaleString()
                          : '—'}
                      </TableCell>
                      <TableCell className="text-right">{formatBytes(run.exported_bytes)}</TableCell>
                      <TableCell className="text-right">{run.duration_ms ? formatDuration(run.duration_ms) : '—'}</TableCell>
                      <TableCell>{run.verified ? 'Yes' : 'No'}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{run.triggered_by_email || '—'}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}