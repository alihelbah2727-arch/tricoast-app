import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Trash2, Loader2, Table2 } from 'lucide-react';
import HistoricalRecordsDialog from './HistoricalRecordsDialog';

export default function HistoricalImportHistory({
  imports = [],
  canManage = false,
  onChanged,
  region = 'all',
  regions = null,
}) {
  const [deletingId, setDeletingId] = useState('');
  const [viewing, setViewing] = useState(null);

  const remove = async (imp) => {
    if (!window.confirm(`Delete "${imp.label}" and all ${(imp.imported_rows || 0).toLocaleString()} rows it imported?`)) return;
    setDeletingId(imp.id);
    try {
      await base44.entities.HistoricalLead.deleteMany({ import_id: imp.id });
      await base44.entities.HistoricalLeadImport.delete(imp.id);
      onChanged?.();
    } finally {
      setDeletingId('');
    }
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Import history</CardTitle>
        <p className="text-xs text-muted-foreground">
          Every workbook imported, with how many rows matched a lead already in the system.
        </p>
      </CardHeader>
      <CardContent>
        {imports.length === 0 ? (
          <p className="text-sm text-muted-foreground">No historical data has been imported yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 pr-3 text-left font-medium">Import</th>
                  <th className="py-2 px-3 text-right font-medium">Rows</th>
                  <th className="py-2 px-3 text-right font-medium">Matched</th>
                  <th className="py-2 px-3 text-right font-medium">History only</th>
                  <th className="py-2 px-3 text-right font-medium">Skipped</th>
                  <th className="py-2 px-3 text-left font-medium">Period</th>
                  <th className="py-2 px-3 text-left font-medium">Imported</th>
                  <th className="py-2 pl-3 text-right font-medium">Records</th>
                </tr>
              </thead>
              <tbody>
                {imports.map((imp) => (
                  <tr key={imp.id} className="border-b last:border-0 align-top">
                    <td className="py-2 pr-3">
                      <p className="font-medium">{imp.label}</p>
                      <p className="text-xs text-muted-foreground">
                        {imp.file_name || '—'}
                        {imp.status && imp.status !== 'completed' ? (
                          <Badge variant="outline" className="ml-1.5 text-[10px] capitalize">
                            {imp.status}
                          </Badge>
                        ) : null}
                      </p>
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums">{(imp.imported_rows || 0).toLocaleString()}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{(imp.matched_rows || 0).toLocaleString()}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{(imp.unmatched_rows || 0).toLocaleString()}</td>
                    <td className="py-2 px-3 text-right tabular-nums text-muted-foreground">
                      {((imp.invalid_rows || 0) + (imp.duplicate_rows || 0)).toLocaleString()}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap text-xs text-muted-foreground">
                      {imp.date_from || imp.date_to ? `${imp.date_from || '—'} → ${imp.date_to || '—'}` : '—'}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap text-xs text-muted-foreground">
                      {imp.imported_at ? new Date(imp.imported_at).toLocaleDateString() : '—'}
                      <span className="block">{imp.imported_by_name || imp.imported_by_email || ''}</span>
                    </td>
                    <td className="py-2 pl-3 text-right whitespace-nowrap">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 gap-1.5 text-xs"
                        onClick={() => setViewing(imp)}
                      >
                        <Table2 className="w-3.5 h-3.5" /> View
                      </Button>
                      {canManage ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0 ml-1 text-muted-foreground hover:text-destructive"
                          onClick={() => remove(imp)}
                          disabled={deletingId === imp.id}
                        >
                          {deletingId === imp.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Trash2 className="w-4 h-4" />
                          )}
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>

      <HistoricalRecordsDialog
        importRecord={viewing}
        open={!!viewing}
        onOpenChange={(v) => { if (!v) setViewing(null); }}
        region={region}
        regions={regions}
      />
    </Card>
  );
}