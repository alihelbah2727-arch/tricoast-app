import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CheckCircle2, AlertTriangle } from 'lucide-react';
import { backupStatusMeta, formatBytes } from '@/lib/backupFormat';

export default function BackupEntityTable({ run }) {
  const progress = Array.isArray(run?.entity_progress) ? run.entity_progress : [];
  if (!progress.length) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Entity export report</CardTitle>
        <p className="text-sm text-muted-foreground">
          {run?.run_date ? 'Backup of ' + run.run_date + ' · ' : ''}
          {progress.length} entities · records compared against the counts reported by the database
        </p>
      </CardHeader>
      <CardContent>
        <div className="max-h-[28rem] overflow-y-auto rounded-md border">
          <Table>
            <TableHeader className="sticky top-0 bg-background">
              <TableRow>
                <TableHead>Entity</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Records</TableHead>
                <TableHead className="text-right">Expected</TableHead>
                <TableHead className="text-right">Files</TableHead>
                <TableHead className="text-right">Size</TableHead>
                <TableHead>Verified</TableHead>
                <TableHead>Notes</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {progress.map((entity) => {
                const meta = backupStatusMeta(entity.status);
                return (
                  <TableRow key={entity.name}>
                    <TableCell className="font-medium">{entity.name}</TableCell>
                    <TableCell>
                      <Badge className={meta.className}>{meta.label}</Badge>
                    </TableCell>
                    <TableCell className="text-right">{(entity.records || 0).toLocaleString()}</TableCell>
                    <TableCell className="text-right text-muted-foreground">
                      {entity.expected_records === null || entity.expected_records === undefined
                        ? '—'
                        : entity.expected_records.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right">{(entity.part_sizes || []).length}</TableCell>
                    <TableCell className="text-right">
                      {formatBytes((entity.part_sizes || []).reduce((sum, size) => sum + size, 0))}
                    </TableCell>
                    <TableCell>
                      {entity.verified ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-600" />
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground max-w-[16rem]">
                      {entity.error
                        ? entity.error
                        : entity.count_ok === false
                          ? 'Record count did not match the database count'
                          : entity.completeness === 'single_capped_read'
                            ? 'Single capped read (this entity has no paging or count)'
                            : ''}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}