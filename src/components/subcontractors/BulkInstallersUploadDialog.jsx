import React, { useState, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Upload, FileText, X, CheckCircle, AlertTriangle, Download } from 'lucide-react';
import { toast } from 'sonner';

const TRADES = ['Carpentry', 'Countertops', 'Electrical', 'Glass', 'HVAC', 'Labour', 'Multiple', 'Painting', 'Plumbing', 'Remediation', 'Tile'];

// Parse CSV text into array of objects using first row as headers
function parseCSV(text) {
  const lines = text.trim().split('\n').filter(l => l.trim());
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, '').toLowerCase());
  return lines.slice(1).map(line => {
    const vals = line.split(',').map(v => v.trim().replace(/^"|"$/g, ''));
    const row = {};
    headers.forEach((h, i) => { row[h] = vals[i] || ''; });
    return row;
  }).filter(r => r.name || r['full name'] || r['installer name']);
}

// Normalize a parsed row into our installer shape
function normalizeRow(row, allSubcontractors = []) {
  const name = row.name || row['full name'] || row['installer name'] || '';
  const tradeRaw = row.trade || row['trade specialty'] || '';
  const trade = TRADES.find(t => t.toLowerCase() === tradeRaw.toLowerCase()) || '';
  
  const vendorName = row.vendor_name || row['subcontractor'] || row['company'] || '';
  const vendor = vendorName ? allSubcontractors.find(s => s.name.toLowerCase() === vendorName.toLowerCase()) : null;
  
  return {
    name,
    trade,
    email: row.email || row['email address'] || '',
    phone: row.phone || row['phone number'] || row.cell || '',
    notes: row.notes || row.note || '',
    vendor_id: vendor?.id || '',
    _vendor_name: vendorName || '',
  };
}

const SAMPLE_CSV = `name,trade,email,phone,vendor_name,notes\nJohn Smith,Plumbing,john@example.com,(416) 555-0001,ABC Plumbing Co,Lead plumber\nSarah Lee,Electrical,sarah@example.com,(416) 555-0002,XYZ Electric Ltd,`;

export default function BulkInstallersUploadDialog({ open, onClose, onSave, isSaving, subcontractorName, allSubcontractors = [] }) {
  const [parsed, setParsed] = useState([]);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const fileRef = useRef();

  const reset = () => { setParsed([]); setFileName(''); setError(''); };

  const handleClose = () => { reset(); onClose(); };

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const rows = parseCSV(ev.target.result);
        if (rows.length === 0) { setError('No valid rows found. Make sure the file has a "name" column.'); return; }
        setParsed(rows.map(r => normalizeRow(r, allSubcontractors)));
      } catch {
        setError('Could not parse file. Please use a CSV format.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const removeRow = (idx) => setParsed(p => p.filter((_, i) => i !== idx));

  const downloadSample = () => {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'installers_template.csv'; a.click();
    URL.revokeObjectURL(url);
  };

  const handleSave = () => {
    if (parsed.length === 0) return;
    onSave(parsed.map(({ _vendor_name, ...rest }) => rest));
  };

  const TRADE_COLORS = {
    Carpentry: 'bg-orange-50 text-orange-700', Countertops: 'bg-amber-50 text-amber-700',
    Electrical: 'bg-amber-50 text-amber-700', Glass: 'bg-blue-50 text-blue-700',
    HVAC: 'bg-purple-50 text-purple-700', Labour: 'bg-slate-50 text-slate-700',
    Multiple: 'bg-gray-50 text-gray-700', Painting: 'bg-pink-50 text-pink-700',
    Plumbing: 'bg-blue-50 text-blue-700', Remediation: 'bg-teal-50 text-teal-700',
    Tile: 'bg-teal-50 text-teal-700',
  };

  return (
    <Dialog open={open} onOpenChange={o => !o && handleClose()}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Bulk Upload Installers{subcontractorName ? ` — ${subcontractorName}` : ''}</DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-4 py-2">
          {/* Upload area */}
          {parsed.length === 0 ? (
            <div>
              <label className={`flex flex-col items-center justify-center gap-3 border-2 border-dashed rounded-xl p-10 cursor-pointer transition-colors hover:bg-muted/30 ${error ? 'border-destructive' : 'border-muted-foreground/30'}`}>
                <Upload className="w-8 h-8 text-muted-foreground/50" />
                <div className="text-center">
                  <p className="text-sm font-medium">Click to upload a CSV file</p>
                  <p className="text-xs text-muted-foreground mt-1">Columns: name, trade, email, phone, vendor_name, notes</p>
                  <p className="text-xs text-muted-foreground mt-1">Valid trades: {TRADES.join(', ')}</p>
                </div>
                <input ref={fileRef} type="file" accept=".csv,.txt" className="hidden" onChange={handleFile} />
              </label>
              {error && <p className="text-xs text-destructive mt-2 flex items-center gap-1"><AlertTriangle className="w-3 h-3" />{error}</p>}
              <Button variant="ghost" size="sm" className="mt-2 gap-1.5 text-xs text-muted-foreground" onClick={downloadSample}>
                <Download className="w-3 h-3" /> Download sample template
              </Button>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-muted-foreground" />
                  <span className="text-sm font-medium">{fileName}</span>
                  <Badge variant="secondary">{parsed.length} installer{parsed.length !== 1 ? 's' : ''}</Badge>
                </div>
                <Button variant="ghost" size="sm" className="text-xs gap-1 h-7" onClick={reset}>
                  <X className="w-3 h-3" /> Change file
                </Button>
              </div>

              <div className="border rounded-lg overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40 text-xs text-muted-foreground">
                    <tr>
                      <th className="text-left px-3 py-2 font-medium">Name</th>
                      <th className="text-left px-3 py-2 font-medium">Trade</th>
                      <th className="text-left px-3 py-2 font-medium">Email</th>
                      <th className="text-left px-3 py-2 font-medium">Phone</th>
                      <th className="text-left px-3 py-2 font-medium">Subcontractor</th>
                      <th className="px-2 py-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {parsed.map((r, i) => (
                      <tr key={i} className="hover:bg-muted/20">
                        <td className="px-3 py-2 font-medium">{r.name || <span className="text-destructive italic">Missing</span>}</td>
                        <td className="px-3 py-2">
                          {r.trade ? (
                            <span className={`text-xs font-medium px-1.5 py-0.5 rounded ${TRADE_COLORS[r.trade] || 'bg-slate-50 text-slate-700'}`}>{r.trade}</span>
                          ) : <span className="text-muted-foreground">—</span>}
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">{r.email || '—'}</td>
                        <td className="px-3 py-2 text-muted-foreground">{r.phone || '—'}</td>
                        <td className="px-3 py-2 text-muted-foreground">
                          {r._vendor_name ? (
                            r.vendor_id
                              ? <span className="text-emerald-700 font-medium">{r._vendor_name}</span>
                              : <span className="text-amber-600" title="Subcontractor not found in existing records">{r._vendor_name} ⚠</span>
                          ) : subcontractorName ? (
                            <span className="text-emerald-700 font-medium">{subcontractorName}</span>
                          ) : '—'}
                        </td>
                        <td className="px-2 py-2">
                          <button onClick={() => removeRow(i)} className="text-muted-foreground hover:text-destructive"><X className="w-3.5 h-3.5" /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t">
          <Button variant="outline" onClick={handleClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={parsed.length === 0 || isSaving} className="gap-1.5">
            <CheckCircle className="w-4 h-4" />
            {isSaving ? 'Saving...' : `Add ${parsed.length} Installer${parsed.length !== 1 ? 's' : ''}`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}