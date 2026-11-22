import React, { useRef, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import {
  Upload, FileText, Download, Loader2, CheckCircle2, AlertTriangle, XCircle, ArrowRight, RotateCcw, Pencil, Plus,
} from 'lucide-react';
import {
  CSV_TEMPLATE, MAX_FILE_BYTES, parseCsv, mapRow, buildMatchIndex, planRows, executePlan,
} from '@/lib/leadBulkImport';

const ACTION_STYLES = {
  create: { label: 'Create', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', Icon: Plus },
  update: { label: 'Update', cls: 'bg-blue-50 text-blue-700 border-blue-200', Icon: Pencil },
  skip: { label: 'Skip', cls: 'bg-slate-100 text-slate-600 border-slate-200', Icon: XCircle },
};

function StatTile({ value, label, className }) {
  return (
    <div className="rounded-lg border bg-card px-4 py-3">
      <p className={`text-2xl font-bold leading-none ${className}`}>{value}</p>
      <p className="text-xs text-muted-foreground mt-1">{label}</p>
    </div>
  );
}

export default function LeadBulkUploadPanel({ onImported }) {
  const [step, setStep] = useState('upload');
  const [fileName, setFileName] = useState('');
  const [plan, setPlan] = useState([]);
  const [busy, setBusy] = useState(false);
  const [busyMessage, setBusyMessage] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [result, setResult] = useState(null);
  const fileRef = useRef();

  const counts = {
    create: plan.filter((p) => p.action === 'create').length,
    update: plan.filter((p) => p.action === 'update').length,
    skip: plan.filter((p) => p.action === 'skip').length,
  };

  const reset = () => {
    setStep('upload');
    setFileName('');
    setPlan([]);
    setResult(null);
    setError('');
    setProgress({ done: 0, total: 0 });
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleFile = async (file) => {
    if (!file) return;
    setError('');
    if (file.size > MAX_FILE_BYTES) {
      setError('That file is larger than 10 MB. Split it into smaller files and try again.');
      return;
    }
    setFileName(file.name);
    setBusy(true);
    setBusyMessage('Reading the file…');
    try {
      const text = await file.text();
      const { rows } = parseCsv(text);
      if (!rows.length) {
        setError('No data rows found. The first line must be a header row.');
        setBusy(false);
        return;
      }
      const mapped = rows.map((row, i) => ({ ...mapRow(row), rowNumber: i + 2 }));
      setBusyMessage('Matching rows against existing leads…');
      const index = await buildMatchIndex(mapped.map((m) => m.fields));
      setPlan(planRows(mapped, index));
      setStep('preview');
    } catch (err) {
      setError(err?.message || 'Could not read that file.');
    } finally {
      setBusy(false);
      setBusyMessage('');
    }
  };

  const handleImport = async () => {
    setBusy(true);
    setBusyMessage('Saving leads…');
    setProgress({ done: 0, total: counts.create + counts.update });
    try {
      const outcome = await executePlan(plan, (done, total) => setProgress({ done, total }));
      setResult(outcome);
      setStep('done');
      onImported?.();
    } catch (err) {
      setError(err?.message || 'The import could not be completed.');
    } finally {
      setBusy(false);
      setBusyMessage('');
    }
  };

  const downloadTemplate = () => {
    const blob = new Blob([CSV_TEMPLATE], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'lead_bulk_upload_template.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const progressPct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  const previewRows = plan.slice(0, 300);

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Upload className="w-4 h-4 text-primary" /> Bulk Upload Leads
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Upload a CSV of leads. Rows that match an existing lead by email (or phone) are updated; the rest are created.
            You will review every row before anything is saved.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> {error}
            </div>
          )}

          {step === 'upload' && (
            <>
              <div
                className="border-2 border-dashed border-border rounded-xl p-10 text-center cursor-pointer hover:border-primary/50 hover:bg-primary/5 transition-colors"
                onClick={() => !busy && fileRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); handleFile(e.dataTransfer.files?.[0]); }}
              >
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => handleFile(e.target.files?.[0])}
                />
                {busy ? (
                  <div className="flex flex-col items-center gap-2">
                    <Loader2 className="w-8 h-8 animate-spin text-primary" />
                    <p className="text-sm text-muted-foreground">{busyMessage}</p>
                  </div>
                ) : (
                  <>
                    <FileText className="w-10 h-10 text-muted-foreground/40 mx-auto mb-3" />
                    <p className="text-sm font-medium">Click or drag a CSV file here</p>
                    <p className="text-xs text-muted-foreground mt-1">First line must be a header row · up to 10 MB</p>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button onClick={downloadTemplate} className="flex items-center gap-1.5 text-xs text-primary hover:underline">
                  <Download className="w-3.5 h-3.5" /> Download CSV template
                </button>
                <p className="text-xs text-muted-foreground">
                  Recognized columns: name, email, phone, address, city, postal code, lead type, renovation type,
                  project type, region, district, store number, store name, status, date captured, source, notes.
                </p>
              </div>
            </>
          )}

          {step === 'preview' && (
            <>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
                <StatTile value={counts.create} label="Will be created" className="text-emerald-600" />
                <StatTile value={counts.update} label="Will be updated" className="text-blue-600" />
                <StatTile value={counts.skip} label="Skipped (need fixing)" className="text-muted-foreground" />
              </div>

              <div className="border rounded-lg overflow-auto max-h-[420px]">
                <table className="w-full text-xs">
                  <thead className="bg-muted sticky top-0 z-10">
                    <tr>
                      {['Row', 'Action', 'Name', 'Email', 'Phone', 'Reno Type', 'Matched Lead', 'Notes'].map((h) => (
                        <th key={h} className="px-3 py-2 text-left font-semibold text-muted-foreground whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {previewRows.map((row) => {
                      const style = ACTION_STYLES[row.action];
                      const Icon = style.Icon;
                      const messages = [...row.errors, ...row.warnings];
                      return (
                        <tr key={row.rowNumber} className="hover:bg-muted/30 align-top">
                          <td className="px-3 py-2 text-muted-foreground">{row.rowNumber}</td>
                          <td className="px-3 py-2">
                            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium ${style.cls}`}>
                              <Icon className="w-3 h-3" /> {style.label}
                            </span>
                          </td>
                          <td className="px-3 py-2 font-medium whitespace-nowrap">{row.fields.customer_name || '—'}</td>
                          <td className="px-3 py-2 text-muted-foreground truncate max-w-[160px]">{row.fields.email || '—'}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{row.fields.phone || '—'}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{row.fields.renovation_type || '—'}</td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            {row.match ? (
                              <span className="text-muted-foreground">
                                {row.match.lead_number ? `#${row.match.lead_number}` : row.match.customer_name}
                                <span className="ml-1 opacity-70">({row.matchedOn})</span>
                              </span>
                            ) : '—'}
                          </td>
                          <td className="px-3 py-2 max-w-[240px] space-y-0.5">
                            {messages.length ? messages.map((m, i) => (
                              <p key={i} className={row.errors.length ? 'text-red-600' : 'text-amber-600'}>{m}</p>
                            )) : <span className="text-muted-foreground">—</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {plan.length > previewRows.length && (
                <p className="text-xs text-muted-foreground">
                  Showing the first {previewRows.length} of {plan.length} rows — all rows are included in the import.
                </p>
              )}

              {busy && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>{busyMessage}</span>
                    <span>{progress.done} / {progress.total}</span>
                  </div>
                  <Progress value={progressPct} />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                <p className="text-xs text-muted-foreground">{fileName}</p>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={reset} disabled={busy} className="gap-1.5">
                    <RotateCcw className="w-3.5 h-3.5" /> Choose another file
                  </Button>
                  <Button
                    onClick={handleImport}
                    disabled={busy || counts.create + counts.update === 0}
                    className="gap-1.5"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                    {busy ? 'Saving…' : `Apply import (${counts.create + counts.update} leads)`}
                  </Button>
                </div>
              </div>
            </>
          )}

          {step === 'done' && result && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-emerald-600">
                <CheckCircle2 className="w-5 h-5" />
                <p className="font-semibold">Import complete</p>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
                <StatTile value={result.created} label="Created" className="text-emerald-600" />
                <StatTile value={result.updated} label="Updated" className="text-blue-600" />
                <StatTile value={result.skipped} label="Skipped" className="text-muted-foreground" />
              </div>
              {result.failures.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 space-y-1">
                  <p className="text-xs font-semibold text-amber-700 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" /> Rows that could not be saved
                  </p>
                  {result.failures.slice(0, 25).map((f, i) => (
                    <p key={i} className="text-xs text-amber-700">
                      Row {f.rowNumber}{f.customerName ? ` — ${f.customerName}` : ''}: {f.message}
                    </p>
                  ))}
                </div>
              )}
              <Button onClick={reset} className="gap-1.5">
                <Upload className="w-4 h-4" /> Upload another file
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}