import React, { useState, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Upload, Download, CheckCircle, XCircle, Loader2, AlertTriangle } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

const TEMPLATE_HEADERS = [
  'name', 'trade', 'contact_person', 'email', 'phone', 'region', 'address',
  'compliance_status', 'installer_name', 'installer_trade', 'installer_email', 'installer_phone',
  'license_number', 'hst_number', 'notes'
];

const TRADES = ['Plumbing', 'Electrical', 'HVAC', 'General', 'Tile', 'Carpentry', 'Multiple'];
const COMPLIANCE = ['Active', 'Pending', 'Expired'];

function parseCSV(text) {
  const lines = text.trim().split('\n').filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, '').toLowerCase().replace(/\s+/g, '_'));
  return lines.slice(1).map(line => {
    const vals = line.match(/(".*?"|[^,]+|(?<=,)(?=,)|(?<=,)$|^(?=,))/g) || [];
    const obj = {};
    headers.forEach((h, i) => {
      obj[h] = (vals[i] || '').trim().replace(/^"|"$/g, '');
    });
    return obj;
  });
}

function validateRow(row, idx) {
  const errors = [];
  if (!row.name) errors.push('Name is required');
  if (row.trade && !TRADES.includes(row.trade)) errors.push(`Invalid trade "${row.trade}"`);
  if (row.installer_trade && !TRADES.includes(row.installer_trade)) errors.push(`Invalid installer trade "${row.installer_trade}"`);
  if (row.compliance_status && !COMPLIANCE.includes(row.compliance_status)) errors.push(`Invalid compliance status "${row.compliance_status}"`);
  return errors;
}

function downloadTemplate() {
  const example = [
    'ABC Plumbing Inc.,Plumbing,John Smith,john@abc.com,(416) 555-0001,Ontario,123 Main St,Active,Mike Jones,Plumbing,mike@abc.com,(416) 555-0002,LIC-12345,123456789RT0001,Experienced team',
  ];
  const csv = [TEMPLATE_HEADERS.join(','), ...example].join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'subcontractor_import_template.csv'; a.click();
  URL.revokeObjectURL(url);
}

