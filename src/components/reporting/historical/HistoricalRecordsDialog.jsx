import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import HistoricalRecordsTable from './HistoricalRecordsTable';

export default function HistoricalRecordsDialog({ importRecord, open, onOpenChange, region, regions }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl">
        <DialogHeader>
          <DialogTitle className="text-base">
            {importRecord?.label || 'Imported records'}
          </DialogTitle>
          <p className="text-xs text-muted-foreground">
            {(importRecord?.imported_rows || 0).toLocaleString()} rows stored from{' '}
            {importRecord?.file_name || 'the workbook'}
            {importRecord?.sheet_name ? ` · sheet ${importRecord.sheet_name}` : ''}
          </p>
        </DialogHeader>
        {importRecord ? (
          <HistoricalRecordsTable
            importId={importRecord.id}
            region={region}
            regions={regions}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}