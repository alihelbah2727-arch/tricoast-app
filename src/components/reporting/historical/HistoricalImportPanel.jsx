import React, { useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Progress } from '@/components/ui/progress';
import { Upload, Loader2, CheckCircle2, X } from 'lucide-react';
import { readWorkbookGrid, detectColumns, buildPreview } from '@/lib/historicalLeadImport';
import HistoricalImportPreview from './HistoricalImportPreview';

// Rows now carry every workbook column, so batches stay smaller to keep each
// request payload modest.
const BATCH_SIZE = 200;
const MAX_FILE_BYTES = 20 * 1024 * 1024;

export default function HistoricalImportPanel({ onDone, onClose }) {
  const fileRef = useRef();
  const [stage, setStage] = useState('upload');
  const [fileName, setFileName] = useState('');
  const [label, setLabel] = useState('');
  const [preview, setPreview] = useState(null);
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setStage('upload');
    setFileName('');
    setLabel('');
    setPreview(null);
    setResult(null);
    setError('');
    setReplaceExisting(false);
    setProgress({ done: 0, total: 0 });
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleFile = async (file) => {
    if (!file) return;
    setError('');
    if (file.size > MAX_FILE_BYTES) {
      setError('That file is larger than 20 MB. Split it into smaller workbooks and import them one at a time.');
      return;
    }
    setBusy(true);
    try {
      const buffer = await file.arrayBuffer();
      const { sheetName, headers, rows } = readWorkbookGrid(buffer);
      if (!rows.length) {
        setError('No data rows found under the header row.');
        return;
      }
      const { mapping, unmapped } = detectColumns(headers);
      if (mapping.customer_name === undefined && mapping.lead_number === undefined) {
        setError('Could not find a customer name or lead number column. Check the header row of the file.');
        return;
      }
      const built = buildPreview({ headers, rows, mapping });
      setPreview({ ...built, unmapped, sheetName });
      setFileName(file.name);
      setLabel(file.name.replace(/\.(xlsx|xlsm|xls|csv)$/i, ''));
      setStage('preview');
    } catch (err) {
      setError(err?.message || 'Could not read that workbook.');
    } finally {
      setBusy(false);
    }
  };

  const runImport = async () => {
    if (!preview?.rows?.length) return;
    setError('');
    setStage('importing');
    setProgress({ done: 0, total: preview.rows.length });
    try {
      const started = await base44.functions.invoke('importHistoricalLeads', {
        action: 'start',
        label: label || fileName,
        file_name: fileName,
        sheet_name: preview.sheetName,
        total_rows: preview.rows.length,
        columns_detected: preview.headers.filter(Boolean),
        column_map: preview.mapping,
        unmapped_columns: preview.unmapped,
        date_from: preview.dateFrom,
        date_to: preview.dateTo,
        replace_existing: replaceExisting,
      });
      const importId = started?.data?.import_id;
      if (!importId) throw new Error(started?.data?.error || 'The import could not be started.');

      for (let i = 0; i < preview.rows.length; i += BATCH_SIZE) {
        const chunk = preview.rows.slice(i, i + BATCH_SIZE);
        const res = await base44.functions.invoke('importHistoricalLeads', {
          action: 'batch',
          import_id: importId,
          rows: chunk,
        });
        if (res?.data?.error) throw new Error(res.data.error);
        setProgress({ done: Math.min(i + chunk.length, preview.rows.length), total: preview.rows.length });
      }

      const finished = await base44.functions.invoke('importHistoricalLeads', {
        action: 'finish',
        import_id: importId,
      });
      if (finished?.data?.error) throw new Error(finished.data.error);
      setResult(finished?.data?.import || null);
      setStage('done');
      onDone?.();
    } catch (err) {
      setError(err?.message || 'The import did not finish. Nothing was lost — run it again to continue.');
      setStage('preview');
    }
  };

  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0 pb-3">
        <div>
          <CardTitle className="text-base">Import lead history</CardTitle>
          <p className="text-xs text-muted-foreground mt-1">
            The workbook is stored as its own historical dataset. Live leads are never changed.
          </p>
        </div>
        {onClose ? (
          <Button variant="ghost" size="sm" onClick={onClose} className="h-8 w-8 p-0">
            <X className="w-4 h-4" />
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div>
        ) : null}

        {stage === 'upload' ? (
          <div className="space-y-3">
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xlsm,.xls,.csv"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              className="w-full rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors hover:border-primary/60 hover:bg-muted/30"
            >
              {busy ? (
                <Loader2 className="w-6 h-6 mx-auto mb-2 animate-spin text-primary" />
              ) : (
                <Upload className="w-6 h-6 mx-auto mb-2 text-muted-foreground" />
              )}
              <span className="block text-sm font-medium">
                {busy ? 'Reading the workbook…' : 'Choose the Excel file'}
              </span>
              <span className="block text-xs text-muted-foreground mt-1">
                .xlsx, .xls or .csv — up to 20 MB
              </span>
            </button>
          </div>
        ) : null}

        {stage === 'preview' && preview ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[220px]">
                <Label className="text-xs">Import name</Label>
                <Input value={label} onChange={(e) => setLabel(e.target.value)} className="h-9 mt-1" />
              </div>
              <Button variant="outline" size="sm" onClick={reset} className="h-9">
                Choose another file
              </Button>
            </div>

            <HistoricalImportPreview preview={preview} />

            <label className="flex items-start gap-2 rounded-lg border p-2.5 cursor-pointer">
              <Checkbox checked={replaceExisting} onCheckedChange={(v) => setReplaceExisting(v === true)} className="mt-0.5" />
              <span className="text-xs">
                <span className="font-medium">Replace all existing historical data</span>
                <span className="block text-muted-foreground">
                  Removes the previous imports and their rows before this one is stored. Live leads are untouched.
                </span>
              </span>
            </label>

            <div className="flex items-center justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={reset}>Cancel</Button>
              <Button size="sm" onClick={runImport} disabled={!preview.rows.length}>
                Import {preview.rows.length.toLocaleString()} rows
              </Button>
            </div>
          </div>
        ) : null}

        {stage === 'importing' ? (
          <div className="space-y-2 py-4">
            <p className="text-sm font-medium">
              Saving historical leads… {progress.done.toLocaleString()} of {progress.total.toLocaleString()}
            </p>
            <Progress value={pct} />
          </div>
        ) : null}

        {stage === 'done' && result ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-emerald-700">
              <CheckCircle2 className="w-5 h-5" />
              <p className="text-sm font-medium">
                {result.imported_rows?.toLocaleString() || 0} historical leads stored
              </p>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
              <div className="rounded-lg border p-2">
                <p className="font-semibold tabular-nums">{(result.matched_rows || 0).toLocaleString()}</p>
                <p className="text-muted-foreground">Matched to live leads</p>
              </div>
              <div className="rounded-lg border p-2">
                <p className="font-semibold tabular-nums">{(result.unmatched_rows || 0).toLocaleString()}</p>
                <p className="text-muted-foreground">History only</p>
              </div>
              <div className="rounded-lg border p-2">
                <p className="font-semibold tabular-nums">{(result.duplicate_rows || 0).toLocaleString()}</p>
                <p className="text-muted-foreground">Duplicate lead numbers</p>
              </div>
              <div className="rounded-lg border p-2">
                <p className="font-semibold tabular-nums">{(result.invalid_rows || 0).toLocaleString()}</p>
                <p className="text-muted-foreground">Rows skipped</p>
              </div>
            </div>
            <div className="flex justify-end">
              <Button size="sm" variant="outline" onClick={reset}>Import another file</Button>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}