export default function BulkInstallerUploadDialog({ open, onClose, onSuccess }) {
  const fileRef = useRef();
  const [rows, setRows] = useState([]);
  const [errors, setErrors] = useState({});
  const [fileName, setFileName] = useState('');
  const [importing, setImporting] = useState(false);
  const [results, setResults] = useState(null);

  const reset = () => { setRows([]); setErrors({}); setFileName(''); setResults(null); };

  const handleClose = () => { reset(); onClose(); };

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setResults(null);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const parsed = parseCSV(ev.target.result);
      const rowErrors = {};
      parsed.forEach((row, i) => {
        const errs = validateRow(row, i);
        if (errs.length) rowErrors[i] = errs;
      });
      setRows(parsed);
      setErrors(rowErrors);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleImport = async () => {
    if (!rows.length) return;
    setImporting(true);
    let succeeded = 0, failed = 0;
    for (const row of rows) {
      const record = {
        name: row.name,
        trade: row.trade || undefined,
        contact_person: row.contact_person || undefined,
        email: row.email || undefined,
        phone: row.phone || undefined,
        region: row.region || undefined,
        address: row.address || undefined,
        compliance_status: COMPLIANCE.includes(row.compliance_status) ? row.compliance_status : 'Pending',
        installer_name: row.installer_name || undefined,
        installer_trade: TRADES.includes(row.installer_trade) ? row.installer_trade : undefined,
        installer_email: row.installer_email || undefined,
        installer_phone: row.installer_phone || undefined,
        license_number: row.license_number || undefined,
        hst_number: row.hst_number || undefined,
        notes: row.notes || undefined,
        onboarding_status: 'Onboarding',
      };
      try {
        await base44.entities.Subcontractor.create(record);
        succeeded++;
      } catch {
        failed++;
      }
    }
    setImporting(false);
    setResults({ succeeded, failed });
    if (succeeded > 0) {
      toast.success(`${succeeded} subcontractor${succeeded > 1 ? 's' : ''} imported`);
      onSuccess?.();
    }
  };

  const validRows = rows.filter((_, i) => !errors[i]);
  const invalidRows = rows.filter((_, i) => errors[i]);

  return (
    <Dialog open={open} onOpenChange={o => !o && handleClose()}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Bulk Import Subcontractors</DialogTitle>
          <DialogDescription>Upload a CSV file to add multiple subcontractors at once, including their primary installer details.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Download template */}
          <div className="flex items-center justify-between p-3 rounded-lg border bg-muted/20">
            <div>
              <p className="text-sm font-medium">CSV Template</p>
              <p className="text-xs text-muted-foreground">Download the template to see the required format</p>
            </div>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={downloadTemplate}>
              <Download className="w-3.5 h-3.5" /> Download Template
            </Button>
          </div>

          {/* File upload */}
          {!results && (
            <div
              className="border-2 border-dashed rounded-lg p-8 text-center cursor-pointer hover:border-primary/50 hover:bg-muted/20 transition-colors"
              onClick={() => fileRef.current?.click()}
            >
              <Upload className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
              {fileName ? (
                <p className="text-sm font-medium">{fileName}</p>
              ) : (
                <>
                  <p className="text-sm font-medium">Click to upload CSV</p>
                  <p className="text-xs text-muted-foreground mt-1">Supports .csv files</p>
                </>
              )}
              <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={handleFile} />
            </div>
          )}

          {/* Preview */}
          {rows.length > 0 && !results && (
            <div className="space-y-3">
              <div className="flex items-center gap-3 text-sm">
                <span className="flex items-center gap-1 text-emerald-700 font-medium">
                  <CheckCircle className="w-4 h-4" /> {validRows.length} valid
                </span>
                {invalidRows.length > 0 && (
                  <span className="flex items-center gap-1 text-red-600 font-medium">
                    <XCircle className="w-4 h-4" /> {invalidRows.length} with errors
                  </span>
                )}
              </div>

              {invalidRows.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-1">
                  <p className="text-xs font-semibold text-amber-800 flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" />Rows with errors (will be skipped)</p>
                  {Object.entries(errors).map(([i, errs]) => (
                    <p key={i} className="text-xs text-amber-700">Row {parseInt(i) + 2}: {errs.join(', ')}</p>
                  ))}
                </div>
              )}

              {/* Table preview */}
              <div className="rounded-lg border overflow-hidden">
                <div className="overflow-x-auto max-h-48">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50">
                      <tr>
                        <th className="text-left px-3 py-2 font-medium">#</th>
                        <th className="text-left px-3 py-2 font-medium">Company</th>
                        <th className="text-left px-3 py-2 font-medium">Trade</th>
                        <th className="text-left px-3 py-2 font-medium">Lead Tech</th>
                        <th className="text-left px-3 py-2 font-medium">Compliance</th>
                        <th className="text-left px-3 py-2 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row, i) => (
                        <tr key={i} className={`border-t ${errors[i] ? 'bg-red-50' : ''}`}>
                          <td className="px-3 py-1.5 text-muted-foreground">{i + 1}</td>
                          <td className="px-3 py-1.5 font-medium">{row.name || <span className="text-red-500 italic">missing</span>}</td>
                          <td className="px-3 py-1.5">{row.trade || '—'}</td>
                          <td className="px-3 py-1.5">{row.installer_name || '—'}</td>
                          <td className="px-3 py-1.5">{row.compliance_status || 'Pending'}</td>
                          <td className="px-3 py-1.5">
                            {errors[i]
                              ? <span className="text-red-600 flex items-center gap-1"><XCircle className="w-3 h-3" />Error</span>
                              : <span className="text-emerald-600 flex items-center gap-1"><CheckCircle className="w-3 h-3" />OK</span>
                            }
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Results */}
          {results && (
            <div className="rounded-lg border p-6 text-center space-y-2">
              <CheckCircle className="w-10 h-10 text-emerald-500 mx-auto" />
              <p className="text-lg font-bold">{results.succeeded} imported successfully</p>
              {results.failed > 0 && <p className="text-sm text-red-600">{results.failed} failed to import</p>}
              <Button className="mt-2" onClick={handleClose}>Done</Button>
            </div>
          )}
        </div>

        {!results && (
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={handleClose}>Cancel</Button>
            <Button
              onClick={handleImport}
              disabled={validRows.length === 0 || importing}
              className="gap-1.5"
            >
              {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              {importing ? 'Importing...' : `Import ${validRows.length} Record${validRows.length !== 1 ? 's' : ''}`}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